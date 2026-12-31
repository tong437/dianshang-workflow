// A recovered take can be reused only for the edit and speaker it belongs to.
// Use an exact, local description instead of matching by length or list index.
export function takeDescription(board,g){
  return JSON.stringify([board.product,board.scene,board.shoot.lock,board.casting?.person?.id,board.casting?.person?.version,
    board.variant,board.replica?'':board.rows[0]?.line,g.from,g.end,g.source,g.parts,g.lines,g.images,g.portraits,g.direct,g.continuity,g.finish,
    ...(g.visualNotes?.length?[g.visualNotes]:[]),...(g.guide?[board.item.guideSource,g.guide]:[])]);
}

export function takeIssue(board,g,a){
  if(!a||a.conflict||a.kind!=='video'||!a.project)return '请先回收本段画布视频';
  if(!Number.isFinite(a.duration)||a.duration+.06<g.length||!(a.height>a.width))return '需要足够时长的竖屏视频';
  if(board.replica&&!a.take)return '复刻只使用本分镜绑定的画面';
  if(a.take&&a.take!==takeDescription(board,g))return '片段对应旧分镜或其他版本';
  if(g.side&&!a.take)return '两面试戴只能使用已绑定本镜商品图的回收视频';
  if(g.reset&&a.frameFrom)return board.creative?'创意开场切到正文时不用上一段末帧':'换面镜头不能沿用上一面的末帧';
  if(g.direct&&(!a.audio||a.delivery!=='sync'||!a.take))return '对镜段需要与台词匹配的原声音轨';
  if(!g.direct&&a.delivery==='sync')return '画外音不能覆盖对镜口播';
  return '';
}

export function frameNote(index){
  return '\n第 '+index+' 张图是上一段末帧。只延续画面布局、道具和光线，商品以第一张为准。';
}

