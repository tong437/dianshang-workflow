import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBuyinService } from '../server/buyin.js';
import { createWorkbenchServer } from '../server/index.js';
import { findLocalReferences, sameWork } from '../dist/model.js';

const query = { platform: '抖音', keyword: '短视频', sort: 'general', period: 'week' };
const xhsUrl = 'https://www.xiaohongshu.com/explore/65fc67891111111111111111?xsec_token=a%2Bb%2f%3D&xsec_source=pc_search';

test('retired discovery routes are unavailable while Buyin remains accessible', async t => {
  const server = createWorkbenchServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(base + '/api/buyin/status')).status, 200);
  for (const path of ['/pilot.js', '/pilot-page.js']) {
    const script = await fetch(base + path);
    assert.equal(script.status, 200);
    assert.match(script.headers.get('content-type'), /javascript/);
  }
  assert.equal((await fetch(base + '/api/discovery/status')).status, 404);
  for (const endpoint of ['search', 'lookup', 'products']) {
    assert.equal((await fetch(base + '/api/discovery/' + endpoint, { method: 'POST' })).status, 404);
  }
  assert.equal((await fetch(base + '/.env')).status, 404);
});

test('local search finds matches across tasks without duplicating platform works', () => {
  const a = { platform: '抖音', title: '桌面收纳演示', notes: '舍友都用的寝室布置', url: 'https://www.douyin.com/video/123?foo=a', taskId: 'one' };
  const b = { ...a, url: 'https://www.douyin.com/video/123', taskId: 'two', workId: '123' };
  const c = { ...a, platform: '小红书', url: xhsUrl, workId: '65fc67891111111111111111' };
  const localQuery = { ...query, keyword: '收纳 寝室', period: 'all' };
  assert.equal(sameWork(a, b), true);
  assert.equal(sameWork(a, c), false);
  assert.deepEqual(findLocalReferences([a, b, c], localQuery), [a]);
  assert.deepEqual(findLocalReferences([a, b, c], { ...localQuery, period: 'day' }), []);
});

test('buyin history retains repeated searches and failed attempts across service restarts', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'buyin-history-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const service = createBuyinService({ directory });
  const direction = '收纳盒';
  const first = crypto.randomUUID();
  await service.recordAttempt({ id: first, direction, state: 'started' });
  await service.importSnapshot({ runId: first, direction, browserBatches: [{
    keyword: direction, cards: [{
      title: '抽屉收纳盒', price: 12, monthly: '300', pageCommission: 8, shopScore: 90,
      imageUrl: 'https://p3-aio.ecombdimg.com/example.png'
    }]
  }] });
  await service.recordAttempt({ id: first, direction, state: 'failed', error: '连接中断' });
  const second = crypto.randomUUID();
  await service.recordAttempt({ id: second, direction, state: 'started' });
  await service.recordAttempt({ id: second, direction, state: 'failed', error: '连接中断' });
  const restored = await createBuyinService({ directory }).status();
  assert.deepEqual(restored.history.map(item => [item.id, item.direction, item.state, item.images]), [
    [first, direction, 'done', 1],
    [second, direction, 'failed', undefined]
  ]);
  assert.equal(restored.lastResult.id, first);
  assert.ok(restored.history.every(item => item.startedAt && item.finishedAt));
});

test('source refresh stores official snapshots and keeps workspace and rank history across restarts', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'buyin-catalog-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const service = createBuyinService({ directory });
  const rank = { kind: 'rank', category: '个护家清', board: '爆款榜', period: '近7日', genre: '短视频' };
  const product = {
    productId: '123', title: '抽绳垃圾袋', shop: '家清店', monthly: '3000', price: 9.9,
    pageCommission: 8, shopScore: 92, rank: 1, imageUrl: 'https://p3-aio.ecombdimg.com/example.png'
  };
  const first = await service.importDiscovery({ query: rank, batch: { cards: [product], hasMore: true, total: 100 } });
  assert.equal(first.lastResult.observations[0].rank, 1);
  assert.equal(first.lastResult.candidates[0].productId, product.productId);
  const preview = await service.importDiscovery({ query: rank, preview: true,
    batch: { cards: [{ ...product, rank: 3, pageCommission: 12 }], hasMore: true, total: 100 } });
  assert.equal(preview.sourceResult.total, 1);
  await assert.rejects(service.importDiscovery({ query: rank, preview: true, batch: { error: '页面无响应' } }), /页面无响应/);
  assert.equal((await service.status()).lastResult.id, first.lastResult.id);
  const source = service.sourcePlan({ query: rank });
  assert.equal(source.fresh, true);
  const exact = await service.catalog({ query: JSON.stringify(source.query) });
  assert.equal(exact.items[0].card.rank, 3);
  assert.equal(exact.capture.coverage, '已读取部分结果');
  await service.importDiscovery({ query: { kind: 'category', category: '个护家清' },
    preview: true, batch: { cards: [{ ...product, rank: null }], hasMore: false } });
  assert.equal((await service.catalog()).items.length, 1);
  const history = await service.catalog({ product: 'douyin:123' });
  assert.deepEqual(history.history.map(item => item.card.pageCommission).sort((a, b) => a - b), [8, 8, 12]);

  service.saveStrategy({ name: '爆款跟进', query: rank, conditions: { minCommission: 10 } });
  const state = { products: [{ id: 'item', notes: '保留备注' }],
    tasks: [{ id: 'task', productId: 'item' }], references: [{ id: 'ref', taskId: 'task' }] };
  assert.deepEqual(service.saveWorkspace({ revision: 0, state }), { revision: 1 });
  assert.throws(() => service.saveWorkspace({ revision: 0, state }), /另一个页面/);
  const restarted = createBuyinService({ directory });
  assert.deepEqual(restarted.workspace(), { revision: 1, state });
  assert.equal((await restarted.catalog()).strategies[0].input.conditions.minCommission, 10);
  const cached = await restarted.importDiscovery({ query: rank, reuse: true, conditions: { minCommission: 10 } });
  assert.equal(cached.lastResult.reusedSource, true);
  assert.equal(cached.lastResult.candidates[0].pageCommission, 12);
  assert.equal((await restarted.catalog({ product: 'douyin:123' })).history.length, 3);
});

test('an empty following list is still a successful source refresh', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'buyin-empty-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const service = createBuyinService({ directory });
  const query = { kind: 'peer', category: '个护家清' };
  await service.importDiscovery({ query, batch: { cards: [], hasMore: false }, preview: true });
  const plan = service.sourcePlan({ query });
  assert.equal(plan.query.category, '全部');
  const view = await service.catalog({ query: JSON.stringify(plan.query) });
  assert.equal(view.capture.coverage, '本次页面结果');
  assert.deepEqual(view.items, []);
});
