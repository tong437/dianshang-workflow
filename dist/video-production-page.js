import {pickerHtml} from './presenters.js';
import {materialReview,bindMaterialReview} from './material-review.js';
import {routes,mountRoutes} from './creative-route.js';
import {thumbnail} from './ai-board.js';
import {materialGap,chooseBase,usage,productClues,canReference,compatible,planningAssets} from './material-choice.js';
import { galleryPending } from './product-source.js';
import { styles,materialAdvice } from './video-style.js';
import { mountScripts } from './script-editor.js';
import { createVideoPlan, videoSlots, videoBlockers, videoTimeline } from './video-plan.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const kinds = { image: '照片', video: '视频', voice: '口播录音' };
const labels = { running: '正在制作', ready: '可审片', failed: '制作失败', interrupted: '上次制作中断' };

async function request(path, method = 'GET', data, type) {
  const options = { method, cache: 'no-store' };
  if (data !== undefined) {
    options.headers = { 'Content-Type': type || 'application/json' };
    options.body = type ? data : JSON.stringify(data);
  }
  const response = await fetch(path, options);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || '制作服务没有响应，请确认已启动新版工作台。');
  return result;
}

function scanSummary(state,taskId){
  const current=state.materialScan?.revision===state.galleryRevision&&state.materialScan;
  const r=current||{};
  const all=state.assets.filter(a=>!a.conflict&&a.kind==='image');
  const images=all.filter(a=>!a.alternate);
  const detailCount=images.filter(a=>a.previewDetail||a.name?.startsWith('百应图文详情')).length;
  if(!current&&!images.length)return '';
  const base=chooseBase(images);
  images.sort((a,b)=>Number(b===base)-Number(a===base));
  return `<div class="material-report"><strong>同款商品图 · ${images.length} 张</strong> <span>含 ${detailCount} 张图文资料 · 已折叠 ${all.length-images.length} 张近似图</span>
    ${current?`<p>商品决策页${r.carousel?'读到 '+r.carousel+' 张轮播候选图':'本次未读到轮播图'}， ${r.extraChecked?'规格图 '+r.spec+' 张，图文详情 '+r.description+' 张':'规格和图文详情未核验'}。全部来源共检查 ${r.candidates} 张。新增 ${r.added}，重复 ${r.duplicate}，未通过 ${r.rejected}，失效 ${r.unavailable}。</p>
    <p>${escape([r.extension&&'上次采集使用百应连接 '+r.extension,r.detailError||(r.carousel?'':r.detail),...(r.reasons||[])].filter(Boolean).join(' · '))}</p>`:''}
    ${state.buyinTarget&&(images.length<2||!r.extraChecked)?'<p><button class="button secondary small" data-source-picture data-open-gallery>打开百应并补采图集</button> 详情页加载后自动读取，返回这里查看结果。</p>':''}
    ${state.buyinTarget?`<p><a target="_blank" rel="noopener" href="https://haohuo.jinritemai.com/ecommerce/trade/detail/index.html?id=${encodeURIComponent(state.buyinTarget.productId)}&amp;origin_type=pc_buyin_selection_decision">商品预览页 ↗</a> · ${escape(r.preview?.error||(r.preview?'页面图片 '+(r.preview.gallery+r.preview.description)+' 张，独立规格图 '+r.preview.sku+' 张':'尚未读取，请使用百应连接 0.2.5 及以上'))}</p>`:''}
    <p>${base?'默认按第一张的外观选图。未识别出颜色和规格时，请核对原图。':'暂无可靠外观基准，请核对商品款式。'}</p>
    <div class="material-strip">${images.map(a=>`<figure>
      <strong>${a===base?'外观基准 · ':a.previewDetail?'图文资料 · ':''}${escape(a.category||'待分类')}</strong>
      <img src="/api/video-production/${encodeURIComponent(taskId)}/assets/${encodeURIComponent(a.id)}" alt="${escape(a.name)}">
      <figcaption><a href="/api/video-production/${encodeURIComponent(taskId)}/assets/${encodeURIComponent(a.id)}" target="_blank" rel="noopener">查看原图</a> · ${escape([a.profile?.color&&a.profile.color+'色',a.profile?.spec].filter(Boolean).join(' ')||'规格待核')}
      <div>${escape(usage(a,base))}</div>
      <span>${escape([...(a.profile?.flags||[]),a.profile?.multi?'多款待核':''].filter(Boolean).join(' · '))}</span>
      ${a.profile?.words.length?'<details><summary>识别文字</summary>'+escape(a.profile.words.join(' · '))+'</details>':''}${a.crop&&(a.crop.w<1||a.crop.h<1)?' · 含促销边栏':''}</figcaption>
      </figure>`).join('')}</div>
    <p>分类为本地推测。自动取图仅供审片，商用前请核实授权。</p></div>`;
}

