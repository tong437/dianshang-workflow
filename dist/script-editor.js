import {everydayVariant} from './shoot-plan.js';
import {castLine} from './casting.js';
import {castSummary} from './presenters.js';
import {routes} from './creative-route.js';
import {chooseBase} from './material-choice.js';
import { mountLibTV } from './libtv.js';
import { buildBoard,boardHtml,planHtml,boardText,matchPicture } from './ai-board.js';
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

export function mountScripts(panel,draft,state,task){
  const host=panel.querySelector('[data-script-editor]');
  if(!host||!draft) return;
  let busy=state.busy, variant='A',previewCast=null;
  const key='studio-scripts/'+task.id;
  const pictures=state.assets.filter(a=>a.kind!=='voice'&&!a.conflict&&(!a.profile||a.profile.usable));
  const images=pictures.filter(a=>a.kind==='image');
  let data={token:draft.previewToken,selected:draft.renderedIndex||0,concepts:structuredClone(draft.concepts)};
  try{
    const stored=JSON.parse(localStorage.getItem(key));
    if(stored?.token===draft.previewToken) data=stored;
  }catch{}
  const imported=chooseBase(images.filter(a=>a.rights==='preview'))||images.find(a=>a.rights==='preview'&&!a.profile);
  const gallery=state.assets.filter(a=>a.kind==='image'&&!a.conflict&&a.rights==='preview');
  const signature=gallery.map(a=>a.id+':'+a.category+':'+a.profile?.version).join('|');
  if(gallery.length&&!draft.input.assetId&&signature!==data.gallery){
    for(const c of data.concepts)for(const shot of Object.values(c.plan.shots)){
      if(shot.manualPicture||shot.pictureId&&pictures.some(a=>a.id===shot.pictureId)&&
        (!gallery.some(a=>a.id===shot.pictureId)||data.autoImage&&!data.gallery&&!gallery.some(a=>a.profile)))continue;
      const image=matchPicture(shot,gallery);
      if(image){shot.pictureId=image.id;shot.pictureName=image.name;}else if(gallery.some(a=>a.profile)){shot.pictureId='';shot.pictureName='';}
    }
    data.gallery=signature;
  }
  function save(){
    const node=host.querySelector('[data-saved]');
    try{localStorage.setItem(key,JSON.stringify(data));node.textContent='修改已保存在此浏览器';}
    catch{node.textContent='无法保存到浏览器，请导出脚本';}
  }
  function render(){
    const c=data.concepts[data.selected], p=c.plan;
    const cast=p.casting||previewCast;
    const assets=shot=>'<option value="">待补画面</option>'+pictures.map(a=>`<option value="${h(a.id)}" ${a.id===shot.pictureId?'selected':''}>${h(a.name)}${a.kind==='video'?' · '+a.duration+' 秒':''}</option>`).join('');
    const rows=['hookA','hookB',...p.order].map(k=>{
      const s=p.shots[k], i=p.order.indexOf(k);
      return `<article class="script-shot" data-key="${k}">
        <header><strong>${h(s.label)}</strong><b data-clock></b>
          ${i>=0?`<span class="shot-moves"><button type="button" data-move="-1" aria-label="前移一镜" ${i===0?'disabled':''}>↑</button><button type="button" data-move="1" aria-label="后移一镜" ${i===p.order.length-1?'disabled':''}>↓</button></span>`:''}</header>
        <div class="script-fields">
          <label class="field"><textarea data-edit="narration" aria-label="${h(s.label)}口播与字幕" required maxlength="${i<0?18:36}" rows="2">${h(s.narration)}</textarea></label>
          <label class="shot-duration"><input type="number" min="1.5" max="20" step="0.1" required data-edit="duration" value="${s.duration}" aria-label="${h(s.label)}时长（秒）" ${k==='hookB'?'readonly title="与开头 A 同步"':''}>秒</label>
        </div>
        <details class="shot-extra">
          <summary>${cast?'表演、声音与画面':'画面与依据'} <span data-visual></span></summary>
          <div class="production-fields">
            ${cast?`<label class="field">声音安排<select data-edit="delivery">
              <option value="">自动判断</option>
              ${['face','half'].includes(cast.mode)?`<option value="direct" ${s.delivery==='direct'?'selected':''}>对镜口播</option>`:''}
              <option value="voice" ${s.delivery==='voice'?'selected':''}>画外音</option>
            </select></label>
            <label class="field">画面来源<select data-edit="sourceMode">
              <option value="">自动安排</option><option value="still" ${s.sourceMode==='still'?'selected':''}>本地商品图</option>
              <option value="ai" ${s.sourceMode==='ai'?'selected':''}>AI 生成</option>
            </select></label>
            <label class="field">表情、视线与手势<input data-edit="acting" maxlength="100" value="${h(s.acting)}" placeholder="留空按出镜形式安排"></label>`:''}
            <label class="field">拍摄建议<input data-edit="direction" maxlength="100" value="${h(s.direction)}"></label>
            <label class="field">合成素材<select data-edit="pictureId">${assets(s)}</select></label>
            <label class="field">${s.fact?'已核实事实 · 修改请更新来源':'文案依据'}<input data-edit="evidence" maxlength="280" value="${h(s.evidence)}"></label>
          </div>
          ${s.reference?`<p class="muted-text">参考　${h(s.reference.notes)}</p>`:''}
        </details>
        <p class="script-note" data-rate></p>
      </article>`;
    }).join('');
    const warnings=c.warnings.filter(w=>!w.includes(' · 补一张'));
    host.innerHTML=`<div class="brief-between"><h2>${h(routes[draft.input.route]?.label||'原创编导')} · ${data.concepts.length===1?'推荐方案':'选择创意方向'}</h2>
      <button class="button secondary small" type="button" data-export>导出脚本与分镜</button></div>
      ${castSummary(cast)}
      ${!p.casting?`<div class="brief-between"><small data-try-status>${previewCast?'试排不改服务器原稿。编辑会保存在此浏览器。':'旧稿可按所选人物和当前对标自动试排。'}</small>
        <button type="button" class="button secondary small" data-try-cast>${previewCast?'退出试排':'按所选人物试排'}</button></div>`:''}
      <div class="script-choices">${data.concepts.map((item,i)=>`<button type="button" data-idea="${i}" aria-pressed="${i===data.selected}"><small>方案 ${i+1}　${item.provider==='deepseek'?'DeepSeek':'本地'} · ${item.plan.order.length+1} 镜</small><strong>${h(item.title)}</strong><span>${h(item.promise)}</span></button>`).join('')}</div>
      ${draft.input.useDeepSeek&&data.concepts.some(item=>item.provider==='local')?`<p class="script-note">${h(draft.director.message)}</p>`:''}
      <details class="brief-explain">
        <summary>创作依据与补拍建议 · ${h(draft.structure.lead)}</summary>
        <p>${h(draft.structure.label)}</p>
        ${draft.references.length?`<p>参考作品　${h(draft.references[0].title)}</p>`:''}
        <p>${h(c.transfer)}</p>
        ${c.additional.length?`<p>建议补拍　${h(c.additional.join(' / '))}</p>`:''}
      </details>
      <div class="script-summary">
        <div class="brief-between"><h4>完整口播 · <span data-length></span></h4>
          <div class="script-toggle">${['A','B'].map(v=>`<button type="button" data-listen="${v}" aria-pressed="${v===variant}">开头 ${v}</button>`).join('')}</div></div>
        <p data-script-a ${variant==='A'?'':'hidden'}></p><p data-script-b ${variant==='B'?'':'hidden'}></p>
      </div>
      ${warnings.length?`<p class="script-note">${h(warnings.join(' '))}</p>`:''}
      <div data-shoot></div>
      <div class="brief-between" data-alternative hidden><small>${data.previous?.[data.selected]?'日常场景版仅保存在当前浏览器。':'缺验证实拍？可改成同一商品的日常取放脚本，保留时长和素材。'}</small>
        <button type="button" class="button secondary small" data-everyday>${data.previous?.[data.selected]?'恢复改写前的方案':'改为日常场景'}</button></div>
      <details class="ai-board"><summary>AI 分镜预览 <span data-board-title></span></summary>
        <div data-board></div>
      </details>
      <details class="ai-board" data-libtv></details>
      <form data-storyboard-confirm>
        ${cast?`<label class="field">全片场景与道具位置<input maxlength="120" data-continuity value="${h(p.continuity)}" placeholder="留空自动安排，例如瓶身在键盘右侧，右手从画面下方入镜"></label>`:''}
        <div class="brief-between"><h3>分镜编辑</h3><span class="muted-text">两个开头等长，共用正文 · 一段口播可以跨多个镜头</span></div>
        <div class="brief-fill fill-pictures" data-picture-fill hidden>
          <select aria-label="用于空镜头的商品图">${images.map(a=>`<option value="${h(a.id)}">${h(a.name)}</option>`).join('')}</select>
          <button type="button" class="button secondary small" data-fill-image>用此图补齐空镜头</button>
        </div>
        ${rows}
        <div class="motion-panel">
          <div class="motion-choice">
            <label class="field">画面制作<select data-motion>
              <option value="photo">商品图动效 · 本地</option>
              ${/挂抽|悬挂.*纸|挂式抽/.test(p.productLabel)?'<option value="illustration">挂位场景动画 · 本地</option>':''}
              <option value="seedance" ${state.sceneConfigured?'':'disabled'}>AI 场景 · Seedance${state.sceneConfigured?'':'（未配置）'}</option>
              <option value="">原素材合成</option>
            </select></label>
            <p class="muted-text" data-motion-note></p>
          </div>
          ${imported?`<div class="imported-shot"><a target="_blank" rel="noopener" href="/api/video-production/${encodeURIComponent(task.id)}/assets/${encodeURIComponent(imported.id)}"><img alt="已自动获取的主图" src="/api/video-production/${encodeURIComponent(task.id)}/assets/${encodeURIComponent(imported.id)}"></a>
          <div><b>${h(imported.source)}</b><p>自动取图仅供审片，请核实授权。${imported.screened?'已检查边缘价签，请复核实际画面。':'未识别价签，请核对原图。'}</p></div></div>`:''}
        </div>
        <div class="script-footer">
          <div><p data-ready></p><span class="muted-text" data-saved></span></div>
          <div class="script-actions">
            <button type="button" class="button secondary" data-brief-go="library">补充素材</button>
            <button class="button secondary" value="text" data-submit-script>文字预演 A/B</button>
            <button class="button primary" value="video" data-submit-script>合成视频 A/B</button>
          </div>
          <p class="form-error" role="alert" data-script-error></p>
        </div>
      </form>`;
    const form=host.querySelector('form');
    const mode=form.querySelector('[data-motion]');
    const original=mode.querySelector('option[value=""]');
    mode.value=Object.values(p.shots).some(s=>pictures.find(a=>a.id===s.pictureId)?.kind==='video')?'':(data.motion||'photo');
    if(mode.selectedIndex<0)mode.value='photo';
    mode.onchange=()=>{data.motion=mode.value==='seedance'?'photo':mode.value;refresh();save();};
    const syncLibTV=mountLibTV(host.querySelector('[data-libtv]'),{taskId:task.id,assets:pictures,token:data.token,projects:state.libtvDrafts??=[],media:state.libtvMedia??=[],concept:data.selected});
    let board;
    function updateBoard(){
      board=buildBoard(cast&&!p.casting?{...c,plan:{...p,casting:cast}}:c,pictures,draft.structure,variant);
      host.querySelector('[data-alternative]').hidden=!data.previous?.[data.selected]&&!(board.shoot?.segments.some(g=>g.source==='proof')&&everydayVariant(c));
      const shoot=host.querySelector('[data-shoot]');
      const opened=[...shoot.querySelectorAll('[data-piece][open]')].map(el=>el.dataset.piece);
      shoot.innerHTML=planHtml(board,pictures,task.id);
      for(const item of shoot.querySelectorAll('[data-piece]'))item.open=opened.includes(item.dataset.piece);
      host.querySelector('[data-board-title]').textContent=variant+' 版 · '+board.rows.length+' 段口播 · '+board.edit.cuts.length+' 镜 · 查看动作与素材';
      host.querySelector('[data-board]').innerHTML=boardHtml(board,task.id);
    }
    function refresh(){
      let missing=0,empty=0,invalid=false,videoBound=false,preview=false;
      const timeline=videoTimeline('A',p);
      const total=round(timeline.reduce((sum,t)=>sum+t.duration,0));
      p.total=total;
      updateBoard();
      host.querySelector('[data-length]').textContent=total+' 秒';
      for(const v of ['A','B']){
        const full=videoTimeline(v,p).map(t=>p.shots[t.key].narration.trim()).join(' ');
        host.querySelector('[data-script-'+v.toLowerCase()+']').textContent=full;
      }
      for(const row of form.querySelectorAll('[data-key]')){
        const k=row.dataset.key, s=p.shots[k];
        const slot=k==='hookB'?timeline[0]:timeline.find(t=>t.key===k);
        row.querySelector('[data-clock]').textContent=slot.start+'–'+round(slot.start+s.duration)+' 秒';
        const file=pictures.find(a=>a.id===s.pictureId);
        if(file?.kind==='video')videoBound=true;
        if(file?.rights==='preview')preview=true;
        const issue=!file?'待补画面':file.kind==='video'&&file.duration<s.duration?'视频素材太短':'';
        if(issue) missing++;
        if(!file) empty++;
        s.pictureName=file?.name||'';
        s.visual=!file?'待补商品画面':file.kind==='video'?'授权视频 · 请核对画面':({scenario:'商品全貌',detail:'商品特写',reason:'要点卡',check:'核对卡'}[s.layout]||'商品图');
        const planned=board.rows.find(r=>r.key===k);
        row.querySelector('[data-visual]').textContent=[planned?.voice,planned?.source&&planned.mode,issue||file?.name||s.visual].filter(Boolean).join(' · ');
        if(planned?.acting&&row.querySelector('[data-edit=acting]'))row.querySelector('[data-edit=acting]').placeholder=planned.acting;
        const dense=s.narration.replace(/[，。！？、,.!? ]/g,'').length>s.duration*4.6;
        const warn=s.fact&&s.narration!==draft.concepts[data.selected].plan.shots[k].narration&&s.evidence===draft.concepts[data.selected].plan.shots[k].evidence;
        if(!s.narration.trim()||warn) invalid=true;
        if(warn) row.querySelector('details').open=true;
        row.querySelector('[data-rate]').textContent=[dense?'口播偏长，建议延长或缩句':'',warn?'修改了商品事实，请更新来源':''].filter(Boolean).join(' · ');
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
      const blocked=invalid||different||total>90;
      syncLibTV(board,blocked||busy);
      const proof=board.shoot?.segments.some(g=>g.source==='proof');
      form.querySelector('[data-ready]').textContent=different?'主对标已变更，请回创作设置重新生成。':total>90?'最长 90 秒，请缩短镜头。':
        invalid?'请补齐口播或更新依据。':proof?'效果镜头还需同款实拍，图片预览仅供检查节奏。':missing?'还有 '+missing+' 处待补画面，可先听配音。':'画面已配齐，请核对口播和素材。';
      form.querySelector('[data-brief-go="library"]').hidden=!missing;
      form.querySelector('[data-picture-fill]').hidden=!images.length||!empty;
      for(const btn of form.querySelectorAll('[data-submit-script]')){
        const video=btn.value==='video';
        btn.hidden=video&&(!!missing||videoBound&&preview);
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
      if(field==='direction'){s.manualDirection=true;s.camera='';s.framing='';}
      s[field]=field==='duration'?+el.value:el.value;
      if(field==='duration'&&k==='hookA'){
        p.shots.hookB.duration=s.duration;
        form.querySelector('[data-key=hookB] [data-edit=duration]').value=s.duration;
      }
      refresh();save();
    };
    form.payload=()=>({motion:mode.value,previewToken:data.token,referenceId:draft.input.referenceId,concept:data.selected,
      continuity:p.continuity,order:p.order,shots:Object.fromEntries(Object.entries(p.shots).map(([k,{narration,evidence,pictureId,duration,direction,acting,delivery,sourceMode}])=>[k,{narration,evidence,pictureId,duration,direction,acting,delivery,sourceMode}]))});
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
        const target=host.querySelector('[data-piece="'+button.dataset.range+'"]');
        target.open=!target.open;return;
      }
      const {idea,move,listen}=button.dataset;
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
      if(listen){
        variant=listen;
        refresh();
        for(const item of host.querySelectorAll('[data-listen]')) item.setAttribute('aria-pressed',String(item.dataset.listen===variant));
        host.querySelector('[data-script-a]').hidden=variant!=='A';
        host.querySelector('[data-script-b]').hidden=variant!=='B';
      }
      if(idea!==undefined){data.selected=+idea;render();save();}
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
        a.href=URL.createObjectURL(new Blob([isBoard?boardText(board):scriptText(c)],{type:'text/markdown;charset=utf-8'}));
        a.download=(isBoard?'AI分镜-'+variant+'-':'原创分镜-')+c.title+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
      }
    };
    host.refresh=(pending=busy)=>{busy=pending;refresh();};
    refresh();
  }
  render();
}
