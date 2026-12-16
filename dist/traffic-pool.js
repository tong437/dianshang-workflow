import { recordTrafficObservation } from './traffic-charts.js';
import { trafficPlans, buildTrafficPlan } from './traffic.js';
import { evaluateTrafficStrategy, trafficSimulation } from './traffic-strategy.js';

export const trafficDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date());
const cents = n => Math.round(n * 100);
const ratio = (a, b) => Number.isFinite(a) && b > 0 ? a / b : null;
const fields = [
  ['plays', '播放量', 1], ['retention', '3 秒留存率 (%)', .01, 100],
  ['seconds', '平均观看秒数', .01], ['completion', '完播率 (%)', .01, 100],
  ['clicks', '商品点击次数', 1], ['orders', '支付订单', 1], ['refunds', '退款订单', 1],
  ['commission', '已结算佣金 (元)', .01]
];

function numeric(value, label, step = .01, max = 10000000) {
  const n = Number(value);
  if (value == null || !String(value).trim() || !Number.isFinite(n) || n < 0 || n > max ||
      Math.abs(n / step - Math.round(n / step)) > 1e-6) throw new Error(`请检查${label}，范围 0–${max}，步长 ${step}。`);
  return n;
}

export function dailyLimits(input) {
  return { day: trafficDay(), budget: numeric(input.budget, '可用广告费'), loss: numeric(input.loss, '可承受亏损') };
}

export function readOrganic(input) {
  const data = { mature: input.mature === 'yes', updatedAt: new Date().toISOString() };
  for (const [key, label, step, max] of fields) {
    data[key] = key !== 'plays' && !String(input[key] ?? '').trim() ? null :
      numeric(input[key], label, step, max ?? 1000000000);
  }
  if (data.refunds !== null && (data.orders === null || data.refunds > data.orders)) throw new Error('请填写支付订单，退款单量不能超过支付单量。');
  if (!data.plays && (data.clicks || data.orders || data.commission)) throw new Error('播放为零，请检查自然流量统计范围。');
  return data;
}

export function organicSignal(data) {
  if (!data) return { rank: 0, note: '暂无自然数据' };
  const { plays, clicks, orders, refunds, commission } = data;
  const metrics = { ctr: ratio(clicks, plays), cvr: ratio(orders, clicks), refund: ratio(refunds, orders),
    perK: ratio(commission, plays / 1000) };
  const signal = (rank, note) => ({ ...metrics, rank, note });
  if (!data.mature || plays < 1000) return signal(0, '自然样本少或回传未完成');
  if (orders >= 5 && metrics.refund >= .5) return signal(-1, '自然退款偏多，先核查售后');
  if (clicks === 0) return signal(-1, '千次以上播放无点击，先改商品引导');
  if (clicks >= 50 && orders === 0) return signal(-1, '有点击无支付，先查商详与价格');
  if (clicks >= 20 && orders >= 3 && refunds !== null && commission > 0) return signal(2, '自然成交已有结算');
  return signal(clicks >= 20 ? 1 : 0, '自然成交证据有限');
}

export function poolCandidates(tasks, productOf) {
  return tasks.flatMap(task => {
    const product = productOf(task);
    return trafficPlans(task).map(plan => ({
      taskId: task.id, productId: product.id, product: product.name, plan,
      demo: product.source === '演示样本' || product.id.startsWith('demo-') || plan.actual?.source === 'demo'
    }));
  });
}

