import {ideas} from './studio.js';
import {templates,sampleTemplate,sampleFrame,sourceRanges} from './creative-templates.js';
import {mountVoice} from './voice-studio.js';
import {effects,scores,joins} from './creative-finish.js';
import {planningAssets} from './material-choice.js';
import {photoUrl} from './casting.js';
import {swapLabel,templateSound,compareTime,replicaBoard,replicaDefaults,replicaImage} from './replica-plan.js';
import {mountLibTV,mountPackCrop} from './libtv.js';
import {mountCut,takeDescription} from './production-cut.js';

const q=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const jpg=f=>f.cut||'data:image/jpeg;base64,'+f.thumb;
const get=async(path,data)=>{
  const response=await fetch(path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'读取失败');
  return result;
};
const archiveRequest=data=>get('/api/references/creative',data);
function note(id,text,error=false){
  q(id).textContent=text;
  q(id).classList.toggle('error',error);
}
function download(name,data){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
let archive,part,state,assets,people,base,taskId,template,dirty=false,prepared=false;
function stage(step){
  q('editPage').hidden=step!=='edit';
  q('ready').hidden=step==='edit';
  q('make').hidden=step!=='make';
  q('compare').hidden=step!=='check';
  for(const name of ['edit','make','check']){
    const label=q(name+'Label');
    if(name===step)label.setAttribute('aria-current','step');
    else label.removeAttribute('aria-current');
  }
  for(const media of document.querySelectorAll('[hidden] video,[hidden] audio'))media.pause();
  q('reviewCut').textContent=step==='check'?'← 回到视频制作':'成片验收 →';
  q('reviewCut').onclick=()=>stage(step==='check'?'make':'check');
  q('backEdit').onclick=()=>stage('edit');
  window.scrollTo(0,0);
}
const person=()=>people.find(p=>p.id===q('actor').value);
function portraits(){
  if(!archive.productOnly)q('portrait').src=photoUrl(person().photos[0]);
  q('pack-link').href=q('pack').src=base+'/assets/'+encodeURIComponent(q('asset').value);
}
function invalidate(){
  dirty=true;
  prepared=false;
  q('save').textContent='保存并去制作 →';
  q('ready').hidden=true;
  q('output').pause();
  note('note','修改后请重新保存，制作单将同步更新。');
}
function showFrames(plan){
  template=replicaDefaults(archive,q('label').value);
  const {beats,total,replay,split,window}=template;
  const rows=plan?['hookA',...plan.order].map(k=>plan.shots[k]):beats;
  q('scene').value=plan?.replica.scene??template.scene;
  q('appearance').value=plan?.replica.appearance??template.appearance;
  q('timing').textContent=total+' 秒 · '+beats.length+' 镜';
  q('explanation').textContent=part.sample?'左侧为 TikTok 原片 '+sourceRanges(part.sample)+' 的取样，右侧为本品改编，时间按新片编排。'+part.sample.check:part.film?'左侧是定稿画面。请按新商品调整右侧的握法、比例和展示角度。合成时自动精剪、转场和混音。复杂视觉特效需单独制作。':'保留原片 '+archive.ranges.map(r=>r.join('–')).join('、')+' 秒。'+
    (window?'横向拖影并入靠近镜头，开头复用破窗片段。左侧为原片，右侧为目标画面的文字设计。':'请核对右侧的商品名称、外观与接触动作。');
  q('track').innerHTML=(part.film||part.sample?beats.map(b=>[b.end-b.start,h(b.label)]):replay?[[replay,'回放'],[split-replay,'接近目标'],[total-split,'取走与反转']]:[[total,'按核对稿顺序']])
    .map(([n,text])=>'<span style="flex:'+n+'">'+text+' · '+n.toFixed(1)+'s</span>').join('');
  q('frames').innerHTML=rows.map((r,i)=>{
    const s=archive.shots[r.index],frame=part.frames[s.pivot??Math.round((s.first+s.last)/2)];
    const samples=[...new Set([s.first,s.pivot??Math.round((s.first+s.last)/2),s.last])].map(n=>part.frames[n]);
    const evidence=part.film||part.sample?'':'<details><summary>起势、过程与落点</summary><div class="rp-samples">'+samples.map(f=>
      '<figure><img loading="lazy" alt="原片 '+f.time+' 秒" src="'+jpg(f)+'"><figcaption>'+f.time+'s</figcaption></figure>').join('')+
      '</div><small>'+h([s.interaction,s.trajectory,s.pace,s.layers,s.light,s.transition].filter(Boolean).join(' · '))+'</small></details>';
    return '<article><a href="'+h(q('back').getAttribute('href'))+'" target="_blank" rel="noopener noreferrer"><img alt="原片 '+frame.time+' 秒" src="'+jpg(frame)+'"></a>'+
      '<div><b>'+r.start+'–'+r.end+'s　'+h(r.label)+'</b><p>'+h(s.action)+'</p><small>原片 '+(part.sample?s.time:s.start+'–'+s.end)+'s · '+h(s.camera)+'</small>'+evidence+'</div>'+
      (r.start<replay?'<div><b>剪辑回放 · 无需生成</b><p>'+h(r.direction)+'</p></div>':
        '<label>目标关键帧与动作<textarea data-direction="'+i+'" rows="3" required maxlength="300">'+h(r.direction)+'</textarea></label>')+'</article>';
  }).join('');
}
function previewFilm(message){
  if(!part||!archive)return;
  showFrames();
  q('setup').hidden=false;
  q('setup').querySelector('section').hidden=true;
  q('director').hidden=q('fineTune').hidden=true;
  q('frames').closest('section').querySelector('h2').textContent=part.sample?'试拍分镜预览':'成片分镜预览';
  q('setup').querySelectorAll('textarea').forEach(el=>el.readOnly=true);
  q('save').hidden=true;
  note('note',message);
}
async function init(){
  const reviewed=params.has('case')&&!['film','sample'].includes(params.get('case'));
  const [{state:workspace},docs,cast,films]=await Promise.all([get('/api/workspace'),archiveRequest({action:'list'}).catch(e=>{if(reviewed)throw e;return [];}),get('/api/presenters'),get('/api/creative-films')]);
  const cases=[];
  for(const film of films.filter(f=>!f.archiveOnly))cases.push({title:'成片 · '+film.title,id:'film',work:film.id,version:film.version,film});
  if(params.get('case')==='sample')for(const t of templates)cases.push({title:'待试拍 · '+t.name,id:'sample',work:t.id,version:t.version,sample:t});
  for(const d of docs)for(const c of d.cases){
    const linked=reviewed&&d.id===params.get('id')&&c.id===params.get('case');
    if(c.approved&&(c.ad||linked))cases.push({...c,work:d.id,title:(c.ad?'广告 · ':'核对稿 · ')+c.title});
  }
  people=cast.filter(p=>!p.archived&&p.photos?.length);
  for(const c of cases)q('case').add(new Option(c.title,c.version));
  const picked=cases.find(c=>c.id===params.get('case')&&c.work===params.get('id')&&(!params.has('version')&&!c.film&&!c.sample||c.version===params.get('version')))||(!params.has('case')&&cases[0]);
  if(picked)q('case').value=picked.version;
  const products=new Map();
  q('task').add(new Option('请选择商品任务',''));
  for(const t of workspace.tasks){
    const p=workspace.products.find(p=>p.id===t.productId&&['抖音','视频号'].includes(p.platform));
    if(p){
      products.set(t.id,p);
      q('task').add(new Option(t.profile?.label||p.name,t.id));
    }
  }
  taskId=params.get('task');
  q('task').value=taskId||'';
  q('case').onchange=q('task').onchange=()=>{
    const c=cases.find(c=>c.version===q('case').value);
    if(c)location.search=new URLSearchParams({id:c.work,case:c.id,task:q('task').value,version:c.version});
  };
  if(!picked)throw Error(reviewed?'广告尚未核对或已有改动，请返回模板库重新选择。':'模板已变化，请返回模板库重新选择。');
  q('back').href='/creative-analysis?id='+picked.work+'&case='+picked.id;
  if(picked.sample){
    const t=picked.sample;
    q('back').href=t.url;
    q('back').target='_blank';q('back').rel='noopener noreferrer';
    q('back').textContent='TikTok 原片 ↗';
    q('intro').hidden=false;
    q('intro').textContent=t.mechanism+' 本页可独立保存短版制作单，商品分镜继续保留。';
    q('materials').parentElement.classList.add('sample-materials');
    document.title=t.name+' · AI 创意带货';
    archive=sampleTemplate({id:t.id,caseId:'sample',version:t.version},products.get(taskId)?.name);
    part={...picked,frames:t.beats.map((b,i)=>({time:b.time,cut:sampleFrame(t,i)}))};
  }else if(picked.film){
    q('back').href='/?task='+picked.work+'&stage=versions&version='+encodeURIComponent(picked.version)+'#briefs';
    q('back').textContent='制作记录 ↗';
    archive=picked.film;
    part={...picked,frames:archive.shots.map((s,i)=>({time:s.time,cut:'/api/video-production/'+picked.work+'/versions/'+picked.version+'/cut'+i+'.jpg'}))};
  }else{
    const doc=await archiveRequest({action:'get',id:picked.work});
    part=doc.cases.find(c=>c.id===picked.id&&c.version===picked.version);
    if(!part?.review)throw Error('档案已变更，请刷新。');
    archive={...part.review,ranges:part.ranges,id:picked.work,caseId:picked.id,version:part.version};
    if(taskId)q('back').href+='&task='+encodeURIComponent(taskId);
  }
  if(picked.film){
    const video=q('example');
    video.poster=part.frames[0].cut;
    video.src='/api/video-production/'+picked.work+'/versions/'+picked.version+'/final.mp4';
    video.hidden=false;
  }else{
    q('cover').src=jpg(part.frames[archive.shots[0].first]);
    q('cover').hidden=false;
  }
  if(taskId){
    q('manage').href='/?'+new URLSearchParams({task:taskId,library:'1',case:picked.id,id:picked.work,version:picked.version})+'#briefs';
    q('manage').hidden=false;
  }
  if(archive.productOnly){
    q('actor').closest('.rp-pick').hidden=true;
    q('delivery').querySelector('option[value=sync]').remove();
    q('material-note').textContent='原片只在本机对照。生成只用本品图，可加画外音。';
    q('directState').textContent='按原片调整接触、轨迹和光影，保留已有口播节奏。';
  }
  q('catalogue').href='/creative-library'+(taskId?'?task='+encodeURIComponent(taskId):'');
  if(taskId)q('settings').href='/?task='+encodeURIComponent(taskId)+'&creative=1#briefs';
  if(!q('task').value){
    previewFilm('选择商品后即可改编。');
    return note('status','选择一个商品任务，开始改编。');
  }
  if(!archive.productOnly&&!people.length){
    previewFilm('添加人物后即可继续。');
    q('status').innerHTML='这条广告需要出镜人物。<a href="/#presenters">前往人物库 →</a>';
    return;
  }
  base='/api/video-production/'+encodeURIComponent(taskId);
  state=await get(base);
  assets=planningAssets(state.assets,state.libtvMedia);
  const images=assets.filter(replicaImage);
  mountPackCrop(q('cropTool'),{sources:state.assets,url:id=>base+'/assets/'+encodeURIComponent(id),post:body=>get(base+'/libtv',body),
    saved:([pack])=>{
      if(!images.length){location.reload();return;}
      if(!assets.some(a=>a.id===pack.id)){
        const [item]=planningAssets(state.assets,[pack]).filter(a=>a.id===pack.id&&replicaImage(a));
        if(!item)return note('status','裁图未通过复核，请刷新后重试。',true);
        (state.libtvMedia??=[]).unshift(pack);
        assets.push(item);
        q('asset').add(new Option(item.name,item.id));
      }
      q('asset').value=pack.id;
      portraits();
      invalidate();
      note('status','已选中单品裁图，原图已保留。');
    }});
  if(!images.length){
    const crop=q('cropTool');
    q('status').textContent=crop.hidden?'请先在商品素材中添加一张干净的单品图。':'缺少可用的单品图。请从下方原图裁取，或在商品素材中补图。';
    if(!crop.hidden)crop.querySelector('details').open=true;
    previewFilm('补充单品图后即可编辑和保存。');
    return;
  }
  q('crop-slot').append(q('cropTool'));
  const saved=state.replica?.concepts[0].plan;
  const ref=saved?.replica?.archive;
  const plan=ref?.version===part.version&&ref.id===picked.work&&ref.caseId===picked.id?saved:null;
  for(const p of people)q('actor').add(new Option(p.name,p.id));
  for(const a of images)q('asset').add(new Option(a.name,a.id));
  const matchingActor=!archive.productOnly&&people.find(p=>p.id===plan?.casting.person?.id&&p.version===plan.casting.person.version);
  if(matchingActor)q('actor').value=matchingActor.id;
  const matchingAsset=images.find(a=>a.id===plan?.item.anchor);
  if(matchingAsset)q('asset').value=matchingAsset.id;
  const short=state.storyboard?.input?.productLabel||ideas(products.get(taskId),workspace.tasks.find(t=>t.id===taskId)?.profile||{}).label.slice(0,32);
  q('label').value=plan?.productLabel||short.replace(/针织帽和手套$/,'针织帽');
  portraits();
  q('actor').onchange=q('asset').onchange=portraits;
  showFrames(plan);
  let review;
  if(!plan?.replica.post&&part.film&&archive.post&&archive.post.mode!=='none'){
    review=await get('/api/video-production/'+picked.work+'/versions/'+picked.version+'/review.json').catch(()=>null);
  }
  let previous=q('label').value;
  paintSound(plan?.replica.post||templateSound(archive,template,previous,review));
  q('label').onchange=()=>{
    const next=q('label').value.trim();
    if(!next||previous===next)return;
    const updated=replicaDefaults(archive,next);
    for(const el of document.querySelectorAll('[data-direction],#scene,#appearance,#lines input')){
      const i=el.dataset.direction;
      const value=t=>i!==undefined?t.beats[i].direction:t[el.id];
      el.value=el.value===value(template)?value(updated):swapLabel(el.value,previous,next);
    }
    previous=next;
    template=updated;
  };
  q('direct').onclick=direct;
  q('delivery').onchange=showLines;
  q('setup').hidden=false;
  q('setup').oninput=q('setup').onchange=e=>{if(!e.target.closest('#cropTool'))invalidate();};
  q('setup').addEventListener('invalid',e=>{const panel=e.target.closest('details');if(panel)panel.open=true;},true);
  q('setup').onsubmit=save;
  const valid=plan&&(archive.productOnly||matchingActor)&&matchingAsset;
  note('status',saved&&!valid?'档案、商品图或人物已有变化。保存将替换此任务的上一个复刻稿，原商品分镜不受影响。':'');
  if(valid&&plan.replica.post)ready(state.replica);
  else if(valid)note('note','已载入旧稿。保存后启用自动剪辑和声音，已有成片保留。');
  else note('note','仅在本机编排，不调用模型。');
}
const options=(values,selected)=>Object.entries(values).map(([v,label])=>'<option value="'+v+'" '+(selected===v?'selected':'')+'>'+label+'</option>').join('');
function paintSound(post){
  q('delivery').value=post.mode;
  q('music').innerHTML=options(scores,post.music);
  q('lines').innerHTML=post.shots.map((s,i)=>{
    const b=template.beats[i];
    return '<label>'+b.start+'–'+b.end+'s<input maxlength="180" placeholder="本镜无台词" '+(b.start<template.replay?'disabled':'')+' value="'+h(s.line)+'"></label>';
  }).join('');
  q('soundRows').innerHTML=post.shots.map((s,i)=>{
    const b=template.beats[i],limit=(b.end-b.start-.01).toFixed(2);
    return '<div class="rp-sound"><span>'+b.start+'s · '+h(b.label)+'</span>'+
      '<label>动作音效<select>'+options(effects,s.effect)+'</select></label><label>镜内秒数<input type="number" step=".01" min="0" max="'+limit+'" value="'+s.at+'"></label>'+
      '<label>入镜转场<select>'+options(joins,s.join)+'</select></label></div>';
  }).join('');
  showLines();
}
function showLines(){
  const silent=q('delivery').value==='none';
  q('lines').hidden=silent;
  q('lineNote').textContent=silent?'无口播，沿用动作和音效。':
    [...q('lines').querySelectorAll('input')].some(el=>el.value)?(q('delivery').value==='sync'?'对镜说话':'画外音')+' · 请核对商品名、规格和说法。':'请填写口播，或在配音设置里选择无口播。';
}
function soundPlan(){
  const lines=q('lines').querySelectorAll('input');
  return {mode:q('delivery').value,music:q('music').value,shots:[...q('soundRows').children].map((el,i)=>{
    const [effect,at,join]=el.querySelectorAll('input,select');
    return {line:lines[i].value,effect:effect.value,at:+at.value,join:join.value};
  })};
}
async function direct(){
  if(!confirm('向 DeepSeek 发送商品名称、外观与场景、镜头文字和当前口播，微调本品动作与台词？不发送图片、视频或音频。可能产生 API 费用。'))return;
  q('setup').inert=true;note('directState','正在按商品适配…');
  try{
    const {post,directions}=await get(base+'/replica',{...formData(),action:'direct',confirm:true});
    document.querySelectorAll('[data-direction]').forEach(el=>el.value=directions[+el.dataset.direction]);
    paintSound(post);invalidate();q('edit-shots').open=true;
    note('directState','DeepSeek 已按 Seedance 与 TVC 技能微调，请核对动作和台词。');
  }catch(e){note('directState',e.message,true);}
  finally{q('setup').inert=false;}
}
async function save(event){
  event.preventDefault();
  if(!dirty&&prepared){stage('make');return;}
  const data=formData();
  await persist(data);
}
function formData(){
  const casting=archive.productOnly?{mode:'product'}:{id:person().id,version:person().version,mode:'half'};
  const directions=template.beats.map((b,i)=>document.querySelector('[data-direction="'+i+'"]')?.value.replace(/\s+/g,' ')||b.direction);
  return {post:soundPlan(),previous:state.replica?.previewToken,archive:{id:archive.id,caseId:archive.caseId,version:archive.version},
    casting,label:q('label').value,assetId:q('asset').value,directions,
    appearance:q('appearance').value.replace(/\s+/g,' '),scene:q('scene').value.replace(/\s+/g,' ')};
}
async function persist(data){
  q('setup').inert=true;
  try{
    state.replica=await get(base+'/replica',data);
    dirty=false;
    note('status','');
    ready(state.replica);
    stage('make');
  }catch(e){note('note',e.message,true);}
  finally{q('setup').inert=false;}
}
function ready(draft){
  const plan=draft.concepts[0].plan,board=replicaBoard(plan,assets),token=draft.previewToken;
  const {groups,billable}=board.shoot;
  note('note','已保存换品设置');
  q('save').textContent='继续制作 →';
  q('productionName').textContent=plan.title;
  prepared=true;
  q('bill').textContent='成片 '+board.total+' 秒，计划生成 '+groups.length+' 段共 '+billable+' 秒。'+
    (board.replica.replay?'片头复用第 2 段前 '+board.replica.replay+' 秒。':'')+'预检和创建草稿均需手动操作。';
  const info=plan.replica.production;
  const log=info?[
    info.breakdown?'视觉精拆 · '+info.breakdown.skill+' · '+info.breakdown.frames+' 帧':'沿用已有镜头，未记录新版视觉精拆',
    info.adaptation?'文字微调 · '+info.adaptation.model+' · '+info.adaptation.skills.join('、'):'没有与当前稿匹配的模型微调记录',
    '本地编排 · '+info.compiler+' · '+info.director,...info.rules,...info.checks
  ]:[];
  q('planSummary').textContent='分段提示词与制作单'+(info?' · 导演检查'+(info.checks.length?'有 '+info.checks.length+' 条提醒':'已完成'):' · 历史版本');
  q('groups').innerHTML=(info?'<pre>'+h(log.join('\n'))+'</pre>':'')+groups.map((g,i)=>'<details><summary>第 '+(i+1)+' 段　'+g.from+'–'+g.end+'s　'+h(g.label)+'　·　生成 '+g.seconds+'s，成片 '+g.length+'s</summary><pre>'+h(g.prompt)+'</pre></details>').join('');
  q('export').onclick=()=>download(plan.title+'-制作单',{plan,groups,billable});
  const opts={taskId,token,concept:0,assets,media:state.libtvMedia??=[],sourceAssets:state.assets,projects:state.libtvDrafts??[],
    frames:Promise.resolve(null),readEdit:()=>({order:plan.order})};
  // Mount on fresh nodes so saving twice never stacks submit handlers.
  const replace=attr=>{
    const old=document.querySelector('['+attr+']'),node=old.cloneNode(false);
    old.replaceWith(node);return node;
  };
  const cut=replace('data-cut'),libtv=replace('data-libtv');
  const voiceRoot=replace('data-replica-voice');
  if(board.replica.post?.mode==='voice'){
    voiceRoot.hidden=false;
    opts.voice=mountVoice(voiceRoot,opts,state,()=>cut.onvoicechange?.());
    opts.voice.update(board,false);
    voiceRoot.open=true;
  }else voiceRoot.hidden=true;
  const sync=mountCut(cut,opts);
  sync(board,false);
  mountLibTV(libtv,{...opts,onMedia:()=>sync(board,false)})(board,false);
  libtv.querySelector('[data-editor]').hidden=true;
  cut.addEventListener('hybrid-started',async event=>{
    const id=event.detail.id;
    try{
      while(token===state.replica.previewToken){
        note('render','本机合成中…');
        await new Promise(resolve=>setTimeout(resolve,2000));
        state.versions=(await get(base)).versions;
        const v=state.versions.find(v=>v.id===id);
        if(v?.status==='running')continue;
        if(v?.status!=='ready')throw Error(v?.error||'合成中断，请重新检查片段。');
        note('render','已合成，可在下方逐镜核对。');
        compare(board,token);
        if(!q('ready').hidden)stage('check');
        return;
      }
    }catch(e){note('render',e.message,true);}
  });
  compare(board,token);
  if(params.has('resume'))stage('make');
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
init().catch(e=>note('status',e.message,true));

let localUrl;
function compare(board,token){
  const video=q('output'),versions=q('versions'),file=q('file');
  const dimensions=['动作与机位','商品外观与接触','剧情与时序'];
  let current=0,records,key;
  const checks=['待核对','符合','有偏差','不适用'];
  q('steps').innerHTML=board.rows.map((r,i)=>'<button data-step="'+i+'">'+r.start+'s · '+h(r.label)+'</button>').join('');
  q('scores').innerHTML=dimensions.map(d=>'<label>'+d+'<select>'+checks.map(t=>'<option>'+t+'</option>').join('')+'</select></label>').join('');
  const picks=[...q('scores').querySelectorAll('select')];
  function count(){
    const complete=records.filter(r=>dimensions.every(d=>r[d]&&r[d]!==checks[0])).length;
    q('count').textContent='已核对 '+complete+'/'+records.length+' · '+records.filter(r=>dimensions.some(d=>r[d]===checks[2])).length+' 处偏差';
  }
  const scrub=q('scrub');
  scrub.min=board.rows[0].first;
  scrub.max=board.rows.at(-1).last;
  function seek(n){
    const i=board.rows.findLastIndex(r=>r.first<=n);
    jump(i,n);
  }
  scrub.oninput=()=>seek(+scrub.value);
  q('prev').onclick=()=>seek(+scrub.value-1);
  q('next').onclick=()=>seek(+scrub.value+1);
  function jump(i,n){
    current=i;
    const r=board.rows[i];
    scrub.value=n??Math.round((r.first+r.last)/2);
    q('prev').disabled=scrub.value===scrub.min;
    q('next').disabled=scrub.value===scrub.max;
    const f=part.frames[+scrub.value];
    const target=part.sample?(r.start+r.end)/2:compareTime(r,f.time);
    video.pause();video.currentTime=Math.min(target,Math.max(0,video.duration-.04));
    q('original').src=jpg(f);
    note('original-time','原片 '+f.time+' 秒');
    note('target-time','目标 '+target.toFixed(2)+' 秒'+(target>=video.duration?' · 超出片长':''),target>=video.duration);
    q('beat').textContent=r.label;
    q('target').textContent=r.direction;
    q('steps').querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
    picks.forEach((el,j)=>el.value=records[i][dimensions[j]]||checks[0]);
    q('remark').value=records[i].remark||'';
    count();
  }
  q('steps').onclick=e=>{if(e.target.dataset.step!=null)jump(+e.target.dataset.step);};
  const saveRecord=()=>{
    picks.forEach((el,j)=>records[current][dimensions[j]]=el.value);
    records[current].remark=q('remark').value;
    records[current].frame=part.frames[+scrub.value].time;
    records[current].actualTime=Number(video.currentTime.toFixed(2));
    count();
    try{localStorage.setItem(key,JSON.stringify(records));}catch{note('check','无法保存至浏览器，请导出记录。',true);}
  };
  picks.forEach(el=>el.onchange=saveRecord);
  q('remark').oninput=saveRecord;
  q('report').onclick=()=>download(board.title+'-对照记录',{token,source:key,expected:board.total,actual:video.duration,records});
  function approval(v){
    q('approval').hidden=!v;
    if(!v)return;
    note('acceptNote',v.reusable?'已存入成片模板库':'验收会保留当前版本的分段、镜头和混音记录。');
    q('accept').hidden=!!v.reusable;q('reused').hidden=!v.reusable;
    q('reused').href='/replica?'+new URLSearchParams({case:'film',id:taskId,version:v.id});
    q('accept').onclick=async()=>{
      q('accept').disabled=true;note('acceptNote','正在提取定稿画面和原段…');
      try{
        await get(base+'/libtv',{action:'accept-film',version:v.id,previewToken:token,approved:true});
        v.reusable=true;
        if(versions.value===v.id&&!file.files.length)approval(v);
      }catch(e){note('acceptNote',e.message,true);}
      finally{q('accept').disabled=false;}
    };
  }
  function load(){
    approval(null);
    q('inspection').hidden=true;
    note('check','');
    if(localUrl)URL.revokeObjectURL(localUrl);
    const blob=file.files[0];
    localUrl=blob?URL.createObjectURL(blob):'';
    video.onerror=video.onloadedmetadata=null;
    video.removeAttribute('src');
    video.load();
    if(!blob&&!versions.value)return;
    key='replica:'+token+':'+(blob?[blob.name,blob.size,blob.lastModified].join('/') :versions.value);
    video.onerror=()=>note('check','无法读取视频，请检查格式或更换文件。',true);
    video.onloadedmetadata=()=>{
      if(!Number.isFinite(video.duration)||!video.videoWidth)return note('check','无法识别时长或画幅，请更换文件。',true);
      const diff=Math.abs(video.duration-board.total)>.1||Math.abs(video.videoWidth/video.videoHeight-9/16)>.015;
      note('check',video.duration.toFixed(2)+' 秒 · '+video.videoWidth+' × '+video.videoHeight+(diff?' · 时长或画幅偏离制作单':' · 时长与画幅符合制作单')+'。画面内容需人工核对，记录保存在当前浏览器。',diff);
      records=board.rows.map(r=>({start:r.start,end:r.end,source:r.sourceTime,label:r.label,direction:r.direction}));
      try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(saved?.length===records.length)records=saved;
      }catch{}
      q('inspection').hidden=false;
      if(!blob&&!diff)approval(state.versions.find(v=>v.id===versions.value&&v.replicaToken===token));
      jump(0);
    };
    video.src=localUrl||base+'/versions/'+versions.value+'/final.mp4';
  }
  versions.replaceChildren(new Option('请选择成片',''));
  for(const v of state.versions.filter(v=>v.replicaToken===token&&v.status==='ready'))versions.add(new Option(v.title+' · '+new Date(v.createdAt).toLocaleString(),v.id));
  if(versions.options.length>1)versions.selectedIndex=1;
  file.value='';
  file.onchange=()=>{versions.value='';load();};
  versions.onchange=()=>{file.value='';load();};
  load();
}
