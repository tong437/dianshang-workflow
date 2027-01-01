import {loadAds,renderAds,bindPreviews,replicaLink,matchingTemplate} from './creative-picker.js';
import {replicaImage} from './replica-plan.js';
import {pickerHtml} from './presenters.js';
import {materialReview,bindMaterialReview} from './material-review.js';
import {routes,mountRoutes} from './creative-route.js';
import {thumbnail} from './ai-board.js';
import {materialGap,chooseBase,usage,productClues,canReference,compatible,planningAssets} from './material-choice.js';
import { galleryPending } from './product-source.js';
import { styles,materialAdvice } from './video-style.js';
import { mountScripts } from './script-editor.js';
import {mountReview} from './production-review.js';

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

export function uploadFields(taskId, profile = false) {
  return `<p class="muted-text">仅添加自有或已授权的素材，单个文件不超过 80 MB。</p>
        <form ${profile ? 'data-form="profile-upload"' : 'data-production-upload'} data-id="${escape(taskId)}" class="production-fields">
          <label class="field">素材类型<select name="kind"><option value="image">照片</option><option value="video">视频</option><option value="voice">口播录音</option></select></label>
          <label class="field">本地文件<input name="file" type="file" required accept=".mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,.wav,.mp3,.m4a,.aac"></label>
          <label class="field">素材权利<select name="rights" required><option value="">选择来源</option><option value="owned">我方自拍或录制</option><option value="licensed">已获得本次商用授权</option></select></label>
          <label class="field">来源说明<input name="source" maxlength="280" placeholder="有授权时，写可回查的来源"></label>
          <div class="production-toolbar"><button class="button secondary small">保存素材到任务</button></div>
        <p class="form-error" role="alert" hidden></p></form>`;
}

