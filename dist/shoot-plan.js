import {visible} from './casting.js';
import {canReference,chooseBase,compatible} from './material-choice.js';

const round=n=>Math.round(n*10)/10;
const labels={ai:'AI 生成',still:'本地商品图',video:'实拍剪辑',proof:'待补实拍',card:'后期信息卡'};
const needsProof=/实拍推开|连续实拍|保留真实结果|吸收速度|不留油印|油印|亮度实测|照明实测|照射距离|同一曝光|湿水测试|撕扯测试|拉力测试|实测对比/;

function placement(label,mode){
  if(/护手油/.test(label))return visible(mode)?'键盘在左，瓶口朝上，放回时置于键盘右侧。':'键盘在左，瓶身直立在右，瓶口朝上。';
  if(/手电筒/.test(label))return '门锁在右，钥匙从左入画，前后曝光一致。';
  if(/针织帽/.test(label))return '帽子正面朝镜头，搭配外套的色系不变。';
  if(/挂抽|悬挂.*纸/.test(label))return '保留同一包装，悬挂时挂孔朝上、抽口朝下。';
  return '主体朝向不变，不在切镜时换手。';
}

function origin(r,shot,mode,first){
  if(r.asset?.kind==='video')return 'video';
  if(shot.fact)return 'card';
  if(needsProof.test(r.action+r.line))return 'proof';
  if(shot.sourceMode==='still')return 'still';
  if(shot.sourceMode==='ai')return 'ai';
  if(first&&mode!=='product')return 'ai';
  if(r.role==='核对资料')return 'card';
  if(mode==='product'||r.role==='包装细节')return 'still';
  if(r.role==='材质细节'&&!/涂|推开|试穿|演示|伸手|触碰|指缘|手背/.test(r.action))return 'still';
  return 'ai';
}

function acting(mode,product,r,first,last){
  if(r.source==='proof')return '保留连续真实操作，结果以同款实拍为准。';
  if(r.source==='video')return '跟随原素材动作剪切，复核人物、款式与授权。';
  if(r.source==='card')return '留白后期排字，核对依据，不让模型生成规格。';
  if(r.source==='still')return '按同款原图可见范围轻推，不加入人物。';
  const subject=/护手油/.test(product)?'瓶身':/手电筒/.test(product)?'筒身':/针织帽/.test(product)?'帽沿':/挂抽|悬挂.*纸/.test(product)?'抽口':'商品正面';
  if(mode==='product')return '主体静置，仅调整机位，画面不出现手或人脸。';
  if(r.direct){
    const expression=last?'轻点头，语气放缓':/[？?]/.test(r.line)?'略抬眉，带着疑问':'自然微笑，语气轻松';
    return expression+'。说话时直视镜头，嘴部无遮挡，'+subject+'停在脸侧下方，句末再移开视线。';
  }
  if(mode==='hands')return '只拍双手和商品，动作从画面下缘开始，指尖避开'+subject+'，完成后停半拍。';
  if(mode==='pov')return '视线先落在'+subject+'，再随手部移向操作点，镜头不反打，不露正脸。';
  if(r.framing==='特写')return '切到'+subject+'，手势承接前镜，不带人脸，不动口。';
  return (first?'放松肩膀，轻轻微笑':last?'自然点头，动作放慢':'表情专注')+
    '，视线落在'+subject+'，保持嘴部自然闭合，动作结束后停半拍。';
}

// One row represents an intact spoken line. Never split on an arbitrary ten-second mark.
export function directRows(rows,plan){
  const {mode}=plan.casting;
  rows.forEach((r,i)=>{
    const shot=plan.shots[r.key],first=i===0,last=i===rows.length-1;
    r.source=origin(r,shot,mode,first);
    r.mode=labels[r.source];
    const possible=visible(mode)&&r.source==='ai'&&r.framing!=='特写';
    const auto=!plan.casting.automatic&&mode==='face'&&(first||last)&&r.role!=='材质细节';
    r.direct=possible&&(shot.delivery==='direct'||!shot.delivery&&auto);
    if(!possible&&shot.delivery==='direct')r.issues.push('此镜不适合对镜口播，改为旁白');
    r.voice=r.direct?'对镜口播':'画外音';
    if(r.direct){
      r.camera='固定';r.framing='中景';
      if(!shot.manualDirection)r.action='正面保持半身构图，商品停稳后再开口';
      if(r.duration>15)r.issues.push('口播超过单段上限，请缩句或改旁白');
    }
    r.acting=shot.acting?.trim()&&r.source==='ai'?shot.acting.trim():acting(mode,plan.productLabel,r,first,last);
    if(plan.casting.automatic&&mode==='face'&&r.source==='ai'&&!r.direct&&!shot.manualDirection){
      if(first){
        r.action='人物自然看向镜头，再低头看商品，不开口';
        r.framing='中景';r.camera='固定';
        if(!shot.acting?.trim())r.acting='微笑，视线由镜头转向商品，嘴部保持自然闭合。';
      }else{
        r.framing='特写';
        if(/对镜|脸侧|人物|半身|开口|口播/.test(r.action))r.action='切到商品正面和手部操作，不带人脸';
        if(!shot.acting?.trim())r.acting=acting(mode,plan.productLabel,r,first,last);
      }
    }
    if(['hands','pov'].includes(mode)&&r.source==='ai'&&/人物|露脸|对镜|面向镜头|外套入镜|正脸|脸侧|半身/.test(r.action)){
      r.action='手把商品移入取用位置，正面朝镜头。';
      r.framing='近景';
    }
    if(mode==='product'&&r.source==='ai'&&!shot.manualDirection)r.action='固定商品朝向，沿可见轮廓轻推。';
    if(r.source==='proof')r.issues.push('此镜不生成模拟效果，请绑定同款实拍');
    if(r.source==='still'&&!r.asset)r.issues.push('待补可用商品原图');
    if(r.source==='still'&&r.asset?.rights==='preview')r.issues.push('仅可审片，商用前需授权');
    if(r.source==='still'||r.source==='card')r.action=r.acting;
    if(r.source==='still'&&r.asset&&(r.asset.category==='营销海报'||r.asset.profile&&!r.asset.profile.usable))r.issues.push('此图仅供理解卖点，请更换画面');
    if(r.source==='proof'||r.source==='video')r.prompt=r.acting+' '+r.action;
    else if(r.source!=='ai')r.prompt=r.acting;
  });
}

