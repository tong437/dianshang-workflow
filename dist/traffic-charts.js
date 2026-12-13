import { reviewTraffic, trafficRisk } from './traffic.js';
import { evaluateTrafficStrategy } from './traffic-strategy.js';
export const videoFunnelStages = [
  ['impressions', '曝光'], ['retained', '有效停留'], ['clicks', '商品点击'],
  ['paid', '支付'], ['settled', '已结算订单']
];

const known = value => Number.isFinite(value) && value >= 0;
const dates = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const dateLabel = value => {
  const time = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(time) ? dates.format(time) : '时间未知';
};

export function videoFunnel(actual) {
  if (!actual?.videoMetrics) return [];
  const { counts, nested } = actual.videoMetrics;
  return videoFunnelStages.map(([key, title], index) => {
    const value = known(counts[key]) ? counts[key] : null;
    const previous = counts[videoFunnelStages[index - 1]?.[0]];
    const provisional = key === 'paid' && actual.maturity !== 'mature' || key === 'settled' && !actual.settled;
    const earlierProvisional = index === 4 && actual.maturity !== 'mature';
    return { key, title, value, provisional,
      rate: nested && !provisional && !earlierProvisional && index > 0 && known(previous) && previous > 0 &&
        value !== null && value <= previous ? value / previous : null };
  });
}

export function recordTrafficObservation(plan, actual) {
  const observations = plan.observations || [];
  if (!actual.videoMetrics) return observations;
  const { from, to, attribution, source, orderBasis, maturity, spend, updatedAt } = actual;
  const row = { from, to, attribution, source, orderBasis, maturity, spend,
    paid: actual.videoMetrics.counts.paid, planId: actual.planId || '', commission: actual.commission,
    cost: actual.cost, settled: actual.settled, refunds: actual.refunds, orders: actual.orders, capturedAt: updatedAt };
  const key = ({ capturedAt, ...values }) => JSON.stringify(values);
  return observations.at(-1) && key(observations.at(-1)) === key(row) ? observations : [...observations.slice(-119), row];
}

export function videoTimeline(observations, scope) {
  if (!scope?.videoMetrics) return [];
  return (observations || []).filter(row => ['from', 'attribution', 'source', 'orderBasis']
    .every(key => row[key] === scope[key]) && row.to <= scope.to && (row.planId || '') === (scope.planId || '')
      && Number.isFinite(Date.parse(row.capturedAt)))
    .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt))
    .slice(-12).map(row => ({
      ...row, net: settledNet(row), orderValue: row.maturity === 'mature' && known(row.paid) ? row.paid : null,
      orderStatus: row.maturity !== 'mature' ? '回传未完成或未确认' : known(row.paid) ? '已确认' : '未提供支付数据'
    }));
}

function settledNet(actual) {
  if (!actual.settled || ![actual.commission, actual.cost, actual.spend].every(known)) return null;
  return reviewTraffic({ actual, forecast: {} }).net;
}

// One completed report per earlier card. Never average cumulative snapshots of the current video.
export function funnelComparison(plan, plans = []) {
  const actual = plan.actual;
  const seen = new Set([plan.id]);
  const history = [];
  for (const other of plans) {
    const row = other.actual;
    if (!row?.videoMetrics?.nested || !actual?.orderBasis || !actual.attribution || !row.to || row.to >= actual.from ||
        row.maturity !== 'mature' || seen.has(other.id) || (actual.planId && actual.planId === row.planId) ||
        !['source','orderBasis','attribution'].every(k => row[k] === actual[k])) continue;
    const key = row.planId ? 'platform:' + row.planId : other.id;
    if (seen.has(key)) continue;
    seen.add(other.id);
    seen.add(key);
    history.push(videoFunnel(row));
  }
  return videoFunnel(actual).map((stage, i) => {
    const samples = history.map(stages => stages[i].rate).filter(known).sort((a,b) => a-b);
    const n = samples.length;
    const median = n >= 3 ? (samples[Math.floor((n-1)/2)] + samples[Math.floor(n/2)]) / 2 : null;
    return { ...stage, median, n };
  });
}

const percent = n => (100*n).toFixed(1) + '%';
const title = (heading, subtitle) => `<div class="panel-head"><div><h3>${heading}</h3><p>${subtitle}</p></div></div>`;