export async function uploadMaterial(base, form) {
  const data = new FormData(form);
  const file = data.get('file');
  if (!file?.size || file.size > 80 * 1024 * 1024) throw new Error('请选择非空文件，每个文件不超过 80 MB。');
  const params = new URLSearchParams({ name: file.name, kind: data.get('kind'), rights: data.get('rights'), source: data.get('source') });
  await request(base + '/assets?' + params, 'POST', file, 'application/octet-stream');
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
    <details class="scan-notes"><summary>采集记录与来源</summary>
    ${current?`<p>商品决策页${r.carousel?'读到 '+r.carousel+' 张轮播候选图':'本次未读到轮播图'}， ${r.extraChecked?'规格图 '+r.spec+' 张，图文详情 '+r.description+' 张':'规格和图文详情未核验'}。全部来源共检查 ${r.candidates} 张。新增 ${r.added}，重复 ${r.duplicate}，未通过 ${r.rejected}，失效 ${r.unavailable}。</p>
    <p>${escape([r.extension&&'上次采集使用百应连接 '+r.extension,r.detailError||(r.carousel?'':r.detail),...(r.reasons||[])].filter(Boolean).join(' · '))}</p>`:''}
    ${state.buyinTarget&&(images.length<2||!r.extraChecked)?'<p><button class="button secondary small" data-source-picture data-open-gallery>打开百应并补采图集</button> 详情页加载后自动读取，返回这里查看结果。</p>':''}
    ${state.buyinTarget?`<p><a target="_blank" rel="noopener" href="https://haohuo.jinritemai.com/ecommerce/trade/detail/index.html?id=${encodeURIComponent(state.buyinTarget.productId)}&amp;origin_type=pc_buyin_selection_decision">商品预览页 ↗</a> · ${escape(r.preview?.error||(r.preview?'页面图片 '+(r.preview.gallery+r.preview.description)+' 张，独立规格图 '+r.preview.sku+' 张':'尚未读取，请使用百应连接 0.2.5 及以上'))}</p>`:''}
    </details>
    <p>${base?'默认参考第一张图，请核对款式和颜色。':'暂无可靠外观基准，请核对商品款式。'}</p>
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

// The old editor stored two local renders for each draft. Leave those
// files available by ID without mixing them into current production results.
export function studioVersions(versions){
  return versions.filter(v=>v.kind==='libtv'||v.kind==='quick-draft'&&v.singleOpening===true);
}
export function studioStoryboard(draft){
  return draft?.concepts?.length===1&&draft.concepts[0].plan?.item&&
    ['smart','director','creative'].includes(draft.input?.route)&&[30,35,40].includes(draft.input.seconds)?draft:null;
}

function renderVersions(container, versions, storyboard, base, home) {
  if(!versions.length){
    container.innerHTML=`<div class="brief-empty">还没有成片。${storyboard?'可先在视频制作中预演脚本。':'先生成脚本与分镜，即可制作预演。'}
      <button class="button secondary" data-brief-go="${storyboard?'produce':'setup'}">${storyboard?'去制作':'去创作'}</button></div>`;
    return;
  }
  if(!container.querySelector('[data-version-list]')){
    container.innerHTML='<div class="version-browser"><div data-version-list role="group" aria-label="切换版本"></div><section data-review aria-label="预览与下载"></section></div>';
  }
  const list=container.querySelector('[data-version-list]');
  const review=container.querySelector('[data-review]');
  const title=v=>v.title||(v.kind==='libtv'?'竖屏审片':'本地预演');
  const date=v=>new Date(v.createdAt).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const meta=v=>[v.kind==='libtv'?'LibTV':'本地',v.seconds&&v.seconds+' 秒',date(v)].filter(Boolean).join(' · ');
  function select(v){
    for(const btn of list.children)btn.setAttribute('aria-pressed',String(btn.dataset.versionId===v.id));
    // A sibling render finishing should not disturb playback.
    if(review.dataset.id===v.id&&review.dataset.status===v.status&&v.status==='ready')return;
    review.querySelector('video')?.pause();
    review.dataset.id=v.id;
    review.dataset.status=v.status;
    const folder=base+'/versions/'+encodeURIComponent(v.id);
    review.innerHTML=`${v.status==='ready'?'<video controls playsinline preload="'+(container.closest('[hidden]')?'none':'metadata')+'" src="'+folder+'/final.mp4"></video>':''}
      <div class="review-info"><h3>${escape(title(v))}</h3><p>${escape(meta(v))}</p>
      ${v.status==='ready'?`<div class="review-links"><a class="button primary" href="${folder}/final.mp4?download=1" download>下载 MP4</a>
        <a href="${folder}/captions.srt" download="captions-${escape(v.variant)}.srt">字幕 SRT</a>
        <a href="${folder}/manifest.json" download="version-${escape(v.variant)}.json">分镜与依据</a></div>`:
        '<p role="status">'+escape(labels[v.status]||v.status)+'</p>'}
      ${v.error?'<p class="form-error">'+escape(v.error)+'</p>':''}</div>`;
    if(v.status==='ready'&&v.canArchive){
      const accept=document.createElement('button');
      accept.className='button secondary small';accept.type='button';
      accept.disabled=!!v.reusable;
      accept.textContent=v.reusable?'已存入成片模板库':'验收并存为可复用模板';
      accept.onclick=async()=>{
        accept.disabled=true;accept.textContent='正在归档…';
        try{
          await request(base+'/libtv','POST',{action:'accept-film',version:v.id,approved:true,previewToken:v.replicaToken});
          v.reusable=true;accept.textContent='已存入成片模板库';
        }catch(e){accept.disabled=false;accept.textContent=e.message+' 点击重试';}
      };
      review.querySelector('.review-info').append(accept);
    }
    const player=review.querySelector('video');
    if(player)player.onerror=()=>{
      if(player.isConnected)player.replaceWith('视频暂时无法播放，请检查本机文件或切换版本。');
    };
  }
  if(home){
    // Keep the approved film in front and show older attempts only on demand.
    list.hidden=true;
    const versionPicker=document.createElement('select');
    versionPicker.setAttribute('aria-label','切换作品版本');
    for(const v of versions){
      const prefix=v.id===home.featured?'定稿 · ':'';
      versionPicker.add(new Option(prefix+title(v)+' · '+date(v),v.id));
    }
    const show=v=>{
      select(v);
      const info=review.querySelector('.review-info');
      if(versions.length>1){
        const picker=document.createElement('label');
        picker.textContent='切换版本';
        picker.append(versionPicker);
        info.append(picker);
      }
      if(v.id===home.featured||v.reusable){
        review.querySelector('video').poster=base+'/versions/'+encodeURIComponent(v.id)+'/cut0.jpg';
        const record=document.createElement('a');
        record.href='/?task='+encodeURIComponent(home.taskId)+'&stage=setup&version='+encodeURIComponent(v.id)+'#briefs';
        record.textContent='查看制作过程 →';
        record.className='text-link';
        info.querySelector('.review-links').after(record);
      }
    };
    versionPicker.onchange=()=>show(versions[versionPicker.selectedIndex]);
    show(versions[0]);
    return;
  }
  const keep=list.firstElementChild?.dataset.versionId===versions[0].id;
  if(!keep||list.children.length!==versions.length||versions.some((v,i)=>list.children[i]?.dataset.versionId!==v.id)){
    list.replaceChildren(...versions.map(v=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.dataset.versionId=v.id;
      return btn;
    }));
    if(!keep)list.scrollTop=0;
  }
  versions.forEach((v,i)=>{
    const btn=list.children[i];
    const row=`<strong>${escape(title(v))}</strong><span>${escape(meta(v))}<small>${escape(labels[v.status])}</small></span>`;
    if(btn.innerHTML!==row)btn.innerHTML=row;
    btn.dataset.status=v.status;
    btn.onclick=()=>{
      select(v);
      if(matchMedia('(max-width:780px)').matches)review.scrollIntoView({block:'nearest'});
    };
  });
  select((keep&&versions.find(v=>v.id===review.dataset.id))||versions[0]);
}

