import { captureWechat } from './wechat-catalog.js';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { DiscoveryError } from './request-error.js';
import { BUYIN_LIBRARY, BUYIN_LOGIN, isBuyinDashboard, searchBuyin, securityGate } from './buyin-page.js';
import { planBuyinSearch, rankBuyinProducts } from './buyin-ranking.js';
import { applyBuyinImages, readBuyinBrowserBatches, readBuyinSnapshot } from './buyin-snapshot.js';
import { createBuyinCatalog } from './buyin-catalog.js';
import { buyinSources, sourceQuery, sourceLabel } from './buyin-sources.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const date = () => new Date().toISOString();
const validRunId = id => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);

// Reject an entire unrelated batch without requiring exact product-title matches.
function unrelatedCategoryBatch(query, cards) {
  if (!query.keyword || !cards?.length) return false;
  const normalize = text => text.normalize('NFKC').toLowerCase();
  const terms = normalize(query.keyword).match(/[\p{Script=Han}]|[a-z0-9]+/gu);
  if (!terms) return false;
  return !cards.some(card => {
    const title = normalize(card.title);
    return terms.some(term => title.includes(term));
  });
}

function summarizeResult(result) {
  return {
    id: result.id, direction: result.scope, state: 'done', finishedAt: result.finishedAt,
    searches: result.searches,
    total: result.observations.length, images: result.observations.filter(item => item.imageUrl).length,
    responseImages: result.observations.filter(item => item.imageUrl && item.imageSource === 'response').length,
    recommended: result.candidates.length, recommendedImages: result.candidates.filter(item => item.imageUrl).length
  };
}