function funnelPanel(stages) {
  const header = title('哪一步值得排查', '每根条形表示上一步进入下一步的比例');
  if (!stages.length) return header + '<p class="panel-note">请在回填中确认只统计本条视频，并填写各阶段计数。</p>';
  const weakest = stages.filter(s => known(s.rate) && known(s.median) && s.rate < s.median)
    .sort((a,b) => (a.rate-a.median)-(b.rate-b.median))[0];
  const advice = { retained:'核对视频开头和前三秒卖点', clicks:'检查商品展示和点击引导', paid:'检查到手价和商品页', settled:'核对退款原因和视频承诺' };
  const zero = stages.find(s => s.rate === 0);
  const focus = weakest || zero;
  return header + `<div class="traffic-chart-body">
    <p>${stages.map(s=>s.title+' '+(s.value ?? '—')+(s.provisional?'（未确认）':'')).join(' → ')}</p>
    ${stages.slice(1).map((stage,i) => `<div class="flow-step">
      <span>${stages[i].title} → ${stage.title}</span>
      <div class="flow-track">${known(stage.rate) ? `<i style="width:${stage.rate*100}%;background:${focus === stage?'#d56a47':'#4777ec'}"></i>` : ''}
      ${known(stage.median) ? `<b style="left:${stage.median*100}%"></b>` : ''}</div>
      <strong>${known(stage.rate)?percent(stage.rate):'—'}</strong>
      ${known(stage.median) ? `<small>历史中位数 ${percent(stage.median)} · ${stage.n} 张卡</small>` : ''}</div>`).join('')}
    ${focus ? `<p class="chart-callout warn">${focus.title}环节${weakest ? '低于历史中位数 '+((focus.median-focus.rate)*100).toFixed(1)+' 个百分点' : '暂未转化'}，建议${advice[focus.key]}。</p>` : ''}
    <p>${stages.some(s=>known(s.median))?'竖线为同商品':'暂缺足够历史样本。对比采用同商品'}、同来源、同归因及订单范围的历史中位数，每步至少需 3 张较早的有效卡。缺项、回传未完成或未确认逐级包含时不计算对应比例。</p></div>`;
}

export function waterfall(actual) {
  const net = settledNet(actual);
  if (net === null) return [];
  const after = (Math.round(actual.commission*100)-Math.round(actual.spend*100))/100;
  return [['结算佣金',0,actual.commission],['广告费',actual.commission,after],
    ['其他成本',after,net],['净收益',0,net]];
}

function incomePanel(actual, money) {
  const bars = waterfall(actual);
  const header = title('本轮赚了还是亏了', '按回填范围计算 · 结算佣金已扣退款');
  if (!bars.length) return header + `<div class="traffic-chart-body"><p>已花 ${money(actual.spend)} · 支付 ${known(actual.orders)?actual.orders:'待补'} 单 · 退款 ${known(actual.refunds)?actual.refunds:'待补'} 单</p>
    <p class="chart-callout">${actual.settled?'请补齐实际结算佣金和其他成本。':'等待佣金结算，暂不计算净收益。'}</p></div>`;
  const values = bars.flatMap(([,a,b]) => [a,b]);
  const lo = Math.min(...values), hi = Math.max(...values);
  const pos = n => (n-lo)*100/(hi-lo || 1);
  const net = bars.at(-1)[2];
  return header + `<div class="traffic-chart-body">
    <div class="income-chart"><div class="zero-line" style="bottom:${pos(0)}%"></div>
    ${bars.map(([label,a,b], i) => `<div class="income-col">
      <div class="income-bar" style="background:${b<a?'#da7159':i===3?'#13866e':'#4979ec'};bottom:${pos(Math.min(a,b))}%;height:${Math.abs(pos(b)-pos(a))}%"></div>
      ${i<3?`<i style="bottom:${pos(b)}%"></i>`:''}
      <b style="${b<a?'top:'+(100-pos(b)):'bottom:'+pos(b)}%">${b<a?'−':''}${money(Math.abs(b-a))}</b><span>${label}</span></div>`).join('')}</div>
    <p class="chart-callout ${net<0?'warn':''}">${net===0?'本轮保本':(net>0?'净赚 ':'净亏 ')+money(Math.abs(net))} · 支付 ${known(actual.orders)?actual.orders:'待补'} 单 · 退款 ${known(actual.refunds)?actual.refunds:'待补'} 单</p>
    <p>已扣实际广告费及其他成本，不重复扣退款或预计成本。归因收益不代表增量收益。</p></div>`;
}