export async function mountCreativeHome(panel,task){
  const id=encodeURIComponent(task.id),base='/api/video-production/'+id;
  const find=sel=>panel.querySelector(sel);
  const list=find('[data-ads]'),works=find('[data-works]'),results=find('[data-results]');
  const url=new URL(location.href);
  const switchTab=(tab,update)=>{
    const showWork=tab==='works';
    for(const btn of panel.querySelectorAll('[data-tab]'))btn.setAttribute('aria-pressed',String(tab===btn.dataset.tab));
    list.hidden=showWork;
    works.hidden=!showWork;
    find('[data-import]').hidden=showWork;
    (showWork?list:works).querySelectorAll('video').forEach(video=>video.pause());
    const player=works.querySelector('video');
    if(showWork&&player&&player.preload==='none'){player.preload='metadata';player.load();}
    if(update)history.replaceState(null,'','/?task='+id+(showWork?'&works=1':'')+'#briefs');
  };
  for(const btn of panel.querySelectorAll('[data-tab]'))btn.onclick=()=>switchTab(btn.dataset.tab,true);
  switchTab(url.searchParams.has('works')?'works':'templates');
  bindPreviews(list);
  const [catalog,state]=await Promise.all([loadAds(),request(base).catch(()=>null)]);
  if(!panel.isConnected)return;
  const draft=state?.replica?.concepts?.[0]?.plan?.replica?.archive;
  list.innerHTML=renderAds(catalog,task.id,draft);
  if(!state){
    results.textContent='读取商品制作记录失败，请刷新后重试。';
    return;
  }
  const assets=planningAssets(state.assets,state.libtvMedia);
  const image=assets.find(replicaImage)||assets.find(a=>a.kind==='image'&&!a.alternate&&!a.conflict);
  if(image)find('[data-pack]').innerHTML='<img src="'+base+'/assets/'+encodeURIComponent(image.id)+'" alt="">';
  const versions=studioVersions(state.versions).filter(v=>v.status==='ready');
  const current=versions.find(v=>v.id===state.featured);
  const links=[];
  if(matchingTemplate(catalog.ads,draft))links.push('<a class="text-link" href="'+replicaLink(draft,task.id,true)+'">继续制作 · '+escape(draft.title)+' →</a>');
  if(studioStoryboard(state.storyboard))links.push('<a class="text-link" href="/?task='+id+'&setup=1#briefs">打开已保存的分镜 →</a>');
  find('[data-resume]').innerHTML=links.join('');
  if(!versions.length){
    results.innerHTML='<p class="ad-empty">这个商品还没有成片。<button class="text-link" type="button">选择模板 →</button></p>';
    results.querySelector('button').onclick=()=>switchTab('templates',true);
    return;
  }
  renderVersions(results,current?[current,...versions.filter(v=>v!==current)]:versions,null,base,{taskId:task.id,featured:current?.id});
}

