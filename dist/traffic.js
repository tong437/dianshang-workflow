import { safeUrl } from './model.js';

export const trafficScenarios = [
  ['conservative', '保守'], ['base', '基准'], ['optimistic', '乐观']
];
export const trafficDimensions = [
  ['sellingPoint', '前三秒卖点'], ['hook', '钩子明确度'],
  ['conversion', '转化点清晰度'], ['authenticity', '真人感']
];
export const assetStages = [['pending', '待素材'], ['script', '脚本预检'], ['video', '成片诊断']];
export const commissionSources = [
  ['buyin-ad', '百应广告佣金估算'], ['manual', '人工估算'],
  ['verified', '已人工核验投流口径'], ['legacy', '旧草案，口径待核验']
];
export const trafficDecisions = [
  ['', '暂未判断'], ['observe', '继续观察'], ['revise', '修改素材'],
  ['stop', '停止试投'], ['scale', '考虑加投']
];
export const actualSources = [['manual', '手工录入 · 实际数据'], ['demo', '演示数据']];
export const trafficUnits = [['', '待确认'], ['asset', '素材'], ['product', '商品'], ['plan', '计划']];
export const trafficOrderBases = [['', '待确认'], ['paid', '仅付费归因'], ['mixed', '包含自然或其他流量']];
export const trafficMaturities = [['', '待确认'], ['pending', '回传未结束'], ['mature', '本统计窗口已回传完整']];
export const trafficLiftMethods = [['', '未测量'], ['comparison', '可比时段或其他非随机对照'], ['randomized', '随机留出对照']];
const moneyMax = 10_000_000;
const ordersMax = 1_000_000;

const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const choice = (value, choices) => choices.some(([key]) => key === value) ? value : '';
const cents = value => Math.round(value * 100);
const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null;

function amount(value, label, { max = moneyMax, integer = false, required = false } = {}) {
  const raw = String(value ?? '').trim();
  if (!raw && !required) return null;
  const parsed = Number(raw);
  if (!raw || !Number.isFinite(parsed) || parsed < 0 || parsed > max ||
      (integer ? !Number.isInteger(parsed) : Math.abs(parsed * 100 - cents(parsed)) > 0.000001)) {
    throw new Error(`${label}必须为 0 到 ${max} 之间的${integer ? '整数' : '数字（最多两位小数）'}。`);
  }
  return parsed;
}

function orders(value, label, required = false) {
  return amount(value, label, { max: ordersMax, integer: true, required });
}

// A price × rate estimate is only a suggestion and never implies verified applicability.
export function suggestedTrafficCommission(product) {
  const evidence = product?.buyinEvidence;
  const rate = evidence?.adCommission;
  const price = evidence?.price ?? product?.price;
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) return null;
  return { amount: cents(price * rate / 100) / 100, price, rate, observedAt: evidence.retrievedAt || '' };
}

export function trafficPlans(task) {
  if (!task?.budget) return task?.trafficPlans || [];
  const { goal, audience, budget, orders: base, commission, refund, cost } = task.budget;
  return [...(task.trafficPlans || []), {
    id: `legacy-${task.id}`, name: '原投流草案', goal: goal ?? '', audience: audience ?? '',
    bid: '', hypothesis: '', attribution: '',
    asset: { stage: 'pending', label: '', url: '', assetId: null, versionId: null },
    assessment: { checks: {}, priority: '' }, actual: null,
    forecast: { budget: budget ?? null, commission: commission ?? null, refund: refund ?? null, cost: cost ?? null,
      orders: { conservative: null, base: base ?? null, optimistic: null }, commissionSource: 'legacy', commissionNote: '' }
  }];
}

// Connector entry point for a future generated or library asset. This does not fetch or create media.
export function linkTrafficAsset(plan, supplied, now = new Date().toISOString()) {
  if (!plan || plan.actual) throw new Error('只能关联到尚未回填的试投卡。');
  const assetId = clean(supplied?.assetId, 160);
  const versionId = clean(supplied?.versionId, 160);
  const stage = choice(supplied?.stage, assetStages);
  const label = clean(supplied?.label, 120);
  const rawUrl = clean(supplied?.url, 600);
  const url = safeUrl(rawUrl);
  if (!assetId || !versionId || !label || !['script', 'video'].includes(stage) || (rawUrl && !url)) {
    throw new Error('素材关联需要有效的素材 ID、版本 ID、名称及脚本或成片阶段。');
  }
  const sameVersion = plan.asset?.assetId === assetId && plan.asset?.versionId === versionId && plan.asset?.stage === stage;
  return { ...plan, organic: sameVersion ? plan.organic : undefined, asset: { stage, label, url, assetId, versionId },
    assessment: sameVersion ? plan.assessment : { checks: {}, priority: '' }, updatedAt: now };
}