const metrics = { spend:'累计消耗', orderValue:'确认支付', net:'结算净收益' };
function trendPanel(rows, checkpoint, cap, ui) {
  const { html,money } = ui;
  const head = title('消耗与回传趋势', '按北京时间记录快照 · 时间间隔按实际记录时间绘制');
  if (!rows.length) return head + '<p class="panel-note">暂无同口径的单视频快照。回填时确认只统计本条视频后开始记录。</p>';
  const labels = [[checkpoint,'试投检查点'],[cap,'零成交广告费上限']].filter(([n]) => known(n));
  const last = rows.at(-1);
  const message = known(cap) && last.spend >= cap ? '已达到零成交广告费上限，请复核风险额度。' :
    last.maturity !== 'mature' ? '回传尚未确认完整，暂不把空白当成零单。' :
    known(checkpoint) && last.spend >= checkpoint ? '已到检查点，请核对支付与实际结算。' : '继续记录同口径快照，观察消耗与回传。';
  return head + `<div class="traffic-chart-body" data-trend="${html(JSON.stringify({rows,checkpoint,cap}))}">
    <div class="pool-head"><div class="trend-tabs">${Object.entries(metrics).map(([key,label]) =>
      `<button type="button" data-metric="${key}" aria-pressed="${key==='spend'}">${label}</button>`).join('')}</div>
    <span class="trend-last">${message}</span></div>
    <div class="trend-canvas" role="img" aria-label="单视频快照趋势，数值见下方明细"></div>
    ${rows.length===1 ? `<p>当前仅有一条记录 · ${dateLabel(last.capturedAt)}，还无法判断趋势。</p>` : ''}
    <p data-thresholds>${labels.map(([n,label])=>label+' '+money(n)).join('　·　')}</p>
    <p>浅黄区域标记回传待确认时段。缺少的数值留空，不做插值。最近 ${rows.length} 条快照，记录时间与订单发生时间可能不同。</p>
    <details class="traffic-details"><summary>快照明细</summary><div class="traffic-table-wrap"><table class="traffic-table">
    <thead><tr>${['记录时间','统计结束','消耗','确认支付','净收益','回传'].map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r=>`<tr><th scope="row">${html(dateLabel(r.capturedAt))}</th><td>${html(r.to)}</td><td>${money(r.spend)}</td>
      <td>${r.orderValue ?? '—'}</td><td>${money(r.net)}</td><td>${r.orderStatus}</td></tr>`).join('')}</tbody></table></div></details></div>`;
}

export function renderTrafficCharts({ observations, actual, checkpoint, cap, simulation = false, plan, plans }, ui) {
  const rows = videoTimeline(observations,actual);
  const aligned = !plan || (actual && actual.attribution === plan.attribution && actual.orderBasis === plan.forecast.orderBasis);
  const stages = funnelComparison(plan || { actual }, plans);
  return `<div class="traffic-analytics" data-traffic-charts>
    ${simulation || actual?.source==='demo' ? '<div class="chart-demo">模拟复盘 · 仅供演练</div>':''}
    ${actual ? `<section class="panel traffic-results">${incomePanel(actual,ui.money)}</section>
    <section class="panel traffic-results">${funnelPanel(stages)}</section>` : ''}
    <section class="panel traffic-results trend-panel">${trendPanel(rows,aligned?checkpoint:null,cap,ui)}</section></div>`;
}

export function renderReview(items, id, ui) {
  const current = items.find(item => item.plan.id===id) || items[0];
  if (!current) return '';
  const { plan } = current;
  const { checkpoint } = evaluateTrafficStrategy(plan);
  const plans = current.demoHistory || items.filter(item => item.productId===current.productId).map(item => item.plan);
  return `<div class="review-switch"><div class="pool-head"><h2>单卡复盘</h2>
    <select aria-label="选择复盘视频" data-review-select>${ui.options(items.map(item => [item.plan.id,
      item.product+' · '+(item.plan.asset?.label || item.plan.name)+' · '+item.plan.actual.to]),plan.id)}</select></div>
    ${renderTrafficCharts({ plan,plans,actual:plan.actual,observations:plan.observations,checkpoint,cap:trafficRisk(plan)?.maxSpend },ui)}</div>`;
}

