import {storySummary,storyText} from './story-cards.js';
import {everydayVariant,shotStrategy} from './shoot-plan.js';
import {castLine} from './casting.js';
import {castSummary} from './presenters.js';
import {mountVoice} from './voice-studio.js';
import {mountCut} from './production-cut.js';
import {checkMaterials,chooseBase,planningAssets,compatible,canReference} from './material-choice.js';
import { libtvPrompt,mountLibTV } from './libtv.js';
import { buildBoard,boardHtml,planHtml,boardText,matchPicture,thumbnail } from './ai-board.js';
import { videoTimeline } from './video-plan.js';

const h = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const round=n=>Math.round(n*10)/10;

export function fillEmptyPictures(plan,assets,imageId){
  const image=assets.find(a=>a.id===imageId&&a.kind==='image'&&!a.conflict);
  if(!image) return 0;
  let count=0;
  for(const shot of Object.values(plan.shots)){
    if(shot.pictureId&&assets.some(a=>a.id===shot.pictureId)) continue;
    shot.pictureId=image.id;
    shot.manualPicture=true;
    shot.pictureName=image.name;
    count++;
  }
  return count;
}

export function scriptText(concept){
  const {plan}=concept;
  const lines=['# '+concept.title,concept.promise,concept.transfer,''];
  if(plan.casting)lines.push('出镜安排　'+castLine(plan.casting),'');
  for(const v of ['A','B']){
    const timeline=videoTimeline(v,plan);
    lines.push('## '+v+' 版',timeline.map(t=>plan.shots[t.key].narration).join(' '),'');
  }
  lines.push('## 分镜');
  for(const t of [...videoTimeline('A',plan).slice(0,1),...videoTimeline('B',plan)]){
    const s=plan.shots[t.key];
    lines.push('',t.start+'–'+round(t.start+t.duration)+' 秒 · '+s.label,s.narration,
      '拍摄建议　'+(s.direction||'待定'),'合成画面　'+s.visual+' · '+(s.pictureName||'待补素材'),'依据　'+s.evidence);
    if(s.acting)lines.push('表演　'+s.acting);
    if(s.delivery)lines.push('声音　'+(s.delivery==='direct'?'对镜口播':'画外音'));
    if(s.reference) lines.push('结构参考　'+s.reference.title+' · '+s.reference.notes+' · '+s.reference.url);
  }
  if(concept.additional.length) lines.push('','## 可选补拍',...concept.additional);
  return lines.join('\n');
}

// One active edit per handoff. Keep the raw reference title, link and
// transcript in the local reference library, not in every shot or prompt.
export function handoffText(board,concept){
  const {rows,variant,shoot,item,casting}=board;
  const name=[item.subject,item.materials?.sku||item.color&&item.color+'色系',item.spec].filter(Boolean).join(' · ');
  const out=['# '+concept.title+' · '+variant+' 版 · '+board.total+' 秒',name,concept.plan.sourceSpan?'主对标选段　'+concept.plan.sourceSpan:board.promise,
    '',rows.some(r=>r.cue)?'原片结构　'+board.arc:board.arc,
    ...(concept.transfer&&concept.transfer!==board.promise?['本片改编　'+concept.transfer]:[]),castLine(casting),shoot.lock,'',shoot.summary];
  const issues=[...new Set([...board.issues,...shoot.segments.flatMap(g=>g.problems)])];
  if(concept.plan.creative){
    const {name,mechanism,boundary,proof,inspiration}=concept.plan.creative;
    out.push('','## AI 创意带货','前 6 秒 · '+name+'　'+mechanism,boundary,proof);
    const card=concept.plan.storyCard;
    if(card)out.push('剧情　'+card.title+' · '+card.hook,storyText(card),'反转镜号　'+(concept.plan.storyTurnKey?board.rows.findIndex(r=>r.key===concept.plan.storyTurnKey)+1:concept.plan.storyTurn),card.sound);
    if(inspiration)out.push('创意参考　'+(concept.plan.creative.inspirationNote||inspiration.source));
  }
  if(item.materials)out.push('本品依据　已核对 '+item.materials.proofIds.length+' 张资料图'+(item.materials.reverseId?' · 两面分别绑定，剪辑换面':''));
  if(item.supplement)out.push('换面试排　'+item.supplement.basis+'。借用主对标 '+item.supplement.time+' 秒的试戴角度。另一面按本款图案与底色互换预排，生成前须核对。');
  if(issues.length)out.push('待核对　'+issues.join(' · '));
  out.push('','## 口播与分镜');
  for(const r of rows){
    const shot=concept.plan.shots[r.key];
    out.push('','### '+r.start+'–'+r.end+' 秒 · '+r.label+' · '+r.voice,r.line);
    if(shot.voiceSource)out.push('口播来源　'+voiceLabel(shot,r.line));
    if(r.cue)out.push('对标　'+(shot.creativePhase?shot.reference.notes:referenceMoment(r)));
    if(r.strategy)out.push(['制作　'+r.strategy.advice,r.strategy.states.join(' → '),r.strategy.note,r.strategy.gap].filter(Boolean).join(' · '));
    if(r.side)out.push('本款　'+(r.side==='reverse'?(item.supplement?'另一面待核 · 沿用基准图色系':'另一面'):'基准面')+' · '+(r.asset?.name||'待补图'));
    out.push(r.mode+'　'+r.framing+' · '+r.camera+' · '+r.action);
    if(shot.fact)out.push('依据　'+shot.evidence);
    if(r.source!=='ai')out.push('素材　'+(r.asset?.name||'待补同款素材'));
  }
  if(!shoot.groups.length)return out.join('\n');
  out.push('','## LibTV 分段指令','下列时间从每段的 0 秒开始。配音时只保留对镜原声，画外音和字幕按上方全片时间对齐。');
  for(const [i,g] of shoot.groups.entries()){
    const images=g.images.map(id=>rows.find(r=>r.asset?.id===id)?.asset?.name||name);
    out.push('','### '+g.from+'–'+g.end+' 秒 · '+(g.direct?'对镜原声':'无声画面')+(g.trim?' · 尾部剪去 '+g.trim+' 秒':''),
      images.length?'同款商品图　'+images.join('、'):'先补齐干净同款图，再准备此段。',
      ...(g.guide?['主对标补图　'+g.guide.time+' 秒 · '+g.guide.topic+'（默认仅在本地比对）']:[]),
      ...(g.portraits.length?['人物参考　'+g.portraits.map((_,i)=>i?'侧面':'正面').join('、')]:[]),
      '',libtvPrompt(board,i));
  }
  return out.join('\n');
}

