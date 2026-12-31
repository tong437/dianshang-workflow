import {creativeFit,templates,templateById,inspiration} from './creative-templates.js';
import {creativeScene} from './creative-scenes.js';

const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=id=>{
  const [title,url]=inspiration[id];
  return `<a target="_blank" rel="noopener noreferrer" href="${url}">${h(title)} ↗</a>`;
};

export function creativePicker(choices,task,draft,mainId,name,initialTemplate){
  const saved=draft?.input.route==='creative'&&(!Object.hasOwn(task,'creativeId')||task.creativeId===draft.input.creativeReferenceId)?draft.input:null;
  const refId=task.creativeId??saved?.creativeReferenceId;
  const fit=creativeFit(name);
  return `<div data-creative-picker hidden>
    <div class="field">
      <div class="brief-between"><label for="creative-ref">创意参考 <span class="muted-text">可选 · 可跨品类</span></label><span class="brief-ref-tools" data-creative-tools></span></div>
      <select id="creative-ref" name="creativeReferenceId">
        <option value="">从模板库选择，不用创意参考</option>
        ${choices.map(ref=>`<option value="${h(ref.id)}" ${ref.id===refId&&ref.id!==mainId?'selected':''}>${h(ref.title)}</option>`).join('')}
      </select>
      <span class="muted-text" data-inspiration-status></span>
    </div>
    <div class="field">
      <div class="brief-between"><label for="archive-choice">视觉拆解档案 · 跨商品复用</label><a target="_blank" rel="noopener" href="/creative-analysis">粘贴链接拆解 ↗</a></div>
      <div class="studio-row"><select id="archive-choice" data-archive-choice data-saved="${h(saved?.archive?.version)}"><option value="">不用档案，使用下方模板</option></select>
        <button type="button" class="text-link" data-refresh-archive>刷新档案</button></div>
      <span class="muted-text" data-archive-note></span>
      <div class="film-links" data-film-choices hidden></div>
    </div>
    <section class="creative-library">
      <div class="brief-between"><strong>创意模板</strong><button class="text-link" type="button" aria-expanded="false" data-library-toggle>全部 ${templates.length} 种 ↓</button></div>
      <input type="hidden" name="templateId" value="${h(templateById(initialTemplate)?.id||templateById(saved?.templateId)?.id||'')}">
      <div data-template-filter hidden>
        <input type="search" data-template-search placeholder="搜索拍法、道具或场景" aria-label="搜索创意模板">
        <select aria-label="模板类型" data-template-group><option value="">全部类型</option>
          ${[...new Set(templates.map(t=>t.group))].map(g=>`<option>${g}</option>`).join('')}
        </select>
      </div>
      <div class="template-list">${[...fit.ids.map(templateById),...templates.filter(t=>!fit.ids.includes(t.id))].map(t=>`<button type="button" data-template="${t.id}" title="${h(t.mechanism)}"><strong>${h(t.name)}</strong><small>${fit.ids[0]===t.id?'本品推荐':t.group}</small></button>`).join('')}</div>
      <p class="muted-text" data-template-empty hidden>没找到对应拍法，换个关键词试试。</p>
      <div class="creative-sample" data-creative-sample aria-live="polite"></div>
    </section>
    <p class="muted-text" data-creative-cost></p>
  </div>`;
}