function quickEditor(state,draft,task,productLabel,people,productName) {
  const pictures = planningAssets(state.assets,state.libtvMedia).filter(a=>!a.alternate&&!a.conflict && a.kind!=='voice'&&(!a.profile||a.profile.usable));
  const conflicts = state.assets.filter(a=>a.conflict);
  const choices = state.referenceChoices || [];
  const selected = choices.filter(item => item.selected);
  const refId = task.mainId ?? draft?.input.referenceId ?? (selected.length === 1 ? selected[0].id : '');
  const same=!!draft&&draft.input.referenceId===refId;
  const facts = draft?.facts ?? task.profile?.facts ?? [];
  const clues=productClues(state.assets);
  return `<form data-brief-view="setup" class="brief-setup" data-quick-draft>
    <section class="panel brief-card brief-direction">
      <div class="brief-between"><h2>创作方向</h2>${draft?'<button type="button" class="text-link" data-brief-go="script">继续编辑 →</button>':''}</div>
      <div class="route-settings">
        <div class="brief-between"><strong data-route-label></strong><button type="button" class="text-link" data-route-auto hidden>恢复推荐</button></div>
        <input type="hidden" name="route" value="${escape(same&&['smart','director'].includes(draft.input.route)?draft.input.route:'')}">
        <div class="creation-options">${Object.entries(routes).filter(([k])=>['smart','director'].includes(k)).map(([k,r])=>`<button type="button" data-route-choice="${k}">${r.label}<small></small></button>`).join('')}</div>
        <p data-route-note></p>
      </div>
      <div class="field">
        <div class="brief-between"><label for="brief-ref">主对标 <span class="muted-text">可选 · 已入库 ${choices.length} 条</span></label><span class="brief-ref-tools" data-reference-tools></span></div>
        <select id="brief-ref" name="referenceId">
          <option value="">自由创作，不使用对标</option>
          ${choices.map(ref=>`<option value="${escape(ref.id)}" ${refId===ref.id?'selected':''}>${escape(ref.title)}</option>`).join('')}
        </select>
      </div>
      <div class="creation-guide" data-guide-card>
        <strong data-guide-title></strong><p data-guide-summary></p>
        <div data-guide-selection aria-live="polite" hidden></div>
        <details data-guide-details hidden><summary></summary><p data-guide-evidence></p><ul data-guide-actions></ul>
          <p>依据本机抽帧或文稿推测，不能据此确定人物身份或对口型。对标原片不上传。</p>
        </details>
      </div>
      <div class="brief-pair">
        <label class="field">商品短名<input name="productLabel" maxlength="22" placeholder="留空自动提取" value="${escape(task.profile?.label||draft?.input.productLabel||productLabel)}"></label>
        <label class="field">目标时长<select name="seconds">${[30,35,40].map(n=>`<option value="${n}" ${([30,35,40].includes(draft?.input.seconds)?draft.input.seconds:35)===n?'selected':''}>${n} 秒</option>`).join('')}</select></label>
      </div>
      <label class="field">创意要求<textarea rows="2" name="focus" maxlength="160" placeholder="例如，像朋友分享试戴感受。跟拍时优先沿用原口播，只在需要时补一句过渡。">${escape(draft?.input.focus)}</textarea></label>
      <div data-match-option hidden>
        <label class="reference-reviewed"><input type="checkbox" name="sameProduct" ${same&&draft.input.sameProduct===false?'':'checked'}>按同款沿用对标介绍</label>
        <p class="muted-text">保留原片提到的手感、材质和日常感受。配色有变化时略去具体颜色。不同款只借拍法时可取消。</p>
      </div>
      <div class="brief-ai">
        <label class="reference-reviewed"><input type="checkbox" name="useDeepSeek" autocomplete="off" ${state.deepseekConfigured ? '' : 'disabled'}>${state.deepseekConfigured?'使用 DeepSeek':'本地编排'}</label>
      <div data-vision-option hidden>
        <label class="reference-reviewed"><input type="checkbox" name="useVision" autocomplete="off">让 DeepSeek 看主对标关键帧并选择片段</label>
        <p class="muted-text">勾选即确认有权发送本次主对标的关键帧（可能含真人）、转写、字幕、画面文字和编导笔记。每段最多 3 帧。选段后仅对缺失镜头分批补看，最多 4 次视觉请求。会同时选中下方的整条口播，可单独取消。按用量计费。不会向 LibTV 自动提交原片或关键帧。</p>
      </div>
      <details data-vision-products hidden>
        <summary>让 DeepSeek 同时看商品图并逐镜配图（可选）</summary>
        <p class="muted-text">勾选即确认有权随本次视觉请求发送所选图片，最多 8 张。优先选全貌、局部及动作前后图。海报只用于理解，补看时会再次携带所选图。</p>
        <div class="guide-options">${planningAssets(state.assets,state.libtvMedia).filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&!['真人展示','场景末帧'].includes(a.category)).map(a=>`<label><input type="checkbox" name="visionProduct" autocomplete="off" value="${escape(a.id)}"><img width="76" height="84" style="object-fit:contain" src="/api/video-production/${encodeURIComponent(task.id)}/assets/${encodeURIComponent(a.id)}" alt="${escape(a.name)}">${escape(a.category)}${canReference(a)?'':' · 仅分析'}</label>`).join('')}</div>
      </details>
      <div data-narration-option hidden>
        <label class="reference-reviewed"><input type="checkbox" name="useNarration" autocomplete="off">让 DeepSeek 编排整条口播</label>
        <p class="muted-text">优先保留自然原话，按本款资料纠错和衔接。勾选即确认可发送当前主对标全部可用转写或逐字稿、字幕、视觉分析、分镜、本款资料及差异。按用量计费，1 次文本请求，校验不通过时最多再修正 1 次。</p>
        <label class="field" data-narration-details hidden>对标与本款的差异（选填）<textarea rows="2" name="narrationDifferences" maxlength="200" placeholder="例如，对标有侧灯和红灯，本款未确认，请略过。已核实的卖点填在商品资料里。">${escape(draft?.input.narrationDifferences)}</textarea></label>
      </div>
      <details class="brief-cost" data-cost><summary>可能产生 API 费用 · 查看发送内容</summary>
        <p data-follow-disclosure>发送商品短名、事实正文、人群场景、创意要求、出镜方式、讲述风格、目标时长、对标时序、分析标签、画面推测、逐镜动作及待润色口播、素材类别、审片标记和时长。未勾选视觉和整条口播时不发送对标原文和图片。勾选后会额外发送上方列出的相应资料。均不附上人物库照片、原视频、原声音频或作品链接。</p></details>
      <p class="muted-text" data-local-note hidden>跟拍优先沿用主对标口播，缺少可用原句时才补写。</p>
      </div>
      <div class="brief-generate">
        <div>${draft?'<p class="script-note">重新生成会替换当前分镜，已有成片保留。</p>':''}</div>
        <button class="button primary" data-start-production>生成分镜</button>
      </div>
      <p data-writing role="status"></p>
    </section>
    <aside class="brief-aside">
      <section class="panel brief-card brief-inputs">
      <h2>商品与素材</h2>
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
        <summary>已核实卖点 <span data-fact-count></span></summary>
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
        <strong>指定素材 <small>选填</small></strong>
        ${pictures.length ? `<select name="assetId" aria-label="画面素材"><option value="">自动分配 · ${pictures.length} 份可用</option>
          ${pictures.map(a=>`<option value="${escape(a.id)}" data-kind="${escape(a.kind)}" ${draft?.input.assetId===a.id?'selected':''}>${escape(a.name)}</option>`).join('')}</select>` : '<p>可以先写脚本、听配音，之后再补图或视频。</p>'}
        ${conflicts.length?`<details class="brief-conflict"><summary>${conflicts.length} 张图片疑似不符，已排除</summary>${conflicts.map(a=>`<p>${escape(a.name)} · ${escape(a.conflict)}</p>`).join('')}</details>`:''}
      </div>
      </section>
      <section class="panel brief-card">${pickerHtml(same?draft:null,people)}</section>
    </aside>
  </form>
  <section class="panel brief-card" data-brief-view="script" data-script-editor hidden></section>
  <section class="panel brief-card" data-brief-view="versions" hidden>
    <h2>成片与预演</h2>
    <div data-production-versions></div>
  </section>`;
}

