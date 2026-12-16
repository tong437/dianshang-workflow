import { buildTrafficActual, buildTrafficPlan, forecastTraffic, reviewTraffic, trafficRisk } from './traffic.js';

export const trafficRuleVersion = 'fixed-checkpoint-v2';
export const trafficReadiness = [['', '待核验'], ['ready', '商品、素材及投放资格已核验'], ['blocked', '发现不可投问题']];

const actions = {
  blocked: '暂不投', verify: '待核验', test: '小额试投', unfunded: '预算不足以试投',
  undelivered: '未测到', observe: '继续观察', revise: '停投或改素材', retest: '小步复测', scale: '建议加一档'
};
const minor = value => Math.round(value * 100);
const amount = value => Number.isFinite(value) && value >= 0;

// Connector boundary: map a real export to the same fields as manual actuals,
// plus a stable source record ID. No fetching, inference from GMV, or account writes here.
export function normalizeTrafficReport(input, plan) {
  return normalizeReport(input, plan, 'report');
}

export function normalizeDemoTrafficReport(input, plan) {
  return normalizeReport(input, plan, 'demo');
}

function normalizeReport(input, plan, source) {
  const reportId = typeof input?.reportId === 'string' ? input.reportId.trim() : '';
  if (!reportId || reportId.length > 160) throw new Error('报表需要有效的来源记录 ID。');
  if (input.source !== source || input.planKey !== plan?.id) throw new Error('报表来源或试投卡不匹配。');
  const record = buildTrafficActual({ ...input, source: source === 'demo' ? 'demo' : 'manual' }, plan);
  return { ...record, source, reportId, planKey: plan.id };
}

