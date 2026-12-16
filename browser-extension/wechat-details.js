import { wechatCategories } from './source-options.js';
import { openSearch, readWeChatPool } from './read-wechat-pool.js';

const origin = 'https://store.weixin.qq.com';
const path = '/talent/pool/home';
const previewKey = 'wechatPoolPreview';
let running = false;

function readDetailAddress(address) {
  if (!address) return null;
  const url = new URL(address);
  if (url.origin !== origin || url.pathname !== path + '/detail') return null;
  const productId = url.searchParams.get('spuId');
  return { url: url.href, productId: /^\d+$/.test(productId || '') ? productId : null };
}

async function fillDetails() {
  if (running) return;
  running = true;
  let preview;
  try {
    ({ [previewKey]: preview } = await chrome.storage.session.get(previewKey));
    if (!preview?.cards?.length) return;
    const source = await chrome.tabs.get(preview.tabId);
    const current = source.url && new URL(source.url);
    if (current?.origin !== origin || current.pathname !== path ||
        current.searchParams.get('keyword') !== preview.keyword) {
      throw new Error('请重新搜索一次微信小店商品。');
    }
    preview.busy = true;
    preview.note = '';
    await chrome.storage.session.set({ [previewKey]: preview });
    await fillCardIds(source.id, preview.keyword, preview.cards);
  } catch (error) {
    if (preview) preview.note = error.message;
  } finally {
    try {
      if (preview) {
        preview.busy = false;
        await chrome.storage.session.set({ [previewKey]: preview });
      }
    } finally {
      running = false;
    }
  }
}

async function useActiveDetail() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return readDetailAddress(tab?.url);
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url !== chrome.runtime.getURL('wechat-pool.html')) return;
  const action = message?.action;
  if (!['wechat-fill-details', 'wechat-use-active-detail'].includes(action)) return;
  (action === 'wechat-fill-details' ? fillDetails() : useActiveDetail())
    .then(detail => reply({ ready: true, detail }), error => reply({ error: error.message }));
  return true;
});

async function fillCardIds(tabId, keyword, cards) {
  for (const card of cards.filter(card => !card.productId)) {
    try {
      const [entry] = await chrome.scripting.executeScript({
        target: { tabId: tabId }, world: 'MAIN', func: readWeChatPool,
        args: [keyword, { title: card.title, shop: card.shop }]
      });
      const detail = entry?.result;
      if (!detail?.productId) throw new Error(detail?.error || '未读到商品卡点击日志。');
      if (!/^\d{1,30}$/.test(detail.productId)) throw new Error('商品 ID 无效。');
      card.productId = detail.productId;
      card.url = origin + path + '/detail?spuId=' + detail.productId;
      delete card.detailError;
    } catch (error) {
      card.detailError = error.message;
    }
  }
}

export async function searchWechat(query) {
  if (running) throw new Error('请等待当前微信小店采集完成。');
  const keyword = query?.keyword?.trim() || '';
  const category = query?.category || '';
  if (Boolean(category) === Boolean(keyword) || keyword.length > 120 ||
      (category && !wechatCategories.includes(category))) throw new Error('微信小店查询条件无效。');
  running = true;
  try {
    if (!await chrome.permissions.contains({ origins: [origin + '/*'] })) {
      throw new Error('请先在扩展弹窗里搜索一次，授予微信小店站点权限。');
    }
    const tabs = await chrome.tabs.query({ url: origin + path + '*' });
    const tab = tabs.find(item => new URL(item.url).pathname === path);
    if (!tab) throw new Error('请在 Edge 打开已登录的微信小店选品广场。');
    const url = new URL(path, origin);
    if (keyword) url.searchParams.set('keyword', keyword);
    await openSearch(tab, url);
    const [batch] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: readWeChatPool, args: [keyword, null, category]
    });
    const cards = batch?.result?.cards;
    if (!cards) throw new Error(batch?.result?.error || '未读到微信小店列表。');
    await fillCardIds(tab.id, keyword, cards);
    return { cards };
  } finally {
    running = false;
  }
}
