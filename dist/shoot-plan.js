import {effectProof,productIssue} from './product-story.js';
import {visible} from './casting.js';
import {canReference,chooseBase,compatible} from './material-choice.js';

const round=n=>Math.round(n*10)/10;
const labels={ai:'AI 生成',still:'本地商品图',video:'实拍剪辑',proof:'待补实拍',card:'原图核对'};
const needsProof=/实拍推开|连续实拍|保留真实结果|吸收速度|不留油印|油印|亮度实测|照明实测|照射距离|同一曝光|湿水测试|撕扯测试|拉力测试|实测对比/;

function placement(label,mode){
  if(/护手油/.test(label))return visible(mode)?'键盘在左，瓶口朝上，放回时置于键盘右侧。':'键盘在左，瓶身直立在右，瓶口朝上。';
  if(/手电筒/.test(label))return '门锁在右，钥匙从左入画，前后曝光一致。';
  if(/针织帽/.test(label))return '帽子正面朝镜头，搭配外套的色系不变。';
  if(/挂抽|悬挂.*纸/.test(label))return '保留同一包装，悬挂时挂孔朝上、抽口朝下。';
  return '主体朝向不变，不在切镜时换手。';
}

function origin(r,shot,mode,first,showcase){
  if(r.asset?.kind==='video')return 'video';
  if(shot.needsFootage||shot.creativePhase&&effectProof(r.productKind,r.action+r.line+(shot.acting||'')))return 'proof';
  if(needsProof.test(r.action+r.line))return 'proof';
  if(shot.fact)return 'card';
  if(shot.sourceMode==='still')return 'still';
  if(shot.sourceMode==='ai')return 'ai';
  if(r.visualDirection&&['pov','hands'].includes(mode)&&/灯头|筒身/.test(r.action))return 'ai';
  if(first&&mode!=='product'||showcase)return 'ai';
  if(r.role==='核对资料')return 'card';
  if(mode==='product'||r.role==='包装细节')return 'still';
  if(r.role==='材质细节'&&!/涂|推开|试穿|演示|伸手|触碰|指缘|手背/.test(r.action))return 'still';
  return 'ai';
}

function acting(mode,product,r,first,last){
  if(r.source==='proof')return '保留连续真实操作，结果以同款实拍为准。';
  if(r.source==='video')return '跟随原素材动作剪切，复核人物、款式与授权。';
  if(r.source==='card')return '沿商品实物轻推，核实信息只随旁白和字幕出现。';
  if(r.source==='still')return '按同款原图可见范围轻推，不加入人物。';
  const subject=/护手油/.test(product)?'瓶身':/手电筒/.test(product)?'筒身':/针织帽/.test(product)?'帽沿':/挂抽|悬挂.*纸/.test(product)?'抽口':'商品正面';
  if(mode==='product')return '主体静置，仅调整机位，画面不出现手或人脸。';
  if(r.direct){
    const expression=last?'轻点头，语气放缓':/[？?]/.test(r.line)?'略抬眉，带着疑问':'自然微笑，语气轻松';
    if(/针织帽/.test(product))return expression+'。直视镜头，帽子保持佩戴，嘴部无遮挡，句末再移开视线。';
    return expression+'。说话时直视镜头，嘴部无遮挡，'+subject+'停在脸侧下方，句末再移开视线。';
  }
  if(mode==='hands')return '仅手部入镜，手势跟随动作，避免长时间遮挡主体，结束后停半拍。';
  if(mode==='pov')return '视线先落在'+subject+'，再随手部移向操作点，镜头不反打，不露正脸。';
  if(r.visualDirection)return '按本镜动作连贯完成，不额外变换姿势，嘴唇自然闭合。';
  if(r.framing==='特写')return '切到'+subject+'，手势承接前镜，不带人脸，不动口。';
  if(/针织帽/.test(product))return (first?'肩膀放松，视线自然看向镜头':last?'微笑回看镜头，双手放松':'眼神跟着转头方向，指尖不挡图案')+'，嘴唇自然闭合。';
  return (first?'放松肩膀，轻轻微笑':last?'自然点头，动作放慢':'表情专注')+
    '，视线落在'+subject+'，保持嘴部自然闭合，动作结束后停半拍。';
}

