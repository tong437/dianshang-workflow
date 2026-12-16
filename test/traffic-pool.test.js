import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocateTraffic, dailyLimits, demoCandidates, organicSignal, quickPlan, readOrganic } from '../dist/traffic-pool.js';
import { buildTrafficPlan, linkTrafficAsset } from '../dist/traffic.js';
import { evaluateTrafficStrategy, trafficSimulation } from '../dist/traffic-strategy.js';

const limits = dailyLimits({ budget: 80, loss: 65 });
const input = { assetLabel: 'A', commission: '10', refund: '20', minSpend: '10', unitCost: 0, cost: 10, confirm: 'yes' };
const make = label => ({ productId: 'x', plan: quickPlan({ ...input, assetLabel: label }, limits) });

test('settled loss blocks even strong tier evidence and incomplete costs cannot unlock a retest', () => {
  const { plan, cases } = trafficSimulation();
  const decide = patch => evaluateTrafficStrategy(plan, { report: { ...cases[6].report, ...patch } });
  const loss = decide({ refunds: 7, commission: 10 });
  assert.match(loss.reason, /亏损 24 元/);
  assert.equal(loss.spend, 0);
  for (const patch of [{ commission: 34 }, { cost: null }, { refunds: 4 }, { refunds: 7, settled: false },
    { lift: { orders: -1 } }]) assert.equal(decide(patch).spend, 0);
});

test('simulated pool is isolated and reserves fixed costs, without spending leftover funds', () => {
  const demo = demoCandidates();
  assert.equal(allocateTraffic(demo, limits).total, 0);
  const result = allocateTraffic(demo, limits, true);
  assert.deepEqual(result.rows.filter(r => r.spend).map(r => r.plan.asset.label), ['抽屉前后对比', '倒置防漏']);
  assert.deepEqual([result.total, result.left, result.riskLeft], [48, 32, 7]);
  assert.equal(allocateTraffic(demo, { ...limits, day: '2020-01-01' }, true).total, 0);
});

test('shared caps never split checkpoints, duplicate cards and repeated asset labels count once', () => {
  const a = make('A'), b = make('B');
  const both = [a, b, a, make('B')];
  assert.equal(allocateTraffic(both, { ...limits, loss: 68 }).total, 48);
  assert.equal(allocateTraffic(both, { ...limits, budget: 23.99 }).total, 0);
  assert.equal(allocateTraffic(both, { ...limits, loss: 33.99 }).total, 0);
  assert.equal(allocateTraffic(both, { ...limits, loss: 34 }).total, 24);
  assert.equal(allocateTraffic([a, a], { ...limits, loss: 100 }).total, 24);
  a.plan.constraints.unit = b.plan.constraints.unit = 'product';
  assert.equal(allocateTraffic([a,b], { ...limits, loss: 100 }).total, 24);
  assert.throws(() => dailyLimits({ budget: '', loss: 0 }));
});

test('organic data distinguishes missing, small, mature and invalid samples and follows versions', () => {
  const data = { plays: 1000, clicks: 50, orders: 5, refunds: 1, commission: 40, mature: 'yes' };
  const signal = patch => organicSignal(readOrganic({ ...data, ...patch }));
  assert.deepEqual([signal().perK, signal().ctr, signal().cvr, signal().refund], [40, .05, .1, .2]);
  assert.equal(signal({ plays: 80 }).rank, 0);
  assert.equal(signal({ mature: '' }).rank, 0);
  assert.equal(signal({ commission: '' }).perK, null);
  assert.equal(signal({ refunds: 4 }).rank, -1);
  assert.throws(() => signal({ refunds: 6 }));
  assert.throws(() => signal({ retention: 101 }));
  const a = make('A'), b = make('B');
  b.plan.organic = readOrganic(data);
  assert.equal(allocateTraffic([a,b], limits).rows[0].plan.id, b.plan.id);
  const update = label => buildTrafficPlan({ name: label, assetStage: 'video', assetLabel: label }, { existing: b.plan });
  assert.deepEqual(update('B').organic, b.plan.organic);
  assert.equal(update('C').organic, undefined);
  assert.equal(linkTrafficAsset(b.plan, { assetId: 'x', versionId: 'y', label: 'test', stage: 'video' }).organic, undefined);
});

test('a platform plan appearing on two cards receives only one retest', () => {
  const { cases } = trafficSimulation();
  const cards = [make('A'), make('B')];
  for (const { plan } of cards) {
    plan.actual = { ...cases[5].report, planId: 'same', planKey: plan.id, attribution: plan.attribution };
  }
  assert.equal(allocateTraffic(cards, limits, true).total, 24);
});
