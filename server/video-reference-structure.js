const round = n => Math.round(n * 10) / 10;
const stamp = (h, m, s) => Number(h || 0) * 3600 + Number(m) * 60 + Number(s.replace(',', '.'));
const classify = text => {
  if (/下单前|购买前|最后|总结|记得|适合谁|提醒|注意/.test(text)) return 'check';
  if (/测试|实测|试用|测评|抽一张|连续|单手|实际怎么用|一步|挂到|使用时/.test(text)) return 'demo';
  if (/为什么|解决|不占|节省|好处|原因|亮点|卖点/.test(text)) return 'reason';
  if (/开箱|包装|外观|拆开|规格|商品细节/.test(text)) return 'product';
  if (/你是不是|怎么|为什么|遇到|困扰|怎么办|太挤/.test(text)) return 'problem';
  return 'other';
};
export const roleName = { product:'商品展示', demo:'使用演示', reason:'购买理由', check:'买前提醒', problem:'使用问题', other:'过渡' };

const frameRole = text => {
  if (/执行标准|产品名称|产品编号|主要原料|责任单位|卫生标准|抽取式纸面巾/.test(text)) return 'product';
  if (/测一下|做个测试|揉搓|撕扯|湿水|遇水|扯一张|往下抽|抽出来|抽取动作|轻轻一拉|撕开|挂起来|挂在|挂钩|沾水/.test(text)) return 'demo';
  const role = classify(text);
  if (role !== 'other') return role;
  if (text.length <= 16 && /(?:挂抽|悬挂抽纸)$/.test(text)) return 'product';
  if (/开箱|到手|拆箱|包装|外观|线条小狗|规格|这款|这箱|[一二两三四五六七八九十\d]小?袋|[一二两三四五六七八九十\d]大?提/.test(text)) return 'product';
  if (/还不错|方便|省地方|够用|不容易/.test(text)) return 'reason';
  return 'other';
};

export function extractReferenceStructure(reference = {}) {
  const media = reference.mediaAnalysis;
  const supplied = typeof reference.transcript === 'string' ? reference.transcript.trim() : '';
  if(!supplied && media?.windows?.length){
    const subtitles=media.transcript?extractReferenceStructure({transcript:media.transcript}).beats:[];
    const beats=media.windows.map(({start,end,lines=[],visual,frames=[],reviewed,insights=[]})=>{
      const grouped=list=>list.filter(x=>(x.start+x.end)/2>=start&&(x.start+x.end)/2<end)
        .map(x=>x.text).join(' ');
      const voice=grouped(media.speech||[]), subtitle=grouped(subtitles);
      const cues=[subtitle,voice,...lines].filter(Boolean);
      const text=cues.join(' ');
      let role=frameRole(text);
      if(/下单|多囤|点开|去拍|赶紧买|小黄车|购物车/.test(text)) role='check';
      else if(/测一下|揉搓|撕扯|湿水|湿了水|擦手|吸水|试穿|单手|试用|沾水|展示一下/.test(text)) role='demo';
      else if(/真假|真的还是假的|你是不是|怎么办|困扰|怎么选/.test(text)) role='problem';
      else if(/省地|不占地|方便|厚实|够用|省时|划算|好价|好处/.test(text)) role='reason';
      else if(role==='other' && /挂抽|包装|纸巾|到手|一提|开箱|标签|详情/.test(text)) role='product';
      if(role==='other' && /拆箱|商品|标签|包装/.test(visual)) role='product';
      const evidenceLines=[voice&&'原声转写：'+voice,subtitle&&'字幕：'+subtitle,lines[0]&&'画面文字：'+lines.join(' ').slice(0,220),
        visual&&visual!=='未确定'&&'画面推测：'+visual].filter(Boolean);
      return {role,start,end,weight:end-start,voice,subtitle,visual,lines:evidenceLines,evidenceLines,
        ocr:lines,reviewed,insights,samples:frames.map(({time,pose,visual,available,luma})=>({time,pose,visual,available,...(Number.isFinite(luma)?{luma}:{})}))};
    });
    return {beats,source:'analysis',duration:media.duration,fullDuration:media.fullDuration,cutScan:media.cutScan,
      sampledFrames:media.sampledFrames,hasAudio:media.hasAudio,cutCount:media.scenes?.length||0,
      label:'抖音原片 · 已载入本地拆解（'+(media.speech?.length||0)+' 段原声转写）'};
  }
  const transcript = (supplied || media?.transcript || '').slice(0, 8000);
  if (!transcript) {
    if (media?.scenes?.length) {
      const beats = media.scenes.map(({start,end,lines})=>{
        const cues = lines.map(text=>({text, role:frameRole(text)}));
        const role = ['demo','check','problem','product','reason'].find(r=>cues.some(c=>c.role===r)) || 'other';
        return { role, start, end, weight:end-start, lines,
          evidenceLines:cues.filter(c=>c.role===role).map(c=>c.text) };
      });
      const hasText = beats.some(beat=>beat.lines.length);
      return { source: hasText ? 'ocr' : 'cuts', beats, fullDuration:media.fullDuration,
        duration:media.duration, sampledFrames:media.sampledFrames, hasAudio:media.hasAudio, cutScan:media.cutScan,
        label: hasText ? '抖音原片 · 抽帧文字与镜头节奏' : '抖音原片 · 仅借用切镜节奏，未识别语义' };
    }
    return { source:'title', label:'标题灵感 · 未分析原片', beats:[], message:media?.message };
  }
  const chunks = transcript.replace(/\r/g,'').split(/\n\s*\n/);
  const timed = chunks.flatMap(block => {
    const rows = block.trim().split('\n');
    const idx = rows.findIndex(line => line.includes('-->'));
    if(idx < 0) return [];
    const [a,b] = rows[idx].split('-->').map(value => value.trim().match(/^(?:(\d{2}):)?(\d{2}):(\d{2}[.,]\d{1,3})/));
    if (!a || !b) return [];
    const start = stamp(...a.slice(1)), end = stamp(...b.slice(1));
    const text = rows.slice(idx+1).join(' ').replace(/<[^>]{1,100}>/g,'').slice(0,220);
    return text && end > start ? [{ role:classify(text), text, start, end, weight:end-start }] : [];
  }).sort((a,b)=>a.start-b.start);
  const beats = timed.length ? timed : transcript.split(/(?<=[。！？!?；;])|\n+/).filter(v=>v.trim()).slice(0,40)
    .map(s=>{const text=s.trim().slice(0,220);return {role:classify(text),text,weight:Math.max(1,[...text].length)}});
  return { source: timed.length ? 'timed' : 'transcript',
    label: timed.length ? (supplied ? '带时间字幕 · 借用讲解节奏，不推断画面切点' : '抖音原片 · 内嵌字幕')
      : '逐字稿 · 借用讲解顺序，时长为重新编排', beats };
}

