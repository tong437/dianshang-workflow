const el=id=>document.getElementById(id);
const names={natural:'自然分享',bright:'惊喜推荐',gentle:'轻柔讲解'};
const states={ready:'可试听',interrupted:'处理已中断',failed:'需检查',waiting:'等待回收',running:'生成中'};
const example='你们猜，这顶帽子翻过来是什么颜色？看，底色变深了，小羚羊反倒变成浅蓝色了！';
const script=el('script'),rate=el('rate'),ref=el('ref'),audio=el('audio'),canvas=el('wave');
const storageKey='seed-voice-draft-v1';
let records=[],current,mood='natural',pending=false,timer,defaultRef=null;
const message=value=>{el('message').hidden=!value;el('message').textContent=value;};
const route=id=>'/api/voices/'+id;
const readDraft=()=>{try{return JSON.parse(localStorage.getItem(storageKey));}catch{return null;}};
const settings=()=>({text:script.value.trim(),rate:Number(rate.value),mood,reference:ref.value||null});
const key=({text,rate,mood,reference})=>JSON.stringify([text,rate,mood,reference]);
const same=()=>records.find(r=>key(r)===key(settings()));
const buttons=[...document.querySelectorAll('[data-mood]')];
async function api(url,data){
  const res=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
  const json=await res.json();
  if(!res.ok)throw Error(json.error||'请求失败');
  return json;
}
function persist(){
  try{
    localStorage.setItem(storageKey,JSON.stringify({...settings(),text:script.value,defaultRef}));
    el('saved').textContent='草稿已保存在本浏览器';
  }catch{el('saved').textContent='浏览器未保存草稿';}
}
function controls(){
  const form=settings(),last=same();
  const running=records.some(j=>j.state==='running');
  const valid=/[\p{L}\p{N}]/u.test(form.text)&&script.value.length<=600;
  el('counter').textContent=script.value.length+' / 600';
  el('speed').textContent=(form.rate/100).toFixed(2)+'×';
  for(const b of buttons)b.setAttribute('aria-pressed',b.dataset.mood===mood);
  el('generate').textContent=last?.state==='ready'?'试听已有配音':last?.state==='running'?'正在处理…':last?.project?'回收已有任务':'生成配音';
  el('generate').disabled=pending||!valid||(running&&last?.state!=='ready');
  el('again').hidden=!last?.project||pending||running;
  if(current)el('playing').textContent=key(settings())===key(current)?'当前稿试听':'历史配音试听';
}
function changed(){
  message('');
  if(current&&key(settings())!==key(current))audio.pause();
  persist();controls();
}
script.oninput=rate.oninput=ref.onchange=changed;
for(const b of buttons)b.onclick=()=>{mood=b.dataset.mood;changed();};
el('reset').onclick=()=>{rate.value=100;changed();};
el('example').onclick=()=>{
  if(script.value.trim()&&script.value!==example&&!confirm('用试戴示例替换当前口播稿？'))return;
  script.value=example;changed();
};
function fill(job){
  script.value=job.text;rate.value=job.rate;mood=job.mood;ref.value=job.reference||'';
  changed();
}
function draw(){
  if(!current)return;
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const ratio=audio.currentTime/current.seconds;
  ctx.clearRect(0,0,w,h);
  const step=w/current.bars.length;
  current.bars.forEach((bar,i)=>{
    const length=Math.max(6,h*bar/100);
    ctx.fillStyle=i*step<=ratio*w?'#c74726':'#e5aa93';
    ctx.fillRect(i*step,(h-length)/2,step*.65,length);
  });
  el('time').textContent=audio.currentTime.toFixed(1)+' / '+current.seconds.toFixed(1)+'s';
  canvas.setAttribute('aria-valuenow',audio.currentTime.toFixed(1));
  const index=current.cues.findIndex(c=>c.from<=audio.currentTime&&audio.currentTime<c.end);
  [...el('cues').children].forEach((b,i)=>b.classList.toggle('hot',i===index));
}
canvas.onclick=e=>{if(current)audio.currentTime=Math.max(0,Math.min(current.seconds,e.offsetX/canvas.clientWidth*current.seconds));};
canvas.onkeydown=e=>{
  if(current&&['ArrowRight','ArrowLeft'].includes(e.key)){
    e.preventDefault();audio.currentTime=Math.min(current.seconds,Math.max(0,audio.currentTime+(e.key==='ArrowRight'?1:-1)));
  }
};
function play(){audio.play().catch(()=>message('无法播放这条配音，请检查文件。'));}
el('play').onclick=()=>audio.paused?play():audio.pause();
audio.ontimeupdate=audio.onloadedmetadata=draw;
audio.onplay=audio.onpause=()=>{
  el('play').textContent=audio.paused?'▶':'Ⅱ';
  el('play').setAttribute('aria-label',audio.paused?'播放':'暂停');
};
function action(label,fn){
  const b=document.createElement('button');
  b.textContent=label;b.type='button';b.className='text';b.onclick=fn;
  return b;
}
function show(job,start=false){
  audio.pause();current=job;
  el('player').hidden=false;
  canvas.setAttribute('aria-valuemax',job.seconds);
  audio.src=el('wav').href=route(job.id)+'/voice.wav';
  el('srt').href=route(job.id)+'/captions.srt';
  el('cues').replaceChildren(...job.cues.map(c=>action(c.text,()=>{audio.currentTime=c.from;play();})));
  el('match').textContent=(job.match===null?'本地转写不可用':job.match?'转写与原稿文字一致':'转写与原稿有差异，请复听')+' · 字幕时间为估算值';
  el('transcript').textContent=job.transcript||'请以实际试听为准。';
  controls();draw();historyList();
  if(start)play();
}
function historyList(){
  el('records').replaceChildren();el('count').textContent=records.length;
  if(!records.length){
    const tip=document.createElement('p');tip.className='empty';tip.textContent='首次生成后，可以在这里试听不同版本、复用声音和下载文件。';
    el('records').append(tip);
  }
  for(const j of records){
    const row=document.createElement('div'),content=document.createElement('div'),tools=document.createElement('div');
    row.className='entry'+(current?.id===j.id?' selected':'');tools.className='tools';
    const title=document.createElement('strong'),sub=document.createElement('small');
    title.textContent=j.text;title.title=j.text;
    sub.textContent=[j.created.slice(0,10),names[j.mood],(j.rate/100).toFixed(2)+'×',j.reference?'参考配音':'按风格生成',
      j.state==='ready'?j.seconds+' 秒':j.state==='running'?j.phase:states[j.state],j.error].filter(Boolean).join(' · ');
    content.append(title,sub);
    if(j.state==='ready'){
      tools.append(action('试听',()=>show(j,true)));
      if(j.seconds>=2&&j.seconds<=30)tools.append(action(j.id===defaultRef?'取消默认参考':'设为音色参考',()=>{
        defaultRef=j.id===defaultRef?null:j.id;
        updateRefs(defaultRef);changed();historyList();
        message(defaultRef?'已选为小悠的参考音色。后续生成会参考这条录音，仍需核对音色一致性。':'已恢复按风格生成。');
      }));
    }else if(j.project&&j.state!=='running'){
      tools.append(action('仅回收',()=>submit({recover:j.id})));
    }
    tools.append(action('载入稿件',()=>{
      if(script.value.trim()&&script.value!==j.text&&!confirm('载入这条记录的文案和声音设置？'))return;
      fill(j);if(j.state==='ready')show(j);
    }));
    if(j.project){
      const link=document.createElement('a');link.target='_blank';link.rel='noopener noreferrer';
      link.href='https://www.liblib.tv/canvas?projectId='+encodeURIComponent(j.project);
      link.textContent='画布';tools.append(link);
    }
    row.append(content,tools);el('records').append(row);
  }
}
function updateRefs(value){
  ref.replaceChildren(new Option('按风格生成',''));
  for(const j of records.filter(j=>j.state==='ready'&&j.seconds>=2&&j.seconds<=30)){
    ref.append(new Option((j.id===defaultRef?'默认 · ':'')+j.text.slice(0,15)+' · '+j.seconds+'s',j.id));
  }
  ref.value=value||'';if(!ref.value)ref.selectedIndex=0;
}
async function refresh(first=false){
  clearTimeout(timer);
  try{
    const latest=await api('/api/voices');
    const completed=latest.find(j=>j.state==='ready'&&records.some(old=>old.id===j.id&&old.state==='running'));
    records=latest;
    if(first){
      const draft=readDraft();
      defaultRef=draft?draft.defaultRef:(await api('/api/preset')).reference;
      if(!records.some(j=>j.id===defaultRef&&j.state==='ready'))defaultRef=null;
      updateRefs(defaultRef);
      if(draft)fill(draft);
      else if(records[0])fill({...records[0],reference:defaultRef});
      else script.value=example;
      const preview=same()?.state==='ready'?same():records.find(j=>j.state==='ready');
      if(preview)show(preview);
    }else updateRefs(ref.value);
    if(completed){
      if(key(settings())===key(completed))show(completed);
      message('配音已回收，时长 '+completed.seconds+' 秒。请试听核对。');
    }
    const active=records.find(j=>j.state==='running');
    if(active){
      message(active.phase+'… 可在本页等待，刷新不会重新提交。');
      timer=setTimeout(()=>refresh(),2400);
    }else if(records[0]?.error)message(records[0].error);
    controls();historyList();
  }catch(e){message(e.message+'，请刷新记录。');}
}
async function submit(payload){
  if(pending)return;
  pending=true;controls();message(payload.recover?'正在回收…':'正在提交…');
  try{
    const job=await api('/api/voices',payload);
    if(job.state==='ready'){show(job);message('复用现有音频，未重复生成。');}
    else records=[job,...records.filter(j=>j.id!==job.id)];
    await refresh();
  }catch(e){message(e.message);}
  finally{pending=false;controls();}
}
function generate(again){
  const last=same();
  if(!again&&last?.state==='ready'){show(last,true);return;}
  if(!again&&last?.project){void submit({recover:last.id});return;}
  const data=settings();
  if(confirm('将 '+data.text.length+' 字口播稿发送到 LibTV，用 Seed Audio 1.5 生成一条配音，会使用账号积分。继续吗？'))
    void submit({...data,again,approved:true});
}
el('generate').onclick=()=>generate(false);
el('again').onclick=()=>generate(true);
el('refresh').onclick=()=>refresh();
el('check').onclick=async()=>{
  el('check').disabled=true;el('connection').textContent='检查中…';
  try{
    await api('/api/check',{});
    el('connection').textContent='LibTV 已连接';el('dot').className='on';message('');
  }catch(e){el('connection').textContent='重试连接';el('dot').className='';message(e.message);}
  finally{el('check').disabled=false;}
};
controls();void refresh(true);