export function buildTrafficPlan(input, { existing, suggestion, now = new Date().toISOString() } = {}) {
  if (existing?.actual) throw new Error('已回填的试投卡保留原测算，请新建试投卡。');
  const name = clean(input.name, 80);
  if (!name) throw new Error('请填写试投卡名称。');
  const linked = existing?.asset?.assetId && existing.asset.versionId ? existing.asset : null;
  const stage = linked?.stage || choice(input.assetStage, assetStages) || 'pending';
  const label = linked?.label || clean(input.assetLabel, 120);
  const rawUrl = linked?.url ?? clean(input.assetUrl, 600);
  const url = safeUrl(rawUrl);
  if (rawUrl && !url) throw new Error('请输入有效的 HTTP 或 HTTPS 素材链接。');
  if (stage !== 'pending' && !label && !existing?.asset?.versionId) throw new Error('请填写脚本或成片的版本名称。');
  const checks = {};
  for (const [key, title] of trafficDimensions) {
    if (stage === 'pending' || (stage !== 'video' && key === 'authenticity')) continue;
    const score = choice(input[`score-${key}`], [['1'], ['2'], ['3']]);
    const evidence = clean(input[`evidence-${key}`], 500);
    if (score && !evidence) throw new Error(`给「${title}」评分时，请附上台词、时间点或画面证据。`);
    if (score || evidence) checks[key] = { score: score ? Number(score) : null, evidence };
  }
  const forecast = {
    accountingVersion: 2,
    budget: amount(input.budget, '预算上限'),
    commission: amount(input.commission, '单笔佣金'),
    refund: amount(input.refund, '预计退款率', { max: 100 }),
    cost: amount(input.cost, '本轮新增固定成本'),
    unitCost: amount(input.unitCost, '每笔支付订单变动成本'),
    orderBasis: choice(input.forecastOrderBasis, trafficOrderBases),
    commissionSource: choice(input.commissionSource, commissionSources),
    commissionNote: clean(input.commissionNote, 240),
    orders: Object.fromEntries(trafficScenarios.map(([key, title]) => [key, orders(input[key], `${title}订单数`)]))
  };
  if (forecast.commission !== null && !forecast.commissionSource) throw new Error('填写单笔佣金后，请选择佣金来源。');
  if (forecast.commission !== null && forecast.commissionSource === 'verified' && !forecast.commissionNote) {
    throw new Error('请记录已核验佣金的来源或核验依据。');
  }
  if (forecast.commission !== null && forecast.commissionSource === 'buyin-ad') {
    const previous = existing?.forecast;
    const current = previous?.commissionSource === 'buyin-ad' && previous.commission === forecast.commission && previous.commissionEvidence
      ? previous.commissionEvidence : suggestion;
    if (!current || current.amount !== forecast.commission) throw new Error('单笔佣金与百应广告佣金建议不符，请改选人工估算或核验口径。');
    forecast.commissionEvidence = { ...current };
  }
  const known = trafficScenarios.map(([key]) => forecast.orders[key]).filter(value => value !== null);
  if (known.some((value, i) => i > 0 && value < known[i - 1])) throw new Error('预计订单数应按保守、基准、乐观由少到多填写。');
  return {
    id: existing?.id ?? crypto.randomUUID(), name,
    goal: clean(input.goal, 180), audience: clean(input.audience, 180), bid: clean(input.bid, 120),
    hypothesis: clean(input.hypothesis, 240), attribution: clean(input.attribution, 100), forecast,
    constraints: { readiness: choice(input.readiness, [['ready'], ['blocked']]),
      unit: choice(input.controlUnit, trafficUnits), minSpend: amount(input.minSpend, '最小可执行花费'),
      lossCap: amount(input.lossCap, '本轮最大可承受亏损') },
    ...(existing?.organic && existing.asset.stage === stage && existing.asset.label === label && existing.asset.url === url
      ? { organic: existing.organic } : {}),
    asset: linked || { stage, label, url, assetId: null, versionId: null },
    assessment: { checks, priority: stage === 'pending' ? '' : clean(input.priority, 500) },
    actual: null, createdAt: existing?.createdAt || now, updatedAt: now
  };
}

