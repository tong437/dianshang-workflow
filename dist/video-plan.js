export const videoSlots = [
  { key: 'hookA', label: '开头 A', start: 0, duration: 3 },
  { key: 'hookB', label: '开头 B', start: 0, duration: 3 },
  { key: 'middle', label: '共用演示', start: 3, duration: 6 },
  { key: 'close', label: '共用收尾', start: 9, duration: 6 }
];

export function videoTimeline(variant, plan) {
  if (variant !== 'A' && variant !== 'B') throw new Error('无效的开头版本。');
  if (plan?.order) {
    let elapsed=0;
    return ['hook'+variant,...plan.order].map(key=>{
      const {duration,label}=plan.shots[key];
      const start=elapsed;
      elapsed=Math.round((start+duration)*10)/10;
      return {key,label,start,duration};
    });
  }
  if (plan?.timing) {
    const { opening, middle, close, order } = plan.timing;
    const hook = variant === 'A' ? 'hookA' : 'hookB';
    let start = 0;
    return [hook, ...order].map(key => {
      const duration = key === hook ? opening : key === 'middle' ? middle : close;
      const item = { key, start: Math.round(start * 1000) / 1000, duration, label: videoSlots.find(s => s.key === key).label };
      start += duration;
      return item;
    });
  }
  return videoSlots.filter(slot => slot.key !== (variant === 'A' ? 'hookB' : 'hookA'));
}

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export function createVideoPlan(brief) {
  brief ||= {};
  return {
    title: clean(brief.title, 120),
    shots: Object.fromEntries(videoSlots.map(({ key }, i) => {
      const n = Math.max(i, 1);
      return [key, {
        visual: clean(brief[`scene${n}Asset`], 350),
        narration: clean(brief[key], 180),
        caption: clean(brief[key], 120),
        evidence: clean(brief[`scene${n}Basis`], 350),
        confirmed: false, pictureId: '', voiceId: ''
      }];
    }))
  };
}

export function normalizeVideoPlan(input, assets) {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  const binding = (id, type) => {
    if (!id) return '';
    const file = byId.get(id);
    if (!file || (type === 'voice' ? file.kind !== 'voice' : !['image', 'video'].includes(file.kind))) {
      throw new Error('有素材绑定无效，请重新选择当前任务中的文件。');
    }
    return id;
  };
  return {
    title: clean(input?.title, 120),
    shots: Object.fromEntries(videoSlots.map(({ key }) => {
      const raw = input?.shots?.[key] || {};
      return [key, { visual: clean(raw.visual, 350), narration: clean(raw.narration, 180),
        caption: clean(raw.caption, 120), evidence: clean(raw.evidence, 350), confirmed: raw.confirmed === true,
        pictureId: binding(raw.pictureId, 'picture'), voiceId: binding(raw.voiceId, 'voice') }];
    }))
  };
}

export function videoBlockers(plan, assets, variants = ['A', 'B']) {
  const byId = new Map(assets.map(asset => [asset.id, asset]));
  const timeline = [...new Map(variants.flatMap(videoTimeline).map(slot => [slot.key, slot])).values()];
  const blockers = plan?.title ? [] : ['请填写制作标题。'];
  for (const slot of timeline) {
    const shot = plan?.shots?.[slot.key] || {};
    if (!shot.visual || !shot.narration || !shot.caption) blockers.push(slot.label + '缺画面计划、口播或字幕。');
    const picture = byId.get(shot.pictureId);
    if (!picture) blockers.push(slot.label + '缺画面素材。');
    if (picture?.kind === 'video' && picture.duration + 0.1 < slot.duration) {
      blockers.push(slot.label + '的视频短于 ' + slot.duration + ' 秒，请补足录像或改用本段适用的实拍照片。');
    }
    const voice = byId.get(shot.voiceId);
    if (!voice) blockers.push(slot.label + '缺口播录音。');
    if (voice?.duration > slot.duration + 0.1) blockers.push(slot.label + '的口播超过 ' + slot.duration + ' 秒，请缩短录音。');
    if (!shot.confirmed || !shot.evidence) blockers.push(slot.label + '的依据还未确认。');
  }
  return blockers;
}
