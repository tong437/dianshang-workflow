import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buyinCount, planBuyinSearch, rankBuyinProducts } from '../server/buyin-ranking.js';
import { applyBuyinImages, readBuyinBrowserBatches, readBuyinSnapshot } from '../server/buyin-snapshot.js';
import { mergeBuyinResult } from '../dist/model.js';
import { mergeObservedImages } from '../browser-extension/observe-images.js';

const sample = {
  title: '维达超韧手帕纸巾便携 24 包', monthly: '4.21万', shop: '维达专卖店', shopScore: 91,
  price: 8.9, pageCommission: 8, adCommission: 2, canAdd: true, url: '', productId: '10001'
};

test('matches response covers by product ID or unambiguous title and shop', () => {
  const imageUrl = 'https://p3-aio.ecombdimg.com/cover.webp';
  const cards = [
    sample,
    { productId: '', title: '无编号商品', shop: '第二家店' },
    { productId: '', title: '同名商品', shop: '' },
    { productId: '', title: '同名商品', shop: '' }
  ];
  const rows = [
    { ...sample, title: '商品名改动', imageUrl },
    { productId: '10002', title: '无编号商品', shop: '第一家店', imageUrl: 'https://p3-aio.ecombdimg.com/other.webp' },
    { productId: '10003', title: '无编号商品', shop: '第二家店', imageUrl },
    { productId: '10004', title: '同名商品', shop: '', imageUrl }
  ];
  assert.deepEqual(mergeObservedImages(cards, [[rows[0]]]), cards);
  const merged = mergeObservedImages(cards, [rows]);
  assert.deepEqual(merged.map(card => card.imageUrl), [imageUrl, imageUrl, undefined, undefined]);
  assert.equal(merged[0].imageSource, 'response');
  assert.equal(merged[1].productId, '');
});

test('supplemented covers update only matching goods in the same batch', () => {
  const keyword = '手帕纸巾';
  const imageUrl = 'https://p3-aio.ecombdimg.com/verified-cover.webp';
  const selected = { ...sample, keyword, base: [], extras: [] };
  const ambiguous = { ...sample, productId: '', keyword, title: '无独立编号的同名商品' };
  const result = {
    id: 'run', scope: keyword, searches: [{ keyword, state: 'done' }],
    observations: [selected, ambiguous, { ...ambiguous }, { ...sample, keyword: '抽纸' }],
    candidates: [selected]
  };
  const originalPool = mergeBuyinResult([], result).products;
  const { result: supplemented, added } = applyBuyinImages(result, keyword, [
    { ...selected, title: '标题有调整', imageUrl },
    { ...ambiguous, imageUrl }
  ]);
  assert.equal(added, 1);
  assert.equal(supplemented.id, result.id);
  assert.equal(supplemented.candidates[0].imageUrl, imageUrl);
  assert.equal(supplemented.observations[1].imageUrl, undefined);
  assert.equal(supplemented.observations[3].imageUrl, undefined);
  assert.equal(mergeBuyinResult(originalPool, supplemented).products[0].buyinEvidence.imageUrl, imageUrl);
  assert.equal(applyBuyinImages(supplemented, keyword, [{ ...selected, imageUrl }]).added, 0);
});

test('automatically expands a known direction and validates thresholds', () => {
  const plan = planBuyinSearch({ direction: '家居日用', audience: '宿舍 通勤' });
  assert.equal(plan.queries.length, 4);
  assert.equal(plan.minCommission, 5);
  assert.throws(() => planBuyinSearch({ direction: '纸巾', priceMin: 50, priceMax: 25 }), { status: 400 });
  assert.equal(buyinCount('4.21万'), 42100);
  assert.equal(buyinCount('7,310'), 7310);
  assert.equal(buyinCount('—'), null);
});

test('applies the basic filter before content scoring and preserves distinct commission types', () => {
  const plan = planBuyinSearch({ direction: '纸巾', audience: '便携', minMonthly: 1000 });
  const output = rankBuyinProducts([
    sample, { ...sample, productId: '10002', monthly: '' },
    { ...sample, productId: '10003', canAdd: false },
    { ...sample, productId: '10004', price: 3 },
    { ...sample, productId: '10005', title: '桌面小装饰', monthly: '2.2万', pageCommission: 6 }, sample
  ], plan);
  assert.deepEqual(output.summary, { unique: 5, rejected: 2, incomplete: 1, passed: 2, productionExcluded: 0 });
  assert.equal(output.candidates[0].productId, '10001');
  assert.equal(output.candidates[0].adCommission, 2);
  assert.equal(output.candidates[0].extras.length, 3);
  assert.equal(output.candidates[0].strategy.appeal.score, null);
  assert.match(output.candidates[0].base.join(' '), /页面月销 4.21万/);
});