export function forecastTraffic(forecast) {
  const { budget, commission, refund, cost, orders = {}, accountingVersion } = forecast;
  const unitCost = accountingVersion === 2 ? forecast.unitCost : 0;
  if (![budget, commission, refund, cost, unitCost].every(Number.isFinite) || !forecast.commissionSource) return null;
  const budgetCents = cents(budget);
  const costCents = cents(cost);
  const earned = BigInt(cents(commission)) * BigInt(10_000 - cents(refund));
  const contribution = earned - BigInt(cents(unitCost)) * 10_000n;
  const outlay = BigInt(budgetCents + costCents);
  // Use the same cent rounding as the displayed settlement for the break-even threshold.
  const breakEvenOrders = contribution < 0n ? null : outlay === 0n ? 0 : contribution === 0n ? null :
    Number((outlay * 10_000n - 5000n + contribution - 1n) / contribution);
  return {
    breakEvenOrders, expectedPerOrder: Number(earned) / 1_000_000,
    netPerOrder: Number(contribution) / 1_000_000, scenarios: trafficScenarios.map(([key, title]) => {
      const count = orders[key];
      if (!Number.isFinite(count)) return { key, title, orders: null };
      const settlement = Number((BigInt(count) * earned + 5000n) / 10_000n);
      const variableCost = cents(unitCost) * count;
      const maxSpend = settlement - costCents - variableCost;
      return { key, title, orders: count, settlement: settlement / 100, net: (maxSpend - budgetCents) / 100,
        cpa: ratio(budget, count), breakEvenCpa: ratio(maxSpend / 100, count) };
    })
  };
}