function renderVersions(container, data, base) {
  const cards=data.versions.map(version => {
    const folder = `${base}/versions/${encodeURIComponent(version.id)}`;
    return `<article class="production-version" data-version-id="${escape(version.id)}">
      <div><div class="brief-between"><b>${version.kind==='libtv'?'竖屏审片 · '+escape(version.seconds||30)+' 秒':'开头 '+escape(version.variant)}</b><span class="muted-text">${labels[version.status]||''} · ${escape(new Date(version.createdAt).toLocaleString('zh-CN'))}</span></div>
      <strong>${escape(version.title)}</strong>
      ${version.error ? `<p class="form-error">${escape(version.error)}</p>` : ''}</div>
      ${version.status === 'ready' ? `<details><summary>打开预览及下载</summary><video controls playsinline preload="none" src="${folder}/final.mp4"></video>
        <div class="muted-text">版本 ${escape(version.id.slice(0,8))}</div>
        <div class="production-toolbar"><a href="${folder}/final.mp4?download=1" download>MP4</a>
        <a href="${folder}/captions.srt" download="captions-${version.variant}.srt">字幕 SRT</a>
        <a href="${folder}/manifest.json" download="version-${version.variant}.json">分镜与依据</a></div></details>` : ''}
    </article>`;
  });
  // Keep an open player intact while the other variant finishes rendering.
  if(container.querySelector('[data-version-id]')){
    const rows=container.querySelectorAll('[data-version-id]');
    if(rows.length===cards.length && [...rows].every((row,i)=>row.dataset.versionId===data.versions[i].id)){
      rows.forEach((row,i)=>{if(!row.querySelector('video')) row.outerHTML=cards[i];});
      return;
    }
  }
  const [first,second]=data.versions;
  const recent=second && (first.draftId?first.draftId===second.draftId:first.createdAt===second.createdAt) && first.variant!==second.variant ? 2:1;
  container.innerHTML=cards.length ? `<div class="version-pair">${cards.slice(0,recent).join('')}</div>
    ${cards.length>recent?`<details class="version-history"><summary>更早的版本（${cards.length-recent}）</summary>
      <div class="version-pair">${cards.slice(recent).join('')}</div></details>`:''}` : `<div class="brief-empty">还没有制作版本。${data.storyboard?'在分镜中合成文字预演或视频。':'生成脚本后即可合成文字预演。'}
    <button class="button secondary" data-brief-go="${data.storyboard?'script':'setup'}">${data.storyboard?'查看分镜':'去创作'}</button></div>`;
}

function optionsFor(assets, id, voice) {
  const relevant = assets.filter(asset => voice ? asset.kind === 'voice' : asset.kind !== 'voice');
  return '<option value="">未绑定</option>' + relevant.map(asset =>
    `<option value="${escape(asset.id)}" ${id === asset.id ? 'selected' : ''}>${escape(asset.name)}${asset.duration ? ' · ' + asset.duration.toFixed(1) + ' 秒' : ''}</option>`).join('');
}

