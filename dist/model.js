const STORAGE_KEY = 'affiliate-workbench/v1';

export const platforms = ['抖音', '视频号', '小红书'];
export const categories = ['家居日用', '户外装备', '个人护理', '其他'];
export const demoProducts = [
  { id: 'demo-1', name: '透明叠放收纳盒', platform: '抖音', category: '家居日用', price: 39.9, commission: 25, signal: '近期起量', reason: '整理前后差异明显，适合拍收纳对比。', verification: '待核验', photo: 0 },
  { id: 'demo-2', name: '衣物真空压缩收纳袋', platform: '小红书', category: '家居日用', price: 29.9, commission: 20, signal: '近期起量', reason: '换季和出行场景明确，适合做步骤图。', verification: '待核验', photo: 1 },
  { id: 'demo-3', name: '便携折叠露营灯', platform: '抖音', category: '户外装备', price: 59.9, commission: 18, signal: '持续热卖', reason: '夜间亮度、折叠过程可以直接演示。', verification: '待核验', photo: 2 },
  { id: 'demo-4', name: '轻量不锈钢随行杯', platform: '小红书', category: '户外装备', price: 69, commission: 15, signal: '持续热卖', reason: '适合通勤或露营场景的细节图和比较。', verification: '待核验', photo: 3 },
  { id: 'demo-5', name: '便携衣物毛球修剪器', platform: '抖音', category: '个人护理', price: 49.9, commission: 22, signal: '待补数据', reason: '适合拍局部特写，演示修剪前后的效果。', verification: '待核验', photo: 4 },
  { id: 'demo-6', name: '原木桌面分格收纳架', platform: '小红书', category: '家居日用', price: 45, commission: 16, signal: '待补数据', reason: '适合在小桌面场景展示分区用途。', verification: '待核验', photo: 5 }
].map(product => ({ ...product, source: '演示样本', url: '' }));

function initialState() {
  return { products: structuredClone(demoProducts), tasks: [], references: [] };
}

export function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.products) && Array.isArray(saved.tasks) && Array.isArray(saved.references)) return saved;
  } catch {
    // A browser with blocked storage can still run the current session.
  }
  return initialState();
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted && char === '"' && input[i + 1] === '"') {
      field += '"';
      i++;
    } else if (char === '"' && (quoted || !field)) {
      quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(field.trim());
      field = '';
      if (char === ',') continue;
      if (row.some(Boolean)) rows.push(row);
      row = [];
      if (char === '\r' && input[i + 1] === '\n') i++;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('CSV 有未闭合的双引号。');
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error('CSV 至少需要表头和一条商品记录。');
  const [header, ...records] = rows;
  const columns = ['商品名称', '平台', '类目', '价格', '佣金率', '商品链接', '推荐理由'];
  const [nameCol, platformCol] = columns.map(column => header.indexOf(column));
  if (nameCol < 0 || platformCol < 0) throw new Error('CSV 表头需包含「商品名称」和「平台」。');
  return records.map((values, index) => {
    const [name, platform, category, priceText, commissionText, link, reason] = columns.map(column => values[header.indexOf(column)] || '');
    const price = priceText ? Number(priceText) : null;
    const commission = commissionText ? Number(commissionText.replace(/%$/, '')) : null;
    const url = safeUrl(link);
    if (!name || !platforms.includes(platform) || price !== null && (!Number.isFinite(price) || price <= 0) ||
        commission !== null && (!Number.isFinite(commission) || commission < 0 || commission > 100) || link && !url) {
      throw new Error(`第 ${index + 2} 条记录的名称、平台、价格、佣金率或链接有误。`);
    }
    return { id: crypto.randomUUID(), name, platform, category: category || '其他', price, commission, url, reason, source: 'CSV 导入', signal: '待补数据', verification: '待核验' };
  });
}

export function mergeProducts(existing, incoming) {
  const keys = new Set(existing.flatMap(productKeys));
  const added = incoming.filter(product => {
    const nextKeys = productKeys(product);
    if (nextKeys.some(key => keys.has(key))) return false;
    for (const key of nextKeys) keys.add(key);
    return true;
  });
  return [...added, ...existing];
}

