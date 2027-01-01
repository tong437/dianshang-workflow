import {effectProof,productIssue} from './product-story.js';
import {directRows,shootPlan,segmentNote,packNote} from './shoot-plan.js';
import {photoUrl} from './casting.js';
import {castDirection,castLine} from './casting.js';
import {selectShot,compatible,canReference,chooseBase} from './material-choice.js';
import { productFormat } from './studio.js';
import { styles,styleOf,editPlan,materialAdvice,cutText } from './video-style.js';
import { videoTimeline } from './video-plan.js';

const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const round=n=>Math.round(n*10)/10;

function intent(shot){
  const text=shot.narration+' '+shot.direction;
  if(shot.fact||/规格|抽数|清单|核对标签|包装背面/.test(text))return '核对资料';
  if(/材质|质地|指缘|推开|灯头|纹理|纸面|压花|触感/.test(text))return '材质细节';
  if(/搭配|佩戴|戴上|锁孔|台阶|照明|光束|手持|站在|伸手|抬手|弯腰|比划|比画|挂点|挂钩|挂哪|墙|杯子|桌沿|抽屉|柜门|储物柜|柜子|空位|抽口|取用|试穿|穿搭|演示|抽取/.test(text))return '使用场景';
  if(/包装|标签/.test(text)&&shot.layout==='detail')return '包装细节';
  return '商品全貌';
}

export function matchPicture(shot,assets){
  if(assets.some(a=>a.profile))return selectShot(shot,assets);
  const role=intent(shot);
  const types={
    使用场景:['使用场景','环境陈列','商品全貌'],核对资料:['包装细节','商品全貌'],
    包装细节:['包装细节','商品全貌'],材质细节:['材质细节','商品全貌'],商品全貌:['商品全貌','环境陈列']
  }[role];
  const images=assets.filter(a=>a.kind==='image'&&!a.conflict);
  return types.map(type=>images.find(a=>a.category===type)).find(Boolean)||
    images.find(a=>!a.category||a.category==='未确定')||images[0];
}

function setting(plan){
  const text=Object.values(plan.shots).map(s=>s.narration).join(' ');
  const lighting=/夜间|夜晚|深夜/.test(productFormat(plan.productLabel)?.setting||'')?'夜间环境光':'自然光';
  const look='竖屏 9:16，'+lighting+'，生活实拍感，同一人、同一套道具，保持光向和左右关系。';
  if(/挂抽|悬挂.*纸/.test(plan.productLabel)){
    if(/桌沿|桌角|膝盖/.test(text))return look+'浅木书桌右侧紧邻矮柜，椅子在桌前，从桌子左前方拍摄。';
    if(/台面|挂点|挂钩|墙面/.test(text))return look+'窄台面靠浅色墙，抽屉在正下方。'+(/杯子/.test(text)?'白杯固定在台面右侧。':'');
    if(/柜子|囤货|储物柜/.test(text))return look+'浅色储物柜平视视角，备用纸品放在左边，右边留空。';
  }
  return look+(productFormat(plan.productLabel)?.setting||'');
}

function movement(s,key,role){
  const line=s.narration;
  let action=(s.direction||'').replace(/^(侧面|手部)?(全景|中景|近景|特写)[，、。 ]*/,'');
  if(/碰到.*杯/.test(line)&&/碰倒|撞倒/.test(action))action='手沿拟定取纸路径向下，在手肘接近杯沿时停住，杯子保持直立';
  if(/别急.*挂钩/.test(line)&&/拿商品/.test(action))action='手捏挂钩接近墙面，在贴上前停住，露出下方台面';
  if(/放弃.*抽屉/.test(line)&&/摇头/.test(action))action='手从墙边收回，拉开正下方抽屉，露出备用纸巾';
  if(!action)action=role==='使用场景'?'从自然站位示意取用路径，手停在目标位置':'保持主体居中，完整展示外形';
  const framing=s.framing||s.direction?.match(/全景|中景|近景|特写/)?.[0]||(role.includes('细节')?'特写':key==='hookA'?'中景':'近景');
  const camera=s.camera||action.match(/拉远|横移|缓推|跟随|上摇|下摇/)?.[0]||
    (/伸手|抬手/.test(action)?'轻跟手部':/露出|打开/.test(action)?'缓推':'固定');
  return {action:action.replace(/。$/,''),framing,camera};
}

