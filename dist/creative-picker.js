// The studio and the standalone library use the same complete, versioned ads.
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const query=args=>h(new URLSearchParams(args).toString());

export async function loadAds(){
  async function read(path,options){
    const res=await fetch(path,options);
    if(!res.ok)throw Error();
    return res.json();
  }
  const [films,reviews]=await Promise.all([
    read('/api/creative-films').catch(()=>null),
    read('/api/references/creative',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"action":"list"}'}).catch(()=>null)
  ]);
  const ads=(films||[]).map(f=>({
    title:f.title,id:f.id,caseId:'film',version:f.version,seconds:f.ranges[0][1],count:f.shots.length,
    productOnly:f.productOnly,spoken:f.post?f.post.mode!=='none':f.shots.some(s=>s.delivery),
    steps:f.shots.map(s=>s.purpose),frames:f.shots.map(s=>s.time),archiveOnly:f.archiveOnly
  }));
  for(const d of reviews||[])for(const c of d.cases){
    if(c.approved&&c.ad)ads.push({...c.ad,title:c.title,id:d.id,caseId:c.id,version:c.version});
  }
  return {ads,warning:[!films&&'本机成片',!reviews&&'已核对广告'].filter(Boolean).join('、')};
}

export const replicaLink=(ad,task,resume=false)=>'/replica?'+query({case:ad.caseId,id:ad.id,version:ad.version,...(task?{task}:{}),...(resume?{resume:1}:{})});
export function matchingTemplate(ads,draft){
  return draft&&ads.find(ad=>!ad.archiveOnly&&ad.id===draft.id&&ad.version===draft.version&&ad.caseId===draft.caseId);
}
export function renderAds({ads,warning},task='',resume){
  const cards=ads.map(ad=>{
    const film=ad.caseId==='film';
    const preview='/api/video-production/'+encodeURIComponent(ad.id)+'/versions/'+encodeURIComponent(ad.version);
    const review=film?'/?'+query({task:ad.id,stage:'versions',version:ad.version})+'#briefs':'/creative-analysis?'+query({id:ad.id,case:ad.caseId,...(task?{task}:{})});
    const continuing=!!matchingTemplate([ad],resume);
    const href=replicaLink(ad,task,continuing);
    const strip=film&&ad.frames?.length?'<div class="ad-strip">'+ad.frames.map((time,i)=>
      '<button type="button" data-cue="'+Number(time)+'" aria-label="预览第 '+(i+1)+' 镜 '+h(ad.steps[i])+'"><img loading="lazy" src="'+preview+'/cut'+i+'.jpg" alt=""><span>'+h(ad.steps[i]||'镜头 '+(i+1))+'</span></button>'
    ).join('')+'</div>':'<p>'+h(ad.steps.filter(Boolean).join(' → '))+'</p>';
    const media=film?'<video controls playsinline preload="none" poster="'+preview+'/cut0.jpg" src="'+preview+'/final.mp4" aria-label="播放'+h(ad.title)+'"></video>':
      '<a class="ad-cover" href="'+review+'"><img alt="查看广告镜头" src="data:image/jpeg;base64,'+h(ad.thumb)+'"></a>';
    return `<article class="ad-card">
      ${media}
      <div class="ad-info">
        <div class="ad-title"><h3>${h(ad.title.replace(/ · [0-9.]+ 秒.*$/,''))}</h3><small>${film?'已验收':'已核对广告'}</small></div>
        <p>${ad.seconds} 秒　·　${ad.count} 镜　·　${ad.productOnly?'仅商品':'人物出镜'}　·　${ad.spoken?'有口播，可修改':'无口播'}</p>
        ${strip}
        <div class="ad-actions">${ad.archiveOnly?'<small>含独立实拍或换面素材，仅供查看</small>':'<a class="button primary small" href="'+href+'">'+(continuing?'继续制作':task?'用此模板制作':'选择商品并使用')+' →</a>'}
          <a class="text-link" href="${review}">${film?'制作记录':'核对原片'}</a></div>
      </div>
    </article>`;
  });
  return (warning?'<p role="alert">'+h(warning)+'暂不可用，请刷新重试。</p>':'')+
    (cards.length?cards.join(''):warning?'':'<p>还没有成片模板。先导入一条完整广告，核对分镜后保存。</p>');
}

export function bindPreviews(list){
  list.addEventListener('play',e=>{
    for(const video of list.querySelectorAll('video'))if(video!==e.target)video.pause();
  },true);
  list.addEventListener('click',e=>{
    const btn=e.target.closest('[data-cue]');
    if(!btn)return;
    const video=btn.closest('article').querySelector('video');
    video.currentTime=Number(btn.dataset.cue);
    video.play().catch(()=>{});
  });
}

export function creativeHome(task,choices,icon){
  const id=encodeURIComponent(task.id);
  const product=choices.find(c=>c.id===task.id);
  return `<div class="creative-home" data-video-production="${h(task.id)}" data-creative-home>
    <header><h1>AI 创意带货</h1>
      <a class="button secondary small" href="/?task=${id}&setup=1#briefs">其他创作方式 ${icon('chevron',15)}</a>
    </header>
    <section class="ad-product">
      <div class="ad-thumb" data-pack>${icon('box',22)}</div>
      <div class="ad-selection">
        <label for="task-select">当前商品</label>
        <div class="ad-switch"><strong>${h(product.label)}</strong>${icon('down',17)}
          <select id="task-select" data-task-picker aria-label="切换商品" title="${h(product.name)}">
            ${choices.map(t=>`<option value="${h(t.id)}" ${t.id===task.id?'selected':''}>${h(t.platform)} · ${h(t.name)}</option>`).join('')}
          </select>
        </div>
      </div>
      <a class="text-link" href="/?task=${id}&library=1#briefs">${icon('box',16)} 商品素材</a>
    </section>
    <div class="ad-tabs" role="group" aria-label="创作内容"><button type="button" data-tab="templates" aria-pressed="true">成片模板</button>
      <button type="button" data-tab="works" aria-pressed="false">我的作品</button>
      <a class="text-link" data-import href="/creative-analysis?task=${id}">${icon('plus',16)} 导入参考广告</a>
    </div>
    <div class="ad-list" data-ads aria-live="polite">正在读取成片模板…</div>
    <section data-works hidden><div data-resume></div><div data-results>正在读取作品…</div></section>
  </div>`;
}