function productKeys(product) {
  const prefix = `${product.platform}|`;
  const id = product.sourceProductId ? `${prefix}id:${product.sourceProductId}` : '';
  const url = product.url ? `${prefix}url:${product.url}` : '';
  const shop = product.buyinEvidence?.shop;
  return id || url ? [id, url].filter(Boolean) : [`${prefix}name:${product.name.trim().toLowerCase()}${shop ? `|shop:${shop}` : ''}`];
}

export function mergeBuyinResult(products, result) {
  const counts = { added: 0, updated: 0, unchanged: 0 };
  const observations = result.observations || result.candidates;
  for (const product of products) {
    const previous = product.buyinEvidence;
    if (!previous || product.platform !== '抖音') continue;
    const current = observations.find(item =>
      (product.sourceProductId && item.productId === product.sourceProductId ||
       !product.sourceProductId && product.url && item.url === product.url ||
       !product.sourceProductId && !product.url && item.title === product.name && item.shop === previous.shop) &&
      (!previous.promotionId || !item.promotionId || item.promotionId === previous.promotionId));
    if (!current) continue;
    const updated = { ...previous };
    for (const key of ['title', 'price', 'regularPrice', 'monthly', 'shop', 'shopScore', 'pageCommission', 'leaderCommission',
      'adCommission', 'estimatedCommission', 'favorableRate', 'promoterCount', 'canAdd', 'promotionId', 'productId', 'url']) {
      if (current[key] != null && current[key] !== '') updated[key] = current[key];
    }
    if (current.imageUrl) {
      updated.imageKey = current.imageKey || '';
      updated.imageUrl = current.imageUrl;
    }
    const recommendation = result.candidates.find(item => item.productId === current.productId &&
      item.url === current.url && item.title === current.title && item.shop === current.shop);
    if (recommendation?.strategy) Object.assign(updated, { strategy: recommendation.strategy, score: recommendation.score });
    if (JSON.stringify(previous) === JSON.stringify(updated)) {
      counts.unchanged++;
    } else {
      updated.retrievedAt = current.retrievedAt;
      product.buyinEvidence = updated;
      if (product.source?.startsWith('百应') && current.price != null) product.price = current.price;
      counts.updated++;
    }
  }
  const selected = addSelected(products, result.candidates, true, result.scope);
  counts.added = selected.added;
  return { products: selected.products, counts };
}

export function estimateBudget({ budget, orders, commission, refund, cost }) {
  const settlement = orders * (1 - refund / 100) * commission;
  return {
    settlement,
    net: settlement - budget - cost,
    acquisition: orders ? budget / orders : null,
    breakEven: orders ? (settlement - cost) / orders : null
  };
}

function platformWorkId(work) {
  if (work.workId) return work.workId;
  const url = safeUrl(work.url);
  if (!url) return '';
  const { hostname, pathname } = new URL(url);
  if (work.platform === '抖音' && (hostname === 'douyin.com' || hostname.endsWith('.douyin.com'))) {
    return pathname.match(/^\/(?:video|note)\/(\d+)\/?$/)?.[1] || '';
  }
  if (work.platform === '小红书' && (hostname === 'xiaohongshu.com' || hostname.endsWith('.xiaohongshu.com'))) {
    return pathname.match(/^\/(?:explore|discovery\/item)\/([a-f\d]{24})\/?$/i)?.[1] || '';
  }
  return '';
}

export function sameWork(left, right) {
  if (left.platform !== right.platform) return false;
  const leftId = platformWorkId(left);
  const leftUrls = [left.url, left.lookupUrl].filter(Boolean);
  return leftUrls.some(url => [right.url, right.lookupUrl].includes(url)) || Boolean(leftId && leftId === platformWorkId(right));
}

