import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrafficActual } from '../dist/traffic.js';
import { recordTrafficObservation, videoTimeline, videoFunnel } from '../dist/traffic-charts.js';

const plan = { asset: { stage: 'video', label: '唯一成片' } };
const base = { source: 'manual', from: '2026-12-02', to: '2026-12-03', attribution: '付费窗口',
  orderBasis: 'paid', spend: 24, orders: 0, videoScope: 'yes', videoNested: 'yes',
  'video-impressions': 100, 'video-retained': 50, 'video-clicks': 25, 'video-paid': 0 };

test('same spend stays distinct when payment is pending versus a confirmed zero', () => {
  const pending = buildTrafficActual({ ...base, maturity: 'pending' }, plan, '2026-12-03T12:00:00Z');
  const mature = buildTrafficActual({ ...base, maturity: 'mature' }, plan, '2026-12-04T12:00:00Z');
  const unrelated = buildTrafficActual({ ...base, attribution: '另一个窗口', spend: 120 }, plan);
  const observations = [pending, mature, mature, unrelated].reduce((rows, actual) =>
    recordTrafficObservation({ observations: rows }, actual), []);
  assert.equal(observations.length, 3);
  assert.deepEqual(videoTimeline(observations, mature).map(row => [row.spend, row.orderValue]), [[24, null], [24, 0]]);
  assert.deepEqual(videoTimeline(observations, { ...mature, videoMetrics: null }), []);
});

test('funnel only divides confirmed adjacent stages in a declared nested cohort', () => {
  const mature = buildTrafficActual({ ...base, maturity: 'mature' }, plan);
  assert.deepEqual(videoFunnel(mature).map(stage => [stage.value, stage.rate]),
    [[100, null], [50, 0.5], [25, 0.5], [0, 0], [null, null]]);
  const missing = buildTrafficActual({ ...base, maturity: 'mature', 'video-retained': '' }, plan);
  assert.equal(videoFunnel(missing)[2].rate, null);
  const nonNested = buildTrafficActual({ ...base, maturity: 'mature', videoNested: '', 'video-clicks': 200 }, plan);
  assert.equal(videoFunnel(nonNested)[2].rate, null);
  assert.throws(() => buildTrafficActual({ ...base, 'video-clicks': 51 }, plan), /不能向后增加/);
  assert.throws(() => buildTrafficActual({ ...base, videoScope: '' }, plan), /不是商品或计划汇总/);
  assert.throws(() => buildTrafficActual(base, { asset: { stage: 'pending' } }), /关联.*成片/);
});

test('settlement waterfall crosses zero and never double counts refunds or placeholder costs', async () => {
  const {waterfall} = await import('../dist/traffic-charts.js');
  const actual = { settled:true,commission:10,cost:10,spend:24,refunds:7 };
  assert.deepEqual(waterfall(actual).map(([,a,b])=>[a,b]), [[0,10],[10,-14],[-14,-24],[0,-24]]);
  assert.equal(waterfall({...actual,commission:60}).at(-1)[2],26);
  assert.deepEqual(waterfall({...actual,cost:null}),[]);
  assert.deepEqual(waterfall({...actual,settled:false}),[]);
  assert.equal(waterfall({...actual,commission:.3,cost:.1,spend:.2}).at(-1)[2],0);
});

test('funnel reference requires three distinct earlier comparable reports per step', async () => {
  const {funnelComparison} = await import('../dist/traffic-charts.js');
  const {demoCandidates} = await import('../dist/traffic-pool.js');
  const {plan:current,demoHistory} = demoCandidates()[1];
  const result = plans=>funnelComparison(current,plans).at(-1);
  assert.equal(result(demoHistory).median,.7);
  assert.equal(result(demoHistory).rate,.125);
  const two = demoHistory.slice(0,2);
  assert.equal(result([...two,...two]).median,null);
  for (const patch of [{orderBasis:'mixed'},{source:'manual'},{maturity:'pending'},{settled:false},
    {to:current.actual.from},{attribution:'另一个窗口'}]) {
    assert.equal(result([...two,{id:'new',actual:{...demoHistory[2].actual,...patch}}]).median,null);
  }
});

test('only matching snapshots are plotted in time order, with late settlement separate from payment', async () => {
  const {trendOption} = await import('../dist/traffic-charts.js');
  const {demoCandidates} = await import('../dist/traffic-pool.js');
  const {plan:card} = demoCandidates()[1];
  const rows=videoTimeline([...card.observations].reverse().concat({...card.observations[0],planId:'other'}),card.actual);
  assert.deepEqual(rows.map(r=>r.net),[null,null,null,null,-24]);
  assert.deepEqual(rows.map(r=>r.orderValue),[0,null,null,8,8]);
  const opts = key=>trendOption({rows,checkpoint:24,cap:90},key);
  const spend=opts('spend');
  assert.equal(spend.xAxis.type,'time');
  assert.equal(spend.series[0].markLine.data.length,2);
  assert.equal(opts('net').series[0].markLine.data.length,0);
  assert.ok(spend.series[0].markArea.data.length);
  assert.doesNotMatch(spend.xAxis.axisLabel.formatter(spend.series[0].data[0][0]),/未知/);
  assert.equal(spend.series[0].data[1][0]-spend.series[0].data[0][0],7*3600*1000);
  assert.equal(opts('net').series[0].data.at(-1)[1],-24);
});