export async function mountVideoProduction(panel, task, {openSetup=false,reviewVersion='',openLibrary=false,productName='',reviewStage,readBuyin,readPreview,hasDetailSources,sourceLink='',productLabel='',referenceTools=()=>''}={}) {
  if (!panel || !task) return;
  const base = '/api/video-production/' + encodeURIComponent(task.id);
  const params=new URLSearchParams(location.search);
  const returnAd=openLibrary&&params.get('task')===task.id&&params.has('case')&&params.has('id')&&params.has('version')?
    replicaLink({caseId:params.get('case'),id:params.get('id'),version:params.get('version')},task.id):'';
  let state;
  try { state = await request(base); }
  catch (error) {
    panel.textContent=error.message+' 请刷新后重试。';
    const shell=panel.closest('.brief-workspace');
    shell.querySelector('.brief-nav').hidden=true;
    shell.querySelector('.brief-links [data-brief-go="library"]').hidden=true;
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
  if((reviewVersion||state.featured)&&!openSetup&&!openLibrary){
    const version=state.versions.find(v=>v.id===(reviewVersion||state.featured)&&v.status==='ready');
    if(version){
      try{
        const url=base+'/versions/'+encodeURIComponent(version.id);
        const record=await request(url+'/review.json');
        if(!panel.isConnected)return;
        if(record.id!==version.id)throw Error('成片版本不一致');
        const edit=(library,creative)=>creative?location.assign('/?task='+encodeURIComponent(task.id)+'#briefs'):
          mountVideoProduction(panel,task,{productName,openLibrary:library,openSetup:!library,
          readBuyin,readPreview,hasDetailSources,sourceLink,productLabel,referenceTools});
        mountReview(panel,record,url,edit,reviewStage);
        return;
      }catch(error){panel.textContent='制作记录读取失败，请刷新。'+error.message;return;}
    }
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
  let storyboard=studioStoryboard(state.storyboard);
  const workspace=panel.closest('.brief-workspace');
  const nav=workspace.querySelector('.brief-nav');
  let view='setup', returnView='setup';
  function show(next, scroll=false){
    if(pendingGallery&&scroll){
      pendingGallery=false;
      body(next);return;
    }
    if((next==='script'||next==='produce')&&!storyboard)next='setup';
    if(next==='library'&&!openLibrary){
      if(view!=='library') returnView=view;
      const back=panel.querySelector('[data-library-back]');
      back.dataset.briefGo=returnView;
      back.textContent='返回'+({setup:'创作设置',script:'脚本与分镜',produce:'视频制作',versions:'成片'})[returnView];
    }
    view=next;
    workspace.dataset.stage=view;
    workspace.querySelector('.brief-links [data-brief-go="library"]').setAttribute('aria-pressed',String(view==='library'));
    for(const section of workspace.querySelectorAll('[data-brief-view]')){
      // Editing and production share one mounted draft. Switching steps must
      // preserve unsaved text, voice selection, segment and preflight state.
      section.hidden=section.dataset.briefView!==(view==='produce'?'script':view);
      if(section.hidden) section.querySelectorAll('video').forEach(v=>v.pause());
    }
    if(view!=='produce')panel.querySelectorAll('[data-production-tools] :is(video,audio)').forEach(el=>el.pause());
    if(view==='versions'){
      const player=panel.querySelector('[data-review] video');
      if(player&&player.preload==='none'){player.preload='metadata';player.load();}
    }
    for(const btn of nav.querySelectorAll('button')){
      btn.setAttribute('aria-pressed',String(btn.dataset.briefGo===view));
    }
    if(scroll){
      say('');
      if(nav.getBoundingClientRect().top<55) workspace.scrollIntoView({block:'start'});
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
    function updateStyle(type,route){
      const assets=fields.assetId?.value?usable.filter(a=>a.id===fields.assetId.value):usable;
      const requested=[fields.productLabel.value,fields.fact0.value,fields.fact1.value].join(' ');
      const baseImage=chooseBase(assets,requested)||assets.find(a=>a.kind==='image'&&canReference(a)&&!a.profile);
      const conflict=!baseImage&&chooseBase(assets);
      const possible=assets.filter(a=>a.kind==='image'&&canReference(a)&&compatible(baseImage,a));
      const ready=baseImage&&canReference(baseImage);
      form.querySelector('[data-borrow-settings]').hidden=type!=='C'||route==='director'||!fields.referenceId.value;
      updateMaterials(baseImage,type,route);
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
      fields.sameProduct.checked=true;fields.narrationDifferences.value='';
      for(const box of form.querySelectorAll('[name=visionProduct]'))box.checked=false;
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
  const body = (next=view) => {
    pendingGallery=false;
    // Uploading a file or rendering must not reset unsubmitted creative settings.
    const previous=panel.querySelector('[data-quick-draft]');
    // Clear per-request upload consent on remount. Do not assign a value to
    // the group of vision product checkboxes (it may now contain new assets).
    const settings=previous ? [...previous.elements].filter(el=>el.name&&!['visionProduct','useVision','useNarration'].includes(el.name))
      .map(el=>[el.name,el.value,el.checked]) : [];
    panel.innerHTML=`${state.featured&&!openLibrary?`<a class="text-link" href="?task=${encodeURIComponent(task.id)}&stage=setup#briefs">← 查看成片演示</a>`:''}
      <p data-production-status role="status"></p>
      ${sourceError?`<p class="script-note">百应详情取图未完成，仍保留其他来源 · ${escape(sourceError)} <button class="button secondary small" data-source-picture ${galleryPending(sourceError)?'data-open-gallery':''}>${galleryPending(sourceError)?'打开百应并补采图集':'重试'}</button></p>`:''}
      ${quickEditor(state,storyboard,task,productLabel,people,productName||productLabel)}
      <section class="panel brief-card" data-brief-view="library" hidden>
        <div class="brief-between"><h2>任务素材库</h2>${state.canSource?'<button class="button secondary small" data-source-picture>重新查找同款图</button>':''}</div>
        <details class="asset-upload" ${state.assets.length?'':'open'}><summary>添加本地素材</summary>
        ${uploadFields(task.id)}</details>
        ${sourceLink}${scanSummary(state,task.id)}
        <details class="asset-list" ${state.assets.some(a=>a.kind!=='image'||a.conflict)?'open':''}><summary>管理全部文件与授权（${state.assets.length}）</summary>
        <ul class="production-assets">${state.assets.map(asset => `<li><a href="${base}/assets/${asset.id}" target="_blank" rel="noopener noreferrer">${escape(asset.name)}</a>
          <span class="muted-text"> · ${escape(asset.category||kinds[asset.kind])} · ${asset.rights==='preview'?'自动取图，仅供审片':asset.rights === 'owned' ? '自有' : '商用授权'}${asset.source ? ' · ' + escape(asset.source) : ''}</span>
          ${asset.conflict?`<span class="script-note">${escape(asset.conflict)}</span>`:''}
          <button type="button" class="button subtle small" data-remove-asset="${asset.id}">移除</button></li>`).join('')}</ul></details>
        ${returnAd?'<a class="button primary small" href="'+returnAd+'">返回换品设置 →</a>':openLibrary?'<a class="button primary small" href="/?task='+encodeURIComponent(task.id)+'#briefs">返回 AI 创意带货</a>':'<button type="button" class="button secondary small" data-library-back data-brief-go="setup">返回创作设置</button>'}
      </section>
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
    for(const button of nav.querySelectorAll('[data-brief-go="script"],[data-brief-go="produce"]')){
      button.disabled=!storyboard;
      button.title=storyboard?'':'请先在创作设置中生成分镜';
    }
    show(next);
    refreshVersions();
  };
  function say(message) {
    const status = panel.querySelector('[data-production-status]');
    if (status) status.textContent = message;
  }
  function refreshVersions() {
    const block = panel.querySelector('[data-production-versions]');
    const versions=studioVersions(state.versions);
    nav.querySelector('[data-version-count]').textContent=versions.length||'';
    if(block)renderVersions(block,versions,storyboard,base);
    if(block) panel.querySelector('[data-script-editor]')?.refresh?.(state.busy);
    for (const button of panel.querySelectorAll('[data-start-production]')) button.disabled = state.busy;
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
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      if (form.matches('[data-quick-draft], [data-storyboard-confirm]')) {
        const data = new FormData(form);
        let payload;
        if (form.matches('[data-storyboard-confirm]')) {
          if (!storyboard) throw new Error('请重新生成分镜。');
          payload = {...form.payload(),singleOpening:true,textOnly:button?.value==='text'};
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
          const input = { ...form.routeSettings(),singlePlan:true,assetId, facts, seconds:Number(data.get('seconds')),focus:data.get('focus')||'', productLabel: data.get('productLabel'), referenceId: data.get('referenceId'), referenceTranscript: data.get('referenceId') ? String(data.get('referenceTranscript') || '').trim() : '', useDeepSeek: data.has('useDeepSeek') };
          if(data.has('useVision')&&input.useDeepSeek){
            input.visionProductIds=data.getAll('visionProduct');
            if(input.visionProductIds.length>8)throw Error('本次视觉分析最多选择 8 张商品图。');
            input.useVision=true;
            for(const box of form.querySelectorAll('[name=visionProduct]'))box.checked=false;
            input.completeVision=true;
            input.visionReferenceId=input.referenceId;
            form.elements.useVision.checked=false;
            form.paintRoute();
          }
          if(data.has('useNarration')&&input.useDeepSeek){
            input.useNarration=true;
            input.narrationReferenceId=input.referenceId;
            input.narrationDifferences=String(data.get('narrationDifferences')||'').trim();
            form.elements.useNarration.checked=false;
            form.paintRoute();
          }
          input.materials=form.readMaterials?.();
          input.borrowSide=input.route==='smart'&&input.videoStyle==='C'&&form.elements.borrowSide.checked;
          const info=form.querySelector('[data-writing]');
          form.querySelector('[data-start-production]').textContent='正在生成…';
          info.textContent=input.useNarration?(input.useVision?'正在看图选段，再按完整语境编排并核对口播…':'正在根据对标原话和分镜编排整条口播…'):input.useVision?'正在补抽关键帧，由 DeepSeek 看图选段、核对动作并编写拍摄指令…':input.useDeepSeek?'正在提取对标结构，由 DeepSeek 编排脚本…':'正在分析可用素材与参考节奏…';
          storyboard=await request(base+'/storyboard','POST',input);
          form.elements.useDeepSeek.checked=false;
          state = await request(base);
          body('script');
          workspace.scrollIntoView({block:'start'});
          return;
        }
        await request(base + '/drafts', 'POST', payload);
        state = await request(base);
        storyboard = studioStoryboard(state.storyboard);
        body('versions');
        workspace.scrollIntoView({block:'start'});
        poll();
      } else if (form.matches('[data-production-upload]')) {
        say('正在检查并保存素材…');
        await uploadMaterial(base, form);
        state = await request(base);
        body();
        say('已保存到当前任务，可在分镜中绑定。');
      }
    } catch (error) {
      say(error.message);
      const hint=form.querySelector('[data-writing],[data-script-error]');
      if(form.matches('[data-quick-draft]')) form.paintRoute();
      if(hint) {hint.closest('details')?.setAttribute('open','');hint.textContent=error.message;say('');hint.scrollIntoView({block:'nearest'});}
      panel.querySelector('[data-script-editor]')?.refresh?.();
    }
    finally { if (button?.isConnected && !button.hasAttribute('data-submit-script')) button.disabled = button.matches('[data-start-production]') && state.busy; }
  });
  panel.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if(button.hasAttribute('data-source-picture')){
      for(const b of panel.querySelectorAll('[data-source-picture]'))b.disabled=true;
      const foreground=button.hasAttribute('data-open-gallery');
      say(foreground?'正在打开百应决策页，读取后可返回工作台。':'正在筛选商品图集…');
      await loadPicture(foreground);
      body();
      return;
    }
    if (button.dataset.removeAsset) {
      try {
        await request(base + '/assets/' + button.dataset.removeAsset, 'DELETE');
        state = await request(base);
        body();
        say('素材已移出当前任务素材库。');
      } catch (error) { say(error.message); }
    }
  });
  const currentRef=task.mainId??storyboard?.input.referenceId;
  body(openLibrary?'library':openSetup?'setup':state.busy&&state.versions.some(v=>v.status==='running')?'versions':
    storyboard?.concepts?.some(c=>c.plan?.item)&&currentRef===storyboard.input.referenceId?'script':'setup');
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
    body();
    if(!sourceError)say('商品图检查完成 · '+state.assets.filter(a=>a.rights==='preview'&&!a.conflict).length+' 张同款图已归档，请查看用途。');
  }
}