function quickEditor(state, draft, task, productLabel,people) {
  const pictures = planningAssets(state.assets,state.libtvMedia).filter(a=>!a.alternate&&!a.conflict && a.kind!=='voice'&&(!a.profile||a.profile.usable));
  const conflicts = state.assets.filter(a=>a.conflict);
  const recent = state.quickDraft?.motion==='seedance'?null:state.quickDraft;
  const choices = state.referenceChoices || [];
  const selected = choices.filter(item => item.selected);
  const refId = task.mainId ?? draft?.input.referenceId ?? (selected.length === 1 ? selected[0].id : recent?.referenceId || '');
  const same=!!draft&&draft.input.referenceId===refId;
  const facts = draft?.facts ?? recent?.facts ?? task.profile?.facts ?? [];
  const clues=productClues(state.assets);
  return `<form data-brief-view="setup" class="brief-setup" data-quick-draft>
    <section class="panel brief-card brief-direction">
      <h2>这条视频怎么拍</h2>
      <div class="field">
        <div class="brief-between"><label for="brief-ref">主对标 <span class="muted-text">可选 · 已入库 ${choices.length} 条</span></label><span class="brief-ref-tools" data-reference-tools></span></div>
        <select id="brief-ref" name="referenceId">
          <option value="">自由创作，不使用对标</option>
          ${choices.map(ref=>`<option value="${escape(ref.id)}" ${refId===ref.id?'selected':''}>${escape(ref.title)}</option>`).join('')}
        </select>
      </div>
      <div class="creation-guide">
        <strong data-guide-title></strong><p data-guide-summary></p>
        <div data-guide-selection aria-live="polite" hidden></div>
        <details data-guide-details hidden><summary></summary><p data-guide-evidence></p><ul data-guide-actions></ul>
          <p>依据本机抽帧或文稿推测，不能据此确定人物身份或对口型。对标原片不上传。</p>
        </details>
      </div>
      <details class="brief-supplement route-settings"><summary>编排方式 <span data-route-label></span></summary>
        <div class="brief-between"><strong>创作路线</strong><button type="button" class="text-link" data-route-auto hidden>恢复推荐</button></div>
        <input type="hidden" name="route" value="${escape(same?draft.input.route||'':'')}">
        <div class="creation-options">${Object.entries(routes).map(([k,r])=>`<button type="button" data-route-choice="${k}">${r.label}<small></small></button>`).join('')}</div>
        <p data-route-note></p>
      </details>
      <div class="brief-pair">
        <label class="field">商品短名<input name="productLabel" maxlength="22" placeholder="留空自动提取" value="${escape(task.profile?.label||draft?.input.productLabel||productLabel)}"></label>
        <label class="field">目标时长<select name="seconds">${[30,35,40].map(n=>`<option value="${n}" ${([30,35,40].includes(draft?.input.seconds)?draft.input.seconds:35)===n?'selected':''}>${n} 秒</option>`).join('')}</select></label>
      </div>
      <label class="field">创意要求<textarea rows="2" name="focus" maxlength="160" placeholder="例如，像朋友分享试戴感受。跟拍时优先沿用原口播，只在需要时补一句过渡。">${escape(draft?.input.focus)}</textarea></label>
      <div class="brief-generate">
        <label class="reference-reviewed"><input type="checkbox" name="useDeepSeek" ${state.deepseekConfigured && (draft?.input.useDeepSeek ?? false) ? 'checked' : ''} ${state.deepseekConfigured ? '' : 'disabled'}>${state.deepseekConfigured?'使用 DeepSeek':'本地编排'}</label>
        <button class="button primary" data-start-production>${draft?'重新生成方案':'生成创作方案'}</button>
      </div>
      <div data-vision-option hidden>
        <label class="reference-reviewed"><input type="checkbox" name="useVision" autocomplete="off">让 DeepSeek 看主对标关键帧并选择片段</label>
        <p class="muted-text">勾选即确认有权发送本次主对标的关键帧（可能含真人）、转写、字幕、画面文字和编导笔记。每段最多 3 帧，单次请求。口播优先沿用原句，缺失镜头用本地拆解补齐。按用量计费。不会向 LibTV 自动提交原片或关键帧。</p>
      </div>
      <details class="brief-cost" data-cost><summary>可能产生 API 费用 · 查看发送内容</summary>
        <p>发送商品短名、事实正文、人群场景、创意要求、出镜方式、讲述风格、目标时长、对标时序、分析标签、画面推测、逐镜动作及待润色口播、素材类别、审片标记和时长。普通文本模式不发送对标原文和图片。视觉模式会额外发送上方列出的资料。两种模式都不附上人物库照片、原视频、原声音频或作品链接。</p></details>
      <p class="muted-text" data-local-note hidden>跟拍优先沿用主对标口播，缺少可用原句时才补写。</p>
      ${draft?'<p class="script-note">重新生成会替换当前方案，请先导出要保留的修改。</p>':''}
      <p data-writing role="status"></p>
    </section>
    <aside class="panel brief-card brief-inputs">
      ${pickerHtml(same?draft:null,people)}
      <div class="guide-product" data-product-base></div>
      <div data-borrow-settings hidden>
        <label class="reference-reviewed"><input type="checkbox" name="borrowSide" ${draft?.input.borrowSide===false?'':'checked'}>借用主对标补充画面</label>
        <p class="board-meta">从每段选一帧参考动作和拍摄角度，人物和商品用自己的。对标帧默认留在本机，可在 LibTV 分段中单独勾选。</p>
      </div>
      ${materialReview(planningAssets(state.assets,state.libtvMedia),draft?.input.materials,task.id)}
      <details class="brief-supplement" data-style-options>
        <summary>分镜风格 <span data-style-label></span></summary>
      <label class="field">分镜风格<select name="videoStyle"><option value="">自动</option>${Object.entries(styles).map(([key,s])=>`<option value="${key}" ${same&&draft.input.route&&draft.input.videoStyle===key?'selected':''}>${key} · ${s.name}</option>`).join('')}</select></label>
      <p data-material-advice class="style-advice"></p>
      </details>
      <details class="brief-supplement" data-facts>
        <summary>商品资料 <span data-fact-count></span></summary>
        <p>仅作备选。以本商品为准，只在能回答观众疑问时引用一条。</p>
        ${clues.length?`<p>图片识别结果待核对，可能来自不同款式。请先查看原图。</p>
        ${clues.map((c,i)=>`<div class="brief-between"><a target="_blank" rel="noopener" title="${escape(c.line)}" href="/api/video-production/${encodeURIComponent(task.id)}/assets/${encodeURIComponent(c.id)}">${escape(c.text)} · 原图 ↗</a><button type="button" class="text-link" data-clue="${i}">已核对，备选</button></div>`).join('')}`:''}
        ${[0,1].map(i=>`<label class="field">已核实 ${i+1}<input name="fact${i}" maxlength="30" value="${escape(facts[i]?.text)}" placeholder="30 字以内"></label>
          <label class="field">依据 ${i+1}<input name="basis${i}" maxlength="280" value="${escape(facts[i]?.source)}" placeholder="商品详情、包装或实测记录"></label>`).join('')}
      </details>
      <details class="brief-supplement" data-transcript>
        <summary>对标逐字稿 <span data-transcript-state></span></summary>
        <p>优先使用这里的文稿，留空时沿用对标拆解。</p>
        <label class="field">字幕或逐字稿<textarea name="referenceTranscript" rows="5" maxlength="8000" placeholder="支持 SRT、VTT 或纯文本">${escape(refId && refId===draft?.input.referenceId ? draft.input.referenceTranscript : '')}</textarea></label>
      </details>
      <div class="brief-media">
        <div class="brief-between"><strong>指定素材 <small>选填</small></strong><button type="button" class="text-link" data-brief-go="library">管理素材</button></div>
        ${pictures.length ? `<select name="assetId" aria-label="画面素材"><option value="">自动分配 · ${pictures.length} 份可用</option>
          ${pictures.map(a=>`<option value="${escape(a.id)}" ${draft?.input.assetId===a.id?'selected':''}>${escape(a.name)}</option>`).join('')}</select>` : '<p>可以先写脚本、听配音，之后再补图或视频。</p>'}
        ${conflicts.length?`<details class="brief-conflict"><summary>${conflicts.length} 张图片疑似不符，已排除</summary>${conflicts.map(a=>`<p>${escape(a.name)} · ${escape(a.conflict)}</p>`).join('')}</details>`:''}
      </div>
    </aside>
  </form>
  <section class="panel brief-card" data-brief-view="script" data-script-editor hidden></section>
  <section class="panel brief-card" data-brief-view="versions" hidden>
    <h2>制作版本</h2>
    <div data-production-versions></div>
    ${recent ? `<details class="production-shot"><summary>修改最近一次合成的开头</summary>
      <form data-quick-revise class="production-fields">
        <label class="field">要改的版本<select name="variant"><option value="A">开头 A</option><option value="B">开头 B</option></select></label>
        <label class="field">开头口播<input name="opening" required maxlength="18" value="${escape(recent.openingA)}"></label>
        <button class="button secondary small" data-start-production>重做所选开头</button>
      </form>
      <p class="muted-text">保留原版本，沿用同一段正文和收尾。</p></details>` : ''}
  </section>`;
}

