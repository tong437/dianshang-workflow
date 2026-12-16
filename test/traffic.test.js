import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBuyinService } from '../server/buyin.js';
import { createWorkbenchServer } from '../server/index.js';
import { buildTrafficPlan, buildTrafficActual, forecastTraffic, reviewTraffic, trafficPlans, linkTrafficAsset,
  suggestedTrafficCommission, trafficRisk } from '../dist/traffic.js';

const input = {
  name: '对比开头 A', assetStage: 'pending', attribution: '平台商品归因',
  budget: '100', cost: '20', unitCost: '0', forecastOrderBasis: 'paid',
  commission: '10', commissionSource: 'manual', refund: '20',
  conservative: '10', base: '15', optimistic: '20'
};
const figures = {
  source: 'demo', from: '2026-12-01', to: '2026-12-03', attribution: '平台商品归因',
  spend: '90', orders: '15', refunds: '3', gmv: '600', commission: '110', cost: '15', settled: 'yes',
  orderBasis: 'paid', maturity: 'mature'
};

test('variable costs reduce the unit contribution and the risk cap excludes fixed costs', () => {
  const values = { ...input, unitCost: '2', controlUnit: 'product', minSpend: '25', lossCap: '50' };
  const plan = buildTrafficPlan(values);
  const projection = forecastTraffic(plan.forecast);
  assert.equal(projection.netPerOrder, 6);
  assert.equal(projection.breakEvenOrders, 20);
  assert.equal(projection.scenarios[1].net, -30);
  assert.deepEqual(trafficRisk(plan), { maxSpend: 30, feasible: true });
  assert.deepEqual(trafficRisk(buildTrafficPlan({ ...values, minSpend: '35' })), { maxSpend: 30, feasible: false });
  assert.deepEqual(trafficRisk(buildTrafficPlan({ ...values, lossCap: '10' })), { maxSpend: 0, feasible: false });
  assert.equal(trafficRisk(buildTrafficPlan({ ...values, lossCap: '' })), null);
  const losing = buildTrafficPlan({ ...values, unitCost: '9' });
  assert.equal(forecastTraffic(losing.forecast).breakEvenOrders, null);
  assert.equal(trafficRisk(losing).feasible, false);
  assert.equal(forecastTraffic(buildTrafficPlan({ ...values, unitCost: '' }).forecast), null);
});

test('pending and mixed evidence do not silently become comparable or incremental', () => {
  const plan = buildTrafficPlan(input);
  for (const values of [{ maturity: 'pending' }, { orderBasis: 'mixed' }, { orderBasis: '' }]) {
    const actual = buildTrafficActual({ ...figures, ...values }, plan);
    assert.equal(actual.lift, null);
    assert.equal(reviewTraffic({ ...plan, actual }).orderDelta, null);
  }
  const actual = buildTrafficActual({
    ...figures, liftMethod: 'comparison', incrementalOrders: '-1.5', liftNote: '同商品匹配时段，价格不变'
  }, plan);
  assert.equal(actual.lift.orders, -1.5);
  assert.equal(actual.orders, 15);
  assert.throws(() => buildTrafficActual({ ...figures, incrementalOrders: '3' }, plan), /对照方式/);
  assert.throws(() => buildTrafficActual({ ...figures, liftMethod: 'randomized' }, plan), /增量订单估计值/);
});

test('three scenarios share a precise break-even calculation but keep distinct CPA and results', () => {
  const plan = buildTrafficPlan(input);
  const forecast = forecastTraffic(plan.forecast);
  assert.equal(forecast.breakEvenOrders, 15);
  assert.equal(forecast.expectedPerOrder, 8);
  assert.deepEqual(forecast.scenarios.map(item => [item.orders, item.settlement, item.net]), [
    [10, 80, -40], [15, 120, 0], [20, 160, 40]
  ]);
  assert.equal(forecast.scenarios[0].breakEvenCpa, 6);
  assert.equal(forecast.scenarios[2].cpa, 5);

  const decimal = buildTrafficPlan({ ...input, budget: '0.01', cost: '0', commission: '0.01', refund: '50',
    conservative: '0', base: '1', optimistic: '2' });
  const small = forecastTraffic(decimal.forecast);
  assert.equal(small.breakEvenOrders, 1);
  assert.deepEqual(small.scenarios.map(item => item.net), [-0.01, 0, 0]);
  assert.equal(small.scenarios[0].cpa, null);
});

test('drafts optionally omit assumptions and do not silently turn unknowns into zero', () => {
  assert.equal(forecastTraffic(buildTrafficPlan({ name: '待成片' }).forecast), null);
  assert.equal(forecastTraffic(buildTrafficPlan({ ...input, cost: '' }).forecast), null);
  const plan = buildTrafficPlan({ ...input, conservative: '', base: '0', optimistic: '', refund: '100' });
  const forecast = forecastTraffic(plan.forecast);
  assert.equal(forecast.breakEvenOrders, null);
  assert.deepEqual(forecast.scenarios.map(item => item.orders), [null, 0, null]);
  assert.throws(() => buildTrafficPlan({ ...input, optimistic: '14' }), /由少到多/);
  assert.throws(() => buildTrafficPlan({ ...input, refund: '100.01' }), /预计退款率/);
  assert.throws(() => buildTrafficPlan({ ...input, budget: '12.001' }), /预算上限/);
  assert.throws(() => buildTrafficPlan({ ...input, commissionSource: '' }), /佣金来源/);
});