export function trendOption({ rows, checkpoint, cap }, key) {
  const points = rows.map(r => [Date.parse(r.capturedAt),r[key]]);
  const times = points.map(p => p[0]);
  const thresholds = key === 'spend' ? [[checkpoint,'检查点','#13866e'],[cap,'零成交上限','#c14d49']].filter(([n])=>known(n)) : [];
  const values = [...points.map(p=>p[1]), ...thresholds.map(t=>t[0])].filter(Number.isFinite);
  const shade = rows.flatMap((r,i) => r.maturity !== 'mature' && i+1<rows.length ?
    [[{ xAxis:times[i] },{ xAxis:times[i+1] }]] : []);
  const format = n => Number.isFinite(n) ? key==='orderValue'?n+' 单':'¥'+n.toFixed(2) : '待确认或未填';
  const color = {spend:'#376bea',orderValue:'#0c9178',net:'#7953cc'}[key];
  const span = times.at(-1)-times[0];
  const padding = span ? Math.max(1,span*.025) : 60000;
  const max = Math.max(...values,0);
  const tick = Math.max(key==='orderValue'?1:.01, 10 ** Math.floor(Math.log10(max || 1)));
  const ceiling = max ? Math.ceil(max*1.1/tick)*tick : Math.min(...values,0)<0 ? 0 : 1;
  return {
    animation:false, grid:{top:30,left:12,right:32,bottom:12,containLabel:true},
    tooltip:{trigger:'axis', confine:true, renderMode:'richText', formatter: params => {
      const row = rows[params[0]?.dataIndex];
      if (!row) return '';
      return [dateLabel(row.capturedAt),metrics[key]+'  '+format(row[key]),row.orderStatus].join('\n');
    }},
    xAxis:{type:'time',min:times[0]-padding,max:times.at(-1)+padding,splitNumber:5,
      axisLabel:{hideOverlap:true, formatter:t=>span ? dateLabel(t).replace(' ','\n') : ''}},
    yAxis:{type:'value',min:Math.min(...values,0),max:ceiling,axisLabel:{hideOverlap:true,formatter:n=>String(Number(n.toFixed(2)))},
      minInterval:key==='orderValue'?1:0.01,splitNumber:4,splitLine:{lineStyle:{color:'#edf1f7'}}},
    series:[{type:'line',data:points,connectNulls:false,symbol:'circle',symbolSize:8,color,
      lineStyle:{width:3},markArea:{silent:true,itemStyle:{color:'#fff3d5'},data:shade},
      markLine:{silent:true,symbol:'none',data:thresholds.map(([n,label,stroke],i)=>({
        yAxis:n,lineStyle:{color:stroke,type:'dashed'},label:{position:i?'insideEndTop':'insideStartTop',formatter:label+' ¥'+n,color:stroke}
      }))}}]
  };
}

// The module is loaded locally only when a chart is visible, including inside a disclosure.
export function mountTrends(root) {
  const instances = new Map();
  let disposed = false;
  const resize = new ResizeObserver(entries => {
    for (const {target} of entries) {
      if (!target.clientWidth || !target.isConnected) continue;
      if (instances.has(target)) {
        instances.get(target)?.resize();
        continue;
      }
      instances.set(target,null);
      import('./echarts.js').then(({ init }) => {
        if (disposed || !target.isConnected) return;
        const chart = init(target, null, {renderer:'svg'});
        instances.set(target,chart);
        const panel = target.closest('[data-trend]');
        const data = JSON.parse(panel.dataset.trend);
        const buttons = panel.querySelectorAll('[data-metric]');
        const show = key => {
          for (const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.metric===key));
          panel.querySelector('[data-thresholds]').hidden = key!=='spend';
          const option = trendOption(data,key);
          if (!data.rows.some(row=>Number.isFinite(row[key]))) {
            chart.clear();
            chart.setOption({title:{text:'尚无可确认的'+metrics[key]+'记录',left:'center',top:'middle',textStyle:{fontSize:14,color:'#64748b'}}});
          } else chart.setOption(option,true);
        };
        for (const button of buttons) button.onclick = () => show(button.dataset.metric);
        show('spend');
      }).catch(() => { target.textContent = '图表暂时无法加载，可展开快照明细。'; });
    }
  });
  root.querySelectorAll('.trend-canvas').forEach(node => resize.observe(node));
  return () => {
    disposed = true;
    resize.disconnect();
    for (const chart of instances.values()) chart?.dispose();
  };
}
