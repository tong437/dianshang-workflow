import { DiscoveryError } from './request-error.js';
import { readBuyinSnapshot } from './buyin-snapshot.js';

export const BUYIN_ORIGIN = 'https://buyin.jinritemai.com';
export const BUYIN_LIBRARY = BUYIN_ORIGIN + '/dashboard/merch-picking-library';
export const BUYIN_LOGIN = BUYIN_ORIGIN + '/mpa/account/login?type=24';

export function isBuyinDashboard(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === BUYIN_ORIGIN && /^\/dashboard(?:\/|$)/.test(parsed.pathname);
  } catch {
    return false;
  }
}

export async function securityGate(page) {
  const state = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"],.modal,iframe')].filter(node => node.getBoundingClientRect().width);
    const challenge = dialogs.some(node => /安全验证|完成验证后继续|拖动滑块|captcha|verify-slider/i.test(
      [node.innerText, node.getAttribute('title'), node.getAttribute('src')].join(' ')
    ));
    return challenge || /^(请完成安全验证|请求过于频繁)/.test(document.body?.innerText.trim() || '');
  });
  if (state) throw new DiscoveryError(409, '百应要求安全验证，后台任务已暂停。');
}

export async function searchBuyin(page, keyword) {
  await securityGate(page);
  if (!isBuyinDashboard(page.url())) throw new DiscoveryError(401, '百应登录已失效，请重新扫码。');
  const search = page.locator('input[placeholder*="商品名称"],input[placeholder*="搜索商品"],input[role="combobox"][placeholder*="达人正在搜"],[role="searchbox"],input[type="search"]')
    .filter({ visible: true }).first();
  await search.waitFor({ state: 'visible', timeout: 14000 }).catch(async () => {
    await securityGate(page);
    if (!isBuyinDashboard(page.url())) throw new DiscoveryError(401, '百应登录已失效，请重新扫码。');
    throw new DiscoveryError(502, '没有找到百应网页搜索框。');
  });
  await search.fill(keyword);

  // Observe requests initiated by the page after this search, including any visible retry.
  const requests = new Set();
  let outcome;
  let observed = true;
  const onRequest = request => {
    const url = new URL(request.url());
    if (url.origin === BUYIN_ORIGIN && url.pathname.split('/').filter(Boolean).at(-1) === 'material_list' &&
        ['fetch', 'xhr'].includes(request.resourceType())) requests.add(request);
  };
  const onResponse = async response => {
    if (!requests.delete(response.request())) return;
    if (!response.ok()) {
      if (observed && !outcome) outcome = { error: `百应商品列表返回 HTTP ${response.status()}。` };
      return;
    }
    const payload = await response.json().catch(() => null);
    if (!observed || outcome || !payload) return;
    const recallType = payload.data?.extra?.recall_type;
    if (recallType && recallType !== 'Search') return;
    if (payload.code !== 0) {
      outcome = { error: payload.code === 11001
        ? '百应商品列表返回 11001（当前网络不稳定，请稍后再试）。'
        : '百应商品列表返回业务错误。' };
      return;
    }
    try {
      outcome = { cards: readBuyinSnapshot(payload, '百应网页响应'), hasMore: payload.data.has_more === true };
    } catch (error) {
      if (error instanceof DiscoveryError) outcome = { error: '百应商品列表的响应格式无法识别。' };
      else throw error;
    }
  };
  page.on('request', onRequest);
  page.on('response', onResponse);
  try {
    const submit = page.getByRole('button', { name: /^搜\s*索$/ }).filter({ visible: true }).first();
    if (await submit.isVisible().catch(() => false)) await submit.click();
    else await search.press('Enter');

    const submitted = '搜索:' + keyword.replace(/\s+/g, '');
    const retry = page.getByText('点击重试', { exact: true }).filter({ visible: true }).first();
    let retried = false;
    let timeout = Date.now() + 14000;
    let failure;
    while (Date.now() < timeout) {
      if (!isBuyinDashboard(page.url())) throw new DiscoveryError(401, '百应登录已失效，请重新扫码。');
      await securityGate(page);
      const text = (await page.locator('body').innerText()).replace(/\s+/g, '').replace(/：/g, ':');
      if (text.includes(submitted)) {
        if (outcome?.cards) return outcome;
        if (outcome?.error) failure = outcome.error;
        if (text.includes('加载失败点击重试') && await retry.isVisible()) {
          if (retried) throw new DiscoveryError(502, failure || '百应商品列表重试后仍加载失败。');
          retried = true;
          outcome = undefined;
          await retry.click();
          await retry.waitFor({ state: 'hidden', timeout: 2500 }).catch(() => {});
          timeout = Date.now() + 10000;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 350));
    }
    throw new DiscoveryError(502, failure || '百应网页未返回可核对的商品列表响应。');
  } finally {
    observed = false;
    page.off('request', onRequest);
    page.off('response', onResponse);
  }
}
