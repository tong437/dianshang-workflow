import {mountPicker} from './presenters.js';
import {medianDuration} from './video-style.js';

export const routes={
  quick:{label:'快速参考',note:'本地套用动作和节奏，生成一案。无需 DeepSeek。'},
  creative:{label:'AI 创意带货',note:'用 6 秒制造悬念并揭晓商品，再用本款细节和实际演示接住开头。可独立创作，也能搭配两条参考。'},
  smart:{label:'主对标跟拍',note:'先选高价值片段，按原顺序重拍。商品以本品为准，可让 DeepSeek 选段并编排整条口播。'},
  director:{label:'原创编导',note:'从商品特点出发，编排整条口播和分镜。'}
};
const hand=/手持商品|手部操作|纸品演示|用水演示|拆箱展示/;
const presenter=/人物口播|穿搭展示/;
const product=/商品陈列|包装细节|标签特写|食品特写|材质特写/;
const timed=b=>Number.isFinite(b.start)&&Number.isFinite(b.end)&&b.end>b.start;
const time=b=>timed(b)?b.start+'–'+b.end+' 秒':'第 '+(b.i+1)+' 段';

// Classifications are sampled windows. They do not identify people or establish lip sync.
export function analyzeBeats(beats,media){
  const seen=beats.filter(b=>b.visual&&b.visual!=='未确定');
  const people=seen.filter(b=>presenter.test(b.visual));
  const hands=seen.filter(b=>hand.test(b.visual));
  const goods=seen.filter(b=>product.test(b.visual));
  const first=beats[0];
  const hook=first?.hints?.[0]||(first?.role!=='过渡'&&first?.role)||'意图待确认';
  const highlights=[];
  for(const b of seen){
    if(highlights.some(x=>x.visual===b.visual))continue;
    highlights.push({i:b.i,visual:b.visual,at:time(b),action:b.action||b.visual,framing:b.framing||''});
  }
  const confidence=!seen.length?'无画面证据':seen.length<2||seen.length*2<beats.length?'画面线索有限':'抽帧推测';
  const timedWindows=beats.filter(timed);
  const span=filter=>timedWindows.filter(filter).reduce((sum,b)=>sum+b.end-b.start,0);
  const duration=span(()=>true);
  const speechRatio=duration?Math.round(100*span(b=>b.visual==='人物口播')/duration):0;
  const ratio=duration&&people.length?Math.round(100*span(b=>presenter.test(b.visual))/duration):null;
  const speech=media?.hasAudio===false?0:media?.speech?.length||0;
  const sound=!media?'音轨待确认':media.hasAudio===false?'无音轨':!speech?'没有可用的语音转写':
    '有 '+speech+' 段语音转写，'+(seen.some(b=>b.visual==='人物口播')?'疑似对镜讲解，需核对口型':'可考虑旁白，原声形式待确认');
  const summary=[people.length&&'人物或穿搭 '+people.length,hands.length&&'手部互动 '+hands.length,goods.length&&'商品陈列或细节 '+goods.length].filter(Boolean);
  return {sound,speech,speechRatio,opensTalking:first?.visual==='人物口播',ratio,total:beats.length,known:seen.length,confidence,highlights,hook,median:medianDuration(beats),
    evidence:summary.length?summary.join(' · ')+' 段':'暂无可用画面线索',
    opening:first?[time(first),hook,first.visual!=='未确定'&&first.visual].filter(Boolean).join(' · '):'未拆解',
    complexity:people.length?'人物连续性、服装与款式需复核':hands.length?'检查手部接触与商品形状':'保留可见外观，避免补画未知细节'};
}

export function recommend(guide,label='',hasRef=true){
  const signals=guide?.highlights||[];
  const wear=signals.find(b=>b.visual==='穿搭展示');
  const talk=signals.find(b=>b.visual==='人物口播');
  const demo=signals.find(b=>hand.test(b.visual));
  const detail=signals.find(b=>product.test(b.visual));
  const apparel=/针织帽|服装|外套|穿搭|围巾/.test(label);
  const use=/护手油|手电筒|挂抽|悬挂.*纸/.test(label);
  const match=wear&&apparel?wear:talk||demo||detail;
  const style=guide?.total||guide?.manual?'C':!hasRef&&!apparel&&!use?'A':'B';
  const kind=wear&&apparel?'穿搭展示':talk?'人物分享':demo||use?'手部演示':apparel?'穿搭展示':detail||style==='A'?'商品展示':'生活场景';
  const reason=guide?.manual?'按填写的逐字稿编排，结合商品自动安排出镜。':match?match.at+' 推测有'+match.visual+'，可借用'+match.action+'的拍法。':
    guide?.total?'仅借用可用节奏，结合商品自动安排出镜。':hasRef?'尚无可用拆解。可先分析原作或按商品场景策划。':style==='A'?'以本品的完整外观和细节为主，保留原图收尾。':'自由创作，先从商品使用场景切入。';
  return {kind,style,reason,spoken:!!guide?.speech&&!!guide.opensTalking&&guide.speechRatio>=50,demo:!!demo,talkDominant:!!talk&&guide.speechRatio>=50,beat:match?.i,route:!hasRef?'director':'smart'};
}