export function mountCreativePicker(form,{name,task,readSignal,referenceTools}){
  const fields=form.elements;
  const q=key=>form.querySelector('[data-'+key+']');
  const root=q('creative-picker'),selector=fields.creativeReferenceId,choice=fields.templateId;
  const fit=creativeFit(name);
  const archive=q('archive-choice');
  let entries=[],loaded=false;
  async function loadFilms(){
    const box=q('film-choices');
    try{
      const response=await fetch('/api/creative-films');
      if(!response.ok)throw Error();
      const films=await response.json();
      box.replaceChildren();
      for(const film of films.filter(f=>!f.seven)){
        const a=document.createElement('a');
        a.href='/replica?'+new URLSearchParams({id:film.id,case:'film',version:film.version,task:task.id});
        a.target='_blank';a.rel='noopener';
        a.textContent='复用成片 · '+film.title+' ↗';
        box.append(a);
      }
      box.hidden=!box.childElementCount;
      return films.filter(f=>f.seven).map(f=>({id:'film',work:f.id,title:'成片 · '+f.title,version:f.version}));
    }catch{box.hidden=true;return [];}
  }
  async function loadArchive(){
    const button=q('refresh-archive');
    if(button.disabled)return;
    button.disabled=true;
    const films=loadFilms();
    try{
      const response=await fetch('/api/references/creative',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list'})});
      if(!response.ok)throw Error();
      const items=await response.json();
      const selected=archive.value||(!loaded&&archive.dataset.saved);
      entries=items.flatMap(r=>r.cases.filter(c=>c.approved).map(c=>({...c,work:r.id})));
      entries.push(...await films);
      archive.innerHTML='<option value="">不用档案，使用下方模板</option>'+entries.map(c=>'<option value="'+h(c.version)+'">'+h(c.title)+'</option>').join('');
      if(selected){
        if(!entries.some(c=>c.version===selected))archive.add(new Option('档案已修改，请重新选择',selected));
        archive.value=selected;
      }
      loaded=true;
      form.paintRoute();
    }catch{q('archive-note').textContent='档案暂不可用。请刷新后重试。';}
    finally{button.disabled=false;}
  }
  q('refresh-archive').onclick=loadArchive;
  archive.onchange=()=>form.paintRoute();
  let expanded=false,signal,busy=false,current,revision=0,last='';
  const selected=()=>templateById(choice.value)||templateById(signal?.templateId)||fit.recommended;
  function filter(){
    const search=q('template-search').value.trim().toLowerCase();
    const group=q('template-group').value;
    const picked=selected();
    const shortlist=[picked.id,...fit.ids.filter(id=>id!==picked.id)].slice(0,3);
    let count=0;
    for(const btn of root.querySelectorAll('[data-template]')){
      const t=templateById(btn.dataset.template);
      btn.setAttribute('aria-pressed',String(picked.id===t.id));
      btn.hidden=expanded?!!group&&t.group!==group||![t.name,t.query,t.title,t.mechanism,t.first,t.reveal,t.guard].join(' ').toLowerCase().includes(search):!shortlist.includes(t.id);
      if(!btn.hidden)count++;
    }
    q('template-empty').hidden=!!count;
  }
  function draw(mode){
    const template=selected();
    filter();
    root.dataset.activeTemplate=template.id;
    const sides=!!fields.reverseId?.value&&!!fields.skuConfirmed?.checked&&!fields.reverseId.disabled;
    const subject=(fields.productLabel.value.trim()||'本款商品').replace(/针织帽.*/,'针织帽');
    const seconds=Number(fields.seconds.value);
    const key=JSON.stringify([template.id,subject,seconds,mode,sides,signal?.camera]);
    if(last===key)return;
    last=key;
    const {title,shots,promise}=creativeScene(name,template.id,{mode,subject,sides,seconds});
    let start=0;
    const previews=shots.map(shot=>{
      const at=start+'–'+(start+shot.duration)+' 秒';
      start+=shot.duration;
      return `<div class="creative-beat"><time>${at}</time><div><b>“${h(shot.narration)}”</b><p>${shot.source==='proof'?'<strong>需实拍 · </strong>':''}${h(shot.direction)}</p></div></div>`;
    });
    const showBody=q('creative-sample').querySelector('[data-body-preview]')?.open;
    const proof=shots.filter(s=>s.source==='proof');
    q('creative-sample').innerHTML=`<div class="brief-between"><strong>${h(title)}</strong><span>${h(template.name)} · ${seconds} 秒草案</span></div>
      ${previews.slice(0,2).join('')}
      <details data-body-preview ${showBody?'open':''}><summary>正文 4 镜 · ${h(promise)}</summary>
        ${previews.slice(2,6).join('')}
        <small>这里预览本地模板。生成分镜时会结合已选的同款动作或编导建议。</small>
      </details>
      ${previews[6]}
      <p class="creative-proof">${proof.length?'待补实拍 '+proof.length+' 镜 · ':'素材提示 · '}${h(fit.proof)}</p>
      <details><summary>拍法与灵感来源</summary><p>${h(template.mechanism)} ${h(template.guard)}</p>
        ${fit.recommended.id===template.id?`<p>${h(fit.why)}。</p>`:''}
        <div class="template-sources">${template.sources.map(link).join('')}</div>
      </details>`;
  }
  function select(id){
    choice.value=id;
    fields.route.value='creative';
    form.paintRoute();
    choice.dispatchEvent(new Event('change',{bubbles:true}));
  }
  async function refreshSignal(){
    const id=selector.value;
    current=id;signal=null;
    const token=++revision;
    busy=!!id;
    q('creative-tools').innerHTML=id?referenceTools(id):`<a href="?task=${encodeURIComponent(task.id)}&inspiration=1#references">去找创意参考 ↗</a>`;
    q('inspiration-status').textContent=id?'读取本机线索…':'只借开场手法和节奏，商品信息仍来自本款。';
    if(!id)return;
    try{
      const result=await readSignal(id);
      if(token!==revision)return;
      signal=result;
      const timing=signal.pace?'前 12 秒 · '+signal.pace:'';
      q('inspiration-status').textContent=[signal.source,signal.pattern?'建议 '+signal.pattern:'',signal.camera,timing,
        !signal.pattern&&!signal.camera&&!timing?'未识别拍法，请选模板或补充拆解笔记。':'可手动更换模板。'].filter(Boolean).join(' · ');
    }catch{
      if(token!==revision)return;
      q('inspiration-status').textContent='本机线索暂不可读，可更换创意参考或只用模板。';
    }finally{
      if(token===revision){busy=false;form.paintRoute();}
    }
  }
  q('library-toggle').onclick=()=>{
    expanded=!expanded;
    q('library-toggle').setAttribute('aria-expanded',String(expanded));
    q('library-toggle').textContent=expanded?'收起 ↑':'全部 '+templates.length+' 种 ↓';
    q('template-filter').hidden=!expanded;
    filter();
  };
  q('template-search').oninput=q('template-group').onchange=filter;
  q('template-search').onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  for(const button of root.querySelectorAll('[data-template]'))button.onclick=()=>select(button.dataset.template);
  selector.onchange=()=>{
    choice.value='';
    fields.route.value='creative';
    form.dispatchEvent(new CustomEvent('creative-reference',{bubbles:true,detail:{task,id:selector.value}}));
    form.paintRoute();
  };
  form.addEventListener('report-ready',event=>{
    if(!root.hidden&&event.detail.id===selector.value)void refreshSignal();
  });
  form.addEventListener('change',event=>{
    if(['reverseId','skuConfirmed'].includes(event.target.name))form.paintRoute();
  });
  form.drawCreative=(active,cast,enabled)=>{
    root.hidden=!active;
    selector.disabled=!active;
    if(!active)return;
    if(!loaded)void loadArchive();
    const picked=entries.find(c=>c.version===archive.value);
    selector.disabled=!!archive.value;
    root.querySelector('.creative-library').hidden=!!archive.value;
    q('inspiration-status').hidden=q('creative-tools').hidden=!!archive.value;
    q('archive-note').innerHTML=picked?.id==='film'?'已选验收成片。DeepSeek 依照原有剧情、动作和台词改编七镜，商品实拍需重新绑定。':archive.value?picked?
      '<a href="/creative-analysis?id='+picked.work+'&case='+picked.id+'" target="_blank" rel="noopener">查看核对稿 ↗</a>　<a href="/replica?task='+encodeURIComponent(task.id)+'&id='+picked.work+'&case='+picked.id+'" target="_blank" rel="noopener">按原时长复刻 ↗</a>　留在本页则按 30–40 秒七镜改编，需勾选 DeepSeek。未通过校验会保留本地模板。':
      '请重新选择有效档案。':entries.length?'选择后按整条事件改编，主对标仍提供本品动作。':'在拆解页保存核对稿后，点刷新档案。';
    fields.referenceId.options[0].textContent='仅用本品资料，不选主对标';
    for(const option of [...selector.options].slice(1))option.disabled=option.hidden=option.value===fields.referenceId.value;
    if(selector.value&&selector.value===fields.referenceId.value){selector.value='';choice.value='';}
    if(current!==selector.value)void refreshSignal();
    q('creative-cost').textContent=enabled?'DeepSeek 将编排全片的动作、运镜和口播，只发送文字。':'当前使用本地模板。生成分镜不会提交 LibTV 任务。';
    if(archive.value){root.dataset.activeTemplate=fit.recommended.id;last='';}
    else draw(cast.mode);
  };
  form.creativeSettings=()=>{
    if(archive.value){
      const picked=entries.find(c=>c.version===archive.value);
      if(!picked)throw Error('请重新选择可用档案。');
      if(!fields.useDeepSeek.checked||fields.useDeepSeek.disabled)throw Error('使用视觉档案改编，请先勾选 DeepSeek。');
      return {templateId:fit.recommended.id,creativeReferenceId:'',archive:{id:picked.work,caseId:picked.id,version:picked.version}};
    }
    if(busy)throw Error('正在读取创意参考，请稍后再试。');
    return {templateId:selected().id,creativeReferenceId:selector.value};
  };
}
