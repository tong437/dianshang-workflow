import { openSearch } from './read-wechat-pool.js';
import { readWeChatPool } from './read-wechat-pool.js';

const origin = 'https://store.weixin.qq.com';
const path = '/talent/pool/home';
const permission = { origins: [origin + '/*'] };
const form = document.querySelector('form');
const button = form.querySelector('button');
const status = document.querySelector('#status');
const results = document.querySelector('#results');
const detailsButton = document.querySelector('#details');
const activeDetail = document.querySelector('#active-detail');
const previewKey = 'wechatPoolPreview';

function renderPreview(preview) {
  if (!preview) return;
  const { cards, busy, keyword, note } = preview;
  form.elements.keyword.value = keyword;
  button.disabled = Boolean(busy);
  detailsButton.hidden = !cards.some(card => !card.productId);
  detailsButton.disabled = Boolean(busy);
  const withId = cards.filter(card => card.productId).length;
  status.textContent = [`读取 ${cards.length} 件商品 · 查到 ${withId} 个商品 ID`, busy ? '正在读取商品卡点击日志…' : note]
    .filter(Boolean).join(' · ');
  results.replaceChildren();
  for (const card of cards) {
    const row = document.createElement('li');
    const details = document.createElement('small');
    row.textContent = card.title;
    details.textContent = [
      card.shop, card.price != null && `¥${card.price}`, card.pageCommission != null && `佣金 ${card.pageCommission}%`,
      card.estimatedCommission != null && `预计佣金 ¥${card.estimatedCommission}`,
      card.adCommission != null && `投流 ${card.adCommission}%`,
      card.showcaseStatus && card.showcaseStatus !== '未知' && card.showcaseStatus,
      card.monthly && `月销 ${card.monthly}`, card.productId ? `ID ${card.productId}` : card.detailError || '尚未读取商品 ID'
    ].filter(Boolean).join(' · ');
    row.append(details);
    results.append(row);
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes[previewKey]) renderPreview(changes[previewKey].newValue);
});
const saved = await chrome.storage.session.get(previewKey);
renderPreview(saved[previewKey]);

detailsButton.addEventListener('click', async () => {
  button.disabled = true;
  detailsButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ action: 'wechat-fill-details' });
    if (!result?.ready) throw new Error(result?.error || '暂时无法读取商品 ID，请重试。');
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
    detailsButton.disabled = false;
  }
});

chrome.runtime.sendMessage({ action: 'wechat-use-active-detail' }).then(({ detail } = {}) => {
  if (!detail) return;
  activeDetail.textContent = detail.productId ? `当前商品 ID ${detail.productId}` : '当前详情地址里没有有效的 spuId。';
  activeDetail.hidden = false;
}).catch(error => {
  activeDetail.textContent = error.message;
  activeDetail.hidden = false;
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const keyword = form.elements.keyword.value.trim();
  if (!keyword) return;
  button.disabled = true;
  detailsButton.hidden = true;
  activeDetail.hidden = true;
  results.replaceChildren();
  status.textContent = '正在读取微信小店搜索结果…';
  try {
    if (!await chrome.permissions.request(permission)) throw new Error('请授予微信小店站点访问权限后再搜索。');
    const tabs = await chrome.tabs.query({ url: origin + path + '*' });
    const tab = tabs.find(item => {
      const pathname = item.url && new URL(item.url).pathname;
      return pathname === path || pathname === path + '/detail';
    });
    if (!tab) throw new Error('请先在同一个 Edge 窗口打开已登录的微信小店选品广场。');
    const url = new URL(path, origin);
    url.searchParams.set('keyword', keyword);
    await openSearch(tab, url);
    const [entry] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readWeChatPool, args: [keyword] });
    const batch = entry?.result;
    if (!batch?.cards) throw new Error(batch?.error || '微信小店没有返回可读取的搜索结果。');
    const preview = { keyword, cards: batch.cards, tabId: tab.id };
    await chrome.storage.session.set({ [previewKey]: preview });
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