// A manual choice survives form redraws. An empty value follows the recommendation.
export function mountRoutes(form,{people,configured,readGuide,onStyle,draft}){
  const fields=form.elements;
  const el=key=>form.querySelector('[data-'+key+']');
  let picker=mountPicker(form,people);
  form.refreshPicker=next=>{people=next;picker=mountPicker(form,next);paint();};
  let guide,revision=0,reading=false,failed=false;
  const choice=()=>{
    const rec=recommend(guide,fields.productLabel.value,!!fields.referenceId.value);
    if(!fields.referenceId.value)rec.route='creative';
    return rec;
  };
  const resolve=()=>{
    const rec=choice();
    const route=fields.route.value||rec.route;
    const preferred=fields.videoStyle.value||rec.style;
    const videoStyle=route==='creative'?'B':route==='quick'?'C':preferred;
    return {route,videoStyle};
  };
  function paint(){
    const rec=choice();
    const {route,videoStyle}=resolve();
    const quick=route==='quick',creative=route==='creative';
    const automatic=!fields.route.value;
    for(const button of form.querySelectorAll('[data-route-choice]')){
      const key=button.dataset.routeChoice;
      button.setAttribute('aria-pressed',String(key===route));
      button.querySelector('small').textContent=key===rec.route&&!reading?'推荐':'';
    }
    el('route-auto').hidden=automatic;
    el('route-label').textContent=(automatic?'自动 · ':'')+routes[route].label;
    el('route-note').textContent=quick&&!guide?.total&&!guide?.manual&&!reading?'快速参考需要主对标。请先拆解视频或补充逐字稿。':routes[route].note;
    el('guide-title').textContent=reading?'正在读取本地拆解…':'建议拍法 · '+rec.kind;
    el('guide-summary').textContent=reading?'':failed?'本地拆解读取失败，请重新拆解或切换到自由创作。':rec.reason;
    const follow=['quick','smart'].includes(route)&&videoStyle==='C';
    el('guide-card').hidden=creative&&!fields.referenceId.value;
    if(creative&&fields.referenceId.value&&!reading){
      el('guide-title').textContent='正文参考 · '+(guide?.total||guide?.manual?'只借拍法':'暂无动作线索');
      el('guide-summary').textContent=guide?.total?guide.opening:guide?.manual?'按填写的逐字稿提取线索。':'仍可按本品独立编排。';
    }
    const chosen=follow&&guide?.selections?.[fields.seconds.value];
    fields.sameProduct.disabled=!follow||!fields.referenceId.value;
    el('match-option').hidden=fields.sameProduct.disabled;
    if(route==='smart'&&!follow)el('route-label').textContent='智能改编';
    if(route==='smart'&&!follow)el('route-note').textContent='按所选风格创作。选择按主对标重拍可跟随原片动作。';
    const preview=el('guide-selection');
    preview.hidden=!chosen;
    if(chosen){
      el('guide-title').textContent='推荐跟拍 · 主对标 '+chosen.span;
      el('guide-summary').textContent=chosen.summary;
      preview.textContent=chosen.warning||'';
      preview.hidden=!chosen.warning;
      if(chosen.people)rec.followPerson=true;
    }
    el('guide-details').hidden=!guide?.total;
    if(guide?.total){
      el('guide-details').querySelector('summary').textContent=(guide.arc||guide.opening)+(guide.median?' · 中位时长 '+guide.median+' 秒':'');
      el('guide-evidence').textContent=[guide.opening,guide.confidence+' · '+guide.known+'/'+guide.total+' 段有画面线索',guide.evidence,
        guide.ratio!=null&&'人物或穿搭片段约占已分析时长的 '+guide.ratio+'%',guide.sound,guide.complexity].filter(Boolean).join('。')+'。';
      el('guide-actions').replaceChildren(...guide.highlights.slice(0,5).map(b=>{
        const li=document.createElement('li');
        li.textContent=[b.at,b.framing,b.action].filter(Boolean).join(' · ');
        return li;
      }));
    }
    fields.videoStyle.options[0].textContent='自动 · '+fields.videoStyle.querySelector('option[value="'+rec.style+'"]').textContent;
    el('style-options').hidden=quick||creative;
    el('style-label').textContent=fields.videoStyle.selectedOptions[0].textContent;

    const useAI=fields.useDeepSeek;
    useAI.disabled=quick||!configured;
    useAI.closest('label').hidden=quick||!configured;
    const enabled=!useAI.disabled&&useAI.checked;
    const vision=fields.useVision;
    const available=enabled&&follow&&guide?.visualReady&&!reading;
    el('vision-option').hidden=!available;
    vision.disabled=!available;
    if(!available)vision.checked=false;
    el('vision-products').hidden=!vision.checked;
    if(!vision.checked)for(const box of form.querySelectorAll('[name=visionProduct]'))box.checked=false;
    const narration=fields.useNarration;
    narration.disabled=!(enabled&&follow&&!reading&&fields.referenceId.value);
    el('narration-option').hidden=narration.disabled;
    if(narration.disabled)narration.checked=false;
    fields.narrationDifferences.disabled=!narration.checked;
    el('narration-details').hidden=!narration.checked;
    if(vision.checked){
      el('guide-title').textContent='本地初选'+(chosen?' · '+chosen.span:'');
      preview.hidden=false;
      preview.textContent='生成时由 DeepSeek 查看完整拆解范围内的关键帧，重新选择连续片段。';
    }
    el('cost').hidden=!enabled;
    el('creative-disclosure').hidden=!creative;
    el('follow-disclosure').hidden=creative;
    useAI.closest('.brief-ai').hidden=quick||!configured;
    el('local-note').hidden=enabled||quick||!configured||!follow||!fields.referenceId.value;
    fields.focus.placeholder=creative?'例如，先让观众误以为在拍城市，揭晓后回到下班场景。':'例如，像朋友分享试戴感受。跟拍时优先沿用原口播。';
    fields.focus.disabled=!enabled;
    fields.focus.closest('label').hidden=!enabled;
    el('start-production').textContent=(draft?'重新生成':'生成')+(creative?'创意分镜':route==='director'?'原创分镜':quick?'快速分镜':chosen?'跟拍分镜':'改编方案');
    onStyle(videoStyle,route);
    picker.render(creative?{...recommend(null,fields.productLabel.value,false),spoken:false}:rec,videoStyle);
    form.drawCreative(creative,picker.value(),enabled);
  }
  async function sync(){
    const id=fields.referenceId.value;
    fields.useNarration.checked=false;
    fields.useVision.checked=false;
    const token=++revision;
    guide=undefined;failed=false;
    if(fields.referenceTranscript.value.trim()){
      guide={...analyzeBeats([]),manual:true};
      reading=false;paint();return;
    }
    reading=!!id;paint();
    if(!id)return;
    try{
      const result=await readGuide(id);
      if(token!==revision)return;
      guide=result;
    }catch{if(token!==revision)return;failed=true;}
    reading=false;
    paint();
  }
  form.querySelectorAll('[data-route-choice]').forEach(btn=>btn.onclick=()=>{
    fields.route.value=btn.dataset.routeChoice;
    if(fields.route.value==='smart')fields.videoStyle.value='C';
    if(fields.route.value==='director'&&fields.videoStyle.value==='C')fields.videoStyle.value='';
    paint();
  });
  el('route-auto').onclick=()=>{fields.route.value='';fields.videoStyle.value='';paint();};
  fields.seconds.onchange=fields.focus.oninput=fields.productLabel.oninput=fields.videoStyle.onchange=fields.useDeepSeek.onchange=paint;
  fields.useNarration.onchange=paint;
  fields.useVision.onchange=()=>{
    if(fields.useVision.checked)fields.useNarration.checked=true;
    paint();
  };
  form.previewCasting=()=>{
    if(reading)throw Error('正在读取对标，请稍后再试。');
    const cast=picker.value();
    return {mode:cast.mode,automatic:cast.automatic,person:people.find(p=>p.id===cast.id)||null};
  };
  form.routeSettings=()=>{
    if(reading)throw Error('正在读取对标，请稍后再试。');
    if(resolve().route==='creative')return {...resolve(),casting:picker.value(),...form.creativeSettings()};
    if(fields.referenceId.value&&!guide?.total&&!guide?.manual)throw Error('请先拆解主对标、补充逐字稿，或切换为自由创作。');
    if(resolve().route==='quick'&&!fields.referenceId.value)throw Error('快速参考需要选择主对标。');
    return {...resolve(),casting:picker.value(),sameProduct:fields.sameProduct.checked};
  };
  form.paintRoute=paint;
  form.addEventListener('report-ready',event=>{
    if(fields.referenceTranscript.value.trim()||event.detail.id!==fields.referenceId.value)return;
    void sync();
  });
  return sync;
}
