import { cardGallery } from './product-material.js';
import { DiscoveryError } from './request-error.js';

function number(value, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}

function httpsUrl(value, hosts) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host)) ? url.href : '';
  } catch {
    return '';
  }
}

export function readBuyinSnapshot(payload, source = '百应响应导入') {
  const data = payload?.data;
  if (payload?.code !== 0 || !Array.isArray(data?.summary_promotions)) {
    throw new DiscoveryError(400, '请选择含成功商品列表的百应响应 JSON。');
  }
  if (data.summary_promotions.length > 500) throw new DiscoveryError(400, '单次导入最多 500 条商品。');
  const retrievedAt = new Date().toISOString();
  const cards = [];
  for (const row of data.summary_promotions) {
    const base = row?.base_model;
    const product = base?.product_info;
    const title = typeof product?.name === 'string' ? product.name.trim().slice(0, 300) : '';
    const productId = typeof row?.product_id === 'string' && /^\d+$/.test(row.product_id) ? row.product_id : '';
    if (!title || !productId) continue;
    const pricing = base.marketing_info?.price_desc;
    const price = number(pricing?.price?.origin);
    const regularPrice = number(pricing?.regular_price?.origin);
    const monthly = number(product.month_sale?.origin);
    const cos = base.promotion_info?.cos_info?.cos;
    const fee = number(cos?.cos_fee?.origin);
    const image = product.main_img;
    const imageUrl = Array.isArray(image?.url_list)
      ? image.url_list.map(url => httpsUrl(url, ['ecombdimg.com', 'douyinpic.com'])).find(Boolean) || '' : '';
    cards.push({
      productId, title, retrievedAt, source,
      commodityId: typeof row.commodity_id==='string'&&/^\d{8,24}$/.test(row.commodity_id)?row.commodity_id:'',
      promotionId: typeof row.promotion_id === 'string' && /^\d+$/.test(row.promotion_id) ? row.promotion_id : '',
      url: httpsUrl(product.detail_url, ['jinritemai.com', 'douyin.com']),
      imageUrl, imageUrls: cardGallery(product), imageKey: typeof image?.uri === 'string' ? image.uri.slice(0, 300) : '',
      price: price === null ? null : price / 100,
      regularPrice: regularPrice === null ? null : regularPrice / 100,
      monthly: monthly === null ? '' : String(monthly),
      shop: typeof base.shop_info?.shop_name === 'string' ? base.shop_info.shop_name.slice(0, 120) : '',
      shopScore: number(base.shop_info?.shop_score_info?.shop_score?.score, 100),
      pageCommission: cos?.cos_ratio?.suffix === '%' ? number(cos.cos_ratio.origin, 100) : null,
      estimatedCommission: fee === null ? null : fee / 100,
      favorableRate: number(product.good_ratio?.origin, 100),
      canAdd: null
    });
  }
  if (data.summary_promotions.length && !cards.length) {
    throw new DiscoveryError(400, '未能识别商品 ID 和名称，请检查响应格式。');
  }
  return cards;
}