function unitsFor(row){
  if(row.source!=='ai'||row.duration<=15)return [{from:row.start,end:row.end,row}];
  const center=(row.start+row.end)/2;
  const boundary=row.cuts.map(c=>c.end).filter(t=>t-row.start<=15&&row.end-t<=15&&row.end-t>=4&&t-row.start>=4)
    .sort((a,b)=>Math.abs(a-center)-Math.abs(b-center))[0]??round(center);
  return [{from:row.start,end:boundary,row},{from:boundary,end:row.end,row}];
}

// Minimise generated seconds first, then calls. Prefer a break at a delivery change.
function partition(units){
  const best=[{cost:0,ranges:[]}];
  for(let i=1;i<=units.length;i++){
    const last=units[i-1];
    for(let j=i-1;j>=0;j--){
      const length=round(last.end-units[j].from);
      if(length>15||units[j].row.source!==last.row.source)break;
      if(last.row.source!=='ai'&&i-j>1)break;
      const cost=best[j].cost+Math.max(4,Math.ceil(length))*100+10+
        (j&&units[j-1].row.direct===units[j].row.direct?1:0);
      if(!best[i]||cost<best[i].cost)best[i]={cost,ranges:[...best[j].ranges,units.slice(j,i)]};
    }
  }
  return best.at(-1).ranges;
}

export function shootPlan(board,assets,notes=''){
  const {rows,casting,edit}=board;
  const candidates=assets.filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&canReference(a)&&
    ['owned','licensed','preview'].includes(a.rights));
  const bound=rows.map(r=>r.asset).filter(a=>a?.kind==='image');
  const base=chooseBase(bound)||bound.find(a=>!a.profile?.multi&&canReference(a))||chooseBase(candidates)||candidates[0]||bound[0];
  const anchor=candidates.find(a=>a.id===base?.id)||candidates.find(a=>compatible(base,a));
  const variant=[base?.profile?.color,base?.profile?.spec].filter(Boolean).join(' ');
  const lock=[notes.trim()||placement(board.product,casting.mode),variant&&'商品款式固定为'+variant+'。','保持同一机位轴线、光向和惯用手。'].filter(Boolean).join('');
  const segments=partition(rows.flatMap(unitsFor)).map((units,index)=>{
    const from=units[0].from,end=units.at(-1).end,source=units[0].row.source;
    const list=units.map(u=>u.row);
    const ai=source==='ai';
    const length=round(end-from),seconds=ai?Math.max(4,Math.ceil(length)):0;
    const direct=list.some(r=>r.direct);
    const parts=[],lines=[],problems=[];
    for(const {from:a,end:b,row:r} of units){
      if(r.asset?.kind==='image'&&!compatible(base,r.asset))problems.push('画面与基准款式不一致，请换同款图');
      if(r.duration>15&&r.direct)problems.push('口播过长，请先拆句或改旁白');
      if(a===r.start)lines.push({at:r.start,voice:r.voice,text:r.line});
      if(a>r.start)lines.push({at:a,voice:'承接前句',text:'不重复录制'});
      const cuts=r.cuts.filter(c=>c.start<b&&c.end>a);
      for(const [j,c] of cuts.entries()){
        const start=round(Math.max(a,c.start)-from),stop=round(Math.min(b,c.end)-from);
        const action=ai?c.shot:['proof','video'].includes(source)?r.prompt:r.acting;
        parts.push(start+'–'+stop+' 秒　'+action+(ai&&!j?'。'+r.acting:''));
      }
    }
    if(source==='still')problems.push(...list[0].issues);
    if(source==='proof')problems.push('需同款实拍，不能用合成画面证明效果');
    if(source==='video'&&list[0].asset.duration<length)problems.push('实拍时长不足');
    if(ai&&!anchor)problems.push('缺同款干净商品图');
    const images=ai?[...new Set([anchor,...list.map(r=>r.asset)].filter(a=>a&&candidates.includes(a)&&compatible(base,a)).map(a=>a.id))].slice(0,2):source==='still'&&list[0].asset?[list[0].asset.id]:[];
    const portraits=ai&&visible(casting.mode)&&list.some(r=>r.framing!=='特写')?
      (casting.person?.photos||[]).slice(0,casting.mode==='half'?2:1):[];
    const refs=[...new Set(list.map(r=>r.reference).filter(s=>s&&!s.includes('独立编排')))];
    if(seconds>length)parts.push(length+'–'+seconds+' 秒　保持最后姿势，余量剪掉。');
    const previous=rows.find(r=>r.end===from);
    const continuity=from&&ai?(previous?.source==='ai'?'承接前段末姿和道具位置。':previous?'切回原场景，恢复同一商品朝向。':'接续未完动作，不重新起手。'):'';
    return {from,end,seconds,length,trim:round(Math.max(0,seconds-length)),ai,source,direct,
      label:labels[source],index,parts,lines,images,portraits,refs,continuity,problems:[...new Set(problems)]};
  });
  const groups=segments.filter(g=>g.ai);
  const billable=groups.reduce((n,g)=>n+g.seconds,0);
  const summary=edit.cuts.length+' 镜 · AI '+groups.length+' 段共 '+billable+' 秒 · 其余 '+(segments.length-groups.length)+' 段';
  return {segments,groups,billable,lock,summary,baseId:base?.id};
}

