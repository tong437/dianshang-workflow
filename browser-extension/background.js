import { searchLibrary } from './search-library.js';
import { finishImageObservation, mergeObservedImages, startImageObservation } from './observe-images.js';

const library = 'https://buyin.jinritemai.com/dashboard/merch-picking-library';
const workbenches = ['http://127.0.0.1:4173/', 'http://localhost:4173/'];
let searching = false;

async function search(keyword, imagesOnly) {
  const tabs = await chrome.tabs.query({ url: library + '*' });
  const matching = tabs.filter(tab => {
    const url = new URL(tab.url);
    return url.origin + url.pathname === library && !tab.discarded;
  });
  if (!matching.length) return { stop: true, error: '请在同一个 Edge 浏览器打开已登录的百应 → 选品广场，再重试。' };
  if (matching.length > 1) return { stop: true, error: 'Edge 中打开了多个选品广场，请保留一个要用于取数的标签页。' };

  const target = { tabId: matching[0].id };
  const token = crypto.randomUUID();
  const observer = { target, world: 'MAIN', args: [token] };
  const installed = await chrome.scripting.executeScript({ ...observer, func: startImageObservation })
    .then(([entry]) => entry?.result === true).catch(() => false);
  let result;
  let batches = [];
  try {
    const [execution] = await chrome.scripting.executeScript({
      target,
      func: searchLibrary,
      args: [keyword]
    });
    result = execution?.result;
  } catch {
    return { stop: true, error: '无法读取百应标签页，请确认选品广场仍在当前 Edge 中打开。' };
  } finally {
    if (installed) {
      batches = await chrome.scripting.executeScript({ ...observer, func: finishImageObservation })
        .then(([entry]) => entry?.result || []).catch(() => []);
    }
  }
  if (!result) return { stop: true, error: '百应标签页没有返回搜索结果，请重新打开选品广场。' };
  if (result.error) return result;
  const cards = mergeObservedImages(result.cards, batches);
  if (!imagesOnly || cards.every(card => card.imageUrl)) return { ...result, cards };
  try {
    const [fallback] = await chrome.scripting.executeScript({ target, func: searchLibrary, args: [keyword, true] });
    const combined = mergeObservedImages(fallback?.result?.cards || [], batches);
    if (combined.filter(card => card.imageUrl).length > cards.filter(card => card.imageUrl).length) {
      return { ...fallback.result, cards: combined };
    }
  } catch { /* Keep the images already read from the successful search. */ }
  return { ...result, cards };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const documentUrl = sender.url?.split(/[?#]/, 1)[0];
  if (sender.frameId !== 0 || !workbenches.includes(documentUrl)) return;
  if (message?.action === 'ping') {
    reply({ ready: true });
    return;
  }
  const keyword = message?.keyword;
  if (!['search', 'images'].includes(message?.action) || typeof keyword !== 'string' || !keyword.trim() || keyword.length > 120) return;
  if (searching) {
    reply({ stop: true, error: '已有百应搜索正在进行，请等待完成。' });
    return;
  }
  searching = true;
  search(keyword, message.action === 'images').catch(() => ({ stop: true, error: '无法连接到 Edge 的百应标签页。' })).then(result => {
    searching = false;
    reply(result);
  });
  return true;
});