// One row represents an intact spoken line. Never split on an arbitrary ten-second mark.
export function shotStrategy(evidence,source){
  if(!evidence?.topic)return;
  const {topic,staging:s}=evidence;
  const structure=topic==='推拉灯头'||s?.kind==='结构';
  const change=topic==='换面展示'||s?.kind==='转折';
  const proof=source==='proof'||s?.kind==='实测';
  const defaults={
    '推拉灯头':['灯头收拢','沿轴向滑动','灯头与筒身保持套接'],
    '暗场开灯':['环境亮','关室内灯并停顿','打开手电'],
    '验证照明':['环境未照明','光斑落墙','移动后停稳'],
    '换面展示':['展示正面','剪切','展示另一面']
  };
  const states=s?.states?.length>=2?s.states:defaults[topic]||[];
  const advice=source==='video'?'沿原实拍剪辑':proof?'同款连续实拍':structure?'结构动作单独成段':change?'转折单独成段':'常规展示';
  const note=topic==='推拉灯头'?'固定筒身，只移动外层灯头。保持内外筒套接，不能出现细杆、断开或拆件。没有展开图时仅拍起始滑动，切商品详情核对。':
    topic==='暗场开灯'?'锁定机位和曝光，关室内灯后保留暗场停顿，再开手电。核对亮、暗、亮三个状态。':
    proof?'同一机位记录变化前后，保留真实结果。':structure?'固定不动的部件，只拍有依据的运动范围，避免新增连接件。':
    change?'保留转折前后的停顿，用剪辑衔接。':'';
  return {advice,note,states,isolated:structure||change,images:s?.images||[],purpose:s?.purpose,gap:s?.gap,
    fixed:s?.fixed,moving:s?.moving};
}

// Only pass short visible motion descriptions through to generation. Never
// forward the free-form analysis, missing evidence or text from a poster.
function motionSteps(item,{states,fixed,moving}){
  const part=/^(?:帽顶|帽沿|帽边|筒身|灯头|外筒|内筒|握柄|手柄|外壳|底座|主体|瓶身|瓶盖|盒身|盖子|盖板|拉链|拉环|开关|滑块|按钮)$/;
  const locked=part.test(fixed)&&part.test(moving)&&fixed!==moving?'固定'+fixed+'，移动'+moving+'。':'';
  const usable=states.length>=2&&states.every(v=>/^[\u4e00-\u9fa5]{2,20}$/.test(v)&&
    /贴合|侧拉|松手|合拢|收拢|推开|拉开|伸出|缩回|滑动|握住|按下|复位|旋转|转动|抬起|放下|停稳|展开|收起|静止|停顿|拉伸|合上/.test(v)&&
    !/参考|指令|生成|忽略|提示|替换|改为|字幕|广告|品牌|拍摄|细杆|拆卸|脱离|断开/.test(v));
  const note=locked+(usable?'可见动作顺序：'+states.join(' → ')+'。':'');
  return productIssue(item,note,[],true)?'':note;
}

