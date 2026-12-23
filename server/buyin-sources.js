import { DiscoveryError } from './request-error.js';
import { sourceCategories, sourceBoards, sourcePeriods, sourceGenres, validSubcategory } from '../browser-extension/source-options.js';

const origin = 'https://buyin.jinritemai.com';
export const buyinSources = {
  category: { label: '选品广场', url: origin + '/dashboard/merch-picking-library', maxAge: 6 * 3600000 },
  rank: { label: '联盟榜单', url: origin + '/dashboard/merch-picking-hall/rank', maxAge: 3600000 },
  hot: { label: '热点趋势', url: origin + '/dashboard/merch-picking-utils/hot-spot', maxAge: 3600000 },
  peer: { label: '同行跟选', url: origin + '/dashboard/merch-talent-subscription', maxAge: 6 * 3600000 }
};

export function sourceQuery(input) {
  const kind = input?.kind;
  if (!Object.hasOwn(buyinSources, kind)) throw new DiscoveryError(400, '百应来源无效。');
  const category = typeof input.category === 'string' ? input.category.trim() : '';
  const subcategory = typeof input.subcategory === 'string' ? input.subcategory.trim() : '';
  if (!sourceCategories.includes(category || '全部') || !validSubcategory(subcategory) || kind === 'category' && (!category || category === '全部')) {
    throw new DiscoveryError(400, '请选择有效的百应类目。');
  }
  const query = { kind, category: kind === 'peer' ? '全部' : category || '全部',
    subcategory: kind === 'category' ? subcategory : '' };
  if (kind === 'category' && input.keyword != null) {
    if (typeof input.keyword !== 'string' || input.keyword.trim().length > 60 || /[\r\n]/.test(input.keyword)) {
      throw new DiscoveryError(400, '类目内关键词需为单行，最多 60 个字符。');
    }
    if (input.keyword.trim()) query.keyword = input.keyword.trim();
  }
  if (kind === 'rank') {
    const { board, period, genre } = input;
    if (!sourceBoards.includes(board) || !sourcePeriods.includes(period) || !sourceGenres.includes(genre)) {
      throw new DiscoveryError(400, '榜单、时间或体裁无效。');
    }
    Object.assign(query, { board, period, genre });
  }
  return query;
}

export function sourceLabel(query) {
  return [buyinSources[query.kind].label, query.board, query.category, query.subcategory, query.keyword && `搜索「${query.keyword}」`, query.period, query.genre]
    .filter(Boolean).join(' · ');
}