// Zero-order spend ceiling. Eligibility additionally requires positive per-order contribution.
export function trafficRisk(plan) {
  const { budget, cost } = plan.forecast;
  const { unit, minSpend, lossCap } = plan.constraints || {};
  if (![budget, cost, lossCap].every(Number.isFinite)) return null;
  const headroom = cents(lossCap) - cents(cost);
  const maxSpend = Math.max(0, Math.min(cents(budget), headroom)) / 100;
  const projection = forecastTraffic(plan.forecast);
  const floorKnown = Boolean(unit && Number.isFinite(minSpend));
  return { maxSpend, feasible: headroom >= 0 && maxSpend > 0 &&
    (projection ? projection.netPerOrder > 0 : false) && floorKnown && maxSpend >= minSpend };
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export function buildTrafficActual(input, plan, now = new Date().toISOString()) {
  if (!plan) throw new Error('请先保存试投卡。');
  const { from, to } = input;
  if (!validDate(from) || !validDate(to) || from > to) throw new Error('请选择有效的统计起止日期。');
  const source = choice(input.source, actualSources);
  if (!source) throw new Error('请选择手工实际数据或演示数据。');
  const attribution = clean(input.attribution, 100);
  if (!attribution) throw new Error('请注明实绩的归因口径。');
  const spend = amount(input.spend, '实际消耗', { required: true });
  const count = orders(input.orders, '归因订单数', true);
  const refunds = orders(input.refunds, '退款订单数');
  if (refunds !== null && refunds > count) throw new Error('退款订单数不能超过归因订单数。');
  const commission = amount(input.commission, '结算佣金');
  const cost = amount(input.cost, '实际其他成本');
  const settled = input.settled === 'yes';
  if (settled && commission === null) throw new Error('结算完成时必须填写实际结算佣金，允许填 0。');
  const method = choice(input.liftMethod, trafficLiftMethods);
  const rawLift = clean(input.incrementalOrders, 40);
  const incrementalOrders = rawLift === '' ? null : Number(rawLift);
  const liftNote = clean(input.liftNote, 300);
  if (incrementalOrders !== null && (!Number.isFinite(incrementalOrders) || Math.abs(incrementalOrders) > ordersMax || !method || !liftNote)) {
    throw new Error('填写增量订单时，必须填写有效的估计值、对照方式及依据。');
  }
  if (method && incrementalOrders === null) throw new Error('选择对照方式后，请填写增量订单估计值，可为负数或 0。');
  const tierSpend = amount(input.tierSpend, '下一档广告费');
  const tierCost = amount(input.tierCost, '下一档新增固定成本');
  const tierLower = amount(input.tierLower, '下一档增量订单保守下限', { max: ordersMax });
  const tierEvidence = clean(input.tierEvidence, 300);
  const tierMethod = choice(input.tierMethod, trafficLiftMethods);
  const hasTier = [tierSpend, tierCost, tierLower].some(value => value !== null) || tierEvidence || tierMethod;
  if (hasTier && (!(tierSpend > 0) || tierCost === null || tierLower === null || !tierEvidence || !tierMethod)) {
    throw new Error('填写下一档证据时，请填写广告费、新增固定成本、订单保守下限、对照方式及依据。');
  }
  const videoCounts = Object.fromEntries(['impressions', 'retained', 'clicks', 'paid', 'settled']
    .map(key => [key, orders(input[`video-${key}`], '单视频阶段计数')]));
  const videoScope = input.videoScope === 'yes';
  const nested = input.videoNested === 'yes';
  if ((nested || Object.values(videoCounts).some(value => value !== null)) && !videoScope) {
    throw new Error('请确认填写的是本卡这条视频的报表，不是商品或计划汇总。');
  }
  if (videoScope && (plan.asset?.stage !== 'video' || !(plan.asset.label || plan.asset.versionId))) {
    throw new Error('请先关联这一条成片并保存试投卡，再回填单视频数据。');
  }
  if (nested) {
    const provided = Object.values(videoCounts).filter(value => value !== null);
    if (provided.some((value, i) => i > 0 && value > provided[i - 1])) throw new Error('逐级包含的漏斗计数不能向后增加，请核对口径。');
  }
  return {
    source, from, to, attribution, spend, orders: count, refunds, commission, cost, settled,
    orderBasis: choice(input.orderBasis, trafficOrderBases), maturity: choice(input.maturity, trafficMaturities),
    lift: method ? { method, orders: incrementalOrders, note: liftNote } : null,
    nextTier: hasTier ? { spend: tierSpend, cost: tierCost, ordersLower: tierLower, evidence: tierEvidence, method: tierMethod } : null,
    videoMetrics: videoScope ? { nested, counts: videoCounts } : null,
    gmv: amount(input.gmv, '归因成交额'), planId: clean(input.planId, 80),
    decision: choice(input.decision, trafficDecisions), notes: clean(input.notes, 600), updatedAt: now
  };
}

export function reviewTraffic(plan) {
  const { actual, forecast } = plan;
  if (!actual) return null;
  // New estimates and real data require separate maturity and order evidence. Keep old review behavior for archived cards.
  const legacy = forecast.accountingVersion !== 2;
  const comparable = Boolean(plan.attribution && plan.attribution === actual.attribution &&
    (legacy || forecast.orderBasis && actual.orderBasis === forecast.orderBasis && actual.maturity === 'mature'));
  const base = forecastTraffic(forecast)?.scenarios.find(item => item.key === 'base');
  const net = actual.settled && actual.commission !== null && actual.cost !== null
    ? (cents(actual.commission) - cents(actual.spend) - cents(actual.cost)) / 100 : null;
  return {
    comparable, net, cpa: ratio(actual.spend, actual.orders),
    refundRate: actual.refunds === null ? null : ratio(actual.refunds * 100, actual.orders),
    gmvRoi: actual.gmv === null ? null : ratio(actual.gmv, actual.spend),
    spendDelta: Number.isFinite(forecast.budget) ? (cents(actual.spend) - cents(forecast.budget)) / 100 : null,
    orderDelta: comparable && Number.isFinite(forecast.orders.base) ? actual.orders - forecast.orders.base : null,
    netDelta: comparable && net !== null && Number.isFinite(base?.net) ? (cents(net) - cents(base.net)) / 100 : null
  };
}
