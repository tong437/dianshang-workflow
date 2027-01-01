// Seconds in the edit, never wall-clock offsets in an uploaded reference.
export const effects={none:'留白',glass:'碎窗声画特效',swish:'掠过',tap:'轻触',rustle:'包装摩擦',steps:'脚步',siren:'远处警笛',pop:'揭晓'};
export const scores={none:'不铺音乐',curious:'轻快悬念',chase:'紧张追逐'};
export const joins={cut:'直切',flash:'闪白',fade:'淡入'};
export function autoFinish(archive,beats,product=''){
  const spoken=beats.filter(b=>archive.shots[b.index].dialogue);
  const mode=spoken.length?spoken.every(b=>archive.shots[b.index].delivery==='对镜'&&archive.shots[b.index].dialogue.length<=Math.ceil((b.end-b.start)*5))?'sync':'voice':'none';
  const shots=beats.map(b=>{
    const s=archive.shots[b.index],v=b.direction||s.action;
    let effect=/警车|警笛/.test(v)?'siren':/碎裂|碎玻璃|裂开|破窗/.test(v)?'glass':
      /包装袋|袋口|薄袋|封口/.test(v)?'rustle':/走近|跑|脚步/.test(v)?'steps':
      /拿|提起|握|捏|按下|触碰/.test(v)?'tap':/变身|出现|揭晓|变成/.test(v)?'pop':/转身|飞|掠过/.test(v)?'swish':'none';
    if(effect==='tap'&&/零食|猫耳朵|纸巾|包装袋|薯片|袋装/.test(product))effect='rustle';
    const duration=b.end-b.start;
    return {line:s.dialogue||'',effect,at:Math.round(Math.min(duration*.38,effect==='glass' ? .33 : effect==='rustle' ? 1.08 : .55)*100)/100,
      join:b.reset?'fade':effect==='glass'?'flash':'cut'};
  });
  // Leave room for dialogue and distinct foreground sounds.
  const music=archive.soundtrack??(mode!=='none'||shots.some(s=>s.effect==='glass')?'none':
    shots.some(s=>s.effect==='siren')?'chase':'curious');
  return {mode,music,shots};
}
export function validateFinish(input,base){
  if(!input||!['voice','sync','none'].includes(input.mode)||!Object.hasOwn(scores,input.music)||
    !Array.isArray(input.shots)||input.shots.length!==base.beats.length)throw Error('声音和镜头数量不匹配。');
  const shots=input.shots.map((s,i)=>{
    const b=base.beats[i];
    if(!s||!Object.hasOwn(joins,s.join)||!Object.hasOwn(effects,s.effect)||!Number.isFinite(s.at)||s.at<0||s.at>=b.end-b.start||
      typeof s.line!=='string'||s.line.length>180||/[<>「」\p{Cc}]/u.test(s.line))throw Error('请检查第 '+(i+1)+' 镜的台词和声音时间。');
    if(typeof s.effect!=='string'||typeof s.join!=='string'||typeof input.music!=='string')throw Error('声音选项有误。');
    const line=input.mode==='none'||b.start<base.replay?'':s.line.trim();
    if(input.mode==='sync'&&line.replace(/\p{P}|\s/gu,'').length>Math.ceil((b.end-b.start)*5))throw Error('第 '+(i+1)+' 镜台词过长，请改用旁白或缩短。');
    return {line,effect:s.effect,at:s.at,join:s.join};
  });
  const text=shots.map(s=>s.line).join('');
  if(input.mode!=='none'&&(!text||text.length>600))throw Error('请提供 1–600 字口播，或选纯剧情。');
  return {mode:input.mode,music:input.music,shots};
}