export function segmentNote(g){
  return [g.from+'–'+g.end+' 秒',g.label,g.ai&&'生成 '+g.seconds+' 秒',g.trim&&'剪掉末尾 '+g.trim+' 秒'].filter(Boolean).join(' · ');
}
export function packNote(g){
  return [g.ai&&('商品图 '+g.images.length+' 张'),g.portraits.length&&'人物图 '+g.portraits.length+' 张（需单独授权）',
    g.refs.length&&'对标线索 '+g.refs.length+' 条（仅分析）',g.direct&&'口型需另制'].filter(Boolean).join(' · ');
}


// Optional rewrite for unsupported demonstrations, preserving shot keys, timings and bindings.
export function everydayVariant(concept){
  const p=concept.plan;
  if(p.order.length!==3||Object.values(p.shots).some(s=>s.fact||s.voiceId))return null;
  const oil=/护手油|手部精粹油/.test(p.productLabel);
  if(!oil&&!/手电筒/.test(p.productLabel))return null;
  const rows=oil?[
    ['护手油买回来，又忘了用？','一手从键盘边伸向笔筒，停在空位前。'],
    ['你的护手油还在包底吗？','拉开桌上的通勤包，露出瓶身。'],
    ['办公桌上，什么东西你每天都要拿？','从笔筒里抽出一支笔。'],
    ['把护手油放在笔筒旁，离桌沿远一点。','把单瓶直立放在笔筒右侧，瓶口朝上。'],
    ['下次拿笔的时候，顺便提醒自己护手。','拿笔时在瓶边停半拍，最后保留正面。']
  ]:[
    ['晚上到门口，钥匙又找不到了？','镜头停在玄关，手摸向背包侧袋。'],
    ['手电筒塞在包底，怎么拿？','伸手打开背包，停在层叠的物品上。'],
    ['一手拎着东西，另一只手还得摸钥匙。','左手拎包，右手摸到钥匙后松开。'],
    ['小手电放侧袋，试试一只手能不能取出。','单手从包侧袋取出手电筒，保持关闭。'],
    ['出门前先试一遍，顺手比塞得下更重要。','镜头停在手电筒和侧袋同框的近景。']
  ];
  const copy=structuredClone(concept);
  copy.provider='local';
  copy.title=oil?'把护手油放在每天拿笔的地方':'单手能不能拿到手电筒？';
  copy.promise=rows[4][0];
  copy.transfer='保留原分镜时长，用日常取放替代效果验证。';
  copy.additional=[];
  copy.plan.title=copy.title;
  copy.plan.continuity=oil?'键盘在左，笔筒在右，商品落在笔筒右侧。':'背包侧袋在画面左侧，右手操作，手电保持关闭。';
  const labels=['开头 A','开头 B','生活困扰','动作演示','使用提醒'];
  ['hookA','hookB',...p.order].forEach((key,i)=>{
    const shot=copy.plan.shots[key];
    const [narration,direction]=rows[i];
    Object.assign(shot,{label:labels[i],narration,caption:narration,direction,framing:i<2?'中景':'近景',camera:'固定',
      acting:'',manualDirection:false,sourceMode:'',delivery:'',layout:'scenario',evidence:'日常场景 · 待审稿',reference:null});
  });
  return copy;
}