test('only the observed advertising rate suggests commission and the saved evidence does not change on refresh', () => {
  const product = { price: 99, commission: 40, buyinEvidence: { price: 50, pageCommission: 20, leaderCommission: 15 } };
  assert.equal(suggestedTrafficCommission(product), null);
  product.buyinEvidence.adCommission = 6;
  const suggestion = suggestedTrafficCommission(product);
  assert.equal(suggestion.amount, 3);
  const values = { ...input, commission: '3', commissionSource: 'buyin-ad' };
  const first = buildTrafficPlan(values, { suggestion });
  assert.deepEqual(first.forecast.commissionEvidence, suggestion);
  const changed = { ...suggestion, amount: 4 };
  const next = buildTrafficPlan(values, { suggestion: changed, existing: first });
  assert.deepEqual(next.forecast.commissionEvidence, suggestion);
  assert.throws(() => buildTrafficPlan({ ...values, commission: '2' }, { suggestion }), /建议不符/);
  assert.throws(() => buildTrafficPlan({ ...input, commissionSource: 'verified' }), /核验依据/);
});

test('diagnosis expects evidence, does not assess authenticity from a script, and retains linked asset IDs', () => {
  const script = { ...input, assetStage: 'script', assetLabel: '脚本 v1', 'score-hook': '2',
    'score-authenticity': '1', 'evidence-authenticity': '没有实拍' };
  assert.throws(() => buildTrafficPlan(script), /附上.*证据/);
  const reviewed = buildTrafficPlan({ ...script, 'evidence-hook': '0:02 先铺垫，没有直接出现使用效果' });
  assert.equal(reviewed.assessment.checks.hook.score, 2);
  assert.equal(reviewed.assessment.checks.authenticity, undefined);
  const link = { assetId: 'a1', versionId: 'v2', stage: 'video', label: '成片 v2', url: 'https://example.org/video' };
  const linked = linkTrafficAsset(reviewed, link);
  assert.deepEqual(linked.assessment.checks, {});
  const video = buildTrafficPlan({ ...input, assetStage: 'script', assetLabel: '旧脚本',
    'score-authenticity': '3', 'evidence-authenticity': '0:05 实际操作' }, { existing: linked });
  assert.deepEqual([video.asset.assetId, video.asset.versionId], ['a1', 'v2']);
  assert.equal(video.asset.label, '成片 v2');
  assert.equal(video.assessment.checks.authenticity.score, 3);
  assert.deepEqual(linkTrafficAsset(video, link).assessment, video.assessment);
  assert.throws(() => linkTrafficAsset({ ...video, actual: {} }, link), /尚未回填/);
  assert.throws(() => buildTrafficPlan({ ...input, assetUrl: 'javascript:alert(1)' }), /有效/);
});

test('review separates GMV from final net and only compares matched attribution', () => {
  const plan = buildTrafficPlan(input);
  plan.actual = buildTrafficActual(figures, plan);
  let review = reviewTraffic(plan);
  assert.equal(plan.actual.source, 'demo');
  assert.equal(review.net, 5);
  assert.equal(review.cpa, 6);
  assert.equal(review.refundRate, 20);
  assert.equal(review.gmvRoi, 600 / 90);
  assert.equal(review.spendDelta, -10);
  assert.equal(review.orderDelta, 0);
  assert.equal(review.netDelta, 5);
  assert.throws(() => buildTrafficPlan(input, { existing: plan }), /保留原测算/);

  plan.actual = buildTrafficActual({ ...figures, source: 'manual', attribution: '其他归因窗口', settled: 'no' }, plan);
  review = reviewTraffic(plan);
  assert.equal(review.net, null);
  assert.equal(review.orderDelta, null);
  assert.equal(review.netDelta, null);
  assert.equal(review.comparable, false);
  assert.throws(() => buildTrafficActual({ ...figures, from: '2026-02-30' }, plan), /有效/);
  assert.throws(() => buildTrafficActual({ ...figures, refunds: '16' }, plan), /不能超过/);
  assert.throws(() => buildTrafficActual({ ...figures, commission: '' }, plan), /必须填写/);
  const zero = buildTrafficActual({ ...figures, spend: '0', orders: '0', commission: '0', refunds: '', cost: '0' }, plan);
  assert.equal(reviewTraffic({ ...plan, actual: zero }).gmvRoi, null);
  assert.equal(reviewTraffic({ ...plan, actual: zero }).cpa, null);
  assert.equal(reviewTraffic({ ...plan, actual: zero }).net, 0);
});

test('legacy budget stays readable and traffic cards round-trip through the local workspace', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'traffic-test-'));
  const service = createBuyinService({ directory });
  const server = createWorkbenchServer({ buyin: service });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await service.close();
    await rm(directory, { recursive: true, force: true });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/traffic.js', '/traffic-page.js']) assert.equal((await fetch(base + path)).status, 200);
  const old = { id: 'legacy', budget: { budget: 70, orders: 20, commission: 4, refund: 10, cost: 0 } };
  const [legacy] = trafficPlans(old);
  assert.equal(legacy.forecast.commissionSource, 'legacy');
  assert.deepEqual(forecastTraffic(legacy.forecast).scenarios.map(item => item.orders), [null, 20, null]);
  const plan = buildTrafficPlan(input);
  plan.actual = buildTrafficActual(figures, plan);
  const state = { products: [], tasks: [{ id: 'task', trafficPlans: [plan, legacy] }], references: [] };
  const result = await fetch(base + '/api/workspace', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: 0, state })
  });
  assert.equal(result.status, 200);
  const read = await (await fetch(base + '/api/workspace')).json();
  assert.deepEqual(read.state, state);
});
