import {mountVoice} from './voice-studio.js';
import {autoFinish,effects,scores,joins} from './creative-finish.js';
import {planningAssets} from './material-choice.js';
import {photoUrl} from './casting.js';
import {compareTime,replicaBoard,replicaDefaults,replicaImage} from './replica-plan.js';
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
let archive,part,state,assets,people,base,taskId,template,dirty=false;
const person=()=>people.find(p=>p.id===q('actor').value);
function portraits(){
  q('portrait').src=photoUrl(person().photos[0]);
  q('pack-link').href=q('pack').src=base+'/assets/'+encodeURIComponent(q('asset').value);
}
function invalidate(){
  dirty=true;
  q('save').textContent='保存修改并更新制作单';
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
  q('timing').textContent=total+' 秒 · '+beats.length+' 个节拍';
  q('explanation').textContent=part.film?'左侧是定稿画面。请按新商品调整右侧的握法、比例和展示角度。合成时自动精剪、转场和混音。复杂视觉特效需单独制作。':'保留原片 '+archive.ranges.map(r=>r.join('–')).join('、')+' 秒。'+
    (window?'横向拖影并入靠近镜头，开头复用破窗片段。左侧为原片，右侧为目标画面的文字设计。':'请根据左侧原片手动替换原商品、人物和接触动作，再保存右侧设计。');
  q('track').innerHTML=(part.film?beats.map(b=>[b.end-b.start,h(b.label)]):replay?[[replay,'回放'],[split-replay,'接近目标'],[total-split,'取走与反转']]:[[total,'按核对稿顺序']])
    .map(([n,text])=>'<span style="flex:'+n+'">'+text+' · '+n.toFixed(1)+'s</span>').join('');
  q('frames').innerHTML=rows.map((r,i)=>{
    const s=archive.shots[r.index],frame=part.frames[Math.round((s.first+s.last)/2)];
    const samples=[...new Set([s.first,Math.round((s.first+s.last)/2),s.last])].map(n=>part.frames[n]);
    const evidence=part.film?'':'<details><summary>起势、过程与落点</summary><div class="rp-samples">'+samples.map(f=>
      '<figure><img loading="lazy" alt="原片 '+f.time+' 秒" src="'+jpg(f)+'"><figcaption>'+f.time+'s</figcaption></figure>').join('')+
      '</div><small>'+h(s.interaction)+'</small></details>';
    return '<article><a href="'+q('back').getAttribute('href')+'" target="_blank" rel="noopener"><img alt="原片 '+frame.time+' 秒" src="'+jpg(frame)+'"></a>'+
      '<div><b>'+r.start+'–'+r.end+'s　'+h(r.label)+'</b><p>'+h(s.action)+'</p><small>原片 '+s.start+'–'+s.end+'s · '+h(s.camera)+'</small>'+evidence+'</div>'+
      (r.start<replay?'<div><b>剪辑回放 · 无需生成</b><p>'+h(r.direction)+'</p></div>':
        '<label>目标关键帧与动作<textarea data-direction="'+i+'" rows="3" required maxlength="300">'+h(r.direction)+'</textarea></label>')+'</article>';
  }).join('');
}
function previewFilm(message){
  if(!part?.film)return;
  showFrames();
  q('setup').hidden=false;
  q('setup').querySelector('section').hidden=true;
  q('director').hidden=true;
  q('frames').closest('section').querySelector('h2').textContent='成片分镜预览';
  q('setup').querySelectorAll('textarea').forEach(el=>el.readOnly=true);
  q('save').hidden=true;
  note('note',message);
}
async function init(){
  const [{state:workspace},docs,cast,films]=await Promise.all([get('/api/workspace'),archiveRequest({action:'list'}),get('/api/presenters'),get('/api/creative-films')]);
  const cases=docs.flatMap(d=>d.cases.filter(c=>c.approved).map(c=>({...c,work:d.id})));
  for(const film of films.filter(f=>!f.seven))cases.push({title:'成片 · '+film.title,id:'film',work:film.id,version:film.version,film});
  people=cast.filter(p=>!p.archived&&p.photos?.length);
  for(const c of cases)q('case').add(new Option(c.title,c.version));
  const picked=cases.find(c=>c.id===params.get('case')&&c.work===params.get('id')&&(!c.film||c.version===params.get('version')))||(!params.has('case')&&cases[0]);
  if(picked)q('case').value=picked.version;
  q('task').add(new Option('请选择商品任务',''));
  for(const t of workspace.tasks){
    const p=workspace.products.find(p=>p.id===t.productId&&['抖音','视频号'].includes(p.platform));
    if(p)q('task').add(new Option(t.profile?.label||p.name,t.id));
  }
  taskId=params.get('task');
  q('task').value=taskId||'';
  q('case').onchange=q('task').onchange=()=>{
    const c=cases.find(c=>c.version===q('case').value);
    if(c)location.search=new URLSearchParams({id:c.work,case:c.id,task:q('task').value,...(c.film?{version:c.version}:{})});
  };
  if(!picked)throw Error('请先在视觉拆解页保存核对稿，再选择有效档案。');
  q('back').href='/creative-analysis?id='+picked.work+'&case='+picked.id;
  if(picked.film){
    q('back').href='/?task='+picked.work+'&stage=versions#briefs';
    q('back').textContent='← 查看成片';
    document.querySelector('h1').textContent=picked.film.title;
    archive=picked.film;
    part={...picked,frames:archive.shots.map((s,i)=>({time:s.time,cut:'/api/video-production/'+picked.work+'/versions/'+picked.version+'/cut'+i+'.jpg'}))};
  }
  if(!q('task').value){
    previewFilm('选择商品后即可改编。');
    return note('status','选择一个商品任务，开始替换人物与商品。');
  }
  if(!people.length)throw Error('请先在人物库添加可用人物。');
  base='/api/video-production/'+encodeURIComponent(taskId);
  const [doc,production]=await Promise.all([picked.film?null:archiveRequest({action:'get',id:picked.work}),get(base)]);
  state=production;
  if(!picked.film){
    part=doc.cases.find(c=>c.id===picked.id&&c.version===picked.version);
    if(!part?.review)throw Error('档案已变更，请刷新。');
    archive={...part.review,ranges:part.ranges,id:picked.work,caseId:picked.id,version:part.version};
  }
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
    q('status').innerHTML='还没有可用的单品图。<a href="/?task='+encodeURIComponent(taskId)+'&library=1#briefs">前往素材库补图 →</a>';
    previewFilm('补充单品图后即可编辑和保存。');
    return;
  }
  const saved=state.replica?.concepts[0].plan;
  const plan=saved?.replica.archive.version===part.version?saved:null;
  for(const p of people)q('actor').add(new Option(p.name,p.id));
  for(const a of images)q('asset').add(new Option(a.name,a.id));
  const matchingActor=people.find(p=>p.id===plan?.casting.person.id&&p.version===plan.casting.person.version);
  if(matchingActor)q('actor').value=matchingActor.id;
  const matchingAsset=images.find(a=>a.id===plan?.item.anchor);
  if(matchingAsset)q('asset').value=matchingAsset.id;
  q('label').value=plan?.productLabel||state.storyboard?.input?.productLabel||q('task').selectedOptions[0].textContent.slice(0,32);
  portraits();
  q('actor').onchange=q('asset').onchange=portraits;
  showFrames(plan);
  paintSound(plan?.replica.post||archive.post||autoFinish(archive,template.beats,q('label').value));
  q('direct').onclick=direct;
  q('delivery').onchange=()=>{if(q('delivery').value!=='none')q('soundRows').parentElement.open=true;};
  q('setup').hidden=false;
  q('setup').oninput=invalidate;
  q('setup').onchange=invalidate;
  q('setup').onsubmit=save;
  const valid=plan&&matchingActor&&matchingAsset;
  note('status',saved&&!valid?'档案、商品图或人物已有变化。保存将替换此任务的上一个复刻稿，原商品分镜不受影响。':'');
  if(valid&&plan.replica.post)ready(state.replica);
  else if(valid)note('note','已载入旧稿。保存后启用自动剪辑和声音，已有成片保留。');
  else note('note','仅在本机编排，不调用模型。');
}
const options=(values,selected)=>Object.entries(values).map(([v,label])=>'<option value="'+v+'" '+(selected===v?'selected':'')+'>'+label+'</option>').join('');
function paintSound(post){
  q('delivery').value=post.mode;
  q('music').innerHTML=options(scores,post.music);
  q('soundSummary').textContent='逐镜核对台词、音效与转场';
  q('soundRows').innerHTML=post.shots.map((s,i)=>{
    const b=template.beats[i],limit=(b.end-b.start-.01).toFixed(2);
    return '<div class="rp-sound"><label>'+b.start+'s · '+h(b.label)+'<input maxlength="180" placeholder="本镜无台词" '+(b.start<template.replay?'disabled':'')+' value="'+h(s.line)+'"></label>'+
      '<label>动作音效<select>'+options(effects,s.effect)+'</select></label><label>镜内秒数<input type="number" step=".01" min="0" max="'+limit+'" value="'+s.at+'"></label>'+
      '<label>入镜转场<select>'+options(joins,s.join)+'</select></label></div>';
  }).join('');
  q('soundRows').parentElement.open=post.mode!=='none';
}
function soundPlan(){
  return {mode:q('delivery').value,music:q('music').value,shots:[...q('soundRows').children].map(el=>{
    const [line,effect,at,join]=el.querySelectorAll('input,select');
    return {line:line.value,effect:effect.value,at:+at.value,join:join.value};
  })};
}
async function direct(){
  if(!confirm('向 DeepSeek 发送商品名称、外观和场景描述、镜头文字和参考口播，改编当前草稿？不发送图片、视频或音频。可能产生 API 费用。'))return;
  q('setup').inert=true;note('directState','正在按商品适配…');
  try{
    const {post,directions}=await get(base+'/replica',{...formData(),action:'direct',confirm:true});
    document.querySelectorAll('[data-direction]').forEach(el=>el.value=directions[+el.dataset.direction]);
    paintSound(post);invalidate();
    note('directState','DeepSeek 已改编，请检查接触动作和台词，保存后生效。');
  }catch(e){note('directState',e.message,true);}
  finally{q('setup').inert=false;}
}
async function save(event){
  event.preventDefault();
  if(!dirty&&!q('ready').hidden){q('ready').scrollIntoView({behavior:'smooth'});return;}
  const data=formData();
  await persist(data);
}
function formData(){
  const {id,version}=person();
  const directions=template.beats.map((b,i)=>document.querySelector('[data-direction="'+i+'"]')?.value.replace(/\s+/g,' ')||b.direction);
  return {post:soundPlan(),previous:state.replica?.previewToken,archive:{id:archive.id,caseId:archive.caseId,version:archive.version},
    casting:{id,version,mode:'half'},label:q('label').value,assetId:q('asset').value,directions,
    appearance:q('appearance').value.replace(/\s+/g,' '),scene:q('scene').value.replace(/\s+/g,' ')};
}
async function persist(data){
  q('setup').inert=true;
  try{
    state.replica=await get(base+'/replica',data);
    dirty=false;
    note('status','');
    ready(state.replica);
    q('ready').scrollIntoView({behavior:'smooth'});
  }catch(e){note('note',e.message,true);}
  finally{q('setup').inert=false;}
}
function ready(draft){
  const plan=draft.concepts[0].plan,board=replicaBoard(plan,assets),token=draft.previewToken;
  const {groups,billable}=board.shoot;
  note('note','复刻稿已保存 · 原商品分镜已保留');
  q('save').textContent='查看制作单 ↓';
  q('ready').hidden=false;
  q('bill').textContent='成片 '+board.total+' 秒，计划生成 '+groups.length+' 段共 '+billable+' 秒。'+
    (board.replica.replay?'片头复用第 2 段前 '+board.replica.replay+' 秒。':'')+'预检和创建草稿均需手动操作。';
  q('groups').innerHTML=groups.map((g,i)=>'<details><summary>第 '+(i+1)+' 段　'+g.from+'–'+g.end+'s　'+h(g.label)+'　·　生成 '+g.seconds+'s，成片 '+g.length+'s</summary><pre>'+h(g.prompt)+'</pre></details>').join('');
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
        return;
      }
    }catch(e){note('render',e.message,true);}
  });
  compare(board,token);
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
    const target=compareTime(r,f.time);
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
