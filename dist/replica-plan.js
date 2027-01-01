import {directShots,compileBeats} from './replica-skills.js';
import {archiveStory} from './story-cards.js';
import {autoFinish,validateFinish} from './creative-finish.js';
import {canReference} from './material-choice.js';

const tenth=n=>Math.round(n*10)/10;
export function replicaImage(a){
  return a.kind==='image'&&a.category!=='场景末帧'&&a.profile?.usable&&canReference(a)&&['owned','licensed','preview'].includes(a.rights);
}
function field(value,max){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\p{Cc}]/u.test(value))throw Error('请填写完整的单行描述，最多 '+max+' 字。');
  return value.trim();
}

// Snap cumulative time, never individual durations. A gap in sampling isn't
// a cut. Only ranges excluded by the reviewer disappear from the edit.
export function replicaTiming({shots,ranges}){
  const at=t=>tenth(ranges.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(t,b)-a),0));
  const total=at(Infinity),beats=[];
  for(const [i,s] of shots.entries()){
    const start=i?at(s.start):0,end=shots[i+1]?at(shots[i+1].start):total;
    if(start>=end)continue;
    beats.push({start,end,index:i,source:s.start,until:s.end});
  }
  if(!beats.length||total>40)throw Error('请核对精拆区间。');
  return {beats,total};
}

// Only offer this blocking for a reviewed replay, with both the approach
// and the later pickup present. All other structures retain their own beats.
function windowReplay(a,beats){
  const actions=a.shots.map(s=>s.action);
  return beats.length===9&&/车窗|破窗/.test(a.edit)&&/回放|重播/.test(a.edit)&&
    /碎|裂/.test(actions[beats[1].index])&&/走|靠近/.test(actions[beats[3].index])&&
    /墨镜/.test(actions[beats[4].index])&&/重播|破窗|碎/.test(actions[beats[5].index])&&
    /警察/.test(actions[beats[8].index])&&beats[3].start<=beats[5].end-beats[5].start;
}
// Only substitute the source name. Keep the performer's phrasing and pauses.
export function swapLabel(text,source,label){
  if(!text||!source?.trim()||!label?.trim())return text||'';
  return text.split(source.trim()).join(label.trim());
}

// The film list never includes original lines. The selected review is read
// locally, after the user chooses it, for an editable voice draft only.
export function templateSound(a,base,label,review){
  const post=structuredClone(a.post||autoFinish(a,base.beats,label));
  if(a.productOnly&&post.mode==='sync')post.mode='voice';
  const from=review?.product||a.sourceLabel;
  post.shots.forEach((s,i)=>{
    const beat=base.beats[i];
    const line=review?.shots?.[beat.index]?.dialogue||review?.recipe?.post?.shots?.[beat.index]?.line||s.line;
    s.line=post.mode==='none'||beat.start<base.replay?'':swapLabel(line,from,label);
  });
  if(post.mode==='sync'&&post.shots.some((s,i)=>s.line.replace(/\p{P}|\s/gu,'').length>Math.ceil((base.beats[i].end-base.beats[i].start)*5)))post.mode='voice';
  return post;
}

// Keep relative holds such as “停留 0.5 秒”. Source clock labels belong
// to the reference card, not the model's segment-local timeline.
function sourceDirection(s,source,label){
  return swapLabel([s.action,s.camera,s.interaction].filter(Boolean).join(' '),source,label)
    .replace(/(?:第\s*)?(\d+(?:\.\d+)?)\s*(?:[–~至-]\s*\d+(?:\.\d+)?)?\s*秒(?:时)?/g,
      (text,n,index,value)=>+n>=s.start&&+n<=s.end&&!/(?:停留|持续|保持|用时|历时|约|最后)\s*$/.test(value.slice(0,index))?'':text)
    .replace(/[\p{Cc}]/gu,' ').trim().slice(0,300);
}