export function readBuyinBrowserBatches(batches, queries, sourceUrl, source = '百应选品广场', limit = 48) {
  if (!Array.isArray(batches) || batches.length !== queries.length) {
    throw new DiscoveryError(400, '百应网页返回的搜索批次与选品条件不匹配。');
  }
  const observations = [];
  const searches = batches.map((batch, index) => {
    const keyword = queries[index];
    if (batch?.keyword !== keyword) throw new DiscoveryError(400, '百应网页返回的关键词与选品条件不匹配。');
    if (typeof batch.error === 'string' && batch.error.trim()) {
      return { keyword, count: 0, state: 'failed', error: batch.error.trim().slice(0, 150) };
    }
    if (!Array.isArray(batch.cards) || batch.cards.length > limit) {
      throw new DiscoveryError(400, '无法识别百应网页返回的商品卡。');
    }
    const retrievedAt = new Date().toISOString();
    const cards = batch.cards.map(row => ({
      source, keyword, retrievedAt, sourceUrl,
      productId: typeof row?.productId === 'string' && /^\d{1,30}$/.test(row.productId) ? row.productId : '',
      commodityId: typeof row?.commodityId==='string'&&/^\d{8,24}$/.test(row.commodityId)?row.commodityId:'',
      promotionId: typeof row?.promotionId==='string'&&/^\d{8,24}$/.test(row.promotionId)?row.promotionId:'',
      title: typeof row?.title === 'string' ? row.title.trim().slice(0, 300) : '',
      shop: typeof row?.shop === 'string' ? row.shop.trim().slice(0, 120) : '',
      monthly: typeof row?.monthly === 'string' ? row.monthly.trim().slice(0, 32) : '',
      price: number(row?.price, 1000000),
      shopScore: number(row?.shopScore, 100),
      pageCommission: number(row?.pageCommission, 100),
      leaderCommission: number(row?.leaderCommission, 100),
      adCommission: number(row?.adCommission, 100),
      favorableRate: number(row?.favorableRate, 100),
      estimatedCommission: number(row?.estimatedCommission, 1000000),
      canAdd: typeof row?.canAdd === 'boolean' ? row.canAdd : null,
      url: httpsUrl(row?.url, ['jinritemai.com', 'douyin.com']),
      imageUrl: httpsUrl(row?.imageUrl, ['ecombdimg.com', 'douyinpic.com']),
      imageUrls: cardGallery({imageUrls:row?.imageUrls}),
      imageSource: row?.imageSource === 'response' ? 'response' : undefined,
      rank: Number.isSafeInteger(row?.rank) && row.rank > 0 ? row.rank : undefined,
      topic: typeof row?.topic === 'string' ? row.topic.slice(0, 120) : undefined,
      heat: typeof row?.heat === 'string' ? row.heat.slice(0, 32) : undefined,
      linkedProducts: typeof row?.linkedProducts === 'string' ? row.linkedProducts.slice(0, 32) : undefined,
      linkedVideos: typeof row?.linkedVideos === 'string' ? row.linkedVideos.slice(0, 32) : undefined,
      recentSales: typeof row?.recentSales === 'string' ? row.recentSales.slice(0, 32) : undefined
    })).filter(row => row.title);
    if (batch.cards.length && !cards.length) {
      return { keyword, count: 0, state: 'failed', error: '无法识别商品卡标题。' };
    }
    observations.push(...cards);
    return { keyword, count: cards.length, state: 'done', scope: '当前列表',
      hasMore: batch.hasMore === true, total: number(batch.total, 10000000) };
  });
  if (searches.every(item => item.state === 'failed')) {
    throw new DiscoveryError(502, searches[0].error);
  }
  return { observations, searches };
}

export function applyBuyinImages(result, keyword, cards) {
  if (!result.searches.some(search => search.state === 'done' && search.keyword === keyword) ||
      !Array.isArray(cards) || cards.length > 48) {
    throw new DiscoveryError(400, '补图数据与这轮搜索不匹配。');
  }
  const accepted = cards.filter(card => typeof card?.title === 'string' &&
    httpsUrl(card.imageUrl, ['ecombdimg.com', 'douyinpic.com']));
  let added = 0;
  const observations = result.observations.map(item => {
    if (item.keyword !== keyword || item.imageUrl) return item;
    const matches = accepted.filter(card => item.productId ? card.productId === item.productId :
      item.url ? card.url === item.url : card.title === item.title && card.shop === item.shop);
    const images = new Set(matches.map(card => card.imageUrl));
    if (images.size !== 1) return item;
    if (!item.productId && !item.url && result.observations.filter(other => other.keyword === keyword &&
        other.title === item.title && other.shop === item.shop).length > 1) return item;
    added++;
    const imageUrl = images.values().next().value;
    return { ...item, imageUrl, imageUrls: cardGallery({imageUrls:matches.filter(c=>c.productId===item.productId).flatMap(c=>c.imageUrls||[])}), imageSource: matches.some(card => card.imageSource === 'response') ? 'response' : undefined };
  });
  if (!added) return { result, added };
  const candidates = result.candidates.map(item => {
    if (item.imageUrl || item.keyword !== keyword) return item;
    const observed = observations.find(other => other.keyword === item.keyword && other.title === item.title &&
      other.shop === item.shop && other.productId === item.productId && other.url === item.url);
    return observed?.imageUrl ? { ...item, imageUrl: observed.imageUrl, imageUrls:observed.imageUrls, imageSource: observed.imageSource } : item;
  });
  return { result: { ...result, observations, candidates, imageRevision: (result.imageRevision || 0) + 1 }, added };
}
