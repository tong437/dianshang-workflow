import { planBuyinSearch, rankBuyinProducts } from './buyin-ranking.js';
import { DiscoveryError } from './request-error.js';
import { wechatCategories } from '../browser-extension/source-options.js';

const text = value => typeof value === 'string' ? value.trim().slice(0, 300) : '';
const metric = (value, max = 100) => Number.isFinite(value) && value >= 0 && value <= max ? value : null;

function cover(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && /\.(qq\.com|qq\.com\.cn|qpic\.cn)$/.test(url.hostname) &&
        !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

export function captureWechat(catalog, { query, cards, runId, conditions = {} }) {
  const keyword = text(query?.keyword);
  const category = text(query?.category);
  if (!/^[a-f0-9-]{36}$/i.test(runId) || Boolean(keyword) === Boolean(category) ||
      (category && !wechatCategories.includes(category)) || keyword.length > 120 ||
      !Array.isArray(cards) || cards.length > 48) {
    throw new DiscoveryError(400, '微信小店采集条件或商品列表无效。');
  }
  const sourceQuery = { kind: 'wechat', keyword, category };
  const source = '微信小店 · ' + (category ? '类目 ' + category : '关键词 ' + keyword);
  const retrievedAt = new Date().toISOString();
  const observations = [];
  const seen = new Set();
  let missing = 0;
  for (const row of cards) {
    const productId = text(row?.productId);
    if (!/^\d{1,30}$/.test(productId) || !text(row?.title)) {
      missing++;
      continue;
    }
    if (seen.has(productId)) continue;
    seen.add(productId);
    observations.push({
      platform: '视频号', productId, keyword, category, source, retrievedAt,
      url: 'https://store.weixin.qq.com/talent/pool/home/detail?spuId=' + productId,
      title: text(row.title), shop: text(row.shop), imageUrl: cover(row.imageUrl),
      price: metric(row.price, 1000000), pageCommission: metric(row.pageCommission),
      estimatedCommission: metric(row.estimatedCommission, 1000000), adCommission: metric(row.adCommission),
      monthly: text(row.monthly), shopScore: metric(row.shopScore, 5), favorableRate: metric(row.favorableRate),
      returnRate: metric(row.returnRate), promoterCount: text(row.promoterCount),
      showcaseStatus: text(row.showcaseStatus) || '未知', showcaseLabel: text(row.showcaseLabel)
    });
  }
  const strategyPlan = planBuyinSearch({
    ...conditions, direction: source, productionFilter: conditions.productionFilter || 'ready_or_material',
    minShopScore: conditions.minShopScore === '' ? 4.25 : conditions.minShopScore ?? 4.25
  });
  if (strategyPlan.minShopScore > 5) throw new DiscoveryError(400, '视频号店铺分不能超过 5 分。');
  const ranking = rankBuyinProducts(observations, strategyPlan, { allowUnknownEligibility: true });
  if (observations.length) catalog.capture({
    strategyPlan,
    id: 'wechat:' + runId, scope: source, finishedAt: retrievedAt, sourceQuery, observations,
    searches: [{ keyword: keyword || category, state: 'done', count: observations.length, scope: '当前列表' }]
  });
  return { ...ranking, observations, missing, total: cards.length, source };
}
