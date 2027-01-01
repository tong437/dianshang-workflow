const load=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
const moods={auto:'随文表达',neutral:'平静讲解',happy:'轻快分享',surprised:'惊喜'};
const lines=text=>text.split('\n').map(s=>s.trim()).filter(Boolean);
const fingerprint=board=>JSON.stringify([board.variant,board.casting?.person?.id,board.rows.map(r=>[r.key,r.start,r.end,r.line,r.direct])]);

export function mountVoice(root,{taskId,token,concept,guide,readEdit},state,changed){
  const uri='/api/video-production/'+encodeURIComponent(taskId);
  let board,key,profile,signature,busy=false,blocked=false,track,confirmed=false,revision=0;
  const q=name=>root.querySelector('[data-v-'+name+']');
  const note=text=>{q('note').textContent=text;};
  root.innerHTML='<summary>配音制作 <span data-v-status></span></summary>'+
    '<div class="voice-body"><div class="voice-controls">'+
    '<label class="field">音色<select data-v-voice><option value="local">婷婷 · 本机</option>'+
    '<option value="longanhuan">龙安欢 · 可选情绪</option><option value="longanhuan_v3">龙安欢 V3 · 随文表达</option></select></label>'+
    '<label class="field">语速 <output data-v-speed></output><input type="range" min="80" max="130" step="1" value="100" data-v-rate></label>'+
    '<button type="button" class="button secondary small" data-v-save></button></div>'+
    '<div class="voice-controls"><button type="button" class="button primary small" data-v-seed>LibTV · 生成小悠旁白</button><button type="button" class="button secondary small" data-v-seeds>读取小悠配音台成品</button>'+
    '<label class="field" data-v-picker hidden>本机配音<select data-v-take></select></label>'+
    '<button type="button" class="button secondary small" data-v-import hidden>导入试听</button></div>'+
    '<small>仅读取本机已完成的录音，不消耗积分。与分镜同稿时按停顿对齐镜头，无法对齐时保留原声整轨。</small>'+
    '<p class="board-meta" data-v-info></p><div data-v-rhythm></div>'+
    '<label class="field">完整口播稿<textarea rows="5" maxlength="600" data-v-script></textarea></label>'+
    '<small>整篇连续合成。换行分为独立段落，最多 8 段。仅重做改动的段落。此处修改只影响配音和成片字幕。</small>'+
    '<div data-v-moods class="voice-controls"></div>'+
    '<div class="script-actions"><button class="button secondary small" type="button" data-v-reset>恢复分镜原稿</button>'+
    '<button class="button secondary small" type="button" data-v-direct>DeepSeek 编排口播</button>'+
    '<button class="button primary" type="button" data-v-generate>生成试听</button></div>'+
    '<button type="button" class="button secondary small" data-v-fit hidden></button>'+
    '<p role="status" class="board-meta" data-v-note></p>'+
    '<div data-v-player hidden><audio controls preload="metadata" data-v-audio></audio>'+
    '<p class="voice-current" data-v-current></p><div class="voice-cues" data-v-cues></div>'+
    '<div class="script-actions"><label><input type="checkbox" data-v-check> 已核对商品事实、画面节奏和字幕</label>'+
    '<button class="button primary" type="button" data-v-confirm>确认用于成片</button></div></div></div>';
  const audio=q('audio'),script=q('script'),rate=q('rate'),voice=q('voice');
  if(guide){
    const g=q('rhythm');
    const label=document.createElement('p');
    label.className='board-meta';
    label.textContent='主对标 '+guide.start+'–'+guide.end+' 秒 · 转写估算 '+guide.cps+' 字/秒 · 讲话占比 '+Math.round(guide.density*100)+'% · 停顿 '+guide.pauses.length+' 处';
    g.append(label);
    const detail=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='查看节奏参考';
    detail.append(summary);
    const notes=['以下时间从选段起点算起。识别间隙可能包含漏转写。','语速　'+guide.beats.map(b=>b.at+'s / '+b.cps+' 字每秒').join('　'),
      '停顿　'+(guide.pauses.map(p=>p.at+'s 停 '+p.seconds+' 秒').join('　')||'未检出明显停顿'),
      '音量峰值　'+(guide.peaks.length?guide.peaks.map(t=>t+'s').join('、')+'，可能受背景音影响':'无记录')];
    for(const text of notes){
      const p=document.createElement('p');p.className='board-meta';p.textContent=text;detail.append(p);
    }
    const apply=document.createElement('button');
    apply.type='button';apply.className='button secondary small';
    apply.textContent='按对标语速试调';
    apply.onclick=()=>{
      if(!track){note('请先生成试听，测量当前声音的实际语速。');return;}
      const n=[...script.value.replace(/[^\p{L}\p{N}]/gu,'')].length;
      const ratio=guide.cps*guide.density*track.seconds/Math.max(1,n);
      const next=Math.min(130,Math.max(80,Math.round(+rate.value*Math.max(track.seconds/board.total,ratio))));
      if(next===+rate.value){note('已接近参考语速或调整上限。');return;}
      rate.value=next;invalidate();note('已参考选段平均语速调整，请试听并核对动作与留白。');
    };
    detail.append(apply);
    g.append(detail);
  }
  const original=()=>board.rows.filter(r=>r.line).map(r=>/[，。！？；、,.!?]$/.test(r.line)?r.line:r.line+'。').join('');
  const settings=()=>({voice:voice.value,rate:Number(rate.value)/100,paragraphs:lines(script.value).map((text,i)=>({text,mood:q('moods').children[i]?.querySelector('select').value||'auto'}))});
  const draft=()=>({signature,settings:settings(),text:script.value,track,confirmed});
  function controls(){
    const cloud=voice.value!=='local',parts=lines(script.value);
    const cost=[...script.value].reduce((s,c)=>s+(/\p{Script=Han}/u.test(c)?2:1),0)/10000;
    q('speed').value=(+rate.value/100).toFixed(2)+'×';
    q('info').textContent=cloud?(state.cloudVoice?'生成会将口播文字发送至百炼，预计 ¥'+cost.toFixed(3)+' / 次。':'未配置北京地域 DASHSCOPE_API_KEY 和 DASHSCOPE_WORKSPACE_ID。可先用本机试听。'):'本机合成 · 免费 · 字幕按字数估算。';
    q('status').textContent=(confirmed?'已确认 · ':track?'已试听 · ':'')+board.total+' 秒 · '+parts.length+' 段';
    q('generate').disabled=busy||blocked||!parts.length||parts.length>8||cloud&&!state.cloudVoice;
    q('seed').disabled=busy||blocked||!parts.length;
    q('seeds').disabled=q('take').disabled=busy||blocked;
    q('import').disabled=busy||blocked||!q('take').value;
    q('direct').disabled=busy||blocked||!state.deepseekConfigured;
    q('direct').title=state.deepseekConfigured?'发送本片分镜和节奏摘要，生成可修改的建议稿':'未配置 DEEPSEEK_API_KEY';
    q('confirm').disabled=blocked||!track?.fit||!q('check').checked||confirmed;
    q('moods').hidden=voice.value!=='longanhuan';
    q('save').textContent='保存为'+(board.casting?.person?.name||'默认人物')+'音色';
  }
  function setMoods(values=[]){
    q('moods').replaceChildren();
    lines(script.value).slice(0,8).forEach((_,i)=>{
      const label=document.createElement('label'),select=document.createElement('select');
      label.className='field';
      for(const [id,name] of Object.entries(moods))select.append(new Option(name,id));
      select.value=values[i]?.mood||'auto';
      label.append('第 '+(i+1)+' 段',select);q('moods').append(label);
    });
  }
  function player(){
    q('fit').hidden=true;
    audio.pause();q('player').hidden=!track;
    q('check').checked=confirmed;
    if(!track){audio.removeAttribute('src');return;}
    audio.src=uri+'/voices/'+track.id;
    q('current').textContent='点击字幕可跳转试听';
    q('cues').replaceChildren();
    for(const c of track.cues){
      const button=document.createElement('button');
      button.type='button';button.textContent=c.from.toFixed(1)+'s  '+c.text;
      button.onclick=()=>{audio.currentTime=c.from;void audio.play();};
      q('cues').append(button);
    }
    const gap=board.total-track.seconds;
    const suggested=Math.max(80,Math.min(130,Math.round(+rate.value*track.seconds/(board.total-.35))));
    if((gap>1||!track.fit)&&suggested!==+rate.value){
      q('fit').hidden=false;
      q('fit').textContent='按时长调整为 '+(suggested/100).toFixed(2)+'×';
      q('fit').onclick=()=>{rate.value=suggested;invalidate();note('语速已调整，请重新试听。');};
    }
    note([track.cached?'复用缓存':track.model,track.seconds+' 秒',track.exact?'字级对齐':'字幕时间估算',
      track.aligned?'已按分镜分配停顿':'',track.match===false?'转写与原稿有差异，请逐句核对':'',
      track.tempo>1?'已调速 '+track.tempo+'×':'',!track.fit?'超出 '+(-gap).toFixed(1)+' 秒，请缩稿或调快语速。':gap>1?'片尾留白 '+gap.toFixed(1)+' 秒，'+(+rate.value>80?'可调慢语速或补充内容。':'已是最低语速，可补充口播。'):'',
      confirmed?'已用于「合成当前版本」。':''].filter(Boolean).join(' · '));
  }
  audio.ontimeupdate=()=>{
    if(!track)return;
    const i=track.cues.findIndex(c=>c.from<=audio.currentTime&&c.end>audio.currentTime);
    const row=board.rows.find(r=>r.start<=audio.currentTime&&r.end>audio.currentTime);
    q('current').textContent=[row?.label,track.cues[i]?.text].filter(Boolean).join('　·　');
    [...q('cues').children].forEach((b,j)=>b.classList.toggle('playing',j===i));
  };
  function invalidate(){
    revision++;track=null;confirmed=false;player();controls();note('');changed();
    save(key,draft());
  }
  root.oninput=e=>{
    if(e.target===q('take')){controls();return;}
    if(e.target===q('check')){
      confirmed=false;controls();changed();save(key,draft());return;
    }
    if(e.target===audio)return;
    if(e.target===script&&lines(script.value).length!==q('moods').children.length)setMoods(settings().paragraphs);
    invalidate();
  };
  q('save').onclick=()=>note(save(profile,{voice:voice.value,rate:rate.value})?'音色与语速已保存到当前浏览器，下次新建分镜时使用。':'浏览器未允许保存。');
  q('reset').onclick=()=>{script.value=original();setMoods();invalidate();};
  q('confirm').onclick=()=>{
    confirmed=true;controls();changed();save(key,draft());player();
  };
  async function request(action){
    const rev=revision;
    busy=true;controls();note(action==='voice'?'正在合成连续配音…':'正在编排口播…');
    const importing=action==='seed-import'||action==='seed-start';
    if(importing||action==='seed-list')note('正在读取本机配音…');
    try{
      const payload={action,seedId:importing?q('take').value:undefined,concept,previewToken:token,variant:board.variant,edit:readEdit(),settings:settings()};
      const post=()=>fetch(uri+'/libtv',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(action==='seed-start'){
        payload.approved=true;
        for(let i=0;i<120;i++){
          if(i)await new Promise(resolve=>setTimeout(resolve,3500));
          if(rev!==revision||!root.isConnected)return;
          const r=await post(),job=await r.json();
          if(!r.ok||!['running','ready'].includes(job.state))throw Error(job.error||'配音处理未完成，可在小悠配音台检查。');
          payload.seedId=job.id;delete payload.approved;
          if(job.state==='ready'){payload.action='seed-import';break;}
          payload.action='seed-poll';note(job.phase||'正在等待 LibTV 配音…');
        }
        if(payload.action!=='seed-import')throw Error('仍在处理，请稍后读取成品，不要重复生成。');
      }
      const res=await post();
      const data=await res.json();
      if(rev!==revision)return;
      if(!res.ok)throw Error(data.error||'配音处理失败');
      if(action==='seed-list'){
        q('take').replaceChildren();
        for(const take of data.takes){
          const option=new Option(take.seconds+' 秒 · '+take.text.slice(0,38),take.id);
          option.title=take.text;
          q('take').append(option);
        }
        q('picker').hidden=q('import').hidden=!data.takes.length;
        note(data.takes.length?'选择录音后导入，配音稿和字幕将使用该录音的原稿。':'小悠配音台还没有本地成品。');
      }else if(action==='voice'||importing){
        if(importing){
          undo=draft();revert.hidden=false;
          script.value=data.segments.map(s=>s.text).join('');
          setMoods();
        }
        track=data;confirmed=false;player();save(key,draft());changed();
      }else{
        undo=draft();revert.hidden=false;
        script.value=data.paragraphs.map(p=>p.text).join('\n');
        setMoods(data.paragraphs);invalidate();note('已生成建议稿，请核对商品事实。'+data.direction);
      }
    }catch(e){if(rev===revision)note(e.message);}
    finally{busy=false;controls();}
  }
  q('seed').onclick=()=>{
    if(confirm('向 LibTV 发送当前口播稿，用 Seed Audio 1.5 生成小悠旁白？使用已配置的小悠参考音色（如有），可能消耗积分。'))void request('seed-start');
  };
  q('seeds').onclick=()=>request('seed-list');
  q('import').onclick=()=>request('seed-import');
  q('generate').onclick=()=>request('voice');
  let undo;
  const revert=document.createElement('button');
  revert.type='button';revert.className='button secondary small';revert.hidden=true;
  revert.textContent='撤回建议稿';
  q('direct').after(revert);
  revert.onclick=()=>{
    script.value=undo.text;setMoods(undo.settings.paragraphs);
    revert.hidden=true;invalidate();
  };
  q('direct').onclick=()=>request('voice-plan');
  root.ontoggle=()=>{if(!root.open)audio.pause();};
  return {
    confirmed:()=>confirmed&&!root.hidden?track:null,
    update(next,disabled){
      board=next;blocked=disabled;
      const direct=board.rows.some(r=>r.direct);
      root.hidden=!board.item||!board.shoot;
      root.querySelector('.voice-body').hidden=direct;
      if(root.hidden||direct){
        revision++;signature=null;confirmed=false;audio.pause();
        q('status').textContent='连续配音需先将所有镜头改为画外音';
        return;
      }
      const nextKey=fingerprint(board);
      if(signature!==nextKey){
        revision++;signature=nextKey;revert.hidden=true;
        q('take').replaceChildren();q('picker').hidden=q('import').hidden=true;
        key=['studio-voice',taskId,token,concept,board.variant].join(':');
        profile='studio-speaker:'+(board.casting?.person?.id||'default');
        const old=load(key),cached=old?.signature===signature?old:null,defaults=load(profile);
        voice.value=cached?.settings.voice||defaults?.voice||(state.cloudVoice?'longanhuan':'local');
        rate.value=cached?cached.settings.rate*100:defaults?.rate||100;
        script.value=cached?.text??original();setMoods(cached?.settings.paragraphs);
        track=cached?.track;confirmed=!!cached?.confirmed;
        note('');player();
      }
      controls();
    }
  };
}