function evidence(shot,structure){
  const ref=shot.reference;
  if(!ref||!ref.notes||ref.notes.includes('独立编排'))return '独立编排';
  const beat=structure?.beats?.find(b=>Number.isInteger(ref.beat)?b.i===ref.beat:
    ref.notes.startsWith(b.start+'–'+b.end+' 秒'));
  const hint=beat?.action?'画面推测为'+beat.action+'，可借鉴'+beat.framing:'';
  return [ref.notes,hint,beat?.pace].filter(Boolean).join(' · ');
}

export function buildBoard(concept,assets,structure,variant='A'){
  const {plan}=concept;
  let item=plan.item;
  const original=assets.find(a=>a.id===item?.anchor&&!a.conflict);
  if(item&&(!item.anchor||original&&!canReference(original))){
    const better=chooseBase(assets.filter(a=>canReference(a)&&compatible(original,a)));
    if(better)item={...item,anchor:better.id,color:better.profile.color||item.color,spec:better.profile.spec||item.spec};
  }
  const type=plan.casting?.mode==='product'?'A':styleOf(plan.videoStyle);
  const direction=plan.casting?.mode==='face'?
    [plan.casting.person?.look,'人物入镜时保持同一发型和服装，按各镜安排视线。'].filter(Boolean).join(' '):castDirection(plan.casting);
  const scene=(plan.creative?'竖屏 9:16，商品广告。允许道具与布景有超现实运动，商品按实物还原。':type==='A'?'竖屏 9:16，柔和自然光，固定商品方向。保留原图包装。':plan.casting&&plan.continuity?.trim()?'竖屏 9:16，生活实拍感，同一套道具。':setting(plan))+direction;
  const rows=videoTimeline(variant,plan).map(({key,label,start,duration},i)=>{
    const shot=plan.shots[key];
    const role=type==='A'&&!shot.fact&&intent(shot)==='使用场景'?'商品全貌':intent(shot);
    let asset=assets.find(a=>a.id===shot.pictureId&&!a.conflict&&a.kind!=='voice');
    if(item&&!shot.manualPicture&&(!asset||asset.kind==='image'&&!canReference(asset)))asset=assets.find(a=>a.id===item.anchor)||asset;
    const preview=asset?.rights==='preview',video=asset?.kind==='video';
    const {action,framing,camera}=movement(shot,key,role);
    const end=round(start+duration);
    const cropped=asset?.crop&&(asset.crop.w<1||asset.crop.h<1);
    const detail=role.includes('细节'),check=role==='核对资料';
    const unsuitable=detail&&asset?.category!==role&&asset?.category!=='商品特写';
    const mode=check?'实物核对':video?'实拍剪辑':unsuitable?'补拍细节':role==='使用场景'?
      (asset?.category==='使用场景'?'场景图参考':'动作示意'):asset?'商品图参考':'待补商品图';
    const issues=[];
    if(!asset)issues.push('未绑定画面');
    if(video&&asset.duration<duration)issues.push('片段时长不足');
    if(shot.fact)issues.push('核对事实来源');
    if(unsuitable&&!video)issues.push('缺少对应细节图，禁止推测纹理或标签');
    if(asset?.profile?.flags?.length)issues.push(...asset.profile.flags);
    if(asset?.category==='营销海报'||cropped)issues.push('避开促销区');
    if(preview&&!asset.screened)issues.push('待核对图片文字');
    if(role==='使用场景'&&!video&&asset?.category!=='使用场景')issues.push('缺少实际动作画面');
    if(shot.narration.replace(/[，。！？、,.!? ]/g,'').length>duration*4.6)issues.push('口播偏长');
    const rule=check?'给商品正面自然近景，信息仅由旁白和字幕表达。':
      video?'保留原有画面，按真实动作剪辑。':
      unsuitable?'先补齐对应细节，保持真实材质和印刷内容。':
      role==='使用场景'?(asset?.category==='使用场景'?'借鉴原图空间关系，保持商品外形。':'只演示位置和手势，必要时用无标识道具，商品正面留给后期。'):
      asset?'依据商品图保留轮廓和配色，不转到未展示的一面。':'预留商品位置，待补真实外观。';
    const prompt=scene+framing+'，'+camera+'，'+duration+' 秒。'+action+'。'+rule+
      (i===plan.order.length?'末尾定格半秒。':'动作结束后短暂停留再切。')+'画面不加字幕、价格、浮标，不重绘商标或包装文字。';
    const cue=structure?.beats?.find(b=>b.i===shot.reference?.beat&&Number.isInteger(b.i));
    return {key,label,start,end,duration,role,mode,framing,camera,action,prompt,issues,asset,cue,visualDirection:!!shot.visualDirection&&!shot.manualDirection,side:shot.side,follow:shot.follow,adjustment:shot.adjustment,method:shot.method,
      reference:evidence(shot,structure),line:shot.narration,usage:video?'视频剪辑':check?'仅供核对':
        asset?.category===role?'对应'+role:asset?'外观参考':'无图'};
  });
  const beats=(structure?.beats||[]).filter(b=>Number.isFinite(b.start)&&Number.isFinite(b.end)&&b.end>b.start);
  if(plan.casting)directRows(rows,plan);
  const edit=editPlan(type,rows,beats);
  const issueList=[];
  if(plan.creative){
    if(rows[0].end!==2||rows[1]?.key!=='middle'||rows[1].end!==6||rows.at(-1)?.key!=='close')
      issueList.push('创意开场应在第 2 秒转折、第 6 秒揭晓，并保留片尾回扣。');
    if(effectProof(item.kind,plan.continuity))issueList.push('场景设定不能用模拟画面证明本款效果，请在实拍镜头中展示。');
    if(rows.at(-1)?.end!==plan.creative.target)issueList.push('正文时长合计需保持全片 '+plan.creative.target+' 秒，请调整镜头时长。');
    for(const row of rows){
      if(row.source==='video'&&(row.asset.project||!['owned','licensed'].includes(row.asset.rights)))
        issueList.push(row.label+' · 请使用自有或授权的本款实拍。');
    }
  }
  const base=assets.find(a=>a.id===item?.anchor&&!a.conflict);
  if(plan.item){
    if(item.anchor&&!base)issueList.push('基准图已失效，请重新选图编排');
    for(const r of rows){
      const issue=productIssue(item,r.line,plan.verified)||productIssue(item,r.action+'。'+(r.acting||''),plan.verified,true,r.source==='video'||!!(plan.creative&&r.source==='proof'));
      if(issue)issueList.push(r.label+' · '+issue);
      const performance=r.action+'。'+(r.acting||'');
      if(r.source==='ai'&&(r.direct?/闭口|闭合|不说话|不开口|遮住嘴/.test(performance):
          /对镜说|对口型|张嘴|开口讲|开口说|边说边/.test(performance)))
        issueList.push(r.label+' · 嘴部动作与声音安排不符');
      if(r.asset?.kind==='image'&&!compatible(base,r.asset))issueList.push(r.label+' · 画面与基准款式不一致');
      if(r.source==='ai'&&r.asset?.kind==='image'&&!canReference(r.asset))r.issues.push('该图仅可本地参考');
    }
    const sceneIssue=productIssue(item,plan.continuity,plan.verified,true);
    if(sceneIssue)issueList.push(sceneIssue);
  }
  const shoot=plan.casting?shootPlan({rows,casting:plan.casting,product:plan.productLabel,edit,item,creative:plan.creative},assets,plan.continuity||''):null;
  if(shoot){
    edit.groups=shoot.groups;
    edit.summary=shoot.summary;
    for(const r of rows){
      if(r.source==='ai')r.prompt=scene+shoot.lock+' '+r.acting+' '+r.action+(r.direct?'。同步普通话原句「'+r.line+'」，口型和停顿同步。':'。人物不说话，画外音后配。')+(plan.creative?'全屏，不添加排版或字幕。':'全屏实景，不添加排版或字幕。');
    }
  }
  const rhythm=(edit.median?'主对标 '+beats.length+' 个片段，中位时长 '+edit.median+' 秒。':'')+edit.summary;
  const guidance=materialAdvice(type,assets,!!structure?.beats?.length);
  for(const row of rows){
    if(!shoot&&type==='A')row.prompt=scene+'按以下剪辑点展示商品，仅使用有原图依据的角度。'+row.action+'。';
    row.prompt+='\n成片时间轴\n'+cutText(row);
  }
  return {shoot,creative:plan.creative,casting:plan.casting,item,issues:[...new Set(issueList)],arc:plan.arc,promise:plan.promise,title:concept.title,product:plan.productLabel,scene,variant,rows,rhythm,edit,guidance,type,total:rows.at(-1)?.end||0,
    provider:concept.provider==='deepseek'?'DeepSeek 脚本与本地编排':'本地编排',
    preview:rows.some(r=>r.asset?.rights==='preview')};
}