export function evaluateTrafficStrategy(plan, {
  report = plan?.actual, reportPlanKey, simulated = false
} = {}) {
  const mode = simulated || report?.source === 'demo' ? 'demo' : report?.source || 'manual';
  let checkpoint = null;
  let remaining = null;
  const result = (code, reason, next, spend = 0) => ({
    version: trafficRuleVersion, code, label: actions[code], spend, reason, next, mode, checkpoint, remaining
  });
  if (!plan || plan.forecast?.accountingVersion !== 2) return result('verify', '旧口径或未保存试投卡。', '按新口径保存固定成本和单笔变动成本。');
  const { forecast, constraints = {}, asset } = plan;
  if (constraints.readiness === 'blocked') return result('blocked', '商品、素材或推广资格有阻碍。', '解决不可投问题后重新核验。');
  if (constraints.readiness !== 'ready' || forecast.commissionSource !== 'verified' ||
      (constraints.unit === 'asset' && (asset?.stage !== 'video' || !asset.label))) {
    return result('verify', '尚未核验投放资格、成片或投流佣金。', '核验可投条件及佣金；素材级建议须关联成片。');
  }
  const economics = forecastTraffic(forecast);
  const risk = trafficRisk(plan);
  if (!economics || !risk || !amount(constraints.minSpend) || !['asset', 'product', 'plan'].includes(constraints.unit) ||
      !plan.attribution || !forecast.orderBasis) {
    return result('verify', '缺少保本、风险或测量口径。', '补齐成本、预算、最小可执行花费、亏损上限、控制层级及计划归因口径。');
  }
  if (economics.netPerOrder <= 0) return result('blocked', '单笔净贡献不为正，多卖也不能覆盖广告费。', '先改善佣金、退款或成本。');
  // Under a stable Poisson rate at marginal break-even, 3 expected orders
  // imply about a 5% zero-order probability. Never use this to prove profitability.
  checkpoint = Math.max(0.01, constraints.minSpend, Math.ceil(economics.netPerOrder * 300 - 1e-8) / 100);
  if (!report) {
    remaining = risk.maxSpend;
    if (checkpoint > remaining) return result('unfunded', '风险上限不足以覆盖这一轮零单初筛。', '缩小测试范围或先积累样本。');
    return result('test', '金额覆盖最小执行花费及零单初筛检查点。', '达到检查点后收齐回传，并核对订单范围。', checkpoint);
  }
  if ((reportPlanKey && reportPlanKey !== plan.id) ||
      ((report.source === 'report' || report.planKey || report.reportId) && (!report.reportId || report.planKey !== plan.id)) ||
      !['manual', 'report', 'demo'].includes(report.source) || !amount(report.spend) ||
      !Number.isSafeInteger(report.orders) || report.orders < 0) {
    return result('verify', '实绩未与本试投卡匹配或字段不完整。', '核对报表来源、试投卡 ID、消耗及订单。');
  }
  const observedCost = amount(report.cost) ? Math.max(forecast.cost, report.cost) : forecast.cost;
  remaining = Math.max(0, Math.min(minor(forecast.budget), minor(constraints.lossCap) - minor(observedCost)) -
    minor(report.spend)) / 100;
  if (report.spend === 0) return result('undelivered', '没有观察到消耗，不能据此淘汰素材。', '核对审核、分发和报表覆盖。');
  if (report.maturity !== 'mature') return result('observe', '转化回传未确认完整，不把暂时零单当作失败。', '等本统计窗口回传完成，不追加预算。');
  const aligned = Boolean(plan.attribution && plan.attribution === report.attribution &&
    forecast.orderBasis && forecast.orderBasis === report.orderBasis);
  if (!aligned) return result('verify', '计划和实绩的订单范围或归因口径未对齐。', '统一归因口径再判断。');
  const paid = report.orderBasis === 'paid';
  if (paid && report.spend >= checkpoint && report.orders === 0) {
    return result('revise', '付费订单回传已完整，到达预定检查点仍零单。', '检查点击、到商详和支付环节，修改后新建试投卡。');
  }
  if (report.settled) {
    if (!amount(report.commission) || !amount(report.cost)) {
      return result('observe', '结算成本或佣金未填全。', '补齐结算佣金和其他成本，确实没有成本请填 0。');
    }
    const net = minor(report.commission) - minor(report.cost) - minor(report.spend);
    if (net <= 0) return result('revise', `本轮结算后${net ? '亏损 ' + (-net / 100) + ' 元' : '刚好保本'}。`, '先核对退款和实际成本，暂不追加。');
  }
  if (Number.isFinite(report.lift?.orders) && report.lift.orders <= 0) {
    return result('observe', '对照未显示新增订单。', '复核增量和对照范围后再判断。');
  }
  if (report.orders > 0 && amount(report.refunds)) {
    const kept = report.orders - report.refunds;
    const contribution = kept * minor(forecast.commission) - report.orders * minor(forecast.unitCost);
    if (kept * 2 <= report.orders || (!report.settled && contribution <= minor(report.spend) + minor(observedCost))) {
      return result('observe', '退款已达一半或扣除已知退款后预计无法盈利。', '先核对退款原因及最终结算，暂停追加。');
    }
  }
  if (report.spend < checkpoint) return result('observe', '消耗未到预定检查点，不提前判定素材好坏。', '待当前批次到达检查点并收齐回传。');
  if (remaining <= 0) return result('observe', '风险额度已用完，不追加预算。', '复盘本轮；如需继续，另行批准新的风险额度。');

  const tier = report.nextTier;
  if (report.settled && amount(report.commission) && amount(report.cost) &&
      report.lift?.method === 'randomized' && report.lift.orders > 0 &&
      tier?.method === 'randomized' && tier.evidence?.trim() &&
      [tier.spend, tier.cost, tier.ordersLower].every(amount) && tier.spend > 0) {
    const qualifies = tier.spend >= constraints.minSpend &&
      minor(tier.spend) + minor(tier.cost) <= minor(remaining) &&
      tier.ordersLower * economics.netPerOrder - tier.spend - tier.cost > 1e-8;
    if (qualifies) return result('scale', '已结算，且与下一档预算匹配的随机对照保守估计仍有正收益。', '只加这一档，再核对增量结算和亏损上限。', tier.spend);
    return result('observe', '下一档的保守收益或风险额度不达标。', '不因累计成交或 ROI 好看而加投。');
  }
  const directional = paid && (report.settled || report.orders * economics.netPerOrder > report.spend + observedCost) ||
    Number.isFinite(report.lift?.orders) && report.lift.orders > 0;
  if (directional && checkpoint <= remaining) {
    return result('retest', '已有方向性信号，但未证实下一档有增量利润。', '用下一小批复测，优先安排留出对照；不当作放量。', checkpoint);
  }
  return result('observe', '证据或剩余额度不足，不能从归因数据推断加投收益。', '补同口径实绩或对照证据；不追加预算。');
}

