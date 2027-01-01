const q=s=>document.querySelector(s);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const seconds=n=>n+' 秒';
const times=r=>r.map(([a,b])=>a+'–'+b).join('、')+' 秒';
const panel=q('#workspace'),library=q('#library'),status=q('#status');
let doc,part,busy=false,dirty=false;
const metaFields={title:'档案名称',hook:'开场悬念',story:'商品作用与结局',edit:'播放顺序与回放'};
const shotFields={dialogue:'广告原话 · 排除教程解说和歌词',delivery:'说话方式 · 对镜或旁白',action:'动作顺序',interaction:'视线、接触与遮挡',subject:'主体与位置',camera:'机位与运镜',setting:'空间层次',color:'光线与色调',purpose:'叙事作用',confidence:'把握程度'};
const post=async body=>{
  const res=await fetch('/api/references/creative',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'读取失败');
  return result;
};
const msg=(s,error=false)=>{status.className=error?'error':'';status.textContent=s};
async function reload(){
  const [entries,wx]=await Promise.all([post({action:'list'}),post({action:'channels'}).catch(()=>null)]);
  library.innerHTML='<option value="">本机档案 · '+entries.length+'</option>'+entries.map(r=>
    '<option value="'+r.id+'">'+h(r.cases.find(c=>c.title)?.title||r.title?.slice(0,24)||r.id)+' · '+seconds(r.duration)+'</option>').join('');
  const group=document.createElement('optgroup');
  group.label=wx?'CreatorHub · 视频号（'+wx.length+'）':'视频号索引暂不可用';
  for(const item of wx||[])group.append(new Option(item.title,item.url));
  if(!wx?.length){
    const notice=new Option(wx?'暂无已下载的视频号作品':'请检查本机 CreatorHub','');
    notice.disabled=true;
    group.append(notice);
  }
  library.append(group);
  library.value=doc?.id||'';
}
function strip(frames,offset=0){
  return '<div class="strip">'+frames.map((f,i)=>'<button data-frame="'+(offset+i)+'" title="点击放大"><img alt="原片 '+f.time+' 秒" src="data:image/jpeg;base64,'+f.thumb+'">'+f.time+'s</button>').join('')+'</div>';
}
function rangeRow(a,b){
  return '<div class="range"><input aria-label="开始秒数" type="number" step=".01" min="0" value="'+a+'"> 至 <input aria-label="结束秒数" type="number" step=".01" min="0" value="'+b+'"> 秒 <button data-remove>移除</button></div>';
}
function field(obj,labels,original){
  return Object.entries(labels).map(([key,label])=>{
    const value=obj[key],change=value!==original[key];
    return '<label>'+label+'<textarea class="'+(change?'changed':'')+'" data-k="'+key+'" maxlength="'+(key==='action'?320:200)+'" rows="'+(value?.length>30?3:2)+'">'+h(value)+'</textarea></label>';
  }).join('');
}
const motionFields={trajectory:'主体轨迹与落点',pace:'速度与停顿',layers:'前后景运动',light:'光向与焦点',transition:'入镜方式'};
function review(){
  const raw=part.analysis,r=part.review||raw;
  const highlights=r.shots.map((s,i)=>'<button data-jump="'+i+'"><img alt="" src="data:image/jpeg;base64,'+part.frames[s.pivot??Math.floor((s.first+s.last)/2)].thumb+'">'+(i+1)+' · '+s.start+'s</button>').join('');
  return '<section><div class="strip">'+highlights+'</div><div class="line"><h2>核对镜头 · '+r.shots.length+' 个动作节拍</h2><span class="chip">'+(part.review?'已保存核对稿':'待核对')+'</span></div>'+
    '<p class="note">每张卡标注所见关键帧的时间，单帧不代表镜头时长。可直接修改描述，浅黄色标出与模型原稿不同的字段。</p>'+
    '<div class="grid" id="summary">'+field(r,metaFields,raw)+'</div>'+
    '<div class="ad-save"><label><input id="completeAd" type="checkbox" '+(r.completeAd?'checked':'')+'> 已核对完整广告，保存到成片模板库</label>'+
    '<div id="adOptions" '+(r.completeAd?'':'hidden')+'><label>原片商品称呼（用于换品）<input id="sourceLabel" value="'+h(r.sourceLabel)+'" maxlength="48" placeholder="例如，猫耳朵"></label>'+
    '<label><input id="productOnly" type="checkbox" '+(r.productOnly?'checked':'')+'> 仅商品或局部手部，无需人物图</label></div></div>'+
    r.shots.map((s,i)=>'<article data-shot><div class="line"><h3>'+String(i+1).padStart(2,'0')+'　'+(s.start===s.end?seconds(s.start):times([[s.start,s.end]]))+'</h3><small>'+h(s.purpose)+'</small></div>'+
      strip(part.frames.slice(s.first,s.last+1),s.first)+'<div class="grid">'+field(s,shotFields,raw.shots[i])+'</div>'+
      '<details><summary>运动与光影'+(s.pivotTime!=null?' · 关键变化取样 '+seconds(s.pivotTime):'')+'</summary><div class="grid">'+field(s,motionFields,raw.shots[i])+'</div></details>'+
      '<details><summary>对照模型原稿</summary>'+Object.entries({...shotFields,...motionFields}).map(([k,label])=>'<p><b>'+label+'</b>　'+h(raw.shots[i][k])+'</p>').join('')+'</details></article>').join('')+
    '<details><summary>查看原始拆解 JSON</summary><pre>'+h(JSON.stringify(raw,null,2))+'</pre></details>'+
    '<div class="line save">'+(part.review?'<a href="/replica?id='+doc.id+'&case='+part.id+'&version='+part.version+taskParam+'">用这条广告 →</a>':'')+'<span class="note">勾选完整广告后入库，未勾选时仅保留核对稿。</span><button data-export>导出镜头卡</button><button class="solid" data-save>保存核对稿</button></div></section>';
}
function overview(){
  const a=part.analysis;
  return (a?'<section><h2>识别到 '+a.cases.length+' 个案例与变体</h2><p>'+h(a.summary)+'</p>'+
    a.cases.map((c,i)=>'<article><div class="line"><h3>'+h(c.title)+'</h3><button data-pick="'+i+'">选取 '+times(c.ranges)+'</button></div><p>'+h(c.hook)+'</p><p>'+h(c.story)+'</p><small>'+h(c.edit)+'</small></article>').join('')+
    a.skip.map(x=>'<p>建议跳过 '+times([[x.start,x.end]])+' · '+h(x.why)+'</p>').join('')+'</section>':'')+
    '<section id="select"><h2>自选精拆范围</h2><p>保留原片秒数，避开讲解插页。支持最多 8 段、合计 40 秒，可直接选段跳过全片识别。</p><div id="ranges">'+rangeRow(0,Math.min(40,doc.duration))+'</div><div class="pair"><button data-add>＋ 添加一段</button><button data-prepare class="solid">本地准备精拆帧</button></div></section>';
}
function render(index=-1){
  dirty=false;
  part=doc.cases[index]||doc.overview;
  history.replaceState(null,'','?id='+doc.id+(part.id?'&case='+part.id:'')+taskParam);
  const label=part.ranges?'片段精拆':'全片识别';
  const speech=doc.speech?.filter(s=>!part.ranges||part.ranges.some(([a,b])=>s.start<b&&s.end>a));
  panel.innerHTML='<div class="line"><h2>原片 '+seconds(doc.duration)+'</h2><a href="'+h(doc.url)+'" target="_blank" rel="noreferrer">查看原作 ↗</a></div>'+
    '<nav><button data-tab="-1" aria-pressed="'+!part.ranges+'">全片与选段</button>'+doc.cases.map((c,i)=>'<button data-tab="'+i+'" aria-pressed="'+(part===c)+'">'+(c.upgradeOf?'新版 · ':'')+h(c.review?.title||c.analysis?.title||times(c.ranges))+(c.review?' · 已核对':'')+'</button>').join('')+'</nav>'+
    '<section class="intro"><div class="line"><h3>'+label+'　'+(part.ranges?times(part.ranges):'')+'</h3><small>'+part.frames.length+' 帧'+(part.meta?'　'+h(part.meta.model)+(part.meta.skill?' · '+h(part.meta.skill):'')+'　'+part.meta.tokens+' tokens':'')+'</small></div>'+
    (speech?.length?'<details><summary>本地口播转写 · '+speech.length+' 段</summary>'+speech.map(s=>'<p>'+s.start+'–'+s.end+'s　'+h(s.text)+'</p>').join('')+'</details>':
    speech?'<p>未检出可用人声，请核对原片。</p>':'<p>本地转写不可用或旧档案尚未转写。<button data-transcribe>重新提取口播</button></p>')+
    (part.analysis&&part.ranges?'<details><summary>查看全部选段画面</summary>'+strip(part.frames)+
      (!part.meta?.skill&&!part.upgradeOf?'<button data-upgrade>另备新版精拆帧</button> <small>保留旧稿，识别另行确认。</small>':'')+'</details>':strip(part.frames))+
    (part.analysis?'<small>已读取本机缓存，查看与校正不会再次请求模型。</small>':
    (part.unparsed?'<details><summary>上次返回未通过校验，展开核对</summary><pre>'+h(part.unparsed)+'</pre></details>':'')+
    '<p>将发送上方 '+part.frames.length+' 张图片（可能含真人和字幕）、时间码和相关转写。每次识别单独计费，不发音频或完整视频。</p><button data-run class="solid">DeepSeek '+label+'</button>')+'</section>'+
    (part.ranges?part.analysis?review():'<p>先查看抽帧，需调整时回到「全片与选段」重新选择。</p>':overview());
}
function discard(){return !dirty||confirm('尚有未保存的镜头校正，确定离开吗？');}
async function run(action,data={}){
  if(busy||action!=='review'&&!discard())return;
  const caseId=part?.id;
  busy=true;
  document.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=true);
  msg(action==='recognize'?'DeepSeek 正在看图，可能需要几分钟，请勿重复提交。':action==='prepare'?'正在分析动态区域并补抽关键帧…':'正在读取本机资料…');
  try{
    doc=await post({id:doc?.id,revision:doc?.revision,caseId,action,...data});
    q('#url').value=doc.url;
    const index=action==='prepare'?doc.cases.findIndex(c=>(data.upgrade?c.upgradeOf===caseId:!c.upgradeOf)&&JSON.stringify(c.ranges)===JSON.stringify(data.ranges)):
      action==='open'||action==='get'?doc.cases.findIndex(c=>c.id===data.selected):doc.cases.findIndex(c=>c.id===caseId);
    render(index);
    msg(action==='review'?(part.review?.completeAd?'已存入成片模板库，原始记录保留。':'核对稿已保存，未列入成片模板库。'):'本机已保存 · '+doc.id);
    window.scrollTo(0,0);
    await reload();
  }catch(e){
    if(action==='recognize'&&doc){
      try{
        doc=await post({action:'get',id:doc.id});
        render(doc.cases.findIndex(c=>c.id===caseId));
      }catch{}
    }
    msg(e.message,true);
  }
  finally{busy=false;document.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=false);}
}
q('#open').onsubmit=e=>{e.preventDefault();void run('open',{url:q('#url').value});};
library.onchange=()=>{const id=library.value;library.value=doc?.id||'';if(id.startsWith('https://'))void run('open',{url:id});else if(id)void run('get',{id});};
const values=root=>Object.fromEntries([...root.querySelectorAll('[data-k]')].map(el=>[el.dataset.k,el.value]));
panel.oninput=e=>{
  if(e.target.id==='completeAd')q('#adOptions').hidden=!e.target.checked;
  if(e.target.closest('.ad-save'))dirty=true;
  if(!e.target.matches('textarea'))return;
  dirty=true;
  const index=[...panel.querySelectorAll('[data-shot]')].indexOf(e.target.closest('[data-shot]'));
  const source=index<0?part.analysis:part.analysis.shots[index];
  e.target.classList.toggle('changed',e.target.value!==source[e.target.dataset.k]);
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true;}});
const zoom=q('dialog');
q('#close').onclick=()=>zoom.close();
panel.onclick=e=>{
  const btn=e.target.closest('button');if(!btn||busy)return;
  const d=btn.dataset;
  if('tab'in d&&discard()){render(+d.tab);msg('');}
  if('jump'in d)panel.querySelectorAll('[data-shot]')[+d.jump].scrollIntoView({block:'start'});
  if('export'in d){
    const current={...values(q('#summary')),shots:part.analysis.shots.map((s,i)=>({...s,...values(panel.querySelectorAll('[data-shot]')[i])}))};
    const data={url:doc.url,ranges:part.ranges,model:part.meta.model,skill:part.meta.skill,status:dirty?'未保存':part.review?'核对稿':'模型原稿',...current};
    const link=document.createElement('a');
    link.download='镜头卡-'+doc.id+'.json';
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  if('frame'in d){
    const f=part.frames[+d.frame];
    q('figure').innerHTML='<img alt="关键帧" src="data:image/jpeg;base64,'+f.thumb+'">原片 '+seconds(f.time);
    zoom.showModal();
  }
  if('pick'in d){
    q('#ranges').innerHTML=part.analysis.cases[+d.pick].ranges.map(r=>rangeRow(...r)).join('');
    q('#select').scrollIntoView({block:'center'});
  }
  if('add'in d)q('#ranges').insertAdjacentHTML('beforeend',rangeRow('',''));
  if('remove'in d)btn.parentElement.remove();
  if('upgrade'in d)void run('prepare',{ranges:part.ranges,upgrade:true});
  if('prepare'in d)void run('prepare',{ranges:[...panel.querySelectorAll('.range')].map(row=>[...row.querySelectorAll('input')].map(el=>el.valueAsNumber))});
  if('transcribe'in d)void run('transcribe');
  if('run'in d&&confirm('向 DeepSeek 发送这 '+part.frames.length+' 张原片抽帧、相关口播转写和时间码？含人物画面，可能扣费。'))void run('recognize',{confirm:true});
  if('save'in d)void run('review',{edit:{...part.review,...values(q('#summary')),completeAd:q('#completeAd').checked,sourceLabel:q('#sourceLabel').value,productOnly:q('#productOnly').checked,shots:[...panel.querySelectorAll('[data-shot]')].map(values)}});
};
const args=new URLSearchParams(location.search);
const taskParam=args.get('task')?'&task='+encodeURIComponent(args.get('task')):'';
const search=taskParam?'?'+taskParam.slice(1):'';
q('#catalogue').href='/creative-library'+search;
q('#home').href='/'+search+'#briefs';
if(args.has('id'))void run('get',{id:args.get('id'),selected:args.get('case')});
else if(args.has('url'))void run('open',{url:args.get('url')});
else reload().catch(e=>msg(e.message,true));