export function scheduleReference(structure) {
  if (structure.source === 'title') return null;
  const beats = structure.beats;
  if (!beats.length) return null;
  const first = beats.find(b=>b.role!=='other')?.role || 'problem';
  const demo = beats.findIndex(b=>b.role==='demo'), product = beats.findIndex(b=>b.role==='product');
  const mode = first==='demo' || (demo>=0 && (product<0||demo<product)) ? 'demo' : first==='product' ? 'product' : 'problem';
  const tail = beats.slice(1);
  const check = tail.findIndex(b=>b.role==='check');
  const core = tail.findIndex(b=>['demo','product','reason'].includes(b.role));
  const order = check>=0 && core>=0 && check<core ? ['close','middle'] : ['middle','close'];
  let opening = mode==='demo' ? 2.4 : mode==='product' ? 3.4 : 3;
  let middle = mode==='demo' ? 8 : mode==='product' ? 5.4 : 7;
  if (['ocr','cuts','analysis'].includes(structure.source) && beats.length>=2) {
    const total = structure.duration;
    const early = beats.slice(0,3).map(b=>b.weight).sort((a,b)=>a-b);
    const cadence = early[Math.floor((early.length-1)/2)];
    opening = round(Math.min(4, Math.max(2.2, 0.65*beats[0].end+0.35*cadence)));
    const closeBeat = beats.find(b=>b.role==='check' && b.start>total*0.55);
    const ending = closeBeat ? 15*(total-closeBeat.start)/total : 15*beats.at(-1).weight/total;
    middle = round(Math.min(9,15-opening-Math.min(5, Math.max(2.5,ending))));
  } else if (structure.source==='timed' && beats.length>=3) {
    const totals=beats.reduce((a,b)=>a+b.weight,0);
    const lead=beats[0].weight;
    const substantial=tail.filter(b=>b.role!=='check').reduce((a,b)=>a+b.weight,0);
    opening=round(Math.min(4,Math.max(2.2,15*lead/totals)));
    middle=round(Math.min(9,Math.max(4,15*substantial/totals)));
  }
  middle=round(Math.min(middle,15-opening-2.5));
  const close=round(15-opening-middle);
  return { mode, order, opening, middle, close };
}