test('screens a mixed batch by AI production readiness and keeps video evidence separate', () => {
  const cover = 'https://p3-aio.ecombdimg.com/cover.webp';
  const paper = { ...sample, imageUrl: cover };
  const bags = { ...sample, productId: '10002', title: '抽绳垃圾袋 防漏大号' };
  const dress = { ...sample, productId: '10003', title: '通勤连衣裙 实拍试穿', imageUrl: cover };
  const input = { snapshot: {}, audience: '宿舍 通勤', videoEvidence: [{
    title: paper.title, productId: paper.productId,
    samples: [{ id: 'first', views: 1000, interactions: 40 }, { id: 'second', views: 1000, interactions: 60 }]
  }] };
  const plan = planBuyinSearch({ ...input, productionFilter: 'ready' });
  assert.equal(plan.direction, '混合商品批次');
  const ready = rankBuyinProducts([bags, dress, paper], plan);
  assert.equal(ready.summary.productionExcluded, 2);
  assert.deepEqual(ready.candidates.map(item => item.productId), [paper.productId]);
  assert.equal(ready.candidates[0].strategy.appeal.score, 0.5);
  const all = rankBuyinProducts([dress, bags, paper], planBuyinSearch(input));
  assert.deepEqual(all.candidates.map(item => item.strategy.production.status), ['ready', 'needs_material', 'deferred']);
  assert.match(all.candidates[1].strategy.production.risk, /防漏.*真实演示/);
  assert.equal(all.candidates[1].strategy.appeal.score, null);
});

test('imports a snapshot and refreshes previously selected goods even when they fail the new filter', () => {
  const snapshot = { code: 0, data: { summary_promotions: [{
    product_id: '3648005751672287853', promotion_id: '3648167528552918806',
    base_model: {
      product_info: {
        name: '便携手帕纸',
        month_sale: { origin: 8100 },
        main_img: { uri: 'image-key', url_list: ['https://p3-aio.ecombdimg.com/example.png'] }
      },
      marketing_info: { price_desc: { price: { origin: 575 }, regular_price: { origin: 990 } } },
      shop_info: { shop_score_info: { shop_score: { score: 92 } } },
      promotion_info: { cos_info: { cos: { cos_ratio: { origin: 6, suffix: '%' }, cos_fee: { origin: 35 } } } }
    }
  }] } };
  const plan = planBuyinSearch({ direction: '纸巾', demonstrationWeight: 0, replenishmentWeight: 0 });
  const observations = readBuyinSnapshot(snapshot);
  const ranking = rankBuyinProducts(observations, plan, { allowUnknownEligibility: true });
  assert.equal(ranking.candidates[0].estimatedCommission, 0.35);
  assert.equal(ranking.candidates[0].regularPrice, 9.9);
  assert.equal(ranking.candidates[0].monthly, '8100');
  assert.deepEqual(ranking.candidates[0].extras, []);
  assert.match(ranking.candidates[0].base.join(' '), /推广资格待核验/);

  const initial = mergeBuyinResult([], { scope: '纸巾', observations, ...ranking });
  assert.equal(initial.counts.added, 1);
  const [product] = initial.products;
  product.reason = '我的选品备注';
  const next = { ...observations[0], price: 4.75, imageUrl: '', imageKey: '' };
  const nextRanking = rankBuyinProducts([next], plan, { allowUnknownEligibility: true });
  assert.equal(nextRanking.summary.rejected, 1);
  const refreshed = mergeBuyinResult(initial.products, { scope: '纸巾', observations: [next], ...nextRanking });
  assert.deepEqual(refreshed.counts, { added: 0, updated: 1, unchanged: 0 });
  assert.equal(refreshed.products[0].price, 4.75);
  assert.equal(refreshed.products[0].buyinEvidence.imageKey, 'image-key');
  assert.equal(refreshed.products[0].reason, '我的选品备注');
  assert.equal(mergeBuyinResult(refreshed.products, { scope: '纸巾', observations: [next], ...nextRanking }).counts.unchanged, 1);
  assert.throws(() => readBuyinSnapshot({ code: 11001 }), { status: 400 });
});

test('imports verified Edge search batches and preserves missing product fields', () => {
  const sourceUrl = 'https://buyin.jinritemai.com/dashboard/merch-picking-library';
  const queries = ['手帕纸巾', '便携抽纸'];
  const batches = [
    { keyword: queries[0], cards: [{ ...sample, productId: '', shopScore: null, imageUrl: 'https://example.com/invalid.png' }] },
    { keyword: queries[1], error: '百应网页显示商品列表加载失败。' }
  ];
  const { observations, searches } = readBuyinBrowserBatches(batches, queries, sourceUrl);
  assert.equal(observations[0].productId, '');
  assert.equal(observations[0].shopScore, null);
  assert.equal(observations[0].monthly, '4.21万');
  assert.equal(observations[0].imageUrl, '');
  assert.equal(observations[0].sourceUrl, sourceUrl);
  assert.equal(searches[1].state, 'failed');
  assert.throws(() => readBuyinBrowserBatches(batches, queries.toReversed(), sourceUrl), { status: 400 });
  assert.throws(() => readBuyinBrowserBatches([batches[1]], [queries[1]], sourceUrl), { status: 502 });
});