function material(row){
  return [row.asset?.category||row.asset?.name,row.usage,row.asset?.rights==='preview'?'仅供审片':''].filter(Boolean).join(' · ');
}

export function boardText(board){
  const lines=['# '+board.title+' · 开头 '+board.variant,board.product+' · '+board.total+' 秒 · '+board.provider,
    '以下为拍摄和后期计划，未生成视频。对标景别为建议，运镜为本片设计。',board.scene];
  if(board.casting)lines.push('出镜安排　'+castLine(board.casting));
  lines.push(board.type+' · '+styles[board.type].name,board.guidance,board.rhythm);
  if(board.edit.reference)lines.push(board.edit.reference);
  lines.push('','## 生成分段建议','每段时间从零起算，连续动作保持相同机位和道具。只作生成规划。');
  if(board.shoot){
    lines.push('连续性　'+board.shoot.lock,'对镜台词仅用原片同步人声，旁白镜头保持闭口，人物图需授权。');
    for(const g of board.shoot.segments)lines.push('',segmentNote(g),packNote(g),g.continuity,...g.problems,...g.parts,
      ...g.lines.map(l=>l.at+' 秒 · '+l.voice+'　'+l.text),...g.refs.map(x=>'对标线索　'+x));
  }else for(const g of board.edit.groups)lines.push('',g.from+'–'+g.end+' 秒',...g.parts);
  if(board.preview)lines.push('自动获取的商品图仅供审片，商用前需核实授权。');
  for(const r of board.rows){
    lines.push('','## '+r.start+'–'+r.end+' 秒 · '+r.label+' · '+r.mode,'',r.line,'',
      '- 镜头　'+[r.framing,r.camera,r.action].join(' · '),'- 对标　'+r.reference,
      '- 素材　'+material(r)+(r.asset?.category?' · '+r.asset.name:''));
    if(r.acting)lines.push('- '+r.voice+'　'+r.acting);
    if(r.issues.length)lines.push('- 复核　'+r.issues.join(' · '));
    lines.push('','画面提示词　'+r.prompt);
  }
  return lines.join('\n');
}

