import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createBuyinCatalog } from '../server/buyin-catalog.js';

test('catalog keeps same-numbered products separate by platform and retains older Buyin history', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'catalog-platforms-'));
  const catalog = createBuyinCatalog(directory);
  const productId = '123456';
  const capture = (id, day, observations) => catalog.capture({
    id, scope: '测试商品', finishedAt: `2026-12-${day}T00:00:00.000Z`, searches: [], observations
  });

  try {
    capture('old', '01', [{ productId, title: '旧百应商品', price: 10 }]);
    // Simulate the payload that was stored before the platform field was introduced.
    const db = new DatabaseSync(join(directory, 'workbench.sqlite'));
    try {
      db.exec("UPDATE observation SET payload = json_remove(payload, '$.platform')");
    } finally {
      db.close();
    }
    capture('new', '02', [
      { productId, platform: '视频号', title: '微信小店商品', price: 20 },
      { productId, platform: '小红书', title: '小红书商品', price: 30 }
    ]);
    capture('repeat', '03', [{ productId, platform: '视频号', title: '微信小店商品', price: 21 }]);

    assert.equal(catalog.view().items.length, 3);
    for (const [platform, key] of [
      ['抖音', 'douyin'], ['小红书', 'xiaohongshu'], ['视频号', 'wechat-channels']
    ]) {
      assert.deepEqual(catalog.view({ platform }).items.map(item => item.product), [key + ':' + productId]);
    }
    assert.deepEqual(catalog.view({ product: 'wechat-channels:' + productId }).history.map(item => item.card.price), [21, 20]);
    assert.equal(catalog.view({ product: 'douyin:' + productId }).history[0].card.price, 10);
  } finally {
    catalog.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('Wechat keyword and category refresh preserve the selected item and manual decisions', async () => {
  const { captureWechat } = await import('../server/wechat-catalog.js');
  const { syncWechatProducts, wechatEligibility } = await import('../dist/model.js');
  const directory = await mkdtemp(join(tmpdir(), 'wechat-catalog-'));
  const catalog = createBuyinCatalog(directory);
  const card = { title: '透明收纳盒', productId: '10000942143855', price: 4.2, adCommission: 1, shopScore: 4.63 };
  try {
    const first = captureWechat(catalog, { query: { keyword: '收纳盒' }, runId: crypto.randomUUID(),
      cards: [card, card, { title: '无 ID' }] });
    assert.equal(first.missing, 1);
    assert.equal(first.observations.length, 1);
    assert.equal(first.observations[0].estimatedCommission, null);
    assert.equal(first.observations[0].adCommission, 1);
    assert.equal(wechatEligibility(first.observations[0], { minShopScore: 4.6 }), '通过');
    assert.equal(wechatEligibility(first.observations[0], { minMonthly: 100 }), '待补');
    const { products } = syncWechatProducts([], first.observations, true);
    const id = products[0].id;
    Object.assign(products[0], { reason: '手动备注', verification: '可推广', shelved: true });
    const second = captureWechat(catalog, { query: { category: '日用百货' }, runId: crypto.randomUUID(),
      cards: [{ ...card, price: 5.8 }] });
    const latest = catalog.view({ platform: '视频号', search: '收纳', category: '日用百货' });
    assert.equal(latest.items.length, 1);
    assert.equal(catalog.view().items.length, 1);
    assert.equal(catalog.view({ product: latest.items[0].product }).history.length, 2);
    const result = syncWechatProducts(products, second.observations, true);
    assert.equal(result.added, 0);
    assert.equal(products[0].id, id);
    assert.equal(products[0].price, 5.8);
    assert.equal(products[0].reason, '手动备注');
    assert.equal(products[0].verification, '可推广');
    assert.equal(products[0].shelved, true);
  } finally {
    catalog.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('top three only, manual selection after rank 12 and removal survive repeated runs on both platforms', async () => {
  const { captureWechat } = await import('../server/wechat-catalog.js');
  const { planBuyinSearch, rankBuyinProducts } = await import('../server/buyin-ranking.js');
  const { mergeBuyinResult, addSelected, findPoolProduct } = await import('../dist/model.js');
  const cards = Array.from({ length: 15 }, (_, i) => ({
    title: '收纳盒' + i, productId: String(i + 10), shopScore: 90, price: 20, monthly: '500',
    pageCommission: 5 + i, canAdd: true
  }));
  const douyin = rankBuyinProducts(cards, planBuyinSearch({ direction: '收纳盒' }));
  const wechat = captureWechat({ capture() {} }, { query: { keyword: '收纳盒' }, runId: crypto.randomUUID(),
    cards: [...cards.map(card => ({ ...card, shopScore: 4.5 })),
      { ...cards[0], productId: '101', shopScore: 4.24 },
      { ...cards[0], productId: '102', shopScore: 5, showcaseStatus: '不可加橱窗' },
      { ...cards[0], productId: '103', shopScore: 5, title: '试穿连衣裙' },
      { ...cards[0], productId: '104', shopScore: 5, pageCommission: null, adCommission: 20 }]
  });
  assert.deepEqual(wechat.summary, { unique: 19, passed: 15, rejected: 2, productionExcluded: 1, incomplete: 1 });
  assert.deepEqual(wechat.candidates.map(c => c.score), douyin.candidates.map(c => c.score));
  const run = products => addSelected(mergeBuyinResult(products, douyin).products, wechat.candidates, true).products;
  const products = run([]);
  assert.equal(products.length, 6);
  for (const batch of [wechat, douyin]) {
    const first = findPoolProduct(products, batch.candidates[0]);
    first.outOfPool = true;
    first.reason = '保留备注';
    const next = run(products);
    assert.equal(next.length, 6);
    assert.equal(findPoolProduct(next, batch.candidates[0]).outOfPool, true);
    const manual = addSelected(next, [batch.candidates[0], batch.candidates[14]]);
    assert.equal(manual.added, 2);
    assert.equal(manual.products.length, 7);
    assert.equal(first.outOfPool, false);
    assert.equal(first.reason, '保留备注');
  }
});

test('catalog scores old observations and orders before pagination for all sources and individual captures', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'catalog-scores-'));
  const catalog = createBuyinCatalog(directory);
  const query = JSON.stringify({ kind: 'wechat', category: '全部' });
  const db = new DatabaseSync(join(directory, 'workbench.sqlite'));
  db.exec('CREATE TABLE observation(run TEXT, product TEXT, payload TEXT, PRIMARY KEY(run, product))');
  db.prepare('INSERT INTO observation VALUES(?,?,?)').run('old', 'douyin:1', JSON.stringify({
    title: '旧商品', monthly: '100', pageCommission: 5, shopScore: 90
  }));
  db.close();
  try {
    catalog.capture({ id: 'old', finishedAt: '2026-01-01', scope: '旧商品', searches: [], observations: [] });
    assert.ok(catalog.view().items[0].score > 0);
    const cards = Array.from({ length: 65 }, (_, i) => ({
      platform: '视频号', title: '纸巾', productId: String(i + 1), shopScore: 4.5, monthly: '1000',
      pageCommission: i === 64 ? 20 : 5
    }));
    catalog.capture({ id: 'new', finishedAt: '2026-02-01', scope: '全部', sourceQuery: JSON.parse(query),
      searches: [], observations: [...cards, { title: '缺数据', productId: '999' }] });
    for (const filter of [{}, { query }]) {
      const first = catalog.view(filter);
      assert.equal(first.items[0].card.productId, '65');
      assert.equal(first.items.length, 60);
      assert.equal(catalog.view({ ...filter, offset: 60 }).items.at(-1).score, null);
    }
  } finally {
    catalog.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('picker saves independent source settings, protects duplicate names and refreshes keywords without changing recommendations', async () => {
  const { createBuyinService } = await import('../server/buyin.js');
  const directory = await mkdtemp(join(tmpdir(), 'picker-controls-'));
  const service = createBuyinService({ directory });
  try {
    const query = { kind: 'keyword', direction: '收纳盒' };
    service.saveStrategy({ name: '搜索', query });
    const wx = { name: '微信', query: { kind: 'wechat', category: '全部' }, conditions: { minShopScore: 4.25 } };
    service.saveStrategy(wx);
    assert.throws(() => service.saveStrategy({ ...wx, name: '搜索' }), /同名/);
    assert.throws(() => service.saveStrategy({ operation: 'rename', previous: '搜索', name: '微信' }), /名称/);
    service.saveStrategy({ operation: 'rename', previous: '搜索', name: '家居' });
    service.saveStrategy({ operation: 'delete', previous: '微信' });
    assert.deepEqual((await service.catalog()).strategies.map(row => [row.name, row.input.query]), [['家居', query]]);
    const before = await service.status();
    const preview = await service.importSnapshot({ direction: '收纳盒', preview: true, browserBatches: [
      { keyword: '收纳盒', cards: [{ title: '收纳盒', productId: '109', monthly: '200', shopScore: 90, price: 9, pageCommission: 8 }] }
    ] });
    assert.equal(preview.sourceResult.total, 1);
    assert.equal((await service.status()).lastResult, before.lastResult);
    assert.equal((await service.catalog()).items.length, 1);
  } finally {
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
});