function referenceMoment({cue,method,adjustment}){
  const at=Number.isFinite(cue.start)&&cue.end>cue.start?cue.start+'–'+cue.end+' 秒':'第 '+(cue.i+1)+' 段';
  return [at,method,adjustment,cue.evidence?.basis||cue.action&&'画面推测为'+cue.action,cue.pace].filter(Boolean).join(' · ');
}

function voiceLabel(shot,value){
  const source=shot.voiceSource;
  if(source.kind==='DeepSeek 编排'||source.kind?.startsWith('本地'))
    return (value!==source.line?'已手动修改 · 原稿为':'口播来源 · ')+source.kind;
  return (value!==source.line?'已手动修改':source.kind==='换面提问'?'开头改编':source.adapted?'主对标口播 · 轻改':'主对标口播 · 原句')+' · '+source.kind;
}

function visionReport(draft,p,taskId){
  const result=draft.director?.vision;
  if(!result)return '';
  const used=new Map(['hookA',...p.order].map(key=>[p.shots[key].reference?.beat,p.shots[key]]));
  const rows=draft.structure.beats.map(b=>{
    const shot=used.get(b.i),ev=b.evidence;
    const source=!shot?'未采用':shot.visualDirection?'视觉拍法':ev?.reviewed?'人工校正':shot.adjustment?'商品资料约束':'本地编排';
    return `<li><b>${h(b.start+'–'+b.end)} 秒</b>　${h(ev?.topic||'动作不明')} · ${h(source)}
      <small>${h(ev?.vision?.observed||'未返回视觉观察')}</small></li>`;
  });
  return `<div class="script-note" data-visual-result><strong>DeepSeek 视觉选段 · ${h(p.sourceSpan)}</strong>
    <p>${h(result.reason)}</p><small>输入 ${result.frames} 帧 · ${result.calls} 次视觉请求 · ${result.tokens||'未返回'} tokens · 原片不能证明本款规格或功效。</small>
    ${result.catalogue?.length?`<details><summary>商品图解读 · ${result.catalogue.length} 张</summary>
      ${result.catalogue.map(a=>`<p><a target="_blank" rel="noopener" href="/api/video-production/${encodeURIComponent(taskId)}/assets/${encodeURIComponent(a.id)}">图 ${a.index+1} ↗</a>　${h(a.detail||'未返回局部说明')}</p>`).join('')}</details>`:''}
    <details><summary>核对选段内的 ${rows.length} 个时段与采用来源</summary><ol>${rows.join('')}</ol></details></div>`;
}

function comparison(shot,structure){
  const cue=structure?.beats?.find(b=>b.i===shot.reference?.beat);
  if(!cue||!shot.follow)return '';
  const info=cue.evidence||{};
  const when=Number.isFinite(cue.start)?cue.start+'–'+cue.end+' 秒':'第 '+(cue.i+1)+' 段';
  const poses=[...new Set((info.samples||[]).map(f=>f.pose).filter(Boolean))];
  const caption=info.ocr?.join(' / ');
  const v=info.vision;
  const stage=shotStrategy(info,/连续实拍|同一曝光/.test(shot.direction)?'proof':'ai');
  const lines=[...(v?[[`视觉观察 · ${v.confidence}置信 · ${v.times.join(' / ')} 秒`,v.observed]]:[]),
    ...(stage?[[stage.advice,stage.note||stage.purpose],['看点',stage.note&&stage.purpose],
      ['状态顺序',stage.states.join(' → ')],['固定部位',stage.fixed],['运动部位',stage.moving],
      ['关联商品图',stage.images.map(a=>'图 '+(a.index+1)+' '+a.detail).join(' / ')],['还缺',stage.gap]]:[]),
    ['原片明暗（0–255）',info.samples?.filter(f=>Number.isFinite(f.luma)).map(f=>f.time+' 秒 · '+f.luma).join(' → ')],
    ['本地推测',poses.join(' → ')||cue.action],['原声',info.voice],['字幕',info.subtitle],['画面文字',caption],
    ...(info.insights||[]).map(n=>['解读 · '+n.name,n.text])];
  return `<div class="shot-source"><b>主对标　${h(when)}</b>
    <div class="source-frames" data-source-frames="${cue.i}"></div>
    <strong>${h([info.topic||shot.method,info.basis].filter(Boolean).join(' · '))}</strong>
    ${lines.filter(([,value])=>value).map(([k,v])=>`<p><small>${h(k)}</small>　${h(v)}</p>`).join('')}
    ${!info.voice&&!caption&&shot.sourceExcerpt?'<p>'+h(shot.sourceExcerpt)+'</p>':''}
    ${shot.adjustment?'<p class="source-change">'+h(shot.adjustment)+'</p>':''}
    </div>`;
}