export function thumbnail(asset,taskId){
  if(asset?.kind!=='image')return '';
  const url='/api/video-production/'+encodeURIComponent(taskId)+'/assets/'+encodeURIComponent(asset.id);
  const {x=0,y=0,w=1,h:height=1}=asset.crop||{};
  const width=asset.width||1,fullHeight=asset.height||1;
  const ratio=(w*width)/(height*fullHeight);
  const box=[x*width,y*fullHeight,w*width,height*fullHeight].join(' ');
  return `<a href="${url}" target="_blank" rel="noopener" title="查看商品原图"><svg class="board-picture" width="${Math.min(80,80*ratio)}" height="${Math.min(80,80/ratio)}" role="img" aria-label="${h(asset.name)}" viewBox="${h(box)}" preserveAspectRatio="xMidYMid meet"><image href="${url}" width="${width}" height="${fullHeight}" preserveAspectRatio="none"/></svg></a>`;
}

export function planHtml(board,assets,taskId){
  const shoot=board.shoot;
  if(!shoot)return '';
  const spoken=board.rows.filter(r=>r.direct).length;
  if(board.item){
    const issues=[...new Set([...board.issues,...shoot.segments.flatMap(g=>g.problems)])];
    const base=assets.find(a=>a.id===shoot.baseId);
    const subject=[board.item.subject,board.item.color&&board.item.color+'色系',board.item.spec].filter(Boolean).join(' · ');
    return `<div class="shoot-plan direction-plan">
      <div class="guide-product">${thumbnail(base,taskId)}
        <div><b>${h(subject)}</b><p>${h(board.item.limit)}</p></div>
      </div>
      <div class="brief-between"><strong>${h(shoot.summary)}</strong><small>${spoken?'对镜 '+spoken+' 句 · ':''}画外音 ${board.rows.length-spoken} 句</small></div>
      <div class="shoot-strip">${shoot.segments.map(g=>`<button type="button" data-range="${g.index}" data-source="${g.source}" title="${h(segmentNote(g))}"><b>${h(g.label)}${g.ai?' · 第 '+(shoot.groups.indexOf(g)+1)+' 段':''}</b><small>${g.from}–${g.end} 秒</small></button>`).join('')}</div>
      ${issues.length?`<p class="script-note">${h(issues.join(' · '))}</p>`:''}
    </div>`;
  }
  return `<div class="shoot-plan">
    <div class="brief-between"><strong>制作安排 · ${board.variant} 版</strong><span>${spoken} 句对镜 · ${board.rows.length-spoken} 句旁白</span></div>
    <p class="shoot-total">${board.total} 秒成片 · ${h(shoot.summary)}</p>
    <div class="shoot-strip">${shoot.segments.map(g=>`<button type="button" data-range="${g.index}" data-source="${g.source}" title="${h(segmentNote(g))}" style="flex:${g.length}"><b>${g.label}</b><small>${g.from}–${g.end}s</small></button>`).join('')}</div>
    <p class="board-meta">${h(shoot.lock)}${spoken?' 对镜段须通过有声预检，回收后保留原声。':''}</p>
    ${[...new Set(shoot.segments.flatMap(g=>g.problems))].map(s=>`<span class="script-note">${h(s)}　</span>`).join('')}
    ${shoot.segments.map(g=>`<details data-piece="${g.index}"><summary>${h(segmentNote(g))}</summary>
      <div class="shoot-pics">${g.portraits.map(k=>`<a target="_blank" rel="noopener" href="${photoUrl(k)}"><img src="${photoUrl(k)}" alt="人物参考"></a>`).join('')}
      ${g.images.map(id=>thumbnail(assets.find(a=>a.id===id),taskId)).join('')}
      <span>${h(packNote(g))}</span></div>
      ${g.lines.map(l=>`<p><b>${l.at}s · ${l.voice}</b>　${h(l.text)}</p>`).join('')}
      <p>${h(g.continuity)}</p><p class="cut-lines">${h(g.parts.join('\n'))}</p>
      ${g.refs.length?`<p class="board-meta">对标线索　${h(g.refs.join(' / '))}</p>`:''}
      ${g.problems.length?`<p class="script-note">${h(g.problems.join(' · '))}</p>`:''}
    </details>`).join('')}</div>`;
}

