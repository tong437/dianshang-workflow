// A finished project uses its own frozen materials, never the editable draft
// or locally cached choices from a different generation.
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=n=>Number(n.toFixed(2));
const span=(a,b)=>time(a)+'–'+time(b)+' 秒';
const stages=['setup','script','produce','versions'];

export function mountReview(panel,data,url,edit,stageParam){
  const shell=panel.closest('.brief-workspace');
  const nav=shell.querySelector('.brief-nav');
  const {product,shots,clips,parts,cues,planned,seconds,reference}=data;
  const creative=data.kind==='creative';
  const generated=creative&&data.hasAudio!==undefined;
  const reuse='/replica?'+new URLSearchParams({id:data.taskId,case:'film',version:data.id});
  const steps=[...nav.querySelectorAll('[data-brief-go]')];
  for(const btn of steps){btn.disabled=false;btn.title='';}
  nav.querySelector('[data-version-count]').textContent='';
  const library=shell.querySelector('[data-brief-go="library"]');
  const initial=stages.includes(stageParam)?stageParam:'setup';
  const refLink=creative?reference.sources.map(r=>/^\d+$/.test(r.work)?'<a target="_blank" rel="noopener noreferrer" href="https://www.douyin.com/video/'+r.work+'">'+h(r.name)+' ↗</a>':'').join('　'):/^https:\/\/www\.douyin\.com\/video\/\d+$/.test(reference.url)?'<a target="_blank" rel="noopener noreferrer" href="'+h(reference.url)+'">查看原片 ↗</a>':'';
  const next=(key,label)=>'<button type="button" class="button primary small" data-next="'+key+'">'+label+' →</button>';
  const shotImage=i=>`<a target="_blank" rel="noopener" href="${url}/ref${i}.jpg"><img src="${url}/ref${i}.jpg" alt="参考画面 ${shots[i].time} 秒"></a>`;
  panel.innerHTML=`<div class="film-review">
    <div class="film-bar"><strong>${h(product)}</strong><span>${h(data.name)} · ${seconds} 秒</span>
      <button class="text-link" type="button" data-new>进入创作编辑</button>
      ${creative&&data.recipe&&!data.recipe.archiveOnly&&!(data.recipe.seven&&shots.some(s=>s.method?.startsWith('实拍')))?`<a class="button primary small" href="${h(reuse)}">用这条成片改编其他商品 →</a>`:'<button class="button secondary small" type="button" data-try-creative>进入 AI 创意带货</button>'}</div>
    <div data-film-step="setup" class="film-grid">
      <section class="panel film-card">
        <div class="brief-between"><h2>${creative?'AI 创意带货':'主对标跟拍'}</h2>${refLink}</div>
        <p class="film-ref" title="${h(reference.title)}">${h(reference.title.split('#')[0])}</p>
        <div class="film-span"><b>选取 ${h(data.span)}</b><span>${generated?'已验收版本':creative?reference.sources.length+' 条灵感来源':'原片 '+reference.seconds+' 秒'}</span></div>
        <div class="film-strip">${shots.map((s,i)=>`<figure>${shotImage(i)}<figcaption>${creative&&!generated?h(s.range.split(' ')[0])+' ':''}${s.time} s</figcaption></figure>`).join('')}</div>
        <h3>${generated?'制作依据':creative?'DeepSeek 视觉编导与人工复核':'DeepSeek 视觉编导'}</h3><p>${h(data.director)}</p>
        <div class="film-route">${shots.map(s=>'<span>'+h(s.method)+'</span>').join('')}</div>
        <div class="film-cta">${next('script',creative?'查看定稿分镜':'查看拍前分镜')}</div>
      </section>
      <section class="panel film-card">
        <h2>拍摄设置</h2><div class="film-product"><a href="${url}/product.jpg" target="_blank" rel="noopener"><img src="${url}/product.jpg" alt="本款商品参考图"></a>
        <div><strong>${h(product)}</strong><p>${h(data.mode)}</p></div></div>
        <dl>${[[creative?'定稿时长':'脚本时长',planned+' 秒 · '+shots.length+' 镜'],['出镜方式',data.mode],['画面参考',data.visual],['视频模型','LibTV · Seedance 2.0 Mini'],['生成规格',clips[0].resolution+' · 竖屏 · '+clips.length+' 段'],[creative?'声音':'配音',data.speaker]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+h(v)+'</dd></div>').join('')}</dl>
        <p class="film-note">${h(data.notes)}</p>
      </section>
    </div>
    <section data-film-step="script" hidden class="panel film-card">
      <div class="brief-between"><h2>${creative?'定稿分镜与改编依据':'拍前脚本与分镜'} <small>${planned} 秒 · ${shots.length} 镜</small></h2>${next('produce',creative?'看原段与音效':'听实际口播')}</div>
      <p class="film-copy">${creative?h(data.story):shots.map(s=>h(s.line)).join(' ')}</p>
      <div class="film-table-title"><span>${generated?'生成原帧':creative?'灵感原帧':'主对标原帧'}</span><span>${creative?'成片时间':'脚本时间'}</span><span>${generated?'台词与剪辑':creative?'创意目的':'口播文案'}</span><span>拍摄动作</span></div>
      ${shots.map((s,i)=>`<article class="film-shot">
        <figure>${shotImage(i)}<figcaption>${h(s.range)}</figcaption></figure>
        <div><b>${String(i+1).padStart(2,'0')}　${h(s.method)}</b><p>${span(s.from,s.end)}</p></div>
        <div><strong>${h(s.line)}</strong><p>${h(s.source)}</p></div>
        <div>${h(s.action)}<p>${h([s.framing,s.camera].filter(Boolean).join(' · '))}</p></div>
      </article>`).join('')}
      <div class="film-cta">${next('produce','查看视频制作')}</div>
    </section>
    <div data-film-step="produce" hidden class="film-grid">
      <section class="panel film-card">
        <div class="brief-between"><h2>${creative?'剪辑与音效':'成片口播'} <small>${seconds} 秒</small></h2>${next('versions','查看成片')}</div>
        <p>${h(data.speaker)} · 提取自最终视频</p>
        ${data.hasAudio===false?'':`<audio controls preload="metadata" src="${url}/voice.m4a"></audio>`}
        <div class="film-lines">${cues.map((c,i)=>`<button type="button" data-line="${i}"><time>${time(c.from)} s</time>${h(c.text)}</button>`).join('')}</div>
      </section>
      <section class="panel film-card">
        <h2>${data.recipe?.seven?'本次制作分段':'LibTV 原始分段'}</h2>
        <div class="film-clips">${clips.map((c,i)=>`<button type="button" data-clip="${i}">第 ${i+1} 段<small>${creative?h(c.label||shots[i]?.method)+' · '+c.seconds+' 秒':span(c.from,c.end)}</small></button>`).join('')}</div>
        <div data-raw></div><p class="film-note">${h(data.notes)}</p>
      </section>
    </div>
    <section data-film-step="versions" hidden class="panel film-card film-final">
      <video data-final controls playsinline preload="metadata" poster="${url}/cut0.jpg" src="${url}/final.mp4"></video>
      <div><div class="brief-between"><h2>${h(product)} · ${h(data.name)}</h2><a class="button primary small" href="${url}/final.mp4?download=1" download>下载成片</a></div>
        <p>${creative?'入选原段 '+clips.reduce((n,c)=>n+c.seconds,0)+' 秒':'拍前 '+planned+' 秒'}　→　最终成片 ${seconds} 秒　·　${parts.length} 个剪辑片段</p>
        <div class="film-edits">${parts.map((c,i)=>`<button type="button" data-cut-index="${i}"><img src="${url}/cut${i}.jpg" alt=""><time>${span(c.from,c.from+c.duration)}</time>${h(c.source)}</button>`).join('')}</div>
        <p class="film-note">${h(data.notes)}</p>
        <div class="film-links">${creative&&!data.recipe?.post?.shots.some(s=>s.line)?'':`<a href="${url}/captions.srt" download>下载字幕</a>`}${data.hasAudio===false?'':`<a href="${url}/voice.m4a" download>${creative?'下载混音':'下载口播'}</a>`}<a href="${url}/manifest.json" download>制作清单</a></div>
      </div>
    </section>
  </div>`;
  const all=q=>panel.querySelectorAll(q);
  const audio=panel.querySelector('audio'),video=panel.querySelector('[data-final]');
  const stop=except=>all('audio,video').forEach(m=>{if(m!==except)m.pause();});
  const controller=new AbortController();
  const {signal}=controller;
  panel.addEventListener('play',e=>stop(e.target),{capture:true,signal});
  function show(stage){
    stop();
    shell.dataset.stage=stage;
    for(const el of all('[data-film-step]'))el.hidden=el.dataset.filmStep!==stage;
    for(const btn of steps)btn.setAttribute('aria-pressed',String(btn.dataset.briefGo===stage));
    if(nav.getBoundingClientRect().top<55)shell.scrollIntoView({block:'start'});
  }
  function track(media,items,buttons){
    const sync=()=>buttons.forEach((button,i)=>{
      const {from,end,duration}=items[i];
      button.setAttribute('aria-current',String(media.currentTime>=from&&media.currentTime<(end??from+duration)));
    });
    media.ontimeupdate=sync;
    buttons.forEach((btn,i)=>btn.onclick=()=>{
      media.currentTime=items[i].from;
      media.play().catch(()=>{});
      if(media.getBoundingClientRect().bottom<65)media.scrollIntoView({block:'center'});
    });
  }
  if(audio)track(audio,cues,all('[data-line]'));
  track(video,parts,all('[data-cut-index]'));
  function select(i){
    const c=clips[i],raw=panel.querySelector('[data-raw]');
    raw.querySelectorAll('video').forEach(v=>v.pause());
    all('[data-clip]').forEach((btn,k)=>btn.setAttribute('aria-pressed',String(i===k)));
    raw.innerHTML=`<div class="film-pair"><figure><video controls playsinline preload="metadata" poster="${url}/clip${i}.jpg" src="${url}/clip${i}.mp4"></video><figcaption>${c.local?'本地素材剪辑':'生成原片'} · ${h(c.resolution)}</figcaption></figure>
      ${c.motion?`<figure><video controls playsinline muted preload="metadata" src="${url}/motion${i}.mp4"></video><figcaption>无脸动作示范</figcaption></figure>`:''}</div>
      ${creative?`<p>成片 ${span(c.from,c.end)} · ${h(c.edit)}</p>`:''}
      <details><summary>查看本段生成提示词</summary><p>${h(c.prompt)}</p></details>`;
  }
  select(0);
  all('[data-clip]').forEach((btn,i)=>btn.onclick=()=>select(i));
  function leave(isLibrary,creative=false){
    stop();controller.abort();panel.textContent='正在载入创作资料…';
    steps.filter(b=>['script','produce'].includes(b.dataset.briefGo)).forEach(b=>b.disabled=true);
    edit(isLibrary,creative);
  }
  panel.querySelector('[data-try-creative]')?.addEventListener('click',()=>leave(false,true),{signal});
  panel.querySelector('[data-new]').onclick=()=>leave(false);
  library.addEventListener('click',()=>leave(true),{signal});
  nav.addEventListener('click',e=>{const btn=e.target.closest('[data-brief-go]');if(btn)show(btn.dataset.briefGo);},{signal});
  all('[data-next]').forEach(btn=>btn.onclick=()=>show(btn.dataset.next));
  show(initial);
}
