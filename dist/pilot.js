import { purposeName } from './reference-intake.js';
export const referenceRelations = [['', '未确认'], ['same', '同款 SKU'], ['category', '同类 / 同系列'], ['structure', '仅借鉴结构']];

export function isPaperPilot(product) {
  return product?.platform === '抖音' && /维达.*线条小狗.*(?:悬挂|挂抽)/.test(product.name);
}

export const paperReferences = [
  ['7714979653382933803', '维达线条小狗悬挂式抽纸 · 开学季', 'category', '标题以开学场景切入。我方可自行拍宿舍小空间，不沿用标题中的抽数和提数。'],
  ['7693444485921535680', '线条小狗包装与家庭囤纸', 'category', '文案以家庭备货切入。我方可用自己的订单与外包装核对实际到手信息，不复述其规格和体验。'],
  ['7715553931174120747', '悬挂抽纸的厨房与洗手台场景', 'structure', '文案列出使用地点。我方只选一个真实场景拍完整动作，不引用原话或原素材。']
].map(([workId, title, relation, notes]) => ({
  workId, title, relation, notes, url: 'https://www.douyin.com/video/' + workId,
  platform: '抖音', origin: '公开索引 · 标题/文案初筛', contentType: 'video'
}));

export const paperDraft = Object.freeze({
  title: '洗手台太挤？给纸巾换个位置',
  audience: '洗手台台面较小、想把纸巾放在顺手位置的人。',
  facts: '选品任务标题将它标为维达线条小狗超韧 Plus 悬挂抽纸，仅作为候选身份。实物包装、挂法、规格、价格及推广资格待核对。本稿不写抽数、层数、湿水韧性或优惠。',
  outline: '对标准备：从公开文案借鉴“小空间场景”，不搬运画面或口播。实际拍摄前先拿同一款商品核对包装和挂法，再完成一次连续抽取演示。没有实拍证据，不写实测结论。',
  hookA: '洗手台太挤？纸巾一定要放台面吗？',
  hookB: '洗完手找纸巾？先给它找个顺手的位置。',
  middle: '镜头先给到实物挂位，再拍一次真实抽取。',
  close: '先看看自家有没有合适的挂位，再核对包装规格。'
});

export function pilotScenes(draft, opening = 'A') {
  return [
    { start: 0, end: 3, text: draft[opening === 'B' ? 'hookB' : 'hookA'], shot: '自拍洗手台或伸手取纸', basis: '自家台面和动线 · 待拍' },
    { start: 3, end: 9, text: draft.middle, shot: '自拍包装、挂位和一次抽取', basis: '实际包装和抽取动作 · 待拍' },
    { start: 9, end: 15, text: draft.close, shot: '自拍挂位与包装标注', basis: '自家挂点和包装标签 · 待核对' }
  ].map((scene, i) => ({ ...scene,
    shot: draft[`scene${i + 1}Asset`] || (draft === paperDraft ? scene.shot : '待补自有或授权素材'),
    basis: draft[`scene${i + 1}Basis`] || (draft === paperDraft ? scene.basis : '待核对证据')
  }));
}

export function parseReferenceCounts(data) {
  const counts = {};
  for (const key of ['views', 'likes', 'collects', 'comments', 'shares']) {
    const raw = String(data.get(key) ?? '').trim();
    if (!raw) continue;
    const count = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(count)) throw new Error('互动数据请填写非负整数，未知可留空。');
    counts[key] = count;
  }
  return counts;
}

export function isSameProductVideoSample(reference, task) {
  return reference.taskId === task.id && (!task.creativeId || reference.id !== task.creativeId) &&
    reference.platform === '抖音' && reference.relation === 'same' &&
    reference.contentType !== 'image' && Boolean(reference.metricsSource?.trim()) &&
    Number.isSafeInteger(reference.counts?.views) && reference.counts.views > 0 &&
    ['likes', 'comments', 'collects', 'shares'].some(key => Number.isSafeInteger(reference.counts[key]));
}

export function referenceSnapshot(references) {
  return references.filter(item => item.selected)
    .map(({ id, title, url, relation, purpose, notes }) => ({ id, title, url, relation, purpose, notes }));
}

export function pilotMarkdown(draft, opening, references) {
  const lines = ['# ' + draft.title, '', '抖音 · 15 秒 · 创作简报 / 未发布', '', '## 目标人群与场景', draft.audience,
    '', '## 商品事实与待核对项', draft.facts, '', '## 创作提示', draft.outline,
    '', '## 两个原创开头', '- A：' + draft.hookA, '- B：' + draft.hookB, '', '## 分镜（当前开头 ' + opening + '）'];
  for (const scene of pilotScenes(draft, opening)) {
    lines.push('', '### ' + scene.start + '–' + scene.end + ' 秒', '- 字幕草案：' + scene.text,
      '- 素材计划：' + scene.shot, '- 依据：' + scene.basis);
  }
  lines.push('', '## 已采用的结构参考（仅研究，不作成片素材）');
  if (!references.length) lines.push('尚未采用对标。');
  for (const ref of references) lines.push('- ' + ref.title + ' · ' + ref.url + (ref.purpose ? ' · ' + purposeName(ref.purpose) : '') + ' — ' + (ref.notes || '待拆解'));
  return lines.join('\n') + '\n';
}