export function allocateTraffic(candidates, limits, simulation = false) {
  const ready = limits?.day === trafficDay() && [limits.budget, limits.loss].every(n => Number.isFinite(n) && n >= 0);
  let budget = ready ? cents(limits.budget) : 0;
  let loss = ready ? cents(limits.loss) : 0;
  const rows = candidates.map(item => {
    const { plan } = item;
    const decision = evaluateTrafficStrategy(plan);
    const signal = organicSignal(plan.organic);
    const demo = Boolean(item.demo || decision.mode === 'demo');
    let priority = { scale: 6, retest: 5, test: 1 + signal.rank }[decision.code] || 0;
    let reason = decision.reason;
    if (decision.code === 'test') {
      if (signal.rank < 0) reason = signal.note;
      else if (!signal.rank) reason = '仅作小额探索，暂无充分自然成交依据。';
    }
    if (plan.actual?.decision === 'stop' || plan.actual?.decision === 'revise') {
      priority = 0;
      reason = '已人工标记停止或修改，先复核。';
    }
    if (demo !== simulation) {
      priority = 0;
      reason = '演示数据，已隔离。';
    }
    return { ...item, demo, decision, signal, priority, reason, spend: 0, risk: 0 };
  }).sort((a, b) => b.priority - a.priority ||
    (a.priority === 3 ? b.signal.perK - a.signal.perK : 0) || a.decision.spend - b.decision.spend);
  const used = new Set();
  const selectedProducts = new Set();
  for (const row of rows) {
    if (!row.priority) continue;
    const { plan, productId, decision } = row;
    const keys = ['plan:' + plan.id];
    if (plan.actual?.planId) keys.push('platform:' + plan.actual.planId);
    const productWide = plan.constraints.unit === 'product';
    if (productWide) keys.push('product:' + productId);
    if (plan.asset?.versionId) keys.push(JSON.stringify([plan.asset.assetId, plan.asset.versionId]));
    if (plan.asset?.url) keys.push('url:' + plan.asset.url);
    if (plan.asset?.label) keys.push(JSON.stringify(['label', productId, plan.asset.label]));
    const spend = cents(decision.spend);
    const risk = spend + cents(decision.code === 'test' ? plan.forecast.cost :
      decision.code === 'scale' ? plan.actual.nextTier.cost : 0);
    if (!ready) row.reason = '先确认今天剩余的广告费和亏损额度。';
    else if (keys.some(key => used.has(key)) || used.has('product:' + productId) || (productWide && selectedProducts.has(productId))) row.reason = '同一素材、计划或商品级预算已安排，避免重复。';
    else if (spend > budget || risk > loss) row.reason = `本轮至少需 ${spend / 100} 元广告费、${risk / 100} 元风险额度，余额不足。`;
    else {
      keys.forEach(key => used.add(key));
      selectedProducts.add(productId);
      budget -= spend;
      loss -= risk;
      row.spend = spend / 100;
      row.risk = risk / 100;
    }
  }
  return { rows, ready, left: budget / 100, riskLeft: loss / 100,
    total: ready ? (cents(limits.budget) - budget) / 100 : 0 };
}

export function demoCandidates() {
  const { plan, cases } = trafficSimulation();
  return [
    ['收纳盒', '抽屉前后对比', 5], ['露营灯', '夜间亮度实测', 5, { refunds: 7, commission: 10 }],
    ['随行杯', '倒置防漏', 0, null, [5400, 160, 12, 1, 110]],
    ['随行杯', '开箱展示', 0, null, [260, 8, 2, 0, 20]],
    ['毛球器', '毛衣翻新', 0, null, [3400, 80, 0, 0, 0]]
  ].map(([product, label, index, patch, metrics], i) => {
    const id = 'sample-' + i;
    const actual = index ? { ...cases[index].report, ...patch, planKey: id } : null;
    let observations = [];
    if (actual) {
      actual.videoMetrics = { nested:true, counts:{ impressions:5000, retained:1500, clicks:100, paid:8, settled:8-actual.refunds } };
      const frames = [
        [2, 4, 0, 0, 'mature'], [2, 11, 12, 2, 'pending'], [3, 11, 24, 8, 'pending'],
        [5, 11, 24, 8, 'mature'], [8, 11, 24, 8, 'mature']
      ];
      for (const [day,hour,spend,paid,maturity] of frames) {
        const frame = { ...actual, to:day===2?actual.from:actual.to, updatedAt:new Date(Date.UTC(2026,11,day,hour)).toISOString(),
          spend, maturity, orders:paid, videoMetrics:{ counts:{paid} } };
        if (day<8) Object.assign(frame,{ settled:false,commission:null,cost:null,refunds:null });
        observations = recordTrafficObservation({ observations },frame);
      }
    }
    const organic = metrics && readOrganic({ plays: metrics[0], clicks: metrics[1], orders: metrics[2],
      refunds: metrics[3], commission: metrics[4], retention: 62, seconds: 8, completion: 27, mature: 'yes' });
    // Illustration only. These cards never enter the allocator or the saved workspace.
    const demoHistory = actual && [6,7,8].map((settled,j) => ({
      id:id+'-history-'+j,
      actual:{ ...actual, from:'2026-11-0'+(j+1), to:'2026-11-0'+(j+1), orders:10,
        refunds:10-settled, commission:10*settled, videoMetrics:{ nested:true,
          counts:{ impressions:7500, retained:2100, clicks:130, paid:10, settled } } }
    }));
    return { product, productId: product, demo: true, demoHistory, plan: { ...plan, id, actual, organic, observations,
      asset: { ...plan.asset, label }, constraints: { ...plan.constraints, unit: 'asset' } } };
  });
}

export function quickPlan(input, limits) {
  if (limits?.day !== trafficDay()) throw new Error('请先确认今天的可用额度。');
  const confirmed = input.confirm === 'yes';
  return buildTrafficPlan({ ...input, name: input.assetLabel, assetStage: 'video',
    budget: limits.budget, lossCap: limits.loss, controlUnit: 'asset', forecastOrderBasis: 'paid',
    attribution: '仅付费归因 · 本轮完整窗口', readiness: confirmed ? 'ready' : '',
    commissionSource: confirmed ? 'verified' : 'manual', commissionNote: confirmed ? '添加视频时手工确认投流结算口径' : '' });
}