export function boardHtml(board,taskId){
  const first=board.rows[0];
  const shared=first?.asset?.kind==='image'&&board.rows.every(r=>r.asset?.id===first.asset.id);
  const common=first.issues.filter(issue=>board.rows.every(r=>r.issues.includes(issue)));
  const alerts=rows=>rows.length?`<p class="script-note">${h(rows.join(' · '))}</p>`:'';
  return `<div class="brief-between"><strong>类型 ${board.type} · ${styles[board.type].name} · 开头 ${board.variant} · ${board.edit.cuts.length} 镜 · ${board.total} 秒</strong>
    <button type="button" class="button secondary small" data-board-export>导出当前分镜</button></div>
    <p>${board.provider} · 仅做规划。对标景别为建议，运镜为本片设计。${h(board.rhythm)}</p>
    <div class="edit-strip" aria-label="成片切镜时长">${board.edit.cuts.map(c=>`<span style="flex:${round(c.end-c.start)}" title="${h(c.shot)}">${round(c.end-c.start)}s</span>`).join('')}</div>
    <p>${h(board.guidance)}</p>${board.edit.reference?`<p>${h(board.edit.reference)}</p>`:''}
    ${board.shoot?'':`<details class="segment-plan"><summary>查看 ${board.edit.groups.length} 段生成计划 · 仅规划</summary>
      <p>段内从零计时。口播和字幕按完整成片时间轴后期合成。</p>
      ${board.edit.groups.map(g=>`<b>成片 ${g.from}–${g.end} 秒</b><p class="cut-lines">${h(g.parts.join('\n'))}</p>`).join('')}
    </details>`}
    <div class="board-common">${shared?thumbnail(first.asset,taskId):''}<div>
    ${shared?`<b>共用一张商品图 · ${h(first.asset.category||'待分类')}${first.asset.rights==='preview'?' · 仅供审片':''}</b>`:''}
    <p>${h(board.scene)}</p>${alerts(common)}</div></div>
    ${board.rows.map((r,i)=>`<article class="board-row">
      <div><b>${r.start}–${r.end} 秒</b>${shared?'':thumbnail(r.asset,taskId)}</div>
      <div><b>${h(r.mode)} · ${h(r.framing)} · ${h(r.camera)}</b>
      <p class="board-meta">${r.voice||'口播'}　${h(r.line)}</p>${r.acting?`<p>${h(r.acting)}</p>`:''}<p class="cut-lines">${h(cutText(r))}</p>
      ${shared?'':`<p class="board-meta">${h(material(r))}</p>`}
      ${alerts(r.issues.filter(issue=>!common.includes(issue)))}
      <details><summary>对标与画面提示词</summary><p>${h(r.reference)}</p><p class="cut-lines">${h(r.prompt)}</p>
        <button type="button" class="text-link" data-copy-prompt="${i}">复制提示词</button></details></div>
    </article>`).join('')}`;
}
