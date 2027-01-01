export function analyzeButton(work,html) {
  return work?.platform==='抖音' && work.contentType!=='image'
    ? `<button type="button" class="button secondary small" data-action="analyze-work" data-value="${html(work.url)}">拆解视频</button><a class="button secondary small" href="/creative-analysis?url=${encodeURIComponent(work.url)}${work.taskId?`&amp;task=${encodeURIComponent(work.taskId)}`:''}" target="_blank" rel="noopener">拆解为广告模板</a>` : '';
}

const seconds = n => Number(n.toFixed(2))+'s';

export function openBreakdown(work,{html,href,showDialog,localPost,dialog,after,onReport}){
  showDialog('对标拆解',`<div class="analysis-view dialog-body">
    <h3>${html(work.title)}</h3>
    <div class="studio-row">${href(work.url,'查看原作 ↗')}<span data-state role="status"></span></div>
    <div data-report></div>
    <div class="studio-row"><button class="button secondary small" data-refresh>重新拆解</button>
    <button class="button primary small" data-next>${html(after.label)}</button></div></div>`);
  const view=dialog.querySelector('.analysis-view');
  const body=view.querySelector('[data-report]');
  const status=view.querySelector('[data-state]');
  const refresh=view.querySelector('[data-refresh]');
  const next=view.querySelector('[data-next]');
  next.onclick=()=>{dialog.close();after.run();};
  let last;
  const cards=(list,report)=>list.map(card=>`<button type="button" class="analysis-jump" data-at="${card.at}">
    <strong>${html(card.name)}</strong><span>${html(card.text)}</span>
    <b>${seconds(report.timeline[card.at].start)} ↘</b></button>`).join('');

  function display(r){
    last=r;
    const warnings=[
      r.duration<r.fullDuration && '仅分析前 '+seconds(r.duration)+'，未覆盖整条作品。',
      !r.hasAudio?'无音轨。':!r.speechAvailable?'本机转写不可用。':!r.speech.length?'未检出有效口播。':'',
      !r.visionAvailable && '画面分类不可用。',
      !r.sampledFrames && '画面文字识别不可用。'
    ].filter(Boolean);
    body.innerHTML=`<div class="studio-stats">
      <span><b>${seconds(r.fullDuration)}</b>原片时长</span><span><b>${r.speech.length}</b>口播段落</span>
      <span><b>${r.sampledFrames}</b>文字抽帧</span><span><b>${r.cutScan?r.cutCount:'—'}</b>切镜区间</span></div>
      ${warnings.length?`<p class="analysis-warning">${html(warnings.join(' '))}</p>`:''}
      <div class="analysis-strip">${r.timeline.map((w,i)=>w.thumb?`<button type="button" data-at="${i}" aria-label="定位到 ${seconds(w.start)}">
        <img alt="" src="data:image/jpeg;base64,${html(w.thumb)}">${seconds(w.time)}</button>`:'').join('')}</div>
      ${r.guide?`<div class="creation-guide"><strong>出镜与互动 · ${html(r.guide.confidence)}</strong><p>${html(r.guide.evidence)}。共 ${r.guide.total} 段，${r.guide.known} 段有画面线索。</p><p>${html(r.guide.complexity)}。${html(r.guide.sound)}。</p></div>`:''}
      <h3>结构与拍法</h3><p>本地推断，点击可定位原片证据。相邻短镜头合并展示。</p>
      ${cards(r.cards,r)}
      <div class="analysis-ai"><h3>DeepSeek 编导解读</h3>
      ${r.notes?cards(r.notes,r):''}
      <p>点击后将本片的转写、字幕、画面文字、分类、动作推测和校正发给 DeepSeek，可能产生费用。不会发送原片、图片、账号或链接。</p>
      <button type="button" class="button secondary small" data-ai>${r.notes?'重新解读':'分析人群、购买动机与原创方向'}</button><p data-ai-status role="status"></p></div>
      <details><summary>原声转写 · ${r.speech.length} 段</summary>
        ${r.speech.map(s=>`<p><b>${seconds(s.start)}–${seconds(s.end)}</b>　${html(s.text)}</p>`).join('')||'无可用原声转写'}
      </details>
      <h3>逐段核对</h3><p>每段最多取三帧。旧报告可重新拆解补帧。画面仅为推测，口播按句子中点归段。校正会保存在这条作品的本地报告中，供下次跟拍使用。</p>
      <div class="review-save"><button type="button" class="button secondary small" data-review disabled>保存动作校正</button><span data-review-status role="status"></span></div>
      ${r.timeline.map((w,i)=>`<article class="analysis-beat" data-beat="${i}" tabindex="-1">
        <figure class="analysis-frames">${(w.frames||[w]).filter(f=>f.thumb).map(f=>`<span><img loading="lazy" alt="参考帧" src="data:image/jpeg;base64,${html(f.thumb)}">${seconds(f.time)} · ${html(f.pose||f.visual||'待核对')}</span>`).join('')||'无关键帧'}</figure>
        <div><strong>${seconds(w.start)} – ${seconds(w.end)}</strong>　<span class="studio-reason">${html(w.role)}</span>
        ${[ ['画面推测',w.visual],['原声',w.voice],['字幕',w.subtitle],['画面文字',w.lines.slice(0,4).join(' / ')] ].filter(([,v])=>v).map(([k,v])=>`<p><b>${k}</b>　${html(v)}</p>`).join('')}
        <p class="analysis-tip">${html(w.tip)}</p>
        <label>动作校正　<select data-observation="${i}"><option value="">自动判断</option>
          ${(r.reviewChoices||[]).map(c=>`<option ${w.reviewed===c?'selected':''}>${html(c)}</option>`).join('')}</select></label></div></article>`).join('')}`;
    const save=body.querySelector('[data-review]');
    const changed=()=>[...body.querySelectorAll('[data-observation]')].map(el=>({i:+el.dataset.observation,action:el.value}))
      .filter(e=>e.action!==(last.timeline[e.i].reviewed||''));
    body.onchange=()=>{
      const n=changed().length;
      save.disabled=!n;
      body.querySelector('[data-review-status]').textContent=n?'有 '+n+' 处校正未保存':'';
      next.disabled=refresh.disabled=body.querySelector('[data-ai]').disabled=!!n;
    };
    save.onclick=()=>load('review',changed());
    body.querySelector('[data-ai]').onclick=()=>load('interpret');
    body.querySelectorAll('[data-at]').forEach(button=>button.onclick=()=>{
      const beat=body.querySelector('[data-beat="'+button.dataset.at+'"]');
      beat.focus({preventScroll:true});
      beat.scrollIntoView({block:'center'});
    });
  }
  async function load(action,edits){
    const ai=body.querySelector('[data-ai]');
    const review=action==='review';
    const label=review?body.querySelector('[data-review-status]'):action==='interpret'?body.querySelector('[data-ai-status]'):status;
    const lock=value=>body.querySelectorAll('[data-observation],[data-review]').forEach(el=>el.disabled=value);
    lock(true);
    refresh.disabled=true;
    if(ai) ai.disabled=true;
    label.textContent=review?'正在保存…':action==='interpret'?'正在解读…':'正在读取原片、转写口播并分析关键帧。首次约需 1–3 分钟，关闭后可回来查看。';
    try{
      const result=await localPost('/api/references/analysis',{url:work.url,action,edits,created:last?.created});
      if(!view.isConnected) return;
      display(result);
      next.disabled=false;
      if(review)body.querySelector('[data-review-status]').textContent='已保存，重新生成跟拍分镜后生效。';
      if(result.guide)onReport?.(result.guide);
      status.textContent='本机已保存 · '+new Date(result.created).toLocaleString('zh-CN');
    } catch(error){
      lock(false);
      label.textContent=error.message+(last?' 仍显示上次报告。':'');
    } finally {
      refresh.disabled=next.disabled;
      if(ai) ai.disabled=next.disabled;
    }
  }
  refresh.onclick=()=>{
    if(!last?.timeline.some(w=>w.reviewed)||confirm('重新拆解会重置已校正的动作和解读，继续吗？'))void load('refresh');
  };
  void load('analyze');
}
