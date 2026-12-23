import {tradePreview} from './trade-preview.js';
import { handleDetail } from './product-detail.js';
import { searchLibrary } from './search-library.js';
import { searchWechat } from './wechat-details.js';
import { finishImageObservation, mergeObservedImages, startImageObservation } from './observe-images.js';
import { readSource } from './read-source.js';
import { sourceCategories, sourceBoards, sourcePeriods, sourceGenres, validSubcategory } from './source-options.js';

const origin = 'https://buyin.jinritemai.com';
const library = origin + '/dashboard/merch-picking-library';
const pages = { category: library, rank: origin + '/dashboard/merch-picking-hall/rank',
  hot: origin + '/dashboard/merch-picking-utils/hot-spot', peer: origin + '/dashboard/merch-talent-subscription' };
const workbenches = ['http://127.0.0.1:4173/', 'http://localhost:4173/'];
let running;

async function withDeadline(task, ms, error) {
  let timer;
  try {
    return await Promise.race([task, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(error)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function sourceTab(path, reset = false) {
  const tabs = await chrome.tabs.query({ url: origin + '/dashboard/*' });
  const tab = tabs.find(item => item.url?.split('?', 1)[0] === path) ||
    tabs.find(item => Object.values(pages).includes(item.url?.split('?', 1)[0]));
  if (!tab) throw new Error('请先在 Edge 打开已登录的百应选品中心。');
  if (tab.url.split('?', 1)[0] !== path || tab.discarded || reset) {
    const loaded = new Promise((resolve, reject) => {
      const finish = (error) => {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        if (error) reject(error);
        else resolve();
      };
      const listener = (id, change, current) => {
        if (id === tab.id && change.status === 'complete' && current.url?.split('?', 1)[0] === path) finish();
      };
      const timer = setTimeout(() => finish(new Error('百应页面加载超时，请检查登录状态。')), 12000);
      chrome.tabs.onUpdated.addListener(listener);
      const navigation = tab.url === path && !tab.discarded ? chrome.tabs.reload(tab.id) :
        chrome.tabs.update(tab.id, { url: path });
      navigation.catch(finish);
    });
    await loaded;
  }
  return { tabId: tab.id };
}

async function discover(query) {
  if ((query.keyword != null && (query.kind !== 'category' || typeof query.keyword !== 'string' ||
      !query.keyword.trim() || query.keyword.length > 60 || /[\r\n]/.test(query.keyword))) ||
      !sourceCategories.includes(query.category) || !validSubcategory(query.subcategory) ||
      query.kind === 'rank' && (!sourceBoards.includes(query.board) ||
        !sourcePeriods.includes(query.period) || !sourceGenres.includes(query.genre))) {
    return { error: '百应筛选项无效。' };
  }
  const earlyRank = query.kind === 'rank';
  const scriptId = 'affiliate-rank-preview';
  const token = earlyRank ? 'rank-startup' : crypto.randomUUID();
  let target;
  if (earlyRank) {
    await chrome.scripting.unregisterContentScripts({ ids: [scriptId] }).catch(() => {});
    await chrome.scripting.registerContentScripts([{
      id: scriptId, matches: [pages.rank + '*'], js: ['observe-page.js'],
      world: 'MAIN', runAt: 'document_start', persistAcrossSessions: false
    }]);
  }
  try {
    target = await sourceTab(pages[query.kind], true);
    if (query.kind === 'category') await chrome.scripting.executeScript({
      target, world: 'MAIN', args: [token, query.kind], func: startImageObservation
    });
    const [entry] = await withDeadline(
      chrome.scripting.executeScript({ target, world: 'MAIN', func: readSource, args: [query] }),
      33000, '百应标签页未及时返回。已保留历史数据。'
    );
    return entry?.result || { error: '百应页面没有返回数据。' };
  } finally {
    if (earlyRank) await chrome.scripting.unregisterContentScripts({ ids: [scriptId] }).catch(() => {});
    if (target && (earlyRank || query.kind === 'category')) {
      void chrome.scripting.executeScript({
        target, world: 'MAIN', args: [token], func: finishImageObservation
      }).catch(() => {});
    }
  }
}

async function search(keyword, imagesOnly, supplied) {
  const target = supplied || await sourceTab(library, !imagesOnly);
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
      args: [keyword, imagesOnly]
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
  if(supplied&&batches.length&&!result.stop)return {cards:batches.flat()};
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
  if (message?.action === 'wechat-search') {
    searchWechat(message.query).then(reply, error => reply({ error: error.message }));
    return true;
  }
  if (message?.action === 'ping') {
    reply({ ready: true, detailGallery:true,tradePreview:true, version:chrome.runtime.getManifest().version });
    return;
  }
  if(message?.action==='trade-preview'){
    tradePreview(message.query?.productId).then(reply,()=>reply({error:'商品预览不可读，请检查扩展对好货页面的访问权限'}));
    return true;
  }
  if(message?.action==='buyin-detail'){
    handleDetail(message.query,search).then(reply,error=>{
      console.warn('百应详情读取失败',error.message);
      reply({error:/No tab|closed|Frame/.test(error.message)?'百应详情标签页已关闭或正在跳转，请稍后重试。':'无法读取百应详情，请确认百应已登录，且扩展可访问百应页面。'});
    });
    return true;
  }
  const keyword = message?.keyword;
  const query = message?.query;
  const discovery = message?.action === 'discover';
  if (discovery ? !Object.hasOwn(pages, query?.kind) :
    !['search', 'images'].includes(message?.action) || typeof keyword !== 'string' || !keyword.trim() || keyword.length > 120) return;
  if (running) {
    reply({ stop: true, error: '已有百应搜索正在进行，请等待完成。' });
    return;
  }
  running = withDeadline(discovery ? discover(query) : search(keyword, message.action === 'images'),
    47000, '百应连接超时。已保留历史数据。')
    .catch(error => ({ stop: true, error: error.message || '无法连接到 Edge 的百应标签页。' }));
  void running.then(result => {
    running = undefined;
    reply(result);
  });
  return true;
});
