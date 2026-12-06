import { DiscoveryError } from './request-error.js';

const categoryQueries = {
  '家居日用': ['收纳盒', '厨房清洁布', '抽纸', '衣物压缩袋'],
  '个护家清': ['家用清洁', '随身护理', '便携手帕纸', '日常清洁耗材'],
  '食品饮料': ['便携零食', '早餐食品', '代餐冲饮', '办公室零食'],
  '宠物用品': ['宠物清洁', '宠物掉毛清理', '宠物外出用品', '宠物日用消耗品'],
  '户外用品': ['便携露营用品', '户外收纳', '随身户外用品', '轻量露营装备']
};

const contentSignals = {
  demonstration: /收纳|清洁|压缩|防水|便携|折叠|照明|修剪|去污|耐磨|撕|湿水/,
  replenishment: /纸巾|手帕纸|湿巾|清洁剂|垃圾袋|洗衣液|替换装|消耗品|冲饮|零食|宠物粮/
};

function threshold(value, fallback, max) {
  if (value === undefined || value === '') return fallback;
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > max) throw new DiscoveryError(400, '选品区间或阈值无效。');
  return n;
}

export function planBuyinSearch(input) {
  const direction = typeof input?.direction === 'string' ? input.direction.trim().slice(0, 120) : '';
  if (!direction) throw new DiscoveryError(400, '请选择类目或填写选品方向。');
  const audience = typeof input?.audience === 'string' ? input.audience.trim().slice(0, 100) : '';
  const explicit = direction.split(/[、，,；;\n]+/).map(term => term.trim()).filter(Boolean);
  const knownTerms = /手帕纸巾|收纳盒|清洁布|纸巾|湿巾|压缩袋|垃圾袋|折叠灯|露营灯|保温杯|洗衣液|宠物湿巾/;
  const generic = explicit.length === 1 ? direction.match(knownTerms)?.[0] : '';
  const keywords = categoryQueries[direction] || [...explicit, ...(generic && generic !== direction ? [generic] : [])];
  const queries = [...new Set(keywords)].slice(0, 4);
  const priceMin = threshold(input.priceMin, 5, 100000);
  const priceMax = threshold(input.priceMax, 100, 100000);
  if (priceMin > priceMax) throw new DiscoveryError(400, '最低到手价不能超过最高到手价。');
  return {
    direction, audience, queries, priceMin, priceMax,
    demonstrationWeight: threshold(input.demonstrationWeight, 10, 20),
    replenishmentWeight: threshold(input.replenishmentWeight, 10, 20),
    audienceWeight: threshold(input.audienceWeight, 10, 20),
    minMonthly: threshold(input.minMonthly, 100, 100000000),
    minCommission: threshold(input.minCommission, 5, 100),
    minShopScore: threshold(input.minShopScore, 85, 100)
  };
}

export function buyinCount(value) {
  const matched = typeof value === 'string' && value.replace(/[,，]/g, '').trim().match(/^(\d+(?:\.\d+)?)\s*(万|千|亿)?\+?$/);
  if (!matched) return null;
  return Number(matched[1]) * ({ 亿: 1e8, 万: 1e4, 千: 1e3 }[matched[2]] || 1);
}

export function rankBuyinProducts(cards, plan, { allowUnknownEligibility = false } = {}) {
  const seen = new Set();
  const candidates = [];
  const summary = { unique: 0, rejected: 0, incomplete: 0, passed: 0 };
  const audienceTerms = plan.audience.match(/[\p{L}\p{N}]+/gu)?.filter(term => term.length >= 2) || [];

  for (const card of cards) {
    const key = card.productId || card.url || `${card.title}|${card.shop}`;
    if (seen.has(key)) continue;
    seen.add(key);
    summary.unique++;
    const monthly = buyinCount(card.monthly);
    const commission = card.pageCommission ?? card.leaderCommission;
    if (!Number.isFinite(card.price) || monthly === null || !Number.isFinite(commission) ||
        plan.minShopScore > 0 && !Number.isFinite(card.shopScore) || !allowUnknownEligibility && card.canAdd == null) {
      summary.incomplete++;
      continue;
    }
    if (card.price < plan.priceMin || card.price > plan.priceMax || monthly < plan.minMonthly || commission < plan.minCommission ||
        plan.minShopScore > 0 && card.shopScore < plan.minShopScore || card.canAdd === false) {
      summary.rejected++;
      continue;
    }

    const base = [`百应到手价 ¥${card.price}`, `页面月销 ${card.monthly}`, card.pageCommission != null
      ? `页面佣金 ${card.pageCommission}%` : `团长佣金 ${card.leaderCommission}%`,
    card.canAdd ? '显示可加选品车' : '推广资格待核验'];
    if (card.shopScore != null) base.push(`店铺 ${card.shopScore} 分`);
    const extras = [];
    const content = card.title;
    let bonus = 0;
    if (plan.demonstrationWeight && contentSignals.demonstration.test(content)) {
      extras.push('标题卖点适合做实拍演示');
      bonus += plan.demonstrationWeight;
    }
    if (plan.replenishmentWeight && contentSignals.replenishment.test(content)) {
      extras.push('品类具备日常消耗或复购潜力');
      bonus += plan.replenishmentWeight;
    }
    const matched = audienceTerms.find(term => content.includes(term));
    if (matched && plan.audienceWeight) {
      extras.push(`标题命中目标人群或场景「${matched}」`);
      bonus += plan.audienceWeight;
    }
    const score = Math.round(Math.min(30, Math.log10(monthly + 1) * 7) +
      Math.min(25, commission * 1.25) + (card.shopScore ?? 0) * 0.15 + bonus);
    candidates.push({ ...card, score, base, extras });
    summary.passed++;
  }
  candidates.sort((a, b) => b.score - a.score || (buyinCount(b.monthly) ?? 0) - (buyinCount(a.monthly) ?? 0));
  return { candidates: candidates.slice(0, 12), summary };
}