const error = '<p class="form-error" role="alert" hidden></p>';
export function candidateForm(tasks, productOf, limits, { html, numberField, options }) {
  const field = (name, title, value = '', max) => numberField(name, title, value, { step: .01, max });
  return `<form data-form="pool-add"><div class="dialog-body">
    <label class="field">商品<select name="task" required>${options(tasks.map(task => [task.id,
      productOf(task).name + (productOf(task).source === '演示样本' ? '（演示）' : '')]))}</select></label>
    <label class="field">视频版本名称<input required name="assetLabel" maxlength="80" placeholder="例如 防漏实测 A 版"></label>
    <label class="field">视频链接（可选）<input name="assetUrl" type="url"></label>
    <p>仅填名称也能先记录自然表现。以下数据不清楚可留空，待核验后再分配预算。</p>
    <div class="pool-fields">${field('commission','每单投流佣金（元）')}${field('refund','预计退款率 (%)','',100)}
    ${field('cost','新增固定成本（元）',0)}${field('unitCost','每笔支付的额外成本（元）',0)}
    ${field('minSpend','平台最低花费（元）')}</div>
    <p>本轮上限沿用今天可用额度，广告费 ${html(limits.budget)} 元，亏损 ${html(limits.loss)} 元。仅统计本轮完整窗口的付费订单。</p>
    <label><input type="checkbox" name="confirm" value="yes"> 已核实商品和视频可投、能单独控预算，佣金与成本口径正确</label>
    ${error}</div><div class="dialog-actions"><button class="button primary">加入候选</button></div></form>`;
}

export function organicForm(task, plan, { html, numberField }) {
  const data = plan.organic || {};
  return `<form data-form="pool-organic" data-id="${html(task.id)}" data-plan-id="${html(plan.id)}">
    <div class="dialog-body"><strong>${html(plan.asset.label)}</strong>
    <p>填写该版本发布以来的纯自然流量累计值，排除付费数据。保存会替换上一份记录，未知请留空。</p>
    <div class="pool-fields">${fields.map(([key, title, step, max]) =>
      numberField(key, title, data[key] ?? '', { step, max, required: key === 'plays' })).join('')}</div>
    <label><input name="mature" type="checkbox" value="yes"${data.mature ? ' checked' : ''}> 本窗口订单及退款已回传完整</label>
    ${error}</div><div class="dialog-actions"><button class="button primary">保存自然表现</button></div></form>`;
}

export function renderPool(items, limits, demo, { html, money, numberField, badge }, hasTasks) {
  const pool = allocateTraffic(items, limits, demo);

  const field = (key, label) => {
    const value = pool.ready ? limits[key] : '';
    const max = Math.min(10000000, Math.max(120,Math.ceil(value*1.5)));
    return `<div>${numberField(key,label,value,{ required:true, step:.01, max:10000000 })}
      <input type="range" aria-label="调整${label}" data-range="${key}" min="0" max="${max}" step="0.01" value="${value||0}"></div>`;
  };
  return `<div class="pool-head allocation-title"><h2>${demo ? '模拟演练 · 不保存' : '今日建议 · ' + trafficDay() + ' 北京时间'}</h2>
    <button class="button secondary" data-action="pool-toggle">${demo ? '返回我的候选' : '用模拟数据试一遍'}</button></div>
    <div class="allocation-grid"><section class="panel pool allocation-card" data-pool>
    <div data-distribution>${renderDistribution(pool, money, html)}</div>
    <form data-form="pool-limits" class="pool-controls">${field('budget','可用广告费（元）')}${field('loss','可承受亏损（元）')}
    <button class="button primary">${demo?'应用模拟额度':'确认今日额度'}</button>${error}</form>
    <p>先扣除已花及已安排的金额。拖动只预览，确认后更新本次分配，不操作广告账户。</p>
    </section><section class="panel pool allocation-list">
    <div class="pool-head"><h2>${demo ? '模拟候选' : '全部商品候选'} · ${items.length}</h2>
    ${!demo && hasTasks ? '<button class="button secondary" data-action="pool-add">添加视频</button>' : ''}</div>
    ${!items.length ? `<p>${hasTasks ? '加入一条视频，记录自然表现或补齐投前信息。' : '先在选品池确认一件抖音商品。'} <a class="text-link" href="#products">前往选品池</a></p>` : ''}
    <div data-pool-rows tabindex="0" aria-label="候选视频及分配原因">${renderPoolRows(pool,demo,{html,money,badge})}
    </div><details><summary>为什么这样分配？</summary><p>先安排有对照依据的加投，再复测，最后试新片。首试至少覆盖平台最低花费与 3 倍预计单笔净贡献。整轮额度不够就跳过，余额可以保留。退款达到一半时暂停追加。</p>
    <p>自然数据只影响首试。回传完整且满 1000 播放后，至少 20 次点击、3 单、有退款记录和正结算佣金的优先，按千次播放佣金排序。其次看是否满 20 次点击。零点击、50 次点击仍零单或至少 5 单退款过半（含一半）先排查。均为初始经验规则，不能预测付费收益。</p></details>
    </section></div>`;
}

