import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrafficPlan } from '../dist/traffic.js';
import { evaluateTrafficStrategy, normalizeTrafficReport, normalizeDemoTrafficReport, trafficSimulation } from '../dist/traffic-strategy.js';

const input = { name: '测试商品', attribution: 'paid-7d', forecastOrderBasis: 'paid',
  budget: '100', cost: '10', unitCost: '0', refund: '20', commission: '10', commissionSource: 'verified',
  commissionNote: '模拟合同口径', readiness: 'ready', controlUnit: 'product', minSpend: '20', lossCap: '100' };
const plan = buildTrafficPlan(input);
const raw = { source: 'report', reportId: 'export-row-1', planKey: plan.id, from: '2026-12-01', to: '2026-12-03',
  attribution: 'paid-7d', orderBasis: 'paid', maturity: 'mature', spend: 24, orders: 0 };
const normalized = (patch = {}) => normalizeTrafficReport({ ...raw, ...patch }, plan);
const decide = (patch = {}) => evaluateTrafficStrategy(plan, { report: normalized(patch) });

test('cold start calculates a bounded checkpoint and blocks incomplete or unviable proposals', () => {
  assert.equal(evaluateTrafficStrategy(plan).spend, 24);
  for (const [patch, code] of [
    [{ lossCap: '33.99' }, 'unfunded'], [{ minSpend: '91' }, 'unfunded'], [{ commissionSource: 'manual' }, 'verify'],
    [{ controlUnit: 'asset' }, 'verify'], [{ unitCost: '8' }, 'blocked'], [{ readiness: 'blocked' }, 'blocked'],
    [{ forecastOrderBasis: '' }, 'verify']
  ]) assert.equal(evaluateTrafficStrategy(buildTrafficPlan({ ...input, ...patch })).code, code);
});

test('separates no delivery, pending conversion, immature spend, and mature paid zero', () => {
  assert.equal(decide({ spend: 0 }).code, 'undelivered');
  assert.equal(decide({ maturity: 'pending' }).code, 'observe');
  assert.equal(decide({ spend: 23.99 }).code, 'observe');
  assert.equal(decide().code, 'revise');
  assert.equal(decide({ orderBasis: 'mixed' }).code, 'verify');
  assert.equal(evaluateTrafficStrategy({ ...plan, forecast: { ...plan.forecast, orderBasis: 'mixed' } },
    { report: normalized({ orderBasis: 'mixed' }) }).code, 'observe');
});

test('retest remains exploratory and scale requires settlement, conservative independent evidence and risk headroom', () => {
  assert.equal(decide({ orders: 8, gmv: 9999 }).code, 'retest');
  const evidence = { orders: 8, settled: 'yes', commission: 56, cost: 10,
    liftMethod: 'randomized', incrementalOrders: 5, liftNote: '本档留出对照',
    tierMethod: 'randomized', tierSpend: 30, tierCost: 0, tierLower: 5, tierEvidence: '下一档独立随机对照' };
  assert.equal(decide(evidence).spend, 30);
  assert.equal(decide(evidence).code, 'scale');
  assert.equal(decide({ ...evidence, tierLower: 3 }).spend, 0);
  assert.equal(decide({ ...evidence, tierCost: 37 }).spend, 0);
  assert.equal(decide({ ...evidence, cost: 50 }).spend, 0);
  assert.equal(decide({ ...evidence, settled: 'no' }).code, 'retest');
  assert.equal(decide({ ...evidence, tierMethod: 'comparison' }).code, 'retest');
  assert.throws(() => decide({ tierSpend: 30 }), /下一档证据/);
});

test('connector requires provenance and never confuses synthetic data or unrelated cards with real results', () => {
  assert.throws(() => normalized({ reportId: '' }), /来源记录 ID/);
  assert.throws(() => normalized({ planKey: 'another' }), /不匹配/);
  assert.throws(() => normalized({ source: 'demo' }), /不匹配/);
  assert.equal(decide().mode, 'report');
  assert.equal(evaluateTrafficStrategy(plan, { report: { ...normalized(), reportId: '' } }).code, 'verify');
  assert.throws(() => normalizeDemoTrafficReport(raw, plan), /不匹配/);
});

test('simulation runs the plan, isolated report normalization, accounting and seven strategy branches', () => {
  const { plan, cases } = trafficSimulation();
  assert.match(plan.assessment.checks.hook.evidence, /00:00/);
  assert.deepEqual(cases.map(({ result }) => [result.mode, result.code, result.spend]),
    [['demo', 'test', 24], ['demo', 'undelivered', 0], ['demo', 'observe', 0], ['demo', 'revise', 0],
      ['demo', 'observe', 0], ['demo', 'retest', 24], ['demo', 'scale', 30]]);
  assert.ok(cases.slice(1).every(({ report }) => report.source === 'demo' && report.planKey === plan.id && report.reportId.startsWith('demo-')));
  assert.equal(cases[4].review.net, null);
  assert.equal(cases[5].review.net, 26);
  assert.equal(cases[6].report.nextTier.ordersLower, 5);
  assert.equal(cases[6].report.nextTier.spend, 30);
});
