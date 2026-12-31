import { DiscoveryError } from './request-error.js';
import { evaluateBuyinStrategy, readVideoEvidence } from './buyin-strategy.js';

const categoryQueries = {
  '家居日用': ['收纳盒', '厨房清洁布', '抽纸', '衣物压缩袋'],
  '个护家清': ['家用清洁', '随身护理', '便携手帕纸', '日常清洁耗材'],
  '食品饮料': ['便携零食', '早餐食品', '代餐冲饮', '办公室零食'],
  '宠物用品': ['宠物清洁', '宠物掉毛清理', '宠物外出用品', '宠物日用消耗品'],
  '户外用品': ['便携露营用品', '户外收纳', '随身户外用品', '轻量露营装备']
};

const productionOrder = { ready: 2, needs_material: 1, deferred: 0 };

function threshold(value, fallback, max) {
  if (value === undefined || value === '') return fallback;
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > max) throw new DiscoveryError(400, '选品区间或阈值无效。');
  return n;
}

export function planBuyinSearch(input) {
  const direction = (typeof input?.direction === 'string' ? input.direction.trim().slice(0, 120) : '') ||
    (input?.snapshot ? '混合商品批次' : '');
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
  const productionFilter = input.productionFilter || 'all';
  if (!['all', 'ready', 'ready_or_material'].includes(productionFilter)) throw new DiscoveryError(400, 'AI 制作筛选条件无效。');
  return {
    direction, audience, queries, priceMin, priceMax, productionFilter,
    videoEvidence: readVideoEvidence(input.videoEvidence),
    minCreative: threshold(input.minCreative, 0, 100),
    creativeWeight: threshold(input.creativeWeight, 0, 20),
    demonstrationWeight: threshold(input.demonstrationWeight, 10, 20),
    appealWeight: threshold(input.appealWeight, 10, 20),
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
  const summary = { unique: 0, rejected: 0, incomplete: 0, passed: 0, productionExcluded: 0 };

  if (plan.minCreative) summary.creativeExcluded = 0;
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
        plan.minShopScore > 0 && card.shopScore < plan.minShopScore || card.canAdd === false || card.showcaseStatus === '不可加橱窗') {
      summary.rejected++;
      continue;
    }

    const strategy = evaluateBuyinStrategy(card, plan);
    const productionRank = productionOrder[strategy.production.status];
    if ((plan.productionFilter === 'ready' && productionRank < 2) ||
        (plan.productionFilter === 'ready_or_material' && productionRank < 1)) {
      summary.productionExcluded++;
      continue;
    }
    if (plan.minCreative && strategy.creative.score < plan.minCreative) {
      summary.creativeExcluded++;
      continue;
    }
    const base = [`到手价 ¥${card.price}`, `页面月销 ${card.monthly}`, card.pageCommission != null
      ? `页面佣金 ${card.pageCommission}%` : `团长佣金 ${card.leaderCommission}%`,
    card.platform === '视频号' ? card.showcaseStatus : card.canAdd ? '显示可加选品车' : '推广资格待核验'];
    if (card.shopScore != null) base.push(`店铺 ${card.shopScore} 分`);
    const { score, extras, breakdown } = scoreProduct(card, plan, strategy, monthly, commission);
    candidates.push({ ...card, score, breakdown, base, extras, strategy });
    summary.passed++;
  }
  candidates.sort((a, b) => (plan.demonstrationWeight
    ? productionOrder[b.strategy.production.status] - productionOrder[a.strategy.production.status] : 0) ||
    b.score - a.score || (buyinCount(b.monthly) ?? 0) - (buyinCount(a.monthly) ?? 0));
  return { candidates, summary };
}

function scoreProduct(card, plan, strategy, monthly, commission) {
  const productionRank = productionOrder[strategy.production.status];
  const extras = [];
  const breakdown = {
    月销: Math.min(30, Math.log10(monthly + 1) * 7),
    佣金: Math.min(25, commission * 1.25),
    店铺: (card.shopScore ?? 0) * (card.platform === '视频号' ? 3 : 0.15)
  };
  if (plan.demonstrationWeight) {
    extras.push(strategy.production.label);
    breakdown.制作 = plan.demonstrationWeight * productionRank / 2;
  }
  if (plan.creativeWeight) {
    breakdown.创意潜力 = plan.creativeWeight * strategy.creative.score / 100;
    extras.push('创意潜力 '+strategy.creative.score+' · '+strategy.creative.templates[0]);
  }
  if (plan.appealWeight && strategy.appeal.score !== null) {
    extras.push(strategy.appeal.label);
    breakdown.吸引力 = plan.appealWeight * strategy.appeal.score;
  }
  if (plan.replenishmentWeight && strategy.replenishment.level === 'high') {
    extras.push(strategy.replenishment.label);
    breakdown.复购 = plan.replenishmentWeight;
  }
  if (plan.audienceWeight && strategy.audience.matched) {
    extras.push(strategy.audience.label);
    breakdown.受众 = plan.audienceWeight;
  }
  const score = Math.round(Object.values(breakdown).reduce((sum, n) => sum + n, 0));
  return { score, extras, breakdown };
}

const defaultPlan = planBuyinSearch({ direction: '商品库' });

// Catalog scores are independent of the eligibility gates. Missing core metrics stay unscored.
export function catalogScore(card, plan = defaultPlan) {
  const monthly = buyinCount(card.monthly);
  const commission = card.pageCommission ?? card.leaderCommission;
  if (!card.title || monthly === null || !Number.isFinite(commission)) return null;
  return scoreProduct(card, plan, evaluateBuyinStrategy(card, plan), monthly, commission).score;
}
