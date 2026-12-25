export function analyzeButton(work,html) {
  return work?.platform==='抖音' && work.contentType!=='image'
    ? `<button type="button" class="button secondary small" data-action="analyze-work" data-value="${html(work.url)}">拆解视频</button>` : '';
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
      <p>点击后将本片的转写、字幕、画面文字和分类发给 DeepSeek，可能产生费用。不会发送原片、图片、账号或链接。</p>
      <button type="button" class="button secondary small" data-ai>${r.notes?'重新解读':'分析人群、购买动机与原创方向'}</button><p data-ai-status role="status"></p></div>
      <details><summary>原声转写 · ${r.speech.length} 段</summary>
        ${r.speech.map(s=>`<p><b>${seconds(s.start)}–${seconds(s.end)}</b>　${html(s.text)}</p>`).join('')||'无可用原声转写'}
      </details>
      <h3>逐段核对</h3><p>口播按句子中点归段。单帧分类和识别文字可能有误，不能作为本商品的卖点依据。</p>
      ${r.timeline.map((w,i)=>`<article class="analysis-beat" data-beat="${i}" tabindex="-1">
        <figure>${w.thumb?`<img loading="lazy" alt="参考帧" src="data:image/jpeg;base64,${html(w.thumb)}"><figcaption>${seconds(w.time)} 取帧</figcaption>`:'无关键帧'}</figure>
        <div><strong>${seconds(w.start)} – ${seconds(w.end)}</strong>　<span class="studio-reason">${html(w.role)}</span>
        ${[ ['画面推测',w.visual],['原声',w.voice],['字幕',w.subtitle],['画面文字',w.lines.slice(0,4).join(' / ')] ].filter(([,v])=>v).map(([k,v])=>`<p><b>${k}</b>　${html(v)}</p>`).join('')}
        <p class="analysis-tip">${html(w.tip)}</p></div></article>`).join('')}`;
    body.querySelector('[data-ai]').onclick=()=>load('interpret');
    body.querySelectorAll('[data-at]').forEach(button=>button.onclick=()=>{
      const beat=body.querySelector('[data-beat="'+button.dataset.at+'"]');
      beat.focus({preventScroll:true});
      beat.scrollIntoView({block:'center'});
    });
  }
  async function load(action){
    const ai=body.querySelector('[data-ai]');
    const label=action==='interpret'?body.querySelector('[data-ai-status]'):status;
    refresh.disabled=true;
    if(ai) ai.disabled=true;
    label.textContent=action==='interpret'?'正在解读…':'正在读取原片、转写口播并分析关键帧。首次约需 1–3 分钟，关闭后可回来查看。';
    try{
      const result=await localPost('/api/references/analysis',{url:work.url,action});
      if(!view.isConnected) return;
      display(result);
      if(result.guide)onReport?.(result.guide);
      status.textContent='本机已保存 · '+new Date(result.created).toLocaleString('zh-CN');
    } catch(error){
      label.textContent=error.message+(last?' 仍显示上次报告。':'');
    } finally {
      refresh.disabled=false;
      if(ai) ai.disabled=false;
    }
  }
  refresh.onclick=()=>load('refresh');
  void load('analyze');
}