async function referenceFrames(draft,taskId){
  const id=draft.input.referenceId;
  if(!draft.structure.analysisCreated||!id)return;
  const response=await fetch('/api/video-production/'+encodeURIComponent(taskId)+'/guide/'+encodeURIComponent(id)+'/frames');
  if(!response.ok)throw Error();
  const result=await response.json();
  if(result.created!==draft.structure.analysisCreated)throw Error();
  return result.windows;
}

export function mountScripts(panel,draft,state,task){
  const host=panel.querySelector('[data-script-editor]');
  if(!host||!draft) return;
  const variant='A';
  let busy=state.busy,previewCast=null;
  const key='studio-scripts/'+task.id;
  const all=planningAssets(state.assets,state.libtvMedia);
  const pictures=all.filter(a=>a.kind!=='voice'&&!a.conflict&&!a.alternate&&(!a.profile||a.profile.usable));
  const frames=referenceFrames(draft,task.id).catch(()=>null);
  const images=pictures.filter(a=>a.kind==='image');
  let data={token:draft.previewToken,selected:draft.renderedIndex||0,concepts:structuredClone(draft.concepts)};
  try{
    const stored=JSON.parse(localStorage.getItem(key));
    if(stored?.token===draft.previewToken) data=stored;
  }catch{}
  const imported=chooseBase(images.filter(a=>a.rights==='preview'))||images.find(a=>a.rights==='preview'&&!a.profile);
  const gallery=images.filter(a=>a.rights==='preview');
  const signature=gallery.map(a=>a.id+':'+a.category+':'+a.profile?.version).join('|');
  if(gallery.length&&!draft.input.assetId&&signature!==data.gallery){
    for(const c of data.concepts)for(const shot of Object.values(c.plan.shots)){
      if(shot.side||shot.manualPicture||shot.pictureId&&pictures.some(a=>a.id===shot.pictureId)&&
        (!gallery.some(a=>a.id===shot.pictureId)||data.autoImage&&!data.gallery&&!gallery.some(a=>a.profile)))continue;
      const anchor=pictures.find(a=>a.id===c.plan.item?.anchor);
      const image=matchPicture(shot,gallery.filter(a=>compatible(anchor,a)));
      if(image){shot.pictureId=image.id;shot.pictureName=image.name;}else if(gallery.some(a=>a.profile)){shot.pictureId='';shot.pictureName='';}
    }
    data.gallery=signature;
  }
  if(!data.concepts[data.selected])data.selected=0;
  function save(){
    data.variant=variant;
    const node=host.querySelector('[data-saved]');
    try{localStorage.setItem(key,JSON.stringify(data));node.textContent='修改已保存在此浏览器';}
    catch{node.textContent='无法保存到浏览器，请导出脚本';}
  }
  function render(){
    const c=data.concepts[data.selected], p=c.plan;
    const cast=p.casting||previewCast;
    const assets=shot=>'<option value="">待补画面</option>'+pictures.map(a=>`<option value="${h(a.id)}" ${a.id===shot.pictureId?'selected':''}>${h(a.name)}${a.kind==='video'?' · '+a.duration+' 秒':''}</option>`).join('');
    const rows=['hookA',...p.order].map(k=>{
      const s=p.shots[k], i=p.order.indexOf(k);
      const source=comparison(s,draft.structure);
      return `<article class="script-shot${source?' compare-shot':''}" data-key="${k}">
        ${source}
        <header><strong>${k==='hookA'&&!p.creative?'开头':h(s.label)}</strong><b data-clock></b>
          ${i>=0&&(!p.creative||s.creativePhase==='body'&&!p.item.sides)?`<span class="shot-moves"><button type="button" data-move="-1" aria-label="前移一镜" ${i<=(p.creative?1:0)?'disabled':''}>↑</button><button type="button" data-move="1" aria-label="后移一镜" ${i>=p.order.length-(p.creative?2:1)?'disabled':''}>↓</button></span>`:''}</header>
        ${s.creativePhase?`<div class="creative-action"><div data-creative-action></div>${s.reference?`<small>正文参考 · ${h(s.reference.notes)}</small>`:''}</div>`:''}
        ${s.follow?`<div class="follow-cue"><span data-bound-picture></span><div><strong>本片动作${s.visualDirection?' · 视觉编导':''}${s.side==='reverse'?' · 另一面':s.side?' · 基准面':''}</strong>　<span data-follow-action>${h(s.direction)}</span>
          ${s.question?'<small>购买疑问 · '+h(s.question)+'</small>':''}
          <small data-shot-basis></small></div></div>`:''}
        ${s.voiceSource?`<small data-voice-source>${h(voiceLabel(s,s.narration))}</small>`:''}
        <div class="script-fields">
          <label class="field"><textarea data-edit="narration" aria-label="${h(s.label)}口播与字幕" required maxlength="${i<0?18:36}" rows="2">${h(s.narration)}</textarea></label>
          <label class="shot-duration"><input type="number" min="1.5" max="20" step="0.1" required data-edit="duration" ${s.creativePhase==='opening'?'readonly':''} value="${s.duration}" aria-label="${h(s.label)}时长（秒）">秒</label>
        </div>
        <details class="shot-extra">
          <summary>${cast?'表演、声音与画面':'画面与依据'} <span data-visual></span></summary>
          <div class="production-fields">
            ${cast?`<label class="field" ${['face','half'].includes(cast.mode)?'':'hidden'}>声音安排<select data-edit="delivery">
              <option value="">自动判断</option>
              ${['face','half'].includes(cast.mode)?`<option value="direct" ${s.delivery==='direct'?'selected':''}>对镜口播</option>`:''}
              <option value="voice" ${s.delivery==='voice'?'selected':''}>画外音</option>
            </select></label>
            <label class="field">画面来源<select data-edit="sourceMode" ${s.needsFootage?'disabled':''}>
              <option value="">${s.needsFootage?'限本款实拍':'自动安排'}</option><option value="still" ${s.sourceMode==='still'?'selected':''}>本地商品图</option>
              <option value="ai" ${s.sourceMode==='ai'?'selected':''}>AI 生成</option>
            </select></label>
            <label class="field">表情、视线与手势<input data-edit="acting" maxlength="100" value="${h(s.acting)}" placeholder="留空按出镜形式安排"></label>`:''}
            <label class="field">本镜动作<input data-edit="direction" maxlength="100" value="${h(s.direction)}"></label>
            <label class="field">商品图或实拍<select data-edit="pictureId">${assets(s)}</select></label>
            <label class="field">${s.fact?'已核实事实 · 修改请更新来源':'文案依据'}<input data-edit="evidence" maxlength="280" value="${h(s.evidence)}"></label>
          </div>
          ${s.sourceExcerpt?`<p class="muted-text">本地转写或画面文字（待核对）　${h(s.sourceExcerpt)}</p>`:''}
          ${s.reference?`<p class="muted-text">参考　${h(s.reference.notes)}${s.method?' → '+h(s.method):''}</p>`:''}<p class="board-meta" data-action-plan></p>
        </details>
        <p class="script-note" data-rate></p>
      </article>`;
    }).join('');
    const warnings=c.warnings.filter(w=>!w.includes(' · 补一张'));
    const current=!!p.item;
    host.innerHTML=`<div class="brief-between edit-heading"><h2>${h(c.title)}</h2>
      <div class="edit-links">
        <button class="text-link making-only" type="button" data-brief-go="script">← 编辑脚本</button>
        <button class="button secondary small" type="button" data-export>${current?'导出制作单':'导出脚本'}</button>
        <button class="button primary small writing-only" type="button" data-brief-go="produce">去制作 →</button>
      </div></div>
      <div class="writing-only">
      ${!current?`<div class="brief-between legacy-note"><small>旧版脚本。若要使用同款裁图和分段合成，请重新编排。</small>
        <button type="button" class="text-link" data-brief-go="setup">按当前资料重新编排</button></div>`:''}
      ${!p.casting?`<details class="brief-explain"><summary>旧版人物试排</summary><div class="brief-between"><small data-try-status>${previewCast?'试排保存在本机。':'可沿用旧稿查看出镜安排。'}</small>
        <button type="button" class="button secondary small" data-try-cast>${previewCast?'退出试排':'按所选人物试排'}</button></div></details>`:''}

      ${draft.director?.narration?.fallback?.length?'<details class="script-note"><summary>查看保留备用口播的原因</summary>'+draft.director.narration.fallback.map(f=>'<p>对标第 '+(f.beat+1)+' 段 · '+h(f.reason)+'</p>').join('')+'</details>':''}
      ${p.creative?`<div class="creative-meta"><strong>AI 创意带货 · ${h([p.storyCard?.title,p.creative.name].filter(Boolean).join(' / '))}</strong>
        <span>${h(draft.director.message)}</span><p>${p.promise===p.storyCard?.hook?'':h(p.promise)+' '}${h(p.creative.boundary)}</p>
        <small>${h([p.creative.mainCount?'正文参考 '+p.creative.mainCount+' 条拍法':'正文按本品编排',p.creative.inspirationNote].filter(Boolean).join('　/　'))}</small></div>`:''}
      ${storySummary(p.storyCard,h)}
      ${!p.creative&&(draft.director?.narration?.retained||draft.input.useDeepSeek&&(p.sourceSpan||data.concepts.some(item=>item.provider==='local')))?`<p class="script-note">${h(draft.director.message)}</p>`:''}
      ${visionReport(draft,p,task.id)}
      ${p.storyCard?'<p class="direction-reason" data-story-turn></p>':'<p class="direction-reason">'+h(c.transfer||c.promise)+'</p>'}
      ${p.item?.materials?`<div class="bound-review"><b>已核对 · ${h(p.item.materials.sku)}</b>${p.item.materials.proofIds.map(id=>thumbnail(all.find(a=>a.id===id),task.id)).join('')}<small>资料仅供核对</small></div>`:''}
      ${p.item?.supplement&&!p.item.materials?`<div class="bound-review"><b>双面依据</b>${p.item.supplement.ids.map(id=>thumbnail(all.find(a=>a.id===id),task.id)).join('')}<small>${h(p.item.supplement.basis)}</small></div>`:''}
      <details class="brief-explain">
        <summary>${draft.structure.beats?.length?'对标逻辑与出镜':'创作依据与出镜'} · ${h(p.arc||draft.structure.lead)}</summary>
        <p>${h(draft.structure.label)}${draft.references.length?' · '+h(draft.references[0].title.slice(0,40)):''}</p>
        <div data-reference-map></div>
        ${c.promise!==c.transfer?'<p>'+h(c.promise)+'</p>':''}
        ${castSummary(cast)}
        ${c.additional.length?`<p>补拍建议　${h(c.additional.join(' / '))}</p>`:''}
      </details>
      </div>
      <div class="script-summary">
        <div class="brief-between"><h4>完整口播 · <span data-length></span></h4>
        </div>
        <p data-script-a></p>
      </div>
      ${warnings.length?`<p class="script-note">${h(warnings.join(' '))}</p>`:''}
      <div data-shoot></div>
      <div class="writing-only"><div class="brief-between" data-alternative hidden><small>${data.previous?.[data.selected]?'日常场景版仅保存在当前浏览器。':'缺验证实拍？可改成同一商品的日常取放脚本，保留时长和素材。'}</small>
        <button type="button" class="button secondary small" data-everyday>${data.previous?.[data.selected]?'恢复改写前的方案':'改为日常场景'}</button></div>
      <details class="ai-board" ${current?'hidden':''}><summary>AI 分镜预览 <span data-board-title></span></summary>
        <div data-board></div>
      </details>
      </div>
      <section class="making-only" data-production-tools>
      <div class="brief-between production-blocker" data-blocker hidden>
        <p role="status"></p><button type="button" class="text-link" data-brief-go="library">补充素材 →</button>
      </div>

      <details class="ai-board voice-studio" data-voice-panel hidden></details>
      <details class="ai-board" data-libtv></details>
      <details class="ai-board final-cut" data-cut hidden></details>
      </section>
      <form data-storyboard-confirm>
        <div class="writing-only">
        ${cast?`<label class="field">全片场景与道具位置<input maxlength="120" data-continuity value="${h(p.continuity)}" placeholder="留空自动安排，例如瓶身在键盘右侧，右手从画面下方入镜"></label>`:''}
        <div class="brief-between"><h3>分镜编辑</h3></div>
        <div class="brief-fill fill-pictures" data-picture-fill hidden>
          <select aria-label="用于空镜头的商品图">${images.map(a=>`<option value="${h(a.id)}">${h(a.name)}</option>`).join('')}</select>
          <button type="button" class="button secondary small" data-fill-image>用此图补齐空镜头</button>
        </div>
        ${rows}
        <div class="brief-between"><p data-ready></p><small data-saved></small></div>
        <div class="edit-next"><button type="button" class="button primary" data-brief-go="produce">去制作 →</button></div>
        </div>
        <details class="local-preview making-only"><summary>本地预演 · 使用逐镜配音检查台词和节奏</summary>
        <div class="motion-panel">
          ${p.item?.supplement?'<p class="script-note">本地预演用基准图占位，仅检查口播节奏。请在 LibTV 分段核对另一面的图案与配色。</p>':''}
          <div class="motion-choice">
            <label class="field">画面制作<select data-motion>
              <option value="photo">商品图动效 · 本地</option>
              ${/挂抽|悬挂.*纸|挂式抽/.test(p.productLabel)?'<option value="illustration">挂位场景动画 · 本地</option>':''}
              ${!current&&state.sceneConfigured?'<option value="seedance">AI 场景 · Seedance</option>':''}
              <option value="">原素材合成</option>
            </select></label>
            <p class="muted-text" data-motion-note></p>
          </div>
          ${imported?`<div class="imported-shot"><a target="_blank" rel="noopener" href="/api/video-production/${encodeURIComponent(task.id)}/assets/${encodeURIComponent(imported.id)}"><img alt="已自动获取的主图" src="/api/video-production/${encodeURIComponent(task.id)}/assets/${encodeURIComponent(imported.id)}"></a>
          <div><b>${h(imported.source)}</b><p>自动取图仅供审片，请核实授权。${imported.screened?'已检查边缘价签，请复核实际画面。':'未识别价签，请核对原图。'}</p></div></div>`:''}
        </div>
        <div class="script-footer">

          <div class="script-actions">
            <button class="button secondary" value="text" data-submit-script>文字预演</button>
            <button class="button primary" value="video" data-submit-script>本地预演</button>
          </div>
          <p class="form-error" role="alert" data-script-error></p>
        </div>
        </details>
      </form>`;
    const form=host.querySelector('form');
    const mode=form.querySelector('[data-motion]');
    const original=mode.querySelector('option[value=""]');
    mode.value=Object.values(p.shots).some(s=>pictures.find(a=>a.id===s.pictureId)?.kind==='video')?'':(data.motion||'photo');
    if(mode.selectedIndex<0)mode.value='photo';
    mode.onchange=()=>{data.motion=mode.value==='seedance'?'photo':mode.value;refresh();save();};
    const edit=()=>form.payload();
    const opts={taskId:task.id,token:data.token,media:state.libtvMedia??=[],concept:data.selected,guide:draft.voiceGuides?.[data.selected],readEdit:edit,sourceAssets:state.assets};
    const cut=host.querySelector('[data-cut]');
    opts.voice=mountVoice(host.querySelector('[data-voice-panel]'),opts,state,()=>cut.onvoicechange?.());
    const syncCut=mountCut(host.querySelector('[data-cut]'),opts);
    const syncLibTV=mountLibTV(host.querySelector('[data-libtv]'),{...opts,frames,assets:pictures,projects:state.libtvDrafts??=[],
      onMedia:(action,entry)=>{
        if(action==='crop'&&entry&&!pictures.some(a=>a.id===entry.id)){
          const pack=planningAssets(state.assets,[entry]).find(a=>a.id===entry.id);
          if(pack){
            pictures.unshift(pack);images.unshift(pack);
            for(const row of form.querySelectorAll('[data-key]')){
              const shot=p.shots[row.dataset.key];
              const picker=row.querySelector('[data-edit=pictureId]');
              picker.add(new Option(pack.name,pack.id));
              if(!shot.side&&!shot.manualPicture&&(!shot.pictureId||shot.pictureId===pack.parent)){
                shot.pictureId=picker.value=pack.id;shot.pictureName=pack.name;
              }
            }
            save();
          }
        }
        refresh();
      }});
    let board;
    frames.then(windows=>{
      for(const box of host.querySelectorAll('[data-source-frames]')){
        const cue=draft.structure.beats.find(b=>b.i===+box.dataset.sourceFrames);
        const samples=windows?.[box.dataset.sourceFrames]?.filter(f=>f.time>=cue.start&&f.time<cue.end);
        box.innerHTML=samples?.length?samples.map(f=>`<figure><img loading="lazy" src="data:image/jpeg;base64,${h(f.thumb)}" alt="原片 ${h(f.time)} 秒"><figcaption>${h(f.time)} s</figcaption></figure>`).join(''):
          windows===null?'拆解已更新或不可用，请重新编排。':'本段无关键帧';
      }
    });
    function updateBoard(){
      board=buildBoard(cast&&!p.casting?{...c,plan:{...p,casting:cast}}:c,pictures,draft.structure,variant);
      try{checkMaterials(p,all);}catch(e){board.issues.unshift(e.message);}
      host.querySelector('[data-alternative]').hidden=!data.previous?.[data.selected]&&!(board.shoot?.segments.some(g=>g.source==='proof')&&everydayVariant(c));
      const shoot=host.querySelector('[data-shoot]');
      const opened=[...shoot.querySelectorAll('[data-piece][open]')].map(el=>el.dataset.piece);
      shoot.innerHTML=planHtml(board,pictures,task.id);
      for(const item of shoot.querySelectorAll('[data-piece]'))item.open=opened.includes(item.dataset.piece);
      if(current){
        host.querySelector('[data-reference-map]').innerHTML=board.rows.filter(r=>r.cue).map(r=>
          '<p>'+h(referenceMoment(r))+'<br><strong>本片 '+r.start+'–'+r.end+' 秒</strong>　'+h(r.action)+'</p>').join('');
        return;
      }
      host.querySelector('[data-board-title]').textContent=board.rows.length+' 段口播 · '+board.edit.cuts.length+' 镜 · 查看动作与素材';
      host.querySelector('[data-board]').innerHTML=boardHtml(board,task.id);
    }
    function refresh(){
      let missing=0,empty=0,invalid=false,videoBound=false,preview=false;
      const timeline=videoTimeline('A',p);
      const total=round(timeline.reduce((sum,t)=>sum+t.duration,0));
      if(!p.creative)p.total=total;
      updateBoard();
      host.querySelector('[data-length]').textContent=total+' 秒';
      if(p.storyCard){
        const i=timeline.findIndex(t=>t.key===p.storyTurnKey);
        const slot=timeline[i];
        host.querySelector('[data-story-turn]').textContent=slot?'剧情转折 · 第 '+(i+1)+' 镜 · '+slot.start+'–'+round(slot.start+slot.duration)+' 秒　'+p.shots[slot.key].direction:'';
      }
      host.querySelector('[data-script-a]').textContent=timeline.map(t=>p.shots[t.key].narration.trim()).join(' ');
      for(const row of form.querySelectorAll('[data-key]')){
        const k=row.dataset.key, s=p.shots[k];
        const slot=timeline.find(t=>t.key===k);
        row.querySelector('[data-clock]').textContent=slot.start+'–'+round(slot.start+s.duration)+' 秒';
        const file=pictures.find(a=>a.id===s.pictureId);
        if(file?.kind==='video')videoBound=true;
        if(file?.rights==='preview')preview=true;
        const issue=!file?'待补画面':file.kind==='video'&&file.duration<s.duration?'视频素材太短':'';
        if(issue) missing++;
        if(!file) empty++;
        s.pictureName=file?.name||'';
        s.visual=!file?'待补商品画面':file.kind==='video'?'授权视频 · 请核对画面':({scenario:'商品全貌',detail:'商品特写',reason:'可见细节',check:'同款原图'}[s.layout]||'商品图');
        const planned=board.rows.find(r=>r.key===k);
        if(s.creativePhase&&planned)row.querySelector('[data-creative-action]').textContent=[planned.mode,planned.framing,planned.camera,planned.action].join(' · ');
        if(s.follow&&planned){
          row.querySelector('[data-follow-action]').textContent=planned.action;
          row.querySelector('[data-bound-picture]').innerHTML=thumbnail(planned.asset,task.id);
          row.querySelector('[data-shot-basis]').textContent=[planned.voice,planned.framing,
            s.side==='reverse'&&p.item?.supplement&&'借用对标换面 · 本款另一面配色待核',
            p.item?.materials?.sku||(planned.asset?.category==='单包正面'?'单品裁图':planned.asset?.category)||'待补商品图',s.fact&&s.evidence].filter(Boolean).join(' · ');
        }
        row.querySelector('[data-visual]').textContent=[planned?.voice,planned?.source&&planned.mode,issue||file?.name||s.visual].filter(Boolean).join(' · ');
        row.querySelector('[data-action-plan]').textContent=planned?[planned.action,planned.acting].filter(Boolean).join(' · '):'';
        if(planned?.acting&&row.querySelector('[data-edit=acting]'))row.querySelector('[data-edit=acting]').placeholder=planned.acting;
        const dense=s.narration.replace(/[，。！？、,.!? ]/g,'').length>s.duration*4.6;
        const warn=s.fact&&s.narration!==draft.concepts[data.selected].plan.shots[k].narration&&s.evidence===draft.concepts[data.selected].plan.shots[k].evidence;
        const badDuration=!row.querySelector('[data-edit=duration]').validity.valid;
        if(!s.narration.trim()||warn||badDuration)invalid=true;
        if(warn) row.querySelector('details').open=true;
        row.querySelector('[data-rate]').textContent=[badDuration?'时长应为 1.5–20 秒，保留一位小数':dense?'口播偏长，建议延长或缩句':'',warn?'修改了商品事实，请更新来源':''].filter(Boolean).join(' · ');
      }
      original.disabled=preview;
      for(const opt of mode.options)if(opt!==original) opt.disabled=videoBound||opt.value==='seedance'&&!state.sceneConfigured;
      if(preview&&!mode.value&&!videoBound)mode.value='photo';
      if(videoBound&&!preview)mode.value='';
      form.querySelector('[data-motion-note]').textContent=videoBound&&preview?'自动商品图与实拍视频请分开制作。':({
        photo:'主图随镜头推近、移位，自动配音和字幕。无需视频模型。',
        illustration:'按口播演示挂点和取纸空间，穿插商品主图。仅作动画示意。',
        seedance:'付费生成 '+(p.order.length-1)+' 个共用场景，商品图在本地合成。仅发送这些镜头的拍摄建议和口播。',
        '':'使用已绑定的自有或授权素材。'
      })[mode.value];
      const different=panel.querySelector('[name=referenceId]').value!==draft.input.referenceId;
      const blocked=invalid||different||total>90||!!board.issues?.length;
      const poster=current&&board.rows.some(r=>r.asset?.kind==='image'&&!canReference(r.asset));
      opts.voice.update(board,blocked||busy);
      syncCut(board,blocked||busy);
      syncLibTV(board,blocked||busy);
      const proof=board.shoot?.segments.some(g=>g.source==='proof');
      form.querySelector('[data-ready]').textContent=different?'主对标已变更，请回创作设置重新生成。':total>90?'最长 90 秒，请缩短镜头。':
        board.issues?.length?board.issues[0]:invalid?'请检查各镜头的口播、时长与依据。':proof?'效果镜头还需同款实拍，图片预览仅供检查节奏。':poster?'先裁出单品图或选择同款原图。':missing?'还有 '+missing+' 处待补画面，可先听配音。':current?'':'画面已配齐，请核对口播和素材。';
      const blocker=host.querySelector('[data-blocker]');
      const gap=!!(missing||poster||proof);
      blocker.hidden=!blocked&&!gap;
      blocker.querySelector('p').textContent=form.querySelector('[data-ready]').textContent;
      blocker.querySelector('button').hidden=!gap;
      form.querySelector('[data-picture-fill]').hidden=!images.length||!empty;
      for(const btn of form.querySelectorAll('[data-submit-script]')){
        const video=btn.value==='video';
        btn.hidden=video&&(!!missing||videoBound&&preview||poster);
        btn.disabled=busy||blocked||btn.hidden;
        btn.className='button '+(video||missing?'primary':'secondary');
      }
    }
    form.oninput=event=>{
      const el=event.target, field=el.dataset.edit;
      if(el.hasAttribute('data-continuity')){p.continuity=el.value;refresh();save();return;}
      if(!field)return;
      const k=el.closest('[data-key]').dataset.key;
      const s=p.shots[k];
      if(field==='pictureId')s.manualPicture=true;
      if(field==='narration'&&s.voiceSource){
        const tag=el.closest('[data-key]').querySelector('[data-voice-source]');
        if(tag)tag.textContent=voiceLabel(s,el.value);
      }
      if(field==='direction'){const note=el.closest('[data-key]').querySelector('[data-follow-action]');if(note)note.textContent=el.value;s.manualDirection=true;s.camera='';s.framing='';}
      if(field==='duration'&&!el.validity.valid){refresh();return;}
      s[field]=field==='duration'?+el.value:el.value;
      if(field==='duration'&&k.startsWith('hook')){
        p.shots.hookB.duration=s.duration;
      }
      refresh();save();
    };
    form.payload=()=>({motion:mode.value,previewToken:data.token,referenceId:draft.input.referenceId,concept:data.selected,
      continuity:p.continuity,order:p.order,shots:Object.fromEntries(Object.entries(p.shots).map(([k,{narration,evidence,pictureId,duration,direction,acting,delivery,sourceMode,manualDirection,manualPicture}])=>[k,{narration,evidence,pictureId,duration,direction,acting,delivery,sourceMode,manualDirection,manualPicture}]))});
    host.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-everyday')){
        data.previous??={};
        if(data.previous[data.selected]){
          data.concepts[data.selected]=data.previous[data.selected];delete data.previous[data.selected];
        }else{
          const next=everydayVariant(c);
          if(!next)return;
          data.previous[data.selected]=c;data.concepts[data.selected]=next;
        }
        render();save();return;
      }
      if(button.hasAttribute('data-try-cast')){
        try{previewCast=previewCast?null:panel.querySelector('[data-quick-draft]').previewCasting();render();}
        catch(e){host.querySelector('[data-try-status]').textContent=e.message;}
        return;
      }
      if(button.hasAttribute('data-range')){
        if(current){
          const g=board.shoot.segments[+button.dataset.range];
          const target=g.ai?host.querySelector('[data-libtv]'):form.querySelector('[data-key="'+board.rows.find(r=>r.start===g.from).key+'"] details');
          host.closest('.brief-workspace').querySelector('.brief-nav [data-brief-go="'+(g.ai?'produce':'script')+'"]').click();
          target.open=true;
          if(g.ai){
            const select=target.querySelector('[data-segment]');
            const index=String(board.shoot.groups.indexOf(g));
            if(select.value!==index){select.value=index;select.onchange();}
          }
          target.scrollIntoView({block:'start'});return;
        }
        const target=host.querySelector('[data-piece="'+button.dataset.range+'"]');
        target.open=!target.open;return;
      }
      const {move}=button.dataset;
      if(button.hasAttribute('data-fill-image')){
        const id=form.querySelector('[data-picture-fill] select').value;
        const count=fillEmptyPictures(p,pictures,id);
        for(const row of form.querySelectorAll('[data-key]')){
          row.querySelector('[data-edit=pictureId]').value=p.shots[row.dataset.key].pictureId;
        }
        refresh();
        save();
        host.querySelector('[data-saved]').textContent='已补 '+count+' 处画面 · '+host.querySelector('[data-saved]').textContent;
      }
      if(move){
        const k=button.closest('[data-key]').dataset.key;
        const i=p.order.indexOf(k);
        p.order.splice(i,1);p.order.splice(i+Number(move),0,k);
        render();save();host.querySelector('[data-key="'+k+'"]').scrollIntoView({block:'center'});
      }
      if(button.hasAttribute('data-copy-prompt')){
        const text=board.rows[Number(button.dataset.copyPrompt)].prompt;
        navigator.clipboard?.writeText(text).then(()=>button.textContent='已复制',()=>button.textContent='请选中上方文字复制');
      }
      const isBoard=button.hasAttribute('data-board-export');
      if(isBoard||button.hasAttribute('data-export')){
        const a=document.createElement('a');
        const handoff=current?handoffText(board,c):'';
        a.href=URL.createObjectURL(new Blob([handoff||(isBoard?boardText(board):scriptText(c))],{type:'text/markdown;charset=utf-8'}));
        a.download=(current?'制作单-'+variant+'-':isBoard?'AI分镜-'+variant+'-':'原创分镜-')+c.title+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
      }
    };
    host.refresh=(pending=busy)=>{busy=pending;refresh();};
    refresh();
  }
  render();
}