export function findLocalReferences(references, { keyword, platform, sort, period }, now = Date.now()) {
  const terms = keyword.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const days = { day: 1, week: 7, half_year: 180 }[period];
  const result = references.filter(reference => {
    const searchable = `${reference.title} ${reference.author || ''} ${reference.notes || ''}`.toLowerCase();
    return reference.platform === platform && terms.every(term => searchable.includes(term)) &&
      (!days || reference.publishedAt && reference.publishedAt * 1000 >= now - days * 86400000);
  });
  if (sort === 'like_count_descending') result.sort((a, b) => (b.counts?.likes ?? -1) - (a.counts?.likes ?? -1));
  if (sort === 'time_descending') result.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
  const unique = [];
  for (const work of result) {
    if (!unique.some(other => sameWork(work, other))) unique.push(work);
  }
  return unique;
}

export function syncWechatProducts(products, cards, add = false) {
  const existing = new Map(products.filter(item => item.platform === '视频号' && item.sourceProductId)
    .map(item => [item.sourceProductId, item]));
  let updated = 0;
  const valid = cards.filter(card => card.platform === '视频号' && card.productId);
  for (const card of valid) {
    const product = existing.get(card.productId);
    if (!product || product.market?.retrievedAt > card.retrievedAt) continue;
    product.market = card;
    product.price = card.price;
    product.commission = card.pageCommission;
    updated++;
  }
  return add ? { ...addSelected(products, valid), updated } : { products, added: 0, updated };
}

export function wechatEligibility(card, conditions) {
  const monthly = card.monthly?.replace(/[,，]/g, '').trim().match(/^(\d+(?:\.\d+)?)\s*(万|千|亿)?\+?$/);
  const sales = monthly ? Number(monthly[1]) * ({ 万: 10000, 千: 1000, 亿: 1e8 }[monthly[2]] || 1) : null;
  const limits = [
    [card.price, conditions.priceMin, conditions.priceMax],
    [card.pageCommission, conditions.minCommission],
    [card.shopScore, conditions.minShopScore],
    [sales, conditions.minMonthly]
  ];
  if (card.showcaseStatus === '不可加橱窗') return '未通过';
  for (const [value, min, max] of limits) {
    if (value == null && (Number(min) > 0 || max)) return '待补';
    if (value != null && (value < Number(min || 0) || (max && value > Number(max)))) return '未通过';
  }
  return '通过';
}

export const autoPoolLimit = 3;

export function findPoolProduct(products, card) {
  const keys = productKeys({
    platform: card.platform || '抖音', name: card.title, sourceProductId: card.productId,
    url: card.url, buyinEvidence: card
  });
  return products.find(product => productKeys(product).some(key => keys.includes(key)));
}

// Retain the workspace identity, including any task links, when leaving the pool.
export function addSelected(products, cards, automatic = false, scope = '') {
  const selected = automatic ? cards.slice(0, autoPoolLimit) : cards;
  const incoming = [];
  let restored = 0;
  for (const card of selected) {
    const existing = findPoolProduct(products, card);
    if (existing) {
      if (!automatic && existing.outOfPool) {
        existing.outOfPool = false;
        existing.shelved = false;
        restored++;
      }
      continue;
    }
    const wechat = card.platform === '视频号';
    const reason = [...(card.base || []), ...(card.extras || [])].join('。');
    incoming.push({
      id: crypto.randomUUID(), platform: card.platform || '抖音', sourceProductId: card.productId,
      name: card.title, shop: card.shop, url: card.url, price: card.price,
      commission: wechat ? card.pageCommission : null,
      category: card.category && card.category !== '全部' ? card.category : categories.includes(scope) ? scope : '其他',
      ...(wechat ? { market: card } : { buyinEvidence: card }),
      source: card.source || (automatic ? '百应网页自动选品' : '百应商品库'), verification: '待核验',
      signal: automatic ? '基础筛选通过' : '手动选入',
      reason: reason || '从商品库手动选入'
    });
  }
  const merged = mergeProducts(products, incoming);
  return { products: merged, added: merged.length - products.length + restored };
}