export function directRows(rows,plan){
  const {mode}=plan.casting;
  rows.forEach((r,i)=>{
    const shot=plan.shots[r.key],first=i===0,last=i===rows.length-1;
    if(shot.creativePhase){
      r.creativePhase=shot.creativePhase;
      r.productKind=plan.item.kind;
    }
    r.source=origin(r,shot,mode,first,plan.item&&mode==='product'&&i<2);
    r.manualPicture=!!shot.manualPicture;
    r.manualDirection=!!shot.manualDirection;
    if(r.follow){
      r.strategy=shotStrategy(r.cue?.evidence,r.source);
      if(r.source==='ai'&&r.cue?.evidence?.staging?.kind==='实测'){
        r.source='proof';
        r.strategy=shotStrategy(r.cue.evidence,r.source);
      }
    }
    r.mode=labels[r.source];
    const possible=visible(mode)&&r.source==='ai'&&r.framing!=='特写';
    const auto=mode==='face'&&(first||last)&&r.role!=='材质细节'&&(!plan.casting.automatic||plan.withSpeech&&first);
    r.direct=possible&&(shot.delivery==='direct'||!shot.delivery&&auto);
    if(!possible&&shot.delivery==='direct')r.issues.push('此镜不适合对镜口播，改为旁白');
    r.voice=r.direct?'对镜口播':'画外音';
    if(r.direct){
      r.camera='固定';r.framing='中景';
      if(!r.creativePhase&&!shot.manualDirection&&!shot.follow)r.action=plan.item?.kind==='hat'?'正面半身，保持佩戴，理好帽沿后看向镜头开口':'正面保持半身构图，商品停稳后再开口';
      if(r.duration>15)r.issues.push('口播超过单段上限，请缩句或改旁白');
    }
    r.acting=shot.acting?.trim()&&r.source==='ai'?shot.acting.trim():acting(mode,plan.productLabel,r,first,last);
    if(!r.creativePhase&&plan.casting.automatic&&mode==='face'&&r.source==='ai'&&!r.direct&&!shot.manualDirection&&!shot.follow){
      if(first){
        r.action=plan.item&& !/开口|讲话|直视|口播/.test(r.action)?'人物不开口，'+r.action:'人物自然看向镜头，再低头看商品，不开口';
        r.framing='中景';r.camera='固定';
        if(!shot.acting?.trim())r.acting='微笑，视线由镜头转向商品，嘴部保持自然闭合。';
      }else{
        r.framing='特写';
        if(/对镜|脸侧|人物|半身|开口|口播/.test(r.action))r.action='切到商品正面和手部操作，不带人脸';
        if(!shot.acting?.trim())r.acting=acting(mode,plan.productLabel,r,first,last);
      }
    }
    if(!r.creativePhase&&['hands','pov'].includes(mode)&&r.source==='ai'&&/人物|露脸|对镜|面向镜头|外套入镜|正脸|脸侧|半身/.test(r.action)){
      r.action='手把商品移入取用位置，正面朝镜头。';
      r.framing='近景';
    }
    if(mode==='product'&&r.source==='ai'&&!shot.manualDirection&&!plan.item)r.action='固定商品朝向，沿可见轮廓轻推。';
    if(r.source==='proof')r.issues.push('此镜不生成模拟效果，请绑定同款实拍');
    if(r.source==='still'&&!r.asset)r.issues.push('待补可用商品原图');
    if(r.source==='still'&&r.asset?.rights==='preview')r.issues.push('仅可审片，商用前需授权');
    if(r.source==='still'||r.source==='card')r.action=shot.manualDirection||r.creativePhase?r.action:
      first?'从完整正面轻推，商品居中':last?'拉回完整商品，停稳收尾':r.framing==='特写'||shot.layout==='detail'?'缓推至原图可见局部':'保持商品完整，沿轮廓横移';
    if(r.source==='still'&&r.asset&&(r.asset.category==='营销海报'||r.asset.profile&&!r.asset.profile.usable))r.issues.push('此图仅供理解卖点，请更换画面');
    if(r.source==='proof'||r.source==='video')r.prompt=r.acting+' '+r.action;
    else if(r.source!=='ai')r.prompt=r.action;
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
      if((units[j].row.creativePhase==='opening')!==(last.row.creativePhase==='opening'))break;
      if(units[j].row.source!==last.row.source||units[j].row.side!==last.row.side||last.row.source==='ai'&&length>15)break;
      if(i-j>1&&(last.row.source!=='ai'||last.row.strategy?.isolated||units[j].row.strategy?.isolated))break;
      const cost=best[j].cost+Math.max(4,Math.ceil(length))*100+10+(last.row.source==='ai'?Math.abs(10-length)*.12:0)+
        (j&&units[j-1].row.direct===units[j].row.direct?1:0);
      if(!best[i]||cost<best[i].cost)best[i]={cost,ranges:[...best[j].ranges,units.slice(j,i)]};
    }
  }
  return best.at(-1).ranges;
}

// Keep the local cache address separate from product and continuity images.
function guideFrames(item,rows){
  const options=[];
  for(const {cue} of rows){
    const info=cue?.evidence;
    if(!info?.topic)continue;
    for(const f of info.samples||[]){
      if(!f.available||!Number.isFinite(f.time)||f.time<cue.start||f.time>=cue.end)continue;
      const turn=info.topic==='换面展示';
      if(turn&&!item.sides)continue;
      const score=(turn?20:0)+(info.reviewed?10:0)+(f.pose===info.topic?5:0)+
        (/侧拉|背面|指示|特写|手部/.test(info.topic)?3:0)-Math.abs(f.time-(cue.start+cue.end)/2);
      const entry={beat:cue.i,time:f.time,topic:info.topic};
      options.push({score:turn&&item.supplement?.time===f.time?100:score,entry});
    }
  }
  return options.sort((a,b)=>b.score-a.score).map(o=>o.entry);
}