function fields(plan, assets) {
  return videoSlots.map(slot => {
    const shot = plan.shots[slot.key];
    const field = (key, caption, max) => `<label class="field">${caption}<textarea name="${slot.key}.${key}" rows="2" maxlength="${max}">${escape(shot[key])}</textarea></label>`;
    return `<details ${slot.key === 'hookA' ? 'open' : ''} class="production-shot"><summary>${slot.label} · ${slot.start}–${slot.start + slot.duration} 秒</summary>
      <div class="production-fields">
        ${field('visual', '画面计划', 350)}${field('narration', '口播稿', 180)}${field('caption', '成片字幕', 120)}
        ${field('evidence', '依据或实拍核对项', 350)}
        <label class="field">绑定画面<select name="${slot.key}.pictureId">${optionsFor(assets, shot.pictureId, false)}</select></label>
        <label class="field">绑定口播录音<select name="${slot.key}.voiceId">${optionsFor(assets, shot.voiceId, true)}</select></label>
        <label class="reference-reviewed"><input name="${slot.key}.confirmed" type="checkbox" ${shot.confirmed ? 'checked' : ''}> 本镜头的商品事实与实拍已核对</label>
      </div></details>`;
  }).join('');
}

function readPlan(form) {
  const data = new FormData(form);
  const keys = ['visual', 'narration', 'caption', 'evidence', 'pictureId', 'voiceId'];
  return { title: data.get('title').trim(), shots: Object.fromEntries(videoSlots.map(({ key }) => [key, {
    ...Object.fromEntries(keys.map(name => [name, data.get(key + '.' + name).trim()])),
    confirmed: data.has(key + '.confirmed')
  }])) };
}