export function replicaDefaults(a,label){
  const {beats,total}=replicaTiming(a);
  if(a.caseId==='film'||a.caseId==='sample'){
    return {total,replay:a.replay||0,split:a.split||0,window:false,scene:a.scene,
      appearance:a.appearance||(a.productOnly?'仅一件商品，外观和正面标识按图一。':'仅一件商品，外观、大小和材质按图一。手指接触后才随手移动，保持原有结构和正面标识。'),
      beats:beats.map(b=>{
        const s=a.shots[b.index];
        return {...b,label:s.purpose,direction:s.adapt,seconds:s.seconds,reset:!!s.reset};
      })};
  }
  const window=!a.completeAd&&!a.productOnly&&windowReplay(a,beats);
  const snack=!a.completeAd&&/猫耳朵/.test(label);
  const grip=snack?'捏紧袋顶白色封口，薄袋轻微变形':'握牢商品上缘';
  const directions=window?[
    '窗外人物高举灰色道具，窗面完整，前景商品静止',
    '窗面瞬间出现放射状特效裂纹，亮片落向车内，商品不动',
    '手臂停在窗外，碎光下落，商品仍在座椅上',
    '完整车窗外，戴墨镜的主角从画面右缘走到中央，转头向车内看，前景商品清晰',
    '俯身贴近，一手张开，另一手把墨镜压低，视线锁定座椅上的商品。手落到胸前，侧头蓄势，切点轻微横向拖影',
    '窗外人物高举灰色道具，窗面完整。0.2 秒时用合成特效让窗面裂开，亮片向内落下，停顿至碎光散尽。座椅和商品不动',
    '一只手越过窗沿，先悬于商品正上方，再'+grip+'，底部仍接触坐垫',
    '手与商品同步向窗外上移，底部离座后短暂朝镜头倾斜，完整移出画面，手中只有一件商品',
    '空座保持原构图，两位穿制服的警察此时才从远处走进窗框，主角和商品均不再出现'
  ]:null;
  const replay=window?beats[3].start:0;
  const split=window?beats[5].start:0;
  return {total,replay,split,window,
    appearance:snack?'一袋猫耳朵零食，白色卷边封口和蓝色标识，透明下半袋可见橙色螺旋薄片。始终密封，袋内零食随袋移动。':'单件商品，颜色、外形和比例按图一，接触后才移动，离场后不再出现副本。',
    scene:window?'竖屏车内固定中近景。下方中央黑色皮座放一件商品，中景车门，窗框内街道暖黄日光，主角在窗外。全程同机位、同光向。':swapLabel(a.shots[0].camera||a.shots[0].setting||'保持原片构图',a.sourceLabel,label).slice(0,160),
    beats:beats.map((b,i)=>{
      const s=a.shots[b.index];
      return {...b,label:window?['预告 · 举起','预告 · 裂开','预告 · 停顿','靠近','发现目标','破窗特效','接触','取走','迟到一步'][i]:s.purpose||'镜头 '+(i+1),
        direction:directions?.[i]||sourceDirection(s,a.sourceLabel,label)};
    })};
}

export function replicaPlan(archive,casting,asset,input){
  if(archive.productOnly){
    if(casting?.mode!=='product'||casting.person)throw Error('当前模板仅使用商品图。');
  }else if(casting?.mode!=='half'||!casting.person?.photos?.length)throw Error('请选择出镜人物。');
  if(input.directions!==undefined&&!Array.isArray(input.directions))throw Error('动作描述应按镜头顺序填写。');
  if(!asset||!replicaImage(asset))throw Error('请先选择当前商品的干净单品图。');
  const productLabel=field(input.label,32);
  const base=replicaDefaults(archive,productLabel);
  if(input.directions&&input.directions.length!==base.beats.length)throw Error('节拍数量已变化，请刷新后重新编排。');
  const {id,caseId,version,ranges,title}=archive;
  const scene=field(input.scene??base.scene,180),appearance=field(input.appearance??base.appearance,180);
  const finish=input.post??(archive.completeAd?templateSound(archive,base,productLabel):archive.productOnly?archive.post:null);
  if(archive.productOnly&&finish?.mode==='sync')throw Error('仅商品画面可选纯剧情或画外音。');
  const post=finish?validateFinish(finish,base):null;
  const shots={},order=[];
  for(const [i,b] of base.beats.entries()){
    const key=i?'beat'+i:'hookA';
    if(i)order.push(key);
    const direction=field(b.start<base.replay?b.direction:input.directions?.[i]??b.direction,300);
    const s=archive.shots[b.index];
    shots[key]={...b,direction,label:b.label,duration:tenth(b.end-b.start),narration:post?.shots[i].line||'',caption:post?.shots[i].line||'',pictureId:asset.id,
      ...(caseId==='sample'?{source:s.time}:{}),sourceAction:s.action,sourceCamera:s.camera,first:s.first,last:s.last};
  }
  const production=directShots(archive,Object.values(shots),{scene,appearance,productLabel,asset});
  if(archive.adaptation)production.adaptation=archive.adaptation;
  const {total,replay,split,window}=base;
  const storyCard=!archive.completeAd&&archiveStory(archive);
  return {...(storyCard?{storyCard}:{}),title:productLabel+' · '+title,productLabel,casting,total,order,shots,item:{anchor:asset.id,subject:productLabel},
    replica:{production,...(archive.grouped?{grouped:true}:{}),...(post?{post}:{}),archive:{id,caseId,version,ranges,title},scene,appearance,replay,split,window},previewOnly:true};
}