export function createBuyinService({
  directory = join(homedir(), '.config', 'affiliate-workbench', 'buyin'),
  launch = path => chromium.launchPersistentContext(path, {
    channel: process.env.BUYIN_BROWSER_CHANNEL || 'msedge',
    headless: true, locale: 'zh-CN', viewport: { width: 1440, height: 960 }
  }),
  search = searchBuyin
} = {}) {
  const resultPath = join(directory, 'last-result.json');
  const catalog = createBuyinCatalog(directory);
  const historyPath = join(directory, 'runs.jsonl');
  let historyPromise;
  let historyWrite = Promise.resolve();
  let context;
  let page;
  let active;
  let job;
  let connection = 'idle';
  let lastResult;
  let qrGeneration = 0;

  function history() {
    historyPromise ??= readFile(historyPath, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '';
      throw error;
    }).then(content => {
      const entries = new Map();
      for (const line of content.split('\n').filter(Boolean)) {
        try {
          const item = JSON.parse(line);
          if (validRunId(item.id)) entries.set(item.id, { ...entries.get(item.id), ...item });
        } catch { /* Skip a malformed entry and retain the rest of the log. */ }
      }
      return entries;
    }).catch(error => {
      historyPromise = undefined;
      throw error;
    });
    return historyPromise;
  }

  function record(item) {
    const write = historyWrite.then(async () => {
      const entries = await history();
      const previous = entries.get(item.id);
      if ((previous?.state === 'done' && item.state !== 'done') || (previous && item.state === 'started')) return;
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await appendFile(historyPath, JSON.stringify(item) + '\n', { mode: 0o600 });
      entries.set(item.id, { ...previous, ...item });
    });
    historyWrite = write.catch(() => {});
    return write;
  }

  async function status() {
    if (lastResult === undefined) {
      let saved = null;
      try { saved = JSON.parse(await readFile(resultPath, 'utf8')); }
      catch { /* The first run has no saved result. */ }
      if (lastResult === undefined) lastResult = saved;
    }
    const entries = new Map(await history());
    if (lastResult) entries.set(lastResult.id, { ...entries.get(lastResult.id), ...summarizeResult(lastResult) });
    return { connection, job, lastResult, qrGeneration, history: [...entries.values()] };
  }

  async function openBrowser() {
    if (context && page && !page.isClosed()) return;
    if (context) await context.close().catch(() => {});
    await mkdir(directory, { recursive: true, mode: 0o700 });
    try {
      context = await launch(join(directory, 'profile'));
    } catch {
      throw new DiscoveryError(503, '无法启动无头百应浏览器，请检查本机 Microsoft Edge 是否可用。');
    }
    context.on('close', () => {
      context = undefined;
      page = undefined;
      connection = 'idle';
    });
    page = context.pages()[0] || await context.newPage();
    page.setDefaultTimeout(10000);
  }

  async function requireDashboard() {
    connection = 'opening';
    await openBrowser();
    await page.goto(BUYIN_LIBRARY, { waitUntil: 'domcontentloaded', timeout: 28000 });
    await page.waitForFunction(() => !location.pathname.startsWith('/dashboard') ||
      /选品广场|扫码登录/.test(document.body?.innerText || ''), undefined, { timeout: 14000 }).catch(() => {});
    const inLibrary = isBuyinDashboard(page.url()) && await page.getByText('选品广场', { exact: true }).first().isVisible().catch(() => false);
    if (!inLibrary) {
      await securityGate(page);
      await page.goto(BUYIN_LOGIN, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForFunction(() => location.pathname.startsWith('/dashboard') ||
        /扫码登录/.test(document.body?.innerText || ''), undefined, { timeout: 14000 }).catch(() => {});
      if (!isBuyinDashboard(page.url())) {
        await page.getByText('扫码登录', { exact: true }).first().waitFor({ timeout: 12000 });
        await page.locator('iframe').filter({ visible: true }).first().waitFor({ timeout: 12000 });
        connection = 'login';
        qrGeneration++;
        job.state = 'awaiting_login';
        const expires = Date.now() + 165000;
        while (!isBuyinDashboard(page.url()) && Date.now() < expires) await delay(1100);
        if (!isBuyinDashboard(page.url())) {
          throw new DiscoveryError(408, '百应扫码已超时。重新开始任务可生成新二维码。');
        }
        job.state = 'running';
      }
      if (!page.url().startsWith(BUYIN_LIBRARY)) {
        await page.goto(BUYIN_LIBRARY, { waitUntil: 'domcontentloaded', timeout: 28000 });
      }
    }
    await securityGate(page);
    if (!isBuyinDashboard(page.url())) throw new DiscoveryError(403, '百应登录后未能进入网页选品库。');
    const marker = page.getByText('选品广场', { exact: true }).first();
    await marker.waitFor({ state: 'visible', timeout: 14000 }).catch(async () => {
      await securityGate(page);
      throw new DiscoveryError(502, '百应页面没有加载出选品广场。');
    });
    connection = 'connected';
  }

  async function saveResult(result) {
    // Preserve the pre-log result before it is replaced by a new run.
    const previous = (await status()).lastResult;
    if (previous && !(await history()).has(previous.id)) await record(summarizeResult(previous));
    if (previous && !previous.reusedSource && previous.id !== result.id) catalog.capture(previous);
    if (!result.reusedSource) catalog.capture(result);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temp = resultPath + '.tmp';
    await writeFile(temp, JSON.stringify(result), { mode: 0o600 });
    await rename(temp, resultPath);
    lastResult = result;
    await record(summarizeResult(result));
  }

  async function run(plan) {
    try {
      await record({ id: job.id, direction: plan.direction, state: 'started', startedAt: job.createdAt });
      await requireDashboard();
      const cards = [];
      const searches = [];
      for (const keyword of plan.queries) {
        job.currentKeyword = keyword;
        try {
          const { cards: batch, hasMore } = await search(page, keyword);
          const retrievedAt = date();
          cards.push(...batch.map(card => ({ ...card, keyword, retrievedAt, sourceUrl: BUYIN_LIBRARY })));
          searches.push({ keyword, count: batch.length, hasMore, state: 'done' });
        } catch (error) {
          if (error.status !== 502) throw error;
          searches.push({ keyword, count: 0, state: 'failed', error: error.message });
        }
        job.completed++;
      }
      if (searches.every(item => item.state === 'failed')) {
        throw new DiscoveryError(502, '本轮未能从百应读取商品列表。' + (searches[0]?.error || ''));
      }

      const result = {
        id: job.id, finishedAt: date(), scope: plan.direction, searches, observations: cards, strategyPlan: plan,
        ...rankBuyinProducts(cards, plan, { allowUnknownEligibility: true })
      };
      await saveResult(result);
      job.state = 'done';
    } catch (error) {
      job.state = 'failed';
      job.error = error.status ? error.message : '百应后台任务暂时无法完成，请重试。';
      await record({ id: job.id, direction: plan.direction, state: 'failed', startedAt: job.createdAt, finishedAt: date(), error: job.error }).catch(() => {});
      if (connection !== 'connected' || error.status === 401 || error.status === 409) connection = 'idle';
    } finally {
      job.currentKeyword = '';
      active = undefined;
    }
  }

  return {
    status,
    async catalog(filters) {
      const { lastResult } = await status();
      if (lastResult && !lastResult.reusedSource) catalog.capture(lastResult);
      return catalog.view(filters);
    },
    importWechat: input => captureWechat(catalog, input),
    productHistory: id => catalog.view({product:'douyin:'+id}).history.map(h=>h.card),
    workspace: () => catalog.workspace(),
    saveWorkspace: input => catalog.saveWorkspace(input),
    saveStrategy(input) {
      const name = typeof input?.name === 'string' ? input.name.trim().slice(0, 45) : '';
      if (input?.operation === 'delete') return catalog.changeStrategy(input.previous, '');
      if (!name) throw new DiscoveryError(400, '请为策略填写名称。');
      if (input.operation === 'rename') return catalog.changeStrategy(input.previous, name);
      const kind = input.query?.kind;
      const query = kind === 'wechat' ? { kind, keyword: input.query.keyword || '', category: input.query.category || '' }
        : kind === 'keyword' ? { kind, direction: input.query.direction } : sourceQuery(input.query);
      const direction = kind === 'wechat' ? query.keyword || query.category :
        kind === 'keyword' ? query.direction : sourceLabel(query);
      const { videoEvidence, queries, ...conditions } = planBuyinSearch({ ...input.conditions, direction });
      catalog.saveStrategy(name, { query, conditions });
      return { name };
    },
    sourcePlan(input) {
      const query = sourceQuery(input?.query);
      const cached = catalog.latest(JSON.stringify(query));
      return { query, label: sourceLabel(query), updatedAt: cached?.captured_at,
        fresh: Boolean(cached && !unrelatedCategoryBatch(query, cached.cards) && Date.now() - Date.parse(cached.captured_at) < buyinSources[query.kind].maxAge) };
    },
    async importDiscovery(input) {
      if (active) throw new DiscoveryError(409, '请等待正在运行的百应任务完成。');
      const query = sourceQuery(input?.query);
      const source = buyinSources[query.kind];
      const label = sourceLabel(query);
      const plan = planBuyinSearch({ ...input.conditions, direction: label });
      if (!input.reuse && query.keyword && input.batch?.appliedKeyword !== query.keyword) {
        throw new DiscoveryError(409, '未确认百应类目内搜索词，请重新加载 Edge 扩展后重试。');
      }
      const previous = input.reuse && catalog.latest(JSON.stringify(query));
      if (input.reuse && !previous) throw new DiscoveryError(409, '请先刷新这个来源。');
      let snapshot;
      if (previous) {
        if (Date.now() - Date.parse(previous.captured_at) >= source.maxAge) throw new DiscoveryError(409, '来源数据已过期，请先刷新。');
        snapshot = { observations: previous.cards, searches: previous.searches };
      } else snapshot = readBuyinBrowserBatches([{ ...input.batch, keyword: label }], [label], source.url, '百应' + source.label, 100);
      const { observations, searches } = snapshot;
      if (unrelatedCategoryBatch(query, observations)) {
        throw new DiscoveryError(409, `百应返回的商品标题均与「${query.keyword}」不匹配，可能仍是上一轮列表。已停止入库和入池，请重新搜索。`);
      }
      const result = {
        id: validRunId(input.runId) ? input.runId : crypto.randomUUID(), finishedAt: date(), scope: label,
        observations, searches, sourceQuery: query, reusedSource: Boolean(previous), strategyPlan: plan,
        ...rankBuyinProducts(observations, plan, { allowUnknownEligibility: true })
      };
      if (previous && !input.preview) catalog.rescore(previous.run, observations, plan);
      if (input.preview) {
        if (!previous) catalog.capture(result);
        await record({ ...summarizeResult({ ...result, candidates: [] }),
          direction: '刷新商品库 · ' + label, catalogOnly: true });
        return { sourceResult: { total: observations.length, searches, label }, history: (await status()).history };
      }
      active = saveResult(result);
      try {
        await active;
        job = { id: result.id, state: 'done', plan, imported: true, viaBrowser: !previous };
        return status();
      } finally {
        active = undefined;
      }
    },
    async supplementImages(input) {
      if (active) throw new DiscoveryError(409, '请等待正在运行的百应任务完成。');
      const update = (async () => {
        const { lastResult } = await status();
        if (!lastResult || input?.runId !== lastResult.id) throw new DiscoveryError(409, '当前选品批次已更换。');
        const { result, added } = applyBuyinImages(lastResult, input.keyword, input.cards);
        const visibility = ['hidden', 'visible'].includes(input.visibility) ? input.visibility : 'unknown';
        const ranking = added && result.strategyPlan
          ? rankBuyinProducts(result.observations, result.strategyPlan, { allowUnknownEligibility: true }) : {};
        await saveResult({ ...result, ...ranking, imageCheck: { keyword: input.keyword, visibility, added, checkedAt: date() } });
        return { ...await status(), addedImages: added };
      })();
      active = update;
      try { return await update; }
      finally { active = undefined; }
    },
    async recordAttempt(input) {
      const direction = typeof input?.direction === 'string' ? input.direction.trim().slice(0, 120) : '';
      if (!validRunId(input?.id) || !direction || !['started', 'failed'].includes(input.state)) {
        throw new DiscoveryError(400, '无法记录选品任务。');
      }
      const entry = { id: input.id, direction, state: input.state };
      if (entry.state === 'started') entry.startedAt = date();
      else {
        entry.finishedAt = date();
        entry.error = typeof input.error === 'string' ? input.error.trim().slice(0, 200) : '任务未完成。';
      }
      await record(entry);
      return { recorded: true };
    },
    async importSnapshot(input) {
      if (active) throw new DiscoveryError(409, '请等待正在运行的百应任务完成。');
      const plan = planBuyinSearch(input);
      const viaBrowser = input.browserBatches !== undefined;
      const snapshot = viaBrowser ? null : readBuyinSnapshot(input.snapshot);
      const { observations, searches } = viaBrowser
        ? readBuyinBrowserBatches(input.browserBatches, plan.queries, BUYIN_LIBRARY)
        : { observations: snapshot, searches: [{ keyword: '百应响应导入', count: snapshot.length, state: 'done' }] };
      const result = {
        id: validRunId(input.runId) ? input.runId : crypto.randomUUID(), finishedAt: date(), scope: plan.direction,
        observations, searches, strategyPlan: plan,
        ...rankBuyinProducts(observations, plan, { allowUnknownEligibility: true })
      };
      if (input.preview === true) {
        catalog.capture(result);
        await record({ ...summarizeResult({ ...result, candidates: [] }),
          direction: '刷新商品库 · ' + plan.direction, catalogOnly: true });
        return { sourceResult: { total: observations.length }, history: (await status()).history };
      }
      active = saveResult(result);
      try {
        await active;
        job = { id: result.id, state: 'done', plan, imported: true, viaBrowser };
        return status();
      } finally {
        active = undefined;
      }
    },
    start(input) {
      const plan = planBuyinSearch(input);
      if (active) throw new DiscoveryError(409, '已有百应选品任务在后台运行。');
      job = { id: crypto.randomUUID(), state: 'running', plan, completed: 0, createdAt: date(), currentKeyword: '' };
      active = run(plan);
      return { job, connection };
    },
    async qr() {
      if (connection !== 'login' || !page?.url().startsWith(BUYIN_LOGIN.split('?')[0])) {
        throw new DiscoveryError(409, '当前任务无需扫码或已过期。');
      }
      return page.locator('iframe').filter({ visible: true }).first().screenshot({ type: 'png', timeout: 6000 });
    },
    async close() {
      catalog.close();
      if (context) await context.close();
    }
  };
}
