import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { readSource } from '../browser-extension/read-source.js';
import { createBuyinService } from '../server/buyin.js';

const query = { kind: 'category', category: '个护家清', keyword: '厨房油污清洁剂' };
const product = { productId: '123', title: '厨房油污清洁剂三瓶装', shop: '家清店', monthly: '337',
  price: 39.9, pageCommission: 30, shopScore: 93 };

test('category search isolates snapshots by keyword and rejects unconfirmed extension results', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'buyin-category-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const service = createBuyinService({ directory });
  t.after(() => service.close());
  const plan = keyword => service.sourcePlan({ query: { ...query, keyword } });
  assert.equal(plan('  ').query.keyword, undefined);
  assert.throws(() => plan('a'.repeat(61)), /关键词/);
  assert.match(plan(query.keyword).label, /个护家清.*厨房油污清洁剂/);
  const wrong = { ...query, keyword: '露营灯', category: '运动户外' };
  const stale = { cards: [{ ...product, title: '苹果手机壳防摔保护套' }], appliedKeyword: wrong.keyword };
  await assert.rejects(service.importDiscovery({ query: wrong, batch: stale }), /停止入库/);
  assert.equal(service.sourcePlan({ query: wrong }).fresh, false);
  const batch = { cards: [product], hasMore: true };
  await assert.rejects(service.importDiscovery({ query, batch }), /未确认/);
  assert.equal(plan(query.keyword).fresh, false);
  await service.importDiscovery({ query, batch: { ...batch, appliedKeyword: query.keyword }, preview: true });
  assert.equal(plan(query.keyword).fresh, true);
  assert.equal(plan('').fresh, false);
  assert.equal(plan('洗衣液').fresh, false);
  const result = await service.importDiscovery({ query, reuse: true });
  assert.equal(result.lastResult.candidates[0].productId, product.productId);
});

const executablePath = ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  chromium.executablePath()].find(path => existsSync(path));
test('Buyin page fixture combines search and menu, ignores stale batches and rejects lost filters',
  { skip: !executablePath }, async t => {
    const browser = await chromium.launch({ executablePath });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`
      <div><input><button id="submit">搜索</button></div>
      商品类目<button id="category">个护家清</button>
      <div id="menu" hidden><span>不限</span><span>家庭清洁</span></div>
      <div id="tags"></div><div id="products"></div>
    `);
    await page.evaluate(product => {
      const observer = window.__affiliateBuyinImageObserver = { sequence: 0, batches: [] };
      const add = () => observer.batches.push({ sequence: ++observer.sequence, cards: [product] });
      const tags = document.querySelector('#tags');
      const menu = document.querySelector('#menu');
      document.querySelector('#submit').onclick = () => {
        tags.textContent = '';
        const tag = document.createElement('span');
        tag.textContent = '搜索： ' + document.querySelector('input').value;
        tags.append(tag);
        document.querySelector('#products').textContent = '手机壳';
        const sequence = ++observer.sequence;
        setTimeout(() => {
          document.querySelector('#products').textContent = product.title;
          observer.batches.push({ sequence, cards: [product] });
        }, 350);
      };
      document.querySelector('#category').onclick = () => { menu.hidden = false; };
      menu.onclick = event => {
        if (document.querySelector('#products').textContent !== product.title) return;
        menu.hidden = true;
        if (window.dropSearch) tags.textContent = '';
        const tag = document.createElement('span');
        tag.textContent = '商品类目: ' + (event.target.textContent === '不限' ? '个护家清' : event.target.textContent);
        tags.append(tag);
        document.querySelector('#products').textContent = product.title;
        add();
      };
    }, product);
    const result = await page.evaluate(readSource, query);
    assert.equal(result.appliedKeyword, query.keyword, result.error);
    assert.equal(result.sequence, 2);
    const nested = await page.evaluate(readSource, { ...query, subcategory: '家庭清洁' });
    assert.equal(nested.sequence, 4);
    await page.evaluate(() => {
      window.dropSearch = true;
      const now = Date.now;
      let offset = 0;
      Date.now = () => now() + (offset += 500);
    });
    assert.match((await page.evaluate(readSource, query)).error, /未同时显示/);
    assert.match((await page.evaluate(readSource, { ...query, keyword: '', subcategory: query.keyword })).error, /类目内关键词/);
  });