export function replicaBoard(plan,assets){
  const {casting,item,total,productLabel:product,replica}=plan;
  const asset=assets.find(a=>a.id===item.anchor&&replicaImage(a));
  if(!asset)throw Error('单品参考图已失效，请重新选择并保存。');
  const {scene,appearance,replay,split,window}=replica;
  const sync=replica.post?.mode==='sync';
  const rows=['hookA',...plan.order].map(key=>({...plan.shots[key],key,asset,action:plan.shots[key].direction,line:plan.shots[key].narration||'',direct:sync&&!!plan.shots[key].narration,sourceTime:plan.shots[key].source,source:'ai'}));
  const film=replica.archive.caseId==='film';
  const lock=['图一仅参考'+product+'。'+appearance,casting.person?'人物参考图仅用于主角'+casting.person.name+'，'+casting.person.look:'仅展示商品与道具，不出现人脸或人物全身。',film?'':scene,...(replica.production?.rules||[]),
    window?'墨镜保持一致。破窗仅用虚构视觉特效，人物无伤。':'',sync?'不复制背景广告，不加字幕、贴纸和音乐。':'不复制背景广告，不加字幕、贴纸、音乐或口播。'].filter(Boolean).join('\n');
  const groups=[];
  let from=replay;
  while(from<total){
    const shot=film&&!replica.grouped&&rows.find(r=>r.start===from);
    const boundary=shot?shot.end:split>from?split:total;
    let end=Math.min(boundary,tenth(from+15));
    if(end<boundary){
      // Prefer a complete beat, reserving four seconds for the next take.
      end=rows.filter(r=>r.end>=from+4&&r.end<=Math.min(end,boundary-4)).at(-1)?.end??tenth(Math.min(end,boundary-4));
    }
    const cues=rows.filter(r=>r.start<end&&r.end>from);
    const length=tenth(end-from),seconds=shot?.seconds??Math.max(4,Math.ceil(length));
    const lines=cues.filter(r=>r.direct).map(r=>({key:r.key,at:r.start,end:r.end,line:r.line,direct:true}));
    if(lines.some(l=>l.at<from||l.end>end))throw Error('对镜台词跨生成段，请改用旁白。');
    const direct=lines.length>0;
    const {parts,mode}=compileBeats(cues,from,end,direct,replica.production);
    const reset=shot?.reset||(replica.production&&cues[0]?.reset&&cues[0].start===from);
    const continuity=reset?'切换新场景，按本镜描述重新构图。':scene;
    const prompt=['9:16 竖屏，'+seconds+' 秒，'+mode+'，'+(direct?'仅说指定台词，嘴部清晰，口型逐字同步。其他时间闭口，不加音效或旁白。':'无声。'),lock,film?continuity:'',...parts,
      seconds>length?'从 '+length+' 秒起保持末态，留作剪辑余量。':''].filter(Boolean).join('\n');
    if(prompt.length>3000)throw Error('本段提示词超过 3000 字，请缩短动作描述。');
    groups.push({index:groups.length,from,end,length,seconds,trim:tenth(seconds-length),parts,prompt,lines,
      label:cues.map(r=>r.label).join(' · '),ai:true,direct,source:'ai',images:[asset.id],
      portraits:casting.person?.photos.slice(0,2)||[],finish:cues.at(-1).direction,continuity,...(reset?{reset:true}:{})});
    from=end;
  }
  if(replay&&!groups.some(g=>g.from===split&&g.length>=replay))throw Error('回放片段短于开场，请重新核对时间码。');
  const billable=groups.reduce((n,g)=>n+g.seconds,0);
  return {title:plan.title,product,casting,scene,item,variant:'A',total,rows,replica,issues:[],edit:{groups},
    shoot:{lock,baseId:asset.id,segments:groups,groups,billable}};
}

// Frame timestamps belong to the source video. Move them into the edit
// only once, retaining the offset within the reviewed beat.
export function compareTime(row,time){
  return Math.round(100*Math.min(row.end-.04,row.start+Math.max(0,time-row.sourceTime)))/100;
}