const demoDate = '2026-12-01T00:00:00.000Z';
const demoInput = {
  name: '模拟收纳盒 · 单视频试投', assetStage: 'video', assetLabel: '模拟成片',
  hypothesis: '只调整前三秒，让收纳前后对比更早出现',
  'score-sellingPoint': '2', 'evidence-sellingPoint': '00:02 才出现收纳前后差异',
  'score-hook': '1', 'evidence-hook': '00:00–00:02 先拍空柜，没有给出变化',
  'score-conversion': '3', 'evidence-conversion': '00:15 讲清尺寸和选款方法',
  'score-authenticity': '2', 'evidence-authenticity': '00:05 有手部实拍，但未连续展示抽取',
  priority: '发布前把收纳前后对比移到 00:00，其余镜头、价格和优惠不变。',
  attribution: '模拟报表窗口', forecastOrderBasis: 'paid', budget: '100', cost: '10',
  unitCost: '0', refund: '20', commission: '10', commissionSource: 'verified', commissionNote: '演示用，非真实佣金',
  readiness: 'ready', controlUnit: 'product', minSpend: '20', lossCap: '100'
};

export function trafficSimulation() {
  const plan = buildTrafficPlan(demoInput, { existing: { id: 'demo-traffic-a' }, now: demoDate });
  const raw = { source: 'demo', from: '2026-12-02', to: '2026-12-03', attribution: plan.attribution,
    orderBasis: 'paid', maturity: 'mature', spend: 24, orders: 0 };
  const mocks = [
    ['冷启动，参数齐备', null],
    ['没有分发消耗', { spend: 0 }],
    ['有消耗，回传未完成', { maturity: 'pending' }],
    ['成熟付费数据，到检查点仍零单', {}],
    ['混合口径下成交额好看，不能据此加投', { orderBasis: 'mixed', orders: 8, gmv: 500 }],
    ['本档表现较好，但没有下一档对照', { orders: 8, refunds: 2, settled: 'yes', commission: 60, cost: 10, gmv: 240 }],
    ['随机对照支持下一档保守盈利', { orders: 8, refunds: 2, settled: 'yes', commission: 60, cost: 10, gmv: 240,
      liftMethod: 'randomized', incrementalOrders: 6, liftNote: '模拟本档随机留出',
      tierMethod: 'randomized', tierSpend: 30, tierCost: 0, tierLower: 5, tierEvidence: '模拟下一档独立对照' }]
  ];
  const cases = mocks.map(([name, values], i) => {
    const scope = values?.orderBasis === 'mixed' ? { ...plan, forecast: { ...plan.forecast, orderBasis: 'mixed' } } : plan;
    const report = values && normalizeDemoTrafficReport({ ...raw, ...values, reportId: `demo-row-${i}`, planKey: scope.id }, scope);
    return { name, report, result: evaluateTrafficStrategy(scope, { report, simulated: true }),
      review: report ? reviewTraffic({ ...scope, actual: report }) : null };
  });
  return { plan, cases };
}