export function mountCut(root,{taskId,token,concept,media,readEdit,voice}){
  let active=false,signature='',board,blocked;
  const uri='/api/video-production/'+encodeURIComponent(taskId);
  const q=s=>root.querySelector('[data-'+s+']');
  const update=()=>{
    const picks=[...root.querySelectorAll('[data-take]')];
    const partial=picks.filter(el=>!el.value).length;
    const old=picks.some(el=>media.find(a=>a.id===el.value&&!a.take));
    const duplicates=new Set(picks.map(el=>el.value)).size<picks.length;
    const broken=picks.some((el,i)=>{const a=media.find(x=>x.id===el.value);return a?.frameFrom&&a.frameFrom!==picks[i-1]?.value;});
    const proof=board.shoot.segments.some(g=>g.source==='proof');
    const localIssue=board.rows.find(r=>['still','card'].includes(r.source)&&
      (!r.asset||r.asset.profile?.flags?.length||r.asset.category==='营销海报'));
    q('legacy').hidden=!old;
    const track=voice?.confirmed();
    const picker=q('narrator');
    const option=picker.querySelector('[value="track"]');
    option.disabled=!track;
    if(!track)delete option.dataset.id;
    if(track&&option.dataset.id!==track.id){
      option.dataset.id=track.id;
      picker.value='track';
    }
    const issue=picker.value==='track'&&!track?'请在配音制作中试听并确认配音':blocked?'请先处理分镜中的提示':proof?'还需同款实拍':localIssue?'请替换未核对的原图':
      partial?'还有 '+partial+' 段画面待回收或选择':duplicates?'同一视频不能重复使用':broken?'前一段与衔接末帧不符，请换回对应片段':
      old&&!q('review').checked?'请核对所选旧试片':board.shoot.groups.some(g=>g.direct)&&!q('lips').checked?'请先检查对镜台词和口型':'';
    q('assemble').disabled=active||!!issue;
    q('progress').textContent=issue||'素材已配齐 · '+board.total+' 秒';
    return !issue;
  };
  async function submit(){
    if(active||!update())return;
    const payload={action:'assemble',previewToken:token,concept,edit:readEdit(),variant:board.variant,
      reviewed:q('review').checked,lipReviewed:q('lips').checked,narrator:q('narrator').value,trackId:voice?.confirmed()?.id,clips:[...root.querySelectorAll('[data-take]')].map(el=>el.value)};
    if(board.replica?.post||board.creative){
      payload.cuts=board.shoot.groups.map(g=>{
        const panel=root.querySelector('[data-trim="'+g.index+'"]');
        if(!panel?.querySelector('input[type=checkbox]').checked)return null;
        const [offset,speed]=panel.querySelectorAll('input[type=number]');
        return {offset:+offset.value,speed:+speed.value,join:panel.querySelector('select').value};
      });
    }
    active=true;update();q('mix-note').textContent='正在准备当前版本…';
    try{
      const r=await fetch(uri+'/libtv',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await r.json();
      if(!r.ok)throw Error(data.error||'合成准备失败');
      root.dispatchEvent(new CustomEvent('hybrid-started',{bubbles:true,detail:data.version}));
    }catch(e){q('mix-note').textContent=e.message;}
    finally{active=false;update();}
  }
  return (next,disabled)=>{
    board=next;blocked=disabled;
    root.hidden=!next.item||!next.shoot?.groups.length;
    if(root.hidden)return;
    const clips=media.filter(a=>a.kind==='video'&&!a.conflict);
    const key=JSON.stringify([next.shoot.groups.map(g=>takeDescription(next,g)),clips.map(a=>a.id)]);
    if(key===signature){update();return;}
    signature=key;
    const summary='<summary>合成当前版本 <span data-progress></span></summary>';
    root.innerHTML=summary+'<div data-takes></div>'+
      '<label data-legacy hidden><input type="checkbox" data-review> 已核对旧试片的款式、人物、动作和当前分镜一致</label>'+
      '<label data-sync-review hidden><input type="checkbox" data-lips> 已回看对镜片段，核对原声、台词和口型</label>'+
      '<div class="script-actions"><label>画外音 <select data-narrator><option value="track" disabled>已确认的连续配音</option><option value="local" selected>本机逐镜旁白</option><option value="captions">仅保留字幕</option></select></label>'+
      '<button type="button" class="button primary" data-assemble>合成竖屏审片稿</button></div>'+
      '<p class="board-meta">按当前时间轴剪去余量，保留对镜原声，输出 1080 × 1920 和 SRT。只在本机合成。</p><p role="status" data-mix-note></p>';
    q('sync-review').hidden=!next.shoot.groups.some(g=>g.direct);
    if(next.replica){
      q('narrator').value=next.replica.post?.mode==='voice'?'track':'captions';
      root.querySelector('.board-meta').textContent=next.replica.post?'按动作自动选取画面、变速和混音。对镜原声与回放保持原速。展开精剪可手动覆盖，成片总时长不变。':'按制作单裁去余量'+(next.replica.replay?'，复用后段开场':'')+'，在本机输出 1080 × 1920 无声审片稿。';
    }
    q('narrator').closest('label').hidden=!!next.replica||next.rows.every(r=>r.direct);
    for(const g of next.shoot.groups){
      const eligible=clips.filter(a=>!takeIssue(next,g,a));
      const label=document.createElement('label'),select=document.createElement('select');
      const preview=document.createElement('video');
      preview.controls=true;preview.playsInline=true;preview.preload='metadata';
      select.dataset.take='';
      const selected=eligible.find(a=>a.take);
      select.append(new Option(eligible.length?'请选择画面':'待回收 '+g.seconds+' 秒竖屏画面',''));
      for(const a of eligible)select.append(new Option((a.take?'当前分镜':'旧试片')+' · '+a.category+' · '+a.duration+' 秒 · '+a.id.slice(0,5),a.id));
      select.value=selected?.id||'';
      select.disabled=!eligible.length;
      label.append(g.from+'–'+g.end+' 秒 '+(g.direct?'· 对镜原声':next.replica&&next.replica.post?.mode!=='voice'?'· 剧情':'· 画外音'),select,preview);
      q('takes').append(label);
      if((next.replica?.post||next.creative)&&!g.direct&&!(next.replica?.replay&&g.from===next.replica.split)){
        const panel=document.createElement('details');
        panel.className='trim-options';panel.dataset.trim=g.index;
        panel.innerHTML='<summary>精剪第 '+(g.index+1)+' 段 · 默认自动</summary><div>'+
          '<label><input type="checkbox">手动覆盖</label><label>原段起点（秒）<input type="number" min="0" step=".01" value="0"></label>'+
          '<label>播放倍速<input type="number" min=".5" max="2" step=".01" value="1"></label>'+
          '<label>转场<select><option value="cut">直切</option><option value="flash">闪白</option><option value="fade">淡入</option></select></label><small></small></div>';
        const [manual,offset,speed]=panel.querySelectorAll('input');
        const transition=panel.querySelector('select');
        transition.closest('label').hidden=g.from===0;
        panel.oninput=e=>{
          if(e.target!==manual)manual.checked=true;
          const start=manual.checked?+offset.value:0,rate=manual.checked?+speed.value:1;
          if(Number.isFinite(preview.duration))preview.currentTime=Math.max(0,start);
          preview.playbackRate=Math.min(2,Math.max(.5,rate));
          panel.querySelector('small').textContent=manual.checked?'取至原段 '+(start+rate*g.length).toFixed(2)+' 秒':'自动选段';
        };
        q('takes').append(panel);
      }
      function previewTake(){
        preview.pause();
        if(select.value)preview.src=uri+'/assets/'+encodeURIComponent(select.value);
        else preview.removeAttribute('src');
        preview.hidden=!select.value;
      }
      select.onchange=()=>{previewTake();q('review').checked=q('lips').checked=false;update();};
      previewTake();
    }
    q('assemble').onclick=submit;
    q('narrator').onchange=update;
    root.onvoicechange=update;
    q('review').onchange=q('lips').onchange=update;
    root.ontoggle=()=>{if(!root.open)root.querySelectorAll('video').forEach(v=>v.pause());};
    update();
  };
}