export function renderDistribution(pool, money, html) {
  const funded = pool.rows.filter(row => row.spend);
  const groups = [['scale','加投','#bea6ff'],['retest','复测','#77a2ff'],['test','首试','#49d6ba']]
    .map(([code,label,color])=>[label,color,funded.filter(r=>r.decision.code===code).reduce((sum,r)=>sum+cents(r.spend),0)/100]);
  groups.push(['保留','#506586',pool.left]);
  const risk = funded.reduce((sum,r)=>sum+cents(r.risk),0)/100;
  const bar = (parts,total)=>`<div class="distribution-bar">${parts.map(([label,color,n])=>`<i title="${label} ${money(n)}" style="background:${color};width:${total?100*n/total:0}%"></i>`).join('')}</div>`;
  return `<div class="pool-head">建议新增广告费 <span>${pool.ready?funded.length+' 条入选':'待填写额度'}</span></div>
    <div class="allocation-value">${pool.ready?money(pool.total):'—'}</div>
    ${bar(groups,pool.total+pool.left)}
    <div class="distribution-key">${groups.map(([label,color,n])=>`<span><i style="background:${color}"></i>${label} ${pool.ready?money(n):'—'}</span>`).join('')}</div>
    <p>${pool.ready?'占用亏损额度 '+money(risk)+' · 剩余 '+money(pool.riskLeft):'输入今天剩余的广告费和亏损额度。'}</p>
    ${bar([['含新增固定成本','#f1c174',risk]],risk+pool.riskLeft)}
    <p>${funded.length?'优先考虑「'+html(funded[0].plan.asset?.label || funded[0].plan.name)+'」'+money(funded[0].spend):
      pool.ready?'暂不追加，先查看候选原因。':'亏损额度包含新增固定成本。'}</p>`;
}

export function renderPoolRows(pool,demo,{html,money,badge}) {
  const percent = n => n == null ? '—' : (100 * n).toFixed(1) + '%';
  return pool.rows.map(({ plan, product, taskId, decision, signal, reason, spend, risk, priority, demo: sample }) => {
      const data = plan.organic;
      const attrs = `data-id="${html(taskId)}" data-value="${html(plan.id)}"`;
      const label = sample && !demo ? '演示' : spend ? decision.label : priority ? '暂未分配' :
        decision.spend ? '暂缓' : decision.label;
      return `<article class="pool-row"><div>
        <p>${html(product)}${!demo && plan.asset?.label && plan.asset.label !== plan.name ? ' · ' + html(plan.name) : ''}</p><h3>${html(plan.asset?.label || plan.name)} ${badge(label, spend ? 'green' : 'muted')}</h3>
        <p>${html(reason)} ${spend || (!decision.spend && reason === decision.reason) ? html(decision.next) : ''}</p>
        ${data ? `<details><summary>${plan.actual ? '自然表现（仅供参考）' : html(signal.note)} · ${html(data.plays)} 播放 · 千次播放佣金 ${money(signal.perK)}</summary>
          <p>3 秒留存 ${html(data.retention ?? '—')}% · 平均 ${html(data.seconds ?? '—')} 秒 · 完播 ${html(data.completion ?? '—')}%<br>
          商品点击 ${html(data.clicks ?? '—')}（${percent(signal.ctr)}） · 支付 ${html(data.orders ?? '—')} 单（点击转化 ${percent(signal.cvr)}） · 退款 ${html(data.refunds ?? '—')} 单（${percent(signal.refund)}） · 结算 ${money(data.commission)}</p></details>` : ''}
        </div><div class="pool-price"><strong>${money(spend)}</strong>${risk ? `<p>占用风险额度 ${money(risk)}</p>` : ''}
        ${plan.actual && demo===sample ? `<button class="button secondary small" data-action="review-card" data-value="${html(plan.id)}">查看复盘</button>`:''}
        ${!demo ? `<div>${plan.asset?.stage === 'video' ? `<button class="button secondary small" data-action="pool-organic" ${attrs}>自然表现</button>` : ''}
        <button class="button secondary small" data-action="pool-open" ${attrs}>${decision.code === 'verify' ? '补齐信息' : '详情与回填'}</button></div>` : ''}</div></article>`;
    }).join('');
}
