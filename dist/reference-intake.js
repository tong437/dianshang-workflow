import { sameWork } from './model.js';

export const referencePurposes = [['', '未标注'], ['hook', '开头'], ['demo', '演示'], ['question', '购买疑问']];
export const purposeName = key => referencePurposes.find(([value]) => value === key)?.[1] || '未标注';
export const maxCandidates = 200;
const platformNames = { douyin: '抖音', xhs: '小红书', 抖音: '抖音', 小红书: '小红书' };
const str = (value, limit = 180) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const integer = value => {
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) return undefined;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN;
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
};
function publishedAt(value) {
  const text = value instanceof Date ? value.toISOString().slice(0, 19) : str(value, 40);
  if (!/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(text)) return undefined;
  const local = text.replaceAll('/', '-').replace(/^(\d{4})-(\d{1,2})-(\d{1,2})/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`).replace(' ', 'T');
  const ms = Date.parse(local.length === 10 ? local + 'T00:00:00+08:00' : /(?:Z|[+-]\d{2}:?\d{2})$/.test(local) ? local : local + '+08:00');
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : undefined;
}
function officialWork(platform, raw) {
  try {
    const url = new URL(str(raw, 2400));
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
    const host = platform === '抖音' ? 'douyin.com' : 'xiaohongshu.com';
    if (url.hostname !== host && !url.hostname.endsWith('.' + host)) return;
    const parts = platform === '抖音'
      ? url.pathname.match(/^\/(video|note)\/(\d{5,24})\/?$/)
      : url.pathname.match(/^\/(explore|discovery\/item)\/([a-f\d]{24})\/?$/i);
    if (parts) {
      url.hash = '';
      if (platform === '抖音') url.search = '';
      else for (const key of [...url.searchParams.keys()]) {
        if (!['xsec_token', 'xsec_source'].includes(key)) url.searchParams.delete(key);
      }
      return { url: url.href, workId: parts[2].toLowerCase(), pathType: parts[1] };
    }
  } catch {}
}

export function parseCandidateRows(rows) {
  const header = rows.findIndex(row => Array.isArray(row) && row.includes('平台') && row.includes('作品链接'));
  if (header < 0) throw new Error('作品表需要「平台」和「作品链接」两列。');
  if (rows.length - header - 1 > 3000) throw new Error('请拆分作品表，每次最多读取 3000 行。');
  const headers = rows[header];
  const get = (row, ...names) => names.map(name => row[headers.indexOf(name)]).find(v => v !== null && v !== undefined && v !== '');
  let invalid = 0, read = 0;
  const items = [];
  for (const row of rows.slice(header + 1)) {
    if (!row?.some(v => v !== null && v !== undefined && v !== '')) continue;
    read++;
    const platformKey = str(get(row, '平台')).toLowerCase();
    const platform = Object.hasOwn(platformNames, platformKey) ? platformNames[platformKey] : '';
    const work = platform && officialWork(platform, get(row, '作品链接'));
    // Worksheet numbers lose precision for long platform IDs. The original URL is authoritative.
    const explicitId = str(get(row, '作品ID', '作品 ID')).toLowerCase();
    if (!work || (explicitId && explicitId !== work.workId)) { invalid++; continue; }
    const counts = {};
    for (const [key, cols] of Object.entries({
      likes: ['点赞数', '点赞'], comments: ['平台评论数', '评论数'], views: ['播放量', '播放数'],
      collects: ['收藏数'], shares: ['分享数']
    })) {
      const val = integer(get(row, ...cols));
      if (val !== undefined) counts[key] = val;
    }
    const rawType = str(get(row, '媒体类型', '内容类型')).toLowerCase();
    const contentType = work.pathType === 'note' || /^(image|images|图文|图片)$/.test(rawType) ? 'image'
      : /^(video|视频)$/.test(rawType) || work.pathType === 'video' ? 'video' : undefined;
    items.push({ url: work.url, workId: work.workId, platform, contentType,
      title: str(get(row, '标题', '描述', '作品描述'), 160) || '未附标题的作品',
      author: str(get(row, '作者'), 120), publishedAt: publishedAt(get(row, '发布时间')),
      keywords: [str(get(row, '关键词', '来源', '来源关键词'), 100)].filter(Boolean),
      counts, origin: '作品表导入', metricsSource: '作品表记录 · 未核对原页' });
  }
  return { items, invalid, read };
}

export function mergeCandidates(existing, incoming, limit = maxCandidates) {
  const out = [...existing];
  let added = 0, merged = 0, overflow = 0;
  for (const item of incoming) {
    const index = out.findIndex(other => sameWork(other, item));
    if (index !== -1) {
      const old = out[index];
      const url = old.url.includes('xsec_token=') && !item.url.includes('xsec_token=') ? old.url : item.url;
      const purposes=old.searchPurposes||item.searchPurposes?
        {searchPurposes:[...new Set([...(old.searchPurposes||['product']),...(item.searchPurposes||['product'])])]}:{};
      out[index] = { ...old, ...item, ...purposes, url, publishedAt: item.publishedAt ?? old.publishedAt,
        contentType: item.contentType ?? old.contentType, counts: { ...old.counts, ...item.counts },
        keywords: [...new Set([...(old.keywords || []), ...(item.keywords||[])])].slice(0, 12) };
      merged++;
    } else if (out.length >= limit) overflow++;
    else { out.push(item); added++; }
  }
  return { items: out, added, merged, overflow };
}

export function filterCandidates(items, { period = 'all', sort = 'recent', platform = 'all', type = 'all', keyword = '' } = {}, now = Date.now()) {
  const days = { month: 30, quarter: 90 }[period];
  const terms = keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(item => (platform === 'all' || item.platform === platform) &&
    (type === 'all' || item.contentType === type) &&
    (!days || (item.publishedAt > 0 && item.publishedAt * 1000 >= now - days * 86400000)) &&
    terms.every(term => [item.title, item.author, ...(item.keywords || [])].join(' ').toLowerCase().includes(term)))
    .sort((a, b) => (sort === 'likes' ? (b.counts?.likes ?? -1) - (a.counts?.likes ?? -1) :
      sort === 'comments' ? (b.counts?.comments ?? -1) - (a.counts?.comments ?? -1) : 0) ||
      (b.publishedAt || 0) - (a.publishedAt || 0));
}

export function makeEditorialDraft(product, references) {
  const facts = '商品名称来自当前任务。具体规格、性能、价格与优惠需用包装、商品详情或实测核对，未核对不作为结论。';
  const support = [
    ['hook', '开头'], ['demo', '演示'], ['question', '购买疑问']
  ].map(([key, label]) => {
    const note = references.find(r => r.purpose === key && r.notes?.trim())?.notes;
    return `${label}：${note ? '结构观察（非商品事实）｜' + str(note, 160).replace(/\s+/g, ' ') : '待补参考或手动确认。'}`;
  }).join('\n');
  const title = (product.name || '当前商品').slice(0, 42);
  if (product.platform !== '小红书') return {
    title: title + ' · 使用场景实拍', facts, audience: '使用人群和具体场景待确认',
    outline: support, hookA: '先拍一个真实使用痛点', hookB: '先展示使用动作，再交代场景',
    middle: '用实物完成一次连续演示', close: '说明适用条件和购买前要核对的信息',
    scene1Asset: '自拍场景或真实使用动作', scene1Basis: '真实使用场景 · 待拍',
    scene2Asset: '自有商品实拍和连续演示', scene2Basis: '实际演示 · 待拍',
    scene3Asset: '实拍包装标注或商品详情', scene3Basis: '适用条件及规格 · 待核对'
  };
  const wardrobe = /Color\s*Flora|白茸云领|马甲/.test(title);
  return {
    title: wardrobe ? '毛领马甲，厚内搭好叠穿吗？' : title + ' · 买前参考', facts,
    audience: wardrobe ? '想确认毛领马甲版型与叠穿空间的人' : '正在比较商品、需要真实使用证据的人',
    outline: support,
    ...Object.fromEntries((wardrobe ? [
      ['厚内搭好叠穿吗？', '自有上身封面', '待拍，未实测不下判断'],
      ['正面和侧面版型', '同一尺码的正侧面实拍', '待记录试穿者身高、尺码及内搭'],
      ['薄内搭和厚内搭有何区别', '同一机位分别拍两组内搭', '待实测活动空间'],
      ['毛领与衣身细节', '领口、袖窿和下摆近照', '待核对面料及填充物标示'],
      ['买之前量哪里', '实物平铺与尺码表', '待核对实测与尺码表']
    ] : [
      ['先提出一个购买问题', '自有封面图', '待确认受众与场景'], ['实际使用场景', '自有场景图', '待拍'],
      ['关键步骤或对比', '实拍过程', '待实测'], ['商品细节', '实拍细节', '待核对商品资料'],
      ['购买前核对项', '自有记录', '待核对适用条件']
    ]).flatMap(([text, asset, basis], i) => [[`page${i + 1}Text`, text], [`page${i + 1}Asset`, asset], [`page${i + 1}Basis`, basis]]))
  };
}

export function noteMarkdown(draft, references) {
  const lines = ['# ' + draft.title, '', '小红书 · 五页图文草稿 / 未发布', '', draft.audience || '', draft.facts || '', draft.outline || ''];
  for (let n = 1; n <= 5; n++) lines.push('', `## 第 ${n} 页`, draft[`page${n}Text`] || '待补文案', '素材｜' + (draft[`page${n}Asset`] || '待补'), '依据｜' + (draft[`page${n}Basis`] || '待核对'));
  lines.push('', '## 结构参考（不作发布素材）', ...references.map(r => `- ${purposeName(r.purpose)} · ${r.title} · ${r.url} · ${r.notes || '待拆解'}`));
  return lines.join('\n') + '\n';
}

// Propose a reusable treatment, not a description of unobserved frames.
export function suggestReference(work = {}) {
  const transcript = String(work.transcript || '').trim();
  const text = transcript || String(work.title || '').trim();
  const scene = text.match(/洗手台|厨房|书桌|宿舍|浴室|车内/)?.[0] || '';
  const action = /抽取|单手|挂起来|顺手|安装|连续|挂抽测评/.test(text);
  const packageCue = /包装|提装|开箱|规格|挂抽|抽纸/.test(text);
  return {
    status: transcript ? '逐字稿线索 · 画面待看片' : '根据标题或文案推测 · 待看片',
    scene, action, packageCue,
    hook: scene ? `试用「${scene}」做开场场景，用自己的商品画面说明问题。` :
      packageCue ? '试用商品包装或外观特写开场，尽早交代是什么商品。' : '试用买前提问开场，尽早交代是什么商品。',
    demo: action ? '若有自己的实拍，试着把使用动作连续拍清；没有则改用商品事实卡。' :
      '用自己的实物细节或已核对商品事实做正文，不把对标卖点照搬。'
  };
}