export function shootPlan(board,assets,notes=''){
  const {rows,casting,edit,item,creative}=board;
  const candidates=assets.filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&canReference(a)&&
    ['owned','licensed','preview'].includes(a.rights));
  const bound=rows.map(r=>r.asset).filter(a=>a?.kind==='image');
  const base=assets.find(a=>a.id===item?.anchor&&!a.conflict)||chooseBase(bound)||bound.find(a=>!a.profile?.multi&&canReference(a))||chooseBase(candidates)||candidates[0]||bound[0];
  const anchor=candidates.find(a=>a.id===base?.id)||candidates.find(a=>compatible(base,a));
  const variant=[base?.profile?.color&&base.profile.color+'色系',base?.profile?.spec].filter(Boolean).join(' ');
  const layout=item?.kind==='torch'&&rows.some(r=>r.follow)?'保持筒身比例和灯头朝向，手不遮挡操作位置。':placement(board.product,casting.mode);
  const lock=[notes.trim()||layout,variant&&'外观基准为'+variant+'，以图为准。',item?.limit,'保持同一机位轴线、光向和惯用手。'].filter(Boolean).join(' ');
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
      if(a===r.start)lines.push({at:r.start,end:r.end,voice:r.voice,text:r.line,key:r.key,direct:r.direct,goal:r.label,method:r.method});
      if(a>r.start)lines.push({at:a,voice:'承接前句',text:'不重复录制'});
      const cuts=r.cuts.filter(c=>c.start<b&&c.end>a);
      for(const [j,c] of cuts.entries()){
        const start=round(Math.max(a,c.start)-from),stop=round(Math.min(b,c.end)-from);
        const action=ai?c.shot:['proof','video'].includes(source)?r.prompt:r.action;
        parts.push(start+'–'+stop+' 秒　'+action+(ai&&!j?'。'+r.acting:''));
      }
    }
    if(source==='still'||source==='card')problems.push(...list[0].issues);
    if(source==='proof')problems.push('需同款实拍，不能用合成画面证明效果');
    if(source==='video'&&list[0].asset.duration<length)problems.push('实拍时长不足');
    const side=list[0].side;
    const reference=side==='reverse'&&item.materials?.reverseId?candidates.find(a=>a.id===item.materials.reverseId):anchor;
    const samples=ai&&(item?.guideSource||item?.allowDetailCrop)?guideFrames(item,list):[];
    const guides=item?.guideSource?samples:[];
    const cropFrames=item?.allowDetailCrop&&!side?samples:[];
    if(ai&&!reference)problems.push('缺同款干净商品图');
    // Keep the anchor first. Only a compatible, clean product photo
    // can be the secondary input. Reserve the third slot for continuity.
    const details=list.flatMap(r=>r.strategy?.images||[]).map(({id})=>candidates.find(a=>a.id===id&&a.id!==reference?.id&&
      a.category!=='场景末帧'&&compatible(base,a)&&compatible(reference,a))).filter(Boolean);
    const manual=list.filter(r=>r.manualPicture).map(r=>r.asset);
    const inputs=side?[reference]:[reference,...manual,...details,...list.map(r=>r.asset)];
    const images=ai?[...new Set(inputs.filter(a=>a&&candidates.includes(a)&&compatible(base,a)).map(a=>a.id))].slice(0,2):['still','card'].includes(source)&&list[0].asset?[list[0].asset.id]:[];
    const opening=list.some(r=>r.creativePhase==='opening'),callback=list.some(r=>r.creativePhase==='callback');
    const visualNotes=[];
    if(creative&&ai){
      if(creative.narrative){
        visualNotes.push(opening?'首帧进入冲突，按分镜顺序揭晓商品。'+creative.boundary:
          '承接故事动作，商品保持真实比例，不用特效证明性能。');
      }else if(opening)visualNotes.push('创意开场 · '+creative.name+'。'+creative.mechanism+' '+creative.boundary+'首帧直接进入事件，第 6 秒前清楚揭晓本品。');
      else visualNotes.push('回到真实比例与日常情境。只演示可见动作，不以特效证明性能。');
      if(opening&&creative.inspiration?.pace)visualNotes.push('开场节奏 · '+creative.inspiration.pace+'。');
      if(callback)visualNotes.push(creative.narrative?'结尾保留对开场事件的反应，最后一拍落在商品上。':'收尾回扣「'+creative.name+'」，复用开头的道具和构图。');
    }
    for(const r of list){
      if(!r.strategy)continue;
      const {note,images:matches}=r.strategy;
      if(note)visualNotes.push(note);
      if(ai&&r.strategy.isolated&&!r.manualDirection&&!side&&r.cue.evidence.topic!=='换面展示'){
        const steps=motionSteps(item,r.strategy);
        if(steps)visualNotes.push(steps);
        visualNotes.push('保持动作顺序，明确展示起始状态和结束状态，中间过程连续，落点停稳。');
      }
      const detail=matches.find(a=>images.indexOf(a.id)===1);
      if(detail)visualNotes.push('图二只补充「'+r.method+'」的局部形态，外观以图一为准。');
    }
    const portraits=ai&&visible(casting.mode)&&list.some(r=>r.framing!=='特写')?
      (casting.person?.photos||[]).slice(0,casting.mode==='half'?2:1):[];
    const refs=[...new Set(list.map(r=>r.reference).filter(s=>s&&!s.includes('独立编排')))];
    if(seconds>length)parts.push(length+'–'+seconds+' 秒　保持最后姿势，余量剪掉。');
    const previous=rows.find(r=>r.end===from);
    const cutToBody=!!creative&&!opening&&previous?.creativePhase==='opening';
    const changeSide=!!side&&!!previous&&previous.side!==side;
    const reset=!!(changeSide||cutToBody);
    const continuity=cutToBody&&!changeSide?(creative.narrative?'承接刚才的场景与冲突，按分镜继续演，保留同款外观。':'从创意画面切到真实场景，恢复正常尺度，保留同款外观。'):reset?'直接切到'+(item.supplement?'已戴好的另一面':'本段参考图的一面')+'，保持人物、机位和光线，不演示变色过程。':from&&ai?(previous?.source==='ai'?
      '上段已完成「'+previous.action+'」。从动作结束状态接拍，不重复起手。':
      previous?'切回原场景，恢复同一商品朝向。':'接续未完动作，不重新起手。'):'';
    if(direct&&!portraits.length)problems.push('对镜口播缺人物参考图');
    const finish=end===rows.at(-1)?.end?'定格在动作结果，留半拍自然收尾。':
      '末尾保留「'+list.at(-1).action+'」的落点，停稳后切镜。';
    return {from,end,seconds,length,finish,trim:round(Math.max(0,seconds-length)),ai,source,direct,side,reset,
      visualNotes:[...new Set(visualNotes)],cropFrames,
      ...(guides.length?{guide:guides[0],guides}:{}),
      label:creative&&ai?(opening?'创意开场':callback?'商品与回扣':'商品展示'):labels[source],index,parts,lines,images,portraits,refs,continuity,problems:[...new Set(problems)]};
  });
  const groups=segments.filter(g=>g.ai);
  const billable=groups.reduce((n,g)=>n+g.seconds,0);
  const other=segments.length-groups.length;
  const summary=[edit.cuts.length+' 镜',groups.length&&'AI '+groups.length+' 段共 '+billable+' 秒',other&&'本地或实拍 '+other+' 段'].filter(Boolean).join(' · ');
  return {segments,groups,billable,lock,summary,baseId:base?.id};
}

export function segmentNote(g){
  return [g.from+'–'+g.end+' 秒',g.label,g.ai&&'生成 '+g.seconds+' 秒',g.trim&&'剪掉末尾 '+g.trim+' 秒'].filter(Boolean).join(' · ');
}
export function packNote(g){
  return [g.ai&&('商品图 '+g.images.length+' 张'),g.portraits.length&&'人物图 '+g.portraits.length+' 张（需单独授权）',
    g.guide?'对标补图 '+g.guide.time+' 秒 · '+g.guide.topic:g.refs.length&&'对标线索 '+g.refs.length+' 条（仅分析）',g.direct&&'同步人声 · 需有声预检'].filter(Boolean).join(' · ');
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