export async function mountVideoProduction(panel, task, {openSetup=false,openLibrary=false,readBuyin,readPreview,hasDetailSources,sourceLink='',productLabel='',referenceTools=()=>''}={}) {
  if (!panel || !task) return;
  const base = '/api/video-production/' + encodeURIComponent(task.id);
  let state;
  try { state = await request(base); }
  catch (error) {
    panel.textContent=error.message+' 仍可在下方编辑手写简报。';
    const shell=panel.closest('.brief-workspace');
    shell.querySelector('.brief-nav').hidden=true;
    shell.querySelector('[data-brief-view="manual"]').hidden=false;
    return;
  }
  if (!panel.isConnected) return;
  let sourceError='', pendingGallery=false;
  async function loadPicture(foreground=false){
    let gallery,preview,extension='';
    sourceError='';
    const target=state.buyinTarget;
    if(target&&readBuyin){
      try{
        const known=target.commodityId||localStorage.getItem('buyin-detail/'+target.productId)||'';
        gallery=await readBuyin({...target,commodityId:known},version=>{extension=version;},foreground);
        if(gallery?.commodityId)localStorage.setItem('buyin-detail/'+target.productId,gallery.commodityId);
      }catch(e){sourceError=e.message;}
    }
    try{
      if(target&&readPreview&&await hasDetailSources?.().catch(()=>false)){
        try{preview=await readPreview(target.productId);}
        catch{preview={error:'商品预览未能完成读取'};}
      }
      const updated=await request(base+'/materials','POST',{gallery,preview,extension,detailError:sourceError});
      Object.assign(state,updated);
      if(target)try{
        const key='detail-check/'+target.productId;
        if(sourceError&&/未连接|失效/.test(sourceError))sessionStorage.setItem(key,'retry');
        else sessionStorage.removeItem(key);
      }catch{}
    }catch(e){sourceError=e.message;}
  }
  let people=[];
  try{people=await request('/api/presenters');}
  catch{panel.textContent='人物库读取失败，请刷新后再试。';return;}
  if(!panel.isConnected)return;
  const focusListener=async()=>{
    if(!panel.isConnected){window.removeEventListener('focus',focusListener);return;}
    try{
      const next=await request('/api/presenters');
      if(!panel.isConnected||JSON.stringify(people)===JSON.stringify(next))return;
      people=next;
      const form=panel.querySelector('[data-quick-draft]');
      if(!form)return;
      const {castPerson}=form.elements;
      form.querySelector('.cast-picker').outerHTML=pickerHtml(null,people);
      form.elements.castPerson.value=people.some(p=>!p.archived&&p.id===castPerson.value)?castPerson.value:'';
      form.refreshPicker(people);
      say('人物库已更新，已有分镜保持原版本。');
    }catch{say('未能刷新人物库，请重新加载。');}
  };
  window.addEventListener('focus',focusListener);
  panel.addEventListener('presenters-return',focusListener);
  let storyboard=state.storyboard;
  const workspace=panel.closest('.brief-workspace');
  const nav=workspace.querySelector('.brief-nav');
  let view='setup', returnView='setup';
  function show(next, scroll=false){
    if(pendingGallery&&scroll){
      pendingGallery=false;
      body(readPlan(panel.querySelector('[data-production-plan]')),next);
    }
    if(next==='library'){
      if(view!=='library') returnView=view;
      const back=panel.querySelector('[data-library-back]');
      back.dataset.briefGo=returnView;
      back.textContent='返回'+({setup:'创作设置',script:'脚本与分镜',versions:'制作版本',manual:'手动工具'})[returnView];
    }
    view=next;
    for(const section of workspace.querySelectorAll('[data-brief-view]')){
      section.hidden=section.dataset.briefView!==view;
      if(section.hidden) section.querySelectorAll('video').forEach(v=>v.pause());
    }
    for(const btn of nav.querySelectorAll('button')){
      btn.setAttribute('aria-pressed',String(btn.dataset.briefGo===view));
    }
    if(scroll){
      say('');
      if(nav.getBoundingClientRect().top<0) workspace.scrollIntoView({block:'start'});
    }
  }
  workspace.addEventListener('click',event=>{
    const target=event.target.closest('[data-brief-go]');
    if(target && !target.disabled) show(target.dataset.briefGo,true);
  });
  function wireSettings(form){
    const usable=planningAssets(state.assets,state.libtvMedia).filter(a=>!a.alternate&&!a.conflict);
    const fields=form.elements;
    const tools=form.querySelector('[data-reference-tools]');
    const transcript=form.querySelector('[data-transcript]');
    const updateMaterials=bindMaterialReview(form,usable,task.id,storyboard?.input.materials);
    function updateStyle(type){
      const assets=fields.assetId?.value?usable.filter(a=>a.id===fields.assetId.value):usable;
      const requested=[fields.productLabel.value,fields.fact0.value,fields.fact1.value].join(' ');
      const baseImage=chooseBase(assets,requested)||assets.find(a=>a.kind==='image'&&canReference(a)&&!a.profile);
      const conflict=!baseImage&&chooseBase(assets);
      const possible=assets.filter(a=>a.kind==='image'&&canReference(a)&&compatible(baseImage,a));
      const ready=baseImage&&canReference(baseImage);
      form.querySelector('[data-borrow-settings]').hidden=type!=='C'||fields.route.value==='director'||!fields.referenceId.value;
      updateMaterials(baseImage,type);
      const appearance=baseImage?[baseImage.category==='单包正面'?'单品裁图':baseImage.category,baseImage.profile?.color&&baseImage.profile.color+'色系',baseImage.profile?.spec].filter(Boolean).join(' · '):'';
      form.querySelector('[data-product-base]').innerHTML=thumbnail(baseImage,task.id)+'<div><b>'+escape(appearance||'待补基准图')+'</b><p>'+
        escape(ready?'同款参考图 '+possible.length+' 张'+(baseImage.rights==='preview'?' · 待授权':''):
          conflict?'资料中的款式与图片不符，请核对颜色和规格。':materialGap(assets))+'</p></div>';
      form.querySelector('[data-material-advice]').textContent=materialAdvice(type,assets,fields.referenceId.value);
      fields.referenceId.required=type==='C';
      fields.referenceId.options[0].textContent=type==='C'?'请选择主对标':'自由创作，不使用对标';
    }
    const syncGuide=mountRoutes(form,{people,configured:state.deepseekConfigured,onStyle:updateStyle,draft:storyboard,
      readGuide:id=>request(base+'/guide/'+encodeURIComponent(id))});
    if(fields.assetId)fields.assetId.onchange=form.paintRoute;
    function updateRef(){
      syncGuide();
      tools.innerHTML=referenceTools(fields.referenceId.value);
      transcript.hidden=!fields.referenceId.value;
      form.querySelector('[data-transcript-state]').textContent=fields.referenceTranscript.value.trim()?'已填写':'自动读取';
    }
    function updateFacts(){
      const count=[0,1].filter(i=>fields['fact'+i].value.trim()&&fields['basis'+i].value.trim()).length;
      form.querySelector('[data-fact-count]').textContent=count?'已填 '+count+' 条':'未填写';
      form.paintRoute();
    }
    fields.referenceId.onchange=()=>{
      panel.dispatchEvent(new CustomEvent('main-reference',{bubbles:true,detail:{task,id:fields.referenceId.value}}));
      fields.referenceTranscript.value='';fields.route.value='';fields.videoStyle.value='';
      updateRef();
      panel.querySelector('[data-script-editor]')?.refresh?.();
    };
    fields.referenceTranscript.oninput=updateRef;

    const clues=productClues(state.assets);
    form.querySelectorAll('[data-clue]').forEach(button=>button.onclick=()=>{
      const c=clues[Number(button.dataset.clue)];
      if([0,1].some(i=>fields['fact'+i].value.trim()===c.text))return;
      const i=[0,1].find(i=>!fields['fact'+i].value.trim()&&!fields['basis'+i].value.trim());
      if(i===undefined){say('已填两条资料，请先清空一组正文和依据。');return;}
      fields['fact'+i].value=c.text;
      fields['basis'+i].value=c.name+' · '+c.id;
      updateFacts();
    });
    form.querySelector('[data-facts]').oninput=updateFacts;
    updateFacts();updateRef();
  }
  const body = (draft = state.plan, next=view) => {
    pendingGallery=false;
    // Uploading a file or rendering must not reset unsubmitted creative settings.
    const previous=panel.querySelector('[data-quick-draft]');
    const settings=previous ? [...previous.elements].filter(el=>el.name).map(el=>[el.name,el.value,el.checked]) : [];
    const manualOpen=panel.querySelector('.production-advanced')?.open;
    panel.innerHTML=`<p data-production-status role="status"></p>
      ${sourceError?`<p class="script-note">百应详情取图未完成，仍保留其他来源 · ${escape(sourceError)} <button class="button secondary small" data-source-picture ${galleryPending(sourceError)?'data-open-gallery':''}>${galleryPending(sourceError)?'打开百应并补采图集':'重试'}</button></p>`:''}
      ${quickEditor(state,storyboard,task,productLabel,people)}
      <section class="panel brief-card" data-brief-view="library" hidden>
        <div class="brief-between"><h2>任务素材库</h2>${state.canSource?'<button class="button secondary small" data-source-picture>重新查找同款图</button>':''}</div>
        ${sourceLink}${scanSummary(state,task.id)}
        <p class="muted-text">添加自有或已授权的素材，单个文件不超过 80 MB。</p>
        <form data-production-upload class="production-fields">
          <label class="field">素材类型<select name="kind"><option value="image">照片</option><option value="video">视频</option><option value="voice">口播录音</option></select></label>
          <label class="field">本地文件<input name="file" type="file" required accept=".mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,.wav,.mp3,.m4a,.aac"></label>
          <label class="field">素材权利<select name="rights" required><option value="">选择来源</option><option value="owned">我方自拍或录制</option><option value="licensed">已获得本次商用授权</option></select></label>
          <label class="field">来源说明<input name="source" maxlength="280" placeholder="有授权时，写可回查的来源"></label>
          <div class="production-toolbar"><button class="button secondary small">保存素材到任务</button></div>
        </form>
        <ul class="production-assets">${state.assets.map(asset => `<li><a href="${base}/assets/${asset.id}" target="_blank" rel="noopener noreferrer">${escape(asset.name)}</a>
          <span class="muted-text"> · ${escape(asset.category||kinds[asset.kind])} · ${asset.rights==='preview'?'自动取图，仅供审片':asset.rights === 'owned' ? '自有' : '商用授权'}${asset.source ? ' · ' + escape(asset.source) : ''}</span>
          ${asset.conflict?`<span class="script-note">${escape(asset.conflict)}</span>`:''}
          <button type="button" class="button subtle small" data-remove-asset="${asset.id}">移除</button></li>`).join('')}</ul>
        <button type="button" class="button secondary small" data-library-back data-brief-go="setup">返回创作设置</button>
      </section>
      <details class="production-advanced panel brief-card" data-brief-view="manual" hidden ${manualOpen?'open':''}>
      <summary>手动配音与合成 · 15 秒固定分镜</summary>
      <form data-production-plan>
        <label class="field">制作标题<input name="title" maxlength="120" value="${escape(draft.title)}"></label>
        ${fields(draft,state.assets.filter(a=>a.rights!=='preview'))}
        <div class="production-toolbar">
          <button class="button primary" value="save">保存制作准备</button>
          <button type="button" class="button secondary" data-pull-brief>从已保存简报补空白</button>
          <button class="button secondary" value="A" data-render-video>渲染 A</button>
          <button class="button secondary" value="B" data-render-video>渲染 B</button>
          <button class="button secondary" value="both" data-render-video>渲染 A/B</button>
        </div>
      </form>
      <div data-production-gaps class="production-gaps"></div></details>
    `;
    const setup=panel.querySelector('[data-quick-draft]');
    for(const [name,value,checked] of settings){
      const field=setup.elements.namedItem(name);
      if(!field) continue;
      if(field.type==='checkbox') field.checked=checked;
      else if(field.tagName!=='SELECT'||[...field.options].some(o=>o.value===value)) field.value=value;
    }
    wireSettings(setup);
    mountScripts(panel,storyboard,state,task);
    panel.querySelector('[data-quick-draft]').addEventListener('change',()=>panel.querySelector('[data-script-editor]')?.refresh?.());
    const scriptButton=nav.querySelector('[data-brief-go="script"]');
    scriptButton.disabled=!storyboard;
    scriptButton.title=storyboard?'':'请先生成创作方案';
    show(next==='script'&&!storyboard?'setup':next);
    const revise = panel.querySelector('[data-quick-revise]');
    revise?.elements.namedItem('variant').addEventListener('change', event => {
      revise.elements.namedItem('opening').value = event.target.value === 'B' ? state.quickDraft.openingB : state.quickDraft.openingA;
    });
    const planForm = panel.querySelector('[data-production-plan]');
    function showGaps() {
      const gaps = videoBlockers(readPlan(planForm),state.assets.filter(a=>a.rights!=='preview'));
      panel.querySelector('[data-production-gaps]').innerHTML = gaps.length
        ? `<details><summary>A/B 还有 ${gaps.length} 项待准备</summary><ul>${gaps.map(item => `<li>${escape(item)}</li>`).join('')}</ul></details>`
        : '<p class="muted-text">A/B 制作素材已备齐，可以渲染。</p>';
    }
    planForm.addEventListener('change', event => {
      if (!event.target.name?.endsWith('.confirmed')) {
        const anchor = event.target.name?.split('.')[0];
        const check = planForm.elements.namedItem(anchor + '.confirmed');
        if (check) check.checked = false;
      }
      showGaps();
    });
    showGaps();
    refreshVersions();
  };
  function say(message) {
    const status = panel.querySelector('[data-production-status]');
    if (status) status.textContent = message;
  }
  function refreshVersions() {
    const block = panel.querySelector('[data-production-versions]');
    nav.querySelector('[data-version-count]').textContent=state.versions.length||'';
    if (block) renderVersions(block, state, base);
    if(block) panel.querySelector('[data-script-editor]')?.refresh?.(state.busy);
    for (const button of panel.querySelectorAll('[data-render-video], [data-start-production]')) button.disabled = state.busy;
  }
  let timer;
  function poll() {
    clearTimeout(timer);
    if (!panel.isConnected || !state.busy) return;
    timer = setTimeout(async () => {
      if (!panel.isConnected) return;
      try {
        state = await request(base);
        refreshVersions();
        if (!state.busy) say('本轮制作已结束，请查看版本结果。');
      }
      catch (error) { say(error.message); }
      poll();
    }, 2300);
  }
  panel.addEventListener('hybrid-started',event=>{
    state.versions.unshift(event.detail);state.busy=true;
    refreshVersions();show('versions',true);poll();
  });
  panel.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const draft = readPlan(panel.querySelector('[data-production-plan]'));
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      if (form.matches('[data-quick-draft], [data-quick-revise], [data-storyboard-confirm]')) {
        const data = new FormData(form);
        let payload;
        if (form.matches('[data-quick-revise]')) {
          payload = { draftId: state.quickDraft.id, variant: data.get('variant'), opening: data.get('opening') };
        } else if (form.matches('[data-storyboard-confirm]')) {
          if (!storyboard) throw new Error('请重新生成分镜。');
          payload = {...form.payload(),textOnly:button?.value==='text'};
          if(!payload.textOnly&&payload.motion==='seedance'){
            const count=payload.order.length-1;
            if(!confirm('将向火山方舟发送 '+count+' 个共用镜头的拍摄建议和口播，生成视频可能产生费用。不会发送商品图或参考视频。确认生成？')){
              panel.querySelector('[data-script-editor]').refresh();
              return;
            }
            payload.confirmScenes=count;
          }
          for(const btn of form.querySelectorAll('[data-submit-script]')) btn.disabled=true;
        } else {
          const facts = [0, 1].map(i => ({ text: data.get('fact' + i).trim(), source: data.get('basis' + i).trim() }));
          if (facts.some(fact => Boolean(fact.text) !== Boolean(fact.source))) {
            form.querySelector('[data-facts]').open=true;
            throw new Error('商品卖点和依据需一起填写，未知则都留空。');
          }
          const assetId=data.get('assetId')||'';
          const input = { ...form.routeSettings(),assetId, facts, seconds:Number(data.get('seconds')),focus:data.get('focus')||'', productLabel: data.get('productLabel'), referenceId: data.get('referenceId'), referenceTranscript: data.get('referenceId') ? String(data.get('referenceTranscript') || '').trim() : '', useDeepSeek: data.has('useDeepSeek') };
          if(data.has('useVision')&&input.useDeepSeek){
            input.useVision=true;
            input.visionReferenceId=input.referenceId;
            form.elements.useVision.checked=false;
          }
          input.materials=form.readMaterials?.();
          input.borrowSide=form.elements.borrowSide.checked;
          const info=form.querySelector('[data-writing]');
          form.querySelector('[data-start-production]').textContent='正在生成…';
          info.textContent=input.useVision?'正在补抽关键帧，由 DeepSeek 看图选段、核对动作并编写拍摄指令…':input.useDeepSeek?'正在提取对标结构，由 DeepSeek 编排脚本…':'正在分析可用素材与参考节奏…';
          storyboard=await request(base+'/storyboard','POST',input);
          state = await request(base);
          body(draft,'script');
          workspace.scrollIntoView({block:'start'});
          return;
        }
        await request(base + '/drafts', 'POST', payload);
        state = await request(base);
        storyboard = state.storyboard;
        body(draft,'versions');
        workspace.scrollIntoView({block:'start'});
        poll();
      } else if (form.matches('[data-production-upload]')) {
        const data = new FormData(form);
        const file = data.get('file');
        if (!file?.size || file.size > 80 * 1024 * 1024) throw new Error('请选择非空文件，每个文件不超过 80 MB。');
        const params = new URLSearchParams({ name: file.name, kind: data.get('kind'), rights: data.get('rights'), source: data.get('source') });
        say('正在检查并保存素材…');
        await request(base + '/assets?' + params, 'POST', file, 'application/octet-stream');
        state = await request(base);
        body(draft);
        say('已保存到当前任务，可在分镜中绑定。');
      } else {
        const selection = button?.value || 'save';
        const blockers = selection === 'save' ? [] : videoBlockers(draft,state.assets.filter(a=>a.rights!=='preview'), selection === 'both' ? ['A', 'B'] : [selection]);
        if (blockers.length) throw new Error(blockers.join(' '));
        state.plan = await request(base, 'PUT', draft);
        if (selection === 'save') say('制作准备已保存。');
        else {
          await request(base + '/renders', 'POST', { selection });
          state = await request(base);
          refreshVersions();
          show('versions',true);
          poll();
        }
      }
    } catch (error) {
      say(error.message);
      const hint=form.querySelector('[data-writing],[data-script-error]');
      if(form.matches('[data-quick-draft]')) form.paintRoute();
      if(hint) {hint.closest('details')?.setAttribute('open','');hint.textContent=error.message;say('');hint.scrollIntoView({block:'nearest'});}
      panel.querySelector('[data-script-editor]')?.refresh?.();
    }
    finally { if (button?.isConnected && !button.hasAttribute('data-submit-script')) button.disabled = button.matches('[data-render-video], [data-start-production]') && state.busy; }
  });
  panel.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if(button.hasAttribute('data-source-picture')){
      for(const b of panel.querySelectorAll('[data-source-picture]'))b.disabled=true;
      const foreground=button.hasAttribute('data-open-gallery');
      say(foreground?'正在打开百应决策页，读取后可返回工作台。':'正在筛选商品图集…');
      await loadPicture(foreground);
      body(readPlan(panel.querySelector('[data-production-plan]')));
      return;
    }
    if(!button.hasAttribute('data-pull-brief')&&!button.hasAttribute('data-remove-asset')) return;
    const form = panel.querySelector('[data-production-plan]');
    const draft = readPlan(form);
    if (button.hasAttribute('data-pull-brief')) {
      const defaults = createVideoPlan(task.brief);
      if (!draft.title) draft.title = defaults.title;
      for (const { key } of videoSlots) {
        for (const field of ['visual', 'narration', 'caption', 'evidence']) {
          if (!draft.shots[key][field] && defaults.shots[key][field]) {
            draft.shots[key][field] = defaults.shots[key][field];
            draft.shots[key].confirmed = false;
          }
        }
      }
      body(draft);
      say('已用简报补空白，不覆盖素材绑定。请确认后保存。');
    }
    if (button.dataset.removeAsset) {
      if (Object.values(draft.shots).some(shot => shot.pictureId === button.dataset.removeAsset || shot.voiceId === button.dataset.removeAsset)) {
        say('素材仍在当前分镜中使用，请先解除绑定并保存。');
        return;
      }
      try {
        await request(base + '/assets/' + button.dataset.removeAsset, 'DELETE');
        state = await request(base);
        body(draft);
        say('素材已移出当前任务素材库。');
      } catch (error) { say(error.message); }
    }
  });
  const currentRef=task.mainId??storyboard?.input.referenceId;
  body(state.plan,openLibrary?'library':openSetup?'setup':state.busy&&state.versions.some(v=>v.status==='running')?'versions':
    storyboard&&currentRef===storyboard.input.referenceId?'script':'setup');
  poll();
  let retryDetail=false;
  if(state.buyinTarget)try{retryDetail=sessionStorage.getItem('detail-check/'+state.buyinTarget.productId)==='retry';}catch{}
  const staleBridge=!!state.buyinTarget&&!!readBuyin&&!state.materialScan?.carousel&&
    (!state.materialScan?.extension||['旧版','未连接','0.2.1'].includes(state.materialScan.extension));
  const lastScan=state.materialScan;
  // Revisit existing galleries once after an extension upgrade, only on an explicit library visit.
  const upgraded=openLibrary&&!!state.buyinTarget&&!!lastScan?.carousel&&!lastScan.preview&&
    await hasDetailSources?.().catch(()=>false);
  const incomplete=state.buyinTarget&&readBuyin&&lastScan&&
    state.assets.filter(a=>a.productId===state.buyinTarget.productId&&!a.conflict&&a.kind==='image').length<2&&
    galleryPending(lastScan.detailError)&&
    Date.now()-Date.parse(lastScan.checkedAt)>60000;
  if(state.canSource&&(upgraded||incomplete||staleBridge||retryDetail||state.galleryRevision!==state.materialScan?.revision||
    state.buyinTarget&&!state.materialScan?.carousel&&Date.now()-Date.parse(state.materialScan?.checkedAt)>86400000)){
    say('正在后台筛选同款商品图，可继续编辑。');
    for(const button of panel.querySelectorAll('[data-source-picture]'))button.disabled=true;
    await loadPicture();
    if(!panel.isConnected)return;

    if(panel.querySelector('form:focus-within, [data-quick-draft] button:disabled[data-start-production], [data-production-upload] input[type=file]:valid')){
      pendingGallery=true;
      say(sourceError||'商品图检查已结束，切换页面时更新素材。');
      for(const button of panel.querySelectorAll('[data-source-picture]'))button.disabled=false;
      return;
    }
    body(readPlan(panel.querySelector('[data-production-plan]')));
    if(!sourceError)say('商品图检查完成 · '+state.assets.filter(a=>a.rights==='preview'&&!a.conflict).length+' 张同款图已归档，请查看用途。');
  }
}
