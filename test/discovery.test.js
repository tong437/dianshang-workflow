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
