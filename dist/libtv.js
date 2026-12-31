import {mountDetailCrop} from './detail-crop.js';
import {takeDescription,frameNote} from './production-cut.js';
import {photoUrl,tones} from './casting.js';
import {materialGap,chooseBase,compatible,canReference,canCrop,validPack} from './material-choice.js';
import { thumbnail } from './ai-board.js';

export const actionTrial=1000;
export function trialAction(product){
  if(/手电筒/.test(product))return '手电筒放在夜间玄关的钥匙旁，弱暖灯照亮轮廓。一只手伸向手电筒并握住，保持手电筒关闭，不演示光束或射程。';
  if(/针织帽/.test(product))return '只展示参考图中的一顶针织帽。一只手把帽子轻推到深色外套旁，展示针织纹理和配色，不出现手套或其他款式。';
  if(/护手油/.test(product))return '护手油直立在键盘旁。一只手从键盘移向瓶身，轻轻握住，瓶底留在桌上。不开盖，不展示使用前后效果。';
}
function windowFor(board,index){
  if(index===actionTrial)return {from:0,end:5,seconds:5,action:trialAction(board.product)};
  if(index<=-2){
    const part=productionPlan(board)[-index-2];
    return {...part,seconds:part.end-part.from};
  }
  if(index!==-1)return board.edit.groups[index];
  const parts=board.edit.cuts.filter(c=>c.start<5).map(c=>c.start+'–'+Math.min(c.end,5)+' 秒　'+c.shot);
  return {from:0,end:5,seconds:5,parts};
}

function renderBrief(board,g,sync,guide,motion){
  const subject=board.item?.subject||board.product;
  const voice=sync&&g.direct;
  const handOnly=!g.portraits.length&&['half','face'].includes(board.casting?.mode);
  const when=t=>Math.round((t-g.from)*10)/10;
  const valid=g.lines.filter(l=>l.key);
  const lines=[];
  if(board.item){
    for(const r of board.rows.filter(r=>r.start<g.end&&r.end>g.from)){
      const first=r.start>=g.from;
      const line=first?(r.direct&&voice?'对镜说普通话「'+r.line+'」':'画意「'+r.line+'」'):'接上句动作，不重复台词';
      const notes=r.cuts.filter(c=>c.start<g.end&&c.end>g.from);
      const directions=notes.map(c=>(notes.length>1?when(Math.max(c.start,g.from))+' 秒 ':'')+c.shot);
      const start=when(Math.max(r.start,g.from)),end=when(Math.min(r.end,g.end));
      const performance=r.acting.replace(/^仅手部入镜，/,'');
      lines.push(start+'–'+end+' 秒　'+line+'。'+directions.join('。')+'。'+
        (performance&&(!lines.length||r.acting!==board.rows[board.rows.indexOf(r)-1]?.acting)?performance:''));
    }
    if(g.trim)lines.push(g.length+'–'+g.seconds+' 秒　保持姿势，剪辑时去掉余量。');
  }
  const lead=board.rows[0]?.line;
  const face=g.portraits.length>0;
  const tone=tones[board.casting?.person?.tone];
  const audio=voice?(tone?'口吻'+tone+'。':'')+'仅在标记为对镜的时段说指定原句，嘴部无遮挡，口型逐字同步，停顿闭口，镜头内不切换说话者。其他时段不说话。禁止额外旁白、音效和音乐。':
    face?'本段无声。人物不说话，嘴唇自然闭合，靠视线和手势表演。':'本段无声，无人声和配乐。';
  const portrait=g.portraits.length?'人物参考只确定同一张脸、发型与服装。'+
    (g.portraits.length>1?'侧面参考只用于转头。':''):handOnly?'本段只拍商品和手，不带脸。':'';
  const rhythm=valid.map(l=>({
    '先质疑再验证':'先悬住动作，再给可观察的结果','展示验证过程':'动作不中断，给足观察时间','先看搭配':'先交代整体关系，再靠近主体',
    '生活困扰':'在不方便的瞬间稍停','对比转折':'同一机位用动作变化做转折','上身看细节':'从整体过渡到佩戴细节',
    '主观感受':'细微停顿，让观众自己判断','给出选择条件':'留在选择依据上，不加催单动作','数量设问':'开场先不揭晓答案',
    '动作先行':'首帧进入动作','细节引入':'局部引出整体','回到日常':'让动作落在日常环境里'
  }[l.method])).filter(Boolean);
  return [
    subject+' · '+g.seconds+' 秒。'+(handOnly&&!board.creative?'9:16 竖屏，生活实拍感。':board.scene),
    board.shoot.lock,
    ...(g.visualNotes||[]),
    (board.item?.supplement&&g.side==='reverse'?
      '本段从第一帧起戴好另一面。保留图一帽型、针织纹理和同一图案，仅将图一底色与图案的深浅颜色互换，整段固定。':
      '商品以第一张商品图为准，锁定形状、材质、颜色和可见标识。')+
      (board.item?.kind==='hat'?'转身只展示佩戴轮廓，未见区域不增加图案、文字或装饰。不要把正面图案复制到脑后。':'禁止改字、补画背面或增加同款。')+
      (g.images.length>1?'第二张商品图仅补充本款可见细节。':'')+portrait,
    motion?'视频1「动作示范」只参考抬手、转身等上身轨迹、构图和节奏，由人物图中的人完成分镜动作。忽略与商品无关的手势，遮挡和缺失的部分按文字自然补全。禁止出现示意人形、色块和关节标记。'+motion.camera:'',
    guide?'「动作参考」图仅参考'+guide.topic+'的姿态、取景和商品轮廓。忽略其中人物身份、服装、商品配色、文字和其他物品，不复用原画面。':'',
    board.item&&g.from>0&&lead?'接续开场「'+lead+'」，用动作回应。':'',
    g.continuity,
    rhythm.length?'节奏参考　'+[...new Set(rhythm)].join('，')+'。':'',
    audio,
    lines.some(l=>l.includes('画意「'))?'画意对应后期旁白，只指导动作，不朗读、不排字。':'',
    ...(board.item?lines:g.parts),g.finish||'动作衔接，末尾停稳。',
    '保持动作顺序和落点，可自然调整'+(face?'微表情、':'')+'构图和运镜速度。画面铺满竖屏，禁止上下横幅、分区排版、标题、贴纸、促销字、字幕和水印。'
  ].filter(Boolean).join('\n');
}

export function libtvPrompt(board,index,{sync=!!board.item,attachGuide=false,guideTime,motion,detailCrop}={}) {
  const g=windowFor(board,index);
  if(!g&&board.shoot)return '本版全部为本地画面或待补实拍，没有需生成的片段。';
  if(board.replica)return g.prompt;
  if(g?.ai&&board.shoot&&index>=0){
    const guide=attachGuide&&g.guides?.find(f=>f.time===(guideTime??g.guide.time));
    return renderBrief(board,g,sync,guide,motion)+(detailCrop?
      '\n「结构局部」仅参考部件连接与轮廓，不能改变图一款式、配色或比例，不照搬背景。':'');
  }
  if(g.action)return [(board.casting?.mode==='pov'?'第一人称视角。':'')+'竖屏 9:16，5 秒，固定近景，一镜到底。首帧看清商品，第一秒开始动作。',g.action,
    '按图一保留商品颜色、形状和标识，不重绘标签。最后一秒停稳。无字幕、价格、配音和人脸。'].join('\n');
  if(g.ai)return productionPrompt(board,g);
  return [board.product+'，'+g.seconds+' 秒。'+board.scene,
    '参考图只用于商品外观，保留包装颜色和轮廓。不要重绘标签或展示看不到的一面。不要添加价格、字幕、促销贴纸或配音。',
    ...g.parts.map(line=>line.replace('切到已核实的规格信息卡','保持商品实物完整入镜')),
    '全屏实拍，无上下横幅或标题卡，末尾稳住机位。'].join('\n');
}

export function mountLibTV(root,{taskId,assets,token,projects,frames,media=[],sourceAssets=assets,concept=0,readEdit,onMedia=()=>{}}) {
  const photos=assets.filter(a=>a.kind==='image'&&a.category!=='单包正面'&&!a.conflict&&canReference(a)&&['owned','licensed','preview'].includes(a.rights));
  const cropSources=sourceAssets.filter(a=>a.category!=='单包正面'&&canCrop(a));
  const history=projects||[];
  root.innerHTML=`<summary>LibTV · Seedance 2.0 Mini <span><span data-status></span></span></summary>
    <p data-preflight role="status"></p>
    <div class="brief-between libtv-account"><span data-sound></span>
      <details><summary>账号与连接</summary><div class="script-actions">
        <button type="button" class="button secondary small" data-login>登录 LibTV</button>
        <button type="button" class="button secondary small" data-check>检查连接</button>
      </div></details></div>
    <details data-route-box><summary data-route-title></summary><div data-route></div></details>
    <div class="libtv-settings">
      <label>生成片段<select data-segment></select></label>
      <label>分辨率<select data-size><option value="480p">480p 试片</option><option value="720p">720p 成片</option></select></label>
    </div>
    <p data-estimate></p>
    <details class="cost-options"><summary>调整积分估值</summary><div class="libtv-settings">
      <label>每秒积分估值<input data-rate-box type="number" min="0" step="any" value="8"></label>
      <label>每百积分（元）<input data-cost type="number" min="0" step="any" value="4.4"></label>
    </div>
    <p class="board-meta">按标准月卡 66 元 / 1500 积分试算，默认图片参考、一次通过。480p 和 720p 暂估每秒 8 和 16 积分。可按画布报价修改，实际扣费以 LibTV 为准。</p></details>
    <div data-media></div>
    <details data-motion-pack hidden>
      <summary>提取无脸动作示范 <small data-motion-picked></small></summary>
      <p>从原片在本机提取肩、肘、腕和头部方向，按本段分镜重排。橙点是手腕，不含手指、商品、原声和原画面。先核对遮挡和无关动作。</p>
      <button type="button" class="button secondary small" data-motion-preview>提取本段动作（不上传）</button>
      <p data-motion-status role="status"></p>
      <div data-motion-result hidden>
        <video controls muted loop playsinline width="180" data-motion-video></video>
        <a download="动作示范.mp4" data-motion-download>保存本段示范</a>
        <label><input type="checkbox" data-attach-motion> 已核对动作和使用授权，创建草稿时仅附加该示范视频，不附加对标帧。混合参考按画布报价，仍需平台审核。</label>
      </div>
    </details>
    <details data-detail-crop hidden></details>
    <details data-guide-pack hidden>
      <summary>比对主对标原帧 <small data-guide-picked></small></summary><span data-frame-title></span>
      <p>可点选本段其他画面。含真人的帧建议留在本地，按动作和角度重拍。素材预检通过后，LibTV 仍会在生成时审核人物。</p>
      <div class="guide-options" data-guide-image></div>
      <label><input type="checkbox" data-attach-guide> 已核对画面和人物授权，创建草稿时附上选中帧。未勾选时仅在本地比对。</label>
    </details>
    <div class="libtv-gallery">${photos.map((a,i)=>`<div>${thumbnail(a,taskId)}
      <label><input type="checkbox" data-img="${i}"> 图 ${i+1}${a.crop&&(a.crop.w<1||a.crop.h<1)?' · 裁切':''}${a.rights==='preview'?' · 待授权':''}</label></div>`).join('')}</div>
    <p data-photo-note class="board-meta">${photos.length?'选择 1–3 张同款图。点击可看原图，上传按缩略图范围裁切。':'暂无可直接选用的原图。'}最终台词会随提示词提交，请核对借用文案。不会上传对标视频、原声音频或商品链接。切换片段或修改分镜将刷新提示词。</p>
    <div data-person-pack hidden>
      <div class="shoot-pics" data-person-images></div>
      <label><input type="checkbox" data-person-consent> 已核对人物形象和授权，同意将所示人物图用于本次 LibTV 画布。人物图需通过平台审核。</label>
    </div>
    <details class="prompt-review"><summary>核对本段提示词 <small data-instruction-tip>随分镜编辑同步更新</small></summary>
      <label class="field"><textarea aria-label="发送到 LibTV 的提示词" rows="6" maxlength="3000" data-prompt></textarea></label>
      <button type="button" class="text-link" data-copy>复制提示词</button>
    </details>
    <label><input type="checkbox" data-consent> 已确认商品图主体完整、同款且无广告水印，已核对文字，<span data-side-consent hidden>并核对过本款另一面的图案与配色，</span>有权上传至 LibTV 个人画布用于 AI 生成。</label>
    <div class="script-actions"><button type="button" class="button secondary" data-test-pack>预检素材（不上传）</button>
      <button type="button" class="button primary" data-send disabled>创建画布草稿</button></div>
    <p data-message role="status">预检将检查账号、模型和本地文件。创建草稿后在画布确认积分并手动生成。</p>
    <div data-history></div>`;
  const get=k=>root.querySelector('[data-'+k+']');
  const segment=get('segment'),size=get('size'),rate=get('rate-box'),cost=get('cost'),prompt=get('prompt');
  const boxes=[...root.querySelectorAll('[data-img]')];
  const attach=get('attach-guide');
  const attachMotion=get('attach-motion');
  let displayedGroup,guideTime,motion,detailDigest;
  const detail=mountDetailCrop(get('detail-crop'),()=>{
    if(detail.current())attach.checked=attachMotion.checked=false;
    resetConsent();checked='';prompt.value=referencePrompt();update();
  });
  function clearMotion(){
    motion=undefined;
    attachMotion.checked=false;
    get('motion-result').hidden=true;
    get('motion-status').textContent='';
    get('motion-download').removeAttribute('href');
    const video=get('motion-video');
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  function showGuide(g){
    displayedGroup=g;
    get('motion-pack').open=get('guide-pack').open=false;
    detail.show(g.cropFrames,frames);
    clearMotion();
    get('motion-pack').hidden=!(board.item?.followSource||board.item?.guideSource)||!g.portraits?.length;
    guideTime=undefined;
    const guide=g.guide;
    const title=get('frame-title');
    title.textContent='';
    get('side-consent').hidden=!board.item?.supplement;
    attach.checked=false;
    attach.disabled=true;
    get('guide-pack').hidden=!guide;
    const box=get('guide-image');
    box.replaceChildren();
    if(!guide)return;
    box.textContent='正在读取本地补图…';
    frames?.then(windows=>{
      if(displayedGroup!==g)return;
      box.replaceChildren();
      const select=entry=>{
        guideTime=entry.time;
        title.textContent=entry.time+' 秒 · '+entry.topic;
        for(const el of box.children)el.setAttribute('aria-pressed',String(el.dataset.time===String(guideTime)));
      };
      for(const entry of [...g.guides].sort((a,b)=>a.time-b.time)){
        const frame=windows?.[entry.beat]?.find(f=>f.time===entry.time);
        if(!frame?.thumb)continue;
        const button=document.createElement('button'),img=document.createElement('img');
        img.src='data:image/jpeg;base64,'+frame.thumb;
        img.alt=entry.topic;
        button.type='button';button.dataset.time=entry.time;
        button.append(img,entry.time+' 秒');
        button.onclick=()=>{
          if(busy||guideTime===entry.time)return;
          select(entry);attach.checked=false;resetConsent();checked='';
          prompt.value=referencePrompt();message('已换参考帧。当前仅本地比对。');update();
        };
        box.append(button);
      }
      if(!box.children.length){box.textContent='本地参考帧缺失或已更新，可重新编排或仅按动作重拍。';return;}
      select(g.guides.find(f=>windows?.[f.beat]?.some(s=>s.time===f.time&&s.thumb)));
      attach.disabled=busy;
    });
  }
  let board, busy=false, connected=false, blocked=false, checked='';
  const group=()=>windowFor(board,+segment.value);
  const portrait=()=>{
    const photos=group()?.portraits;
    if(!photos?.length)return;
    const {mode,person}=board.casting;
    return {mode,id:person.id,version:person.version,photos};
  };
  const resetConsent=()=>{get('consent').checked=false;get('person-consent').checked=false;};
  let recovery;
  const ids=()=>[...(board?.item?group().images:recovery?.imageId()?[recovery.imageId()]:boxes.filter(box=>box.checked).map(box=>photos[box.dataset.img].id).sort((a,b)=>Number(b===board?.shoot?.baseId)-Number(a===board?.shoot?.baseId))),...(recovery?.frameId()?[recovery.frameId()]:[])];
  const fingerprint=()=>JSON.stringify([segment.value,prompt.value,size.value,ids(),portrait(),group()?.direct,detail.current(),attach.checked?guideTime:null,attachMotion.checked?motion?.digest:null]);
  function message(s){get('message').textContent=s;}
  function links(){
    get('history').replaceChildren(...history.slice(0,5).map(item=>{
      const a=document.createElement('a');
      a.href='https://www.libtv.com/canvas?projectId='+encodeURIComponent(item.uuid);
      a.target='_blank';a.rel='noopener noreferrer';
      a.textContent=(item.ready?'打开画布':'检查未完成的画布')+(item.motion?' · 动作迁移':'')+' · '+(item.rangeLabel?item.rangeLabel+' · ':'')+item.seconds+' 秒 · '+item.resolution+' · '+new Date(item.createdAt).toLocaleString();
      return a;
    }));
  }
  function update(){
    if(!board)return;
    const count=ids().length;
    const packSelected=!!recovery?.imageId();
    get('media').querySelector('[data-mix]').title=blocked?'请核对分镜与主对标，或等本轮制作完成。':'';
    get('photo-note').hidden=!!board.item||packSelected;
    get('media').querySelector('[data-mix]').disabled=busy||blocked;
    root.querySelector('.libtv-gallery').hidden=!!board.item||!!recovery?.imageId();
    for(const box of boxes)box.disabled=busy||!!recovery?.imageId()||(!box.checked&&count>=3);
    for(const el of [prompt,segment,size,get('consent'),get('login'),get('check')])el.disabled=busy;
    const selected=board.item?group().images.map(id=>assets.find(a=>a.id===id)).filter(Boolean):packSelected?media.filter(a=>a.id===recovery.imageId()):photos.filter((a,i)=>boxes[i].checked);
    const details=selected.map(a=>[a.profile?.color,a.profile?.spec].filter(Boolean).join(' ')).filter(Boolean);
    const plannedBase=assets.find(a=>a.id===board.shoot?.baseId);
    const mismatch=group().problems?.find(x=>/不一致|口播过长/.test(x))||
      (group().lines&&plannedBase&&selected.some(a=>!compatible(plannedBase,a))?'所选图片与分镜基准款式不一致':'');
    const issue=board.issues?.[0]||mismatch||group().direct&&!portrait()&&'对镜口播需要人物参考图'||prompt.value.length>3000&&'提示词超过 3000 字，请精简'||(blocked?'请核对分镜、主对标或等待制作完成':!selected.length?
      (board.item?materialGap(sourceAssets):photos.length?'请选择商品图':media.some(a=>a.category==='单包正面'&&!validPack(a,cropSources))?'旧裁图未通过当前检查，请重新裁图或补充同款图':cropSources.length?'缺干净参考图，展开本地裁图或补充同款图':'请补充同款商品图'):
      count>3?'含末帧最多 3 张':selected.some(a=>selected.some(b=>!compatible(a,b)))?'颜色或规格不一致，请改选同款':
      !prompt.value.trim()?'请填写提示词':group().seconds<4||group().seconds>15?'请选择 4–15 秒片段':'');
    for(const el of root.querySelectorAll('[data-pack],[data-frame]'))el.disabled=busy;
    const needsPerson=portrait()&&!get('person-consent').checked;
    const prepared=connected&&checked===fingerprint();
    const stage=issue||(!prepared?'待预检':!get('consent').checked?'待核对授权':needsPerson?'待核对人物授权':'可创建草稿');
    get('status').textContent=group().seconds+' 秒 · '+stage;
    get('motion-picked').textContent=attachMotion.checked?'已选，将随草稿上传':'可选';
    get('guide-picked').textContent=attach.checked?'已选，将随草稿上传':'默认仅本地';
    const shoot=root.closest('[data-script-editor]')?.querySelector('[data-shoot]');
    for(const btn of shoot?.querySelectorAll('[data-range][data-source="ai"]')||[]){
      btn.setAttribute('aria-pressed',String(board.shoot.segments[+btn.dataset.range]===group()));
    }
    get('sound').textContent=group().direct?'9:16 · 同步普通话 · 先检查有声能力':board.replica&&board.replica.post?.mode!=='voice'?'9:16 · 音效后配':'9:16 · 无声画面 · 旁白后配';
    get('preflight').textContent=[group().action?'单动作试片仅验证外观和动作。':'',group().direct&&'保留模型原声，回收后逐句核对口型。',issue||
      ('商品图 '+selected.length+' 张'+(details.length?' · '+details.join('、'):'')+(portrait()?' · 人物图 '+portrait().photos.length+' 张':'')+(detail.current()?' · 对标局部 1 张':'')+(recovery.frameId()?' · 上一段末帧':''))].filter(Boolean).join(' ');
    get('person-consent').disabled=busy;
    get('motion-preview').disabled=busy||blocked;
    get('detail-crop').inert=busy;
    attachMotion.disabled=busy||!motion;
    attach.disabled=busy||!get('guide-image').querySelector('img');
    get('test-pack').disabled=busy||!!issue;
    get('send').disabled=busy||!!issue||!prepared||!get('consent').checked||!!needsPerson;
    const quote=seconds=>{
      const points=Math.ceil(seconds*Number(rate.value));
      return points+' 积分'+(Number(cost.value)>0?'（约 ¥'+(points*Number(cost.value)/100).toFixed(2)+'）':'');
    };
    const hybrid=+segment.value<=-2;
    const all=hybrid?productionPlan(board).filter(p=>p.ai).reduce((sum,p)=>sum+p.end-p.from,0):board.edit.groups.reduce((sum,g)=>sum+g.seconds,0);
    get('estimate').textContent=attachMotion.checked?'已选混合参考，图片模式估价不适用。请在画布核对积分。':Number(rate.value)>0?'本段 '+quote(group().seconds)+(hybrid?' · 混剪共生成 ':(+segment.value===-1||group().action)?' · 另做全片 ':' · 全片 ')+all+' 秒 '+quote(all):'请填入预计每秒消耗的积分。';
  }
  function refill(){
    prompt.readOnly=!!board.item;
    if(!board.item)prompt.closest('details').open=true;
    get('instruction-tip').hidden=!board.item;
    delete prompt.dataset.edited;
    recovery.select(productionPlan(board),+segment.value,group(),board);
    showGuide(group());
    prompt.value=referencePrompt();
    resetConsent();
    const person=portrait();
    get('person-pack').hidden=!person;
    const images=get('person-images');
    images.replaceChildren();
    if(person){
      for(const [i,key] of person.photos.entries()){
        const img=document.createElement('img');
        img.src=photoUrl(key);img.alt=i?'人物侧面':'人物正面';
        images.append(img);
      }
      images.append(board.casting.person.name+' · v'+person.version+' · '+person.photos.length+' 张人物参考图');
    }
    message('检查本段素材和提示词，预检不会上传图片。');
    const bound=board.rows.filter(r=>r.start<group().end&&r.end>group().from).map(r=>r.asset?.id);
    const rank=a=>a.id===base?.id?50:group().ai&&a.category===group().role?20:(bound.includes(a.id)?10:0)+(a.category==='商品全貌'?5:a.category==='包装细节'?2:0);
    const base=chooseBase(photos);
    const planned=group().images?.map(id=>photos.find(a=>a.id===id)).filter(Boolean);
    const best=planned||photos.filter(a=>compatible(base,a)).sort((a,b)=>rank(b)-rank(a)).slice(0,board.type==='A'?2:1);
    boxes.forEach((box,i)=>box.checked=best.includes(photos[i]));
    update();
  }
  function referencePrompt(){
    let text=libtvPrompt(board,+segment.value,{sync:true,detailCrop:detail.current(),attachGuide:attach.checked,guideTime,motion:attachMotion.checked?motion:null});
    if(!board.item&&recovery.imageId())text=text.replace('只取参考图正中间的深蓝色单包','只使用图一的单包外观');
    if(recovery.frameId())text+=frameNote(ids().length);
    return text;
  }
  async function request(action) {
    if(busy||!board)return;
    const sentBoard=board,sentGroup=group(),signature=fingerprint();
    if(action==='draft'&&checked!==signature)return;
    if(action==='preflight'){checked='';detailDigest=undefined;}
    const payload=action==='motion'?{action,concept,group:+segment.value,variant:board.variant,edit:readEdit(),previewToken:token}:
      ['draft','preflight'].includes(action)?{action,slot:+segment.value<=-2?-2-(+segment.value):null,ids:ids(),seconds:group().seconds,resolution:size.value,
      ...(board.item?{concept,group:+segment.value,variant:board.variant,edit:readEdit()}:{}),
      ...(attachMotion.checked?{motionDigest:motion.digest,motionConfirmed:true}:{}),
      ...(detail.current()?{detailCrop:detail.current(),detailConfirmed:true,detailDigest}:{}),
      ...(attach.checked?{attachGuide:true,guideTime,guideConfirmed:true}:{}),
      prompt:prompt.value,previewToken:token,confirmed:get('consent').checked,
      delivery:group().direct?'sync':'voice',portrait:portrait(),portraitConfirmed:get('person-consent').checked}:{action};
    busy=true;update();
    if(action==='motion')get('motion-status').textContent='正在读取主对标并在本机提取动作，首次需要一些时间…';
    else message(action==='preflight'?'正在核对 Mini 参数并在本地准备图片…':action==='draft'?'正在创建草稿，请勿重复提交。':action==='login'?'请在浏览器中完成 LibTV 授权。':'正在检查账号与 Mini 参数…');
    try{
      const response=await fetch('/api/video-production/'+encodeURIComponent(taskId)+'/libtv',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'操作未完成，请检查 LibTV。');
      if(action==='preflight')detailDigest=data.prepared?.detail?.digest;
      if(action==='motion'){
        if(sentGroup!==group()||sentBoard!==board)return;
        motion=data.motion;
        const url='data:video/mp4;base64,'+motion.video;
        get('motion-video').src=url;
        get('motion-download').href=url;
        get('motion-result').hidden=false;
        get('motion-status').textContent='上身检出 '+motion.body+'% · 双腕同时检出 '+motion.wrists+'%。'+motion.camera+
          (motion.wrists<85?' 遮挡较多，建议重点核对手势。':'')+' 仅本地预览。';
        return;
      }
      connected=true;
      if(action==='preflight'&&data.prepared&&sentBoard===board)checked=signature;
      if(data.project){
        const prior=history.findIndex(d=>d.uuid===data.project.uuid);
        if(prior>=0)history.splice(prior,1);
        history.unshift(data.project);links();recovery.afterDraft();
        message(data.warning||'草稿已就绪，请打开画布检查素材、时长及积分后手动生成。');
      }else{
        const info=data.prepared;
        const account=data.accountSuffix?'（尾号 '+data.accountSuffix+'）':'';
        message('LibTV 已连接'+account+'，Mini 参数已核对。'+(info?
          (board!==sentBoard?'分镜已变化，请重新预检。':'预检通过 · '+info.resolution+' · '+info.seconds+' 秒 · 商品或场景图 '+info.images+' 张'+(info.detail?' · 结构局部 1 张 '+info.detail.width+' × '+info.detail.height:info.motion?' · 动作视频 1 条':info.guide?' · 动作参考 1 张':'')+' · 人物图 '+info.portraits+' 张。未上传，平台审核以画布为准。'):
          '创建草稿不会自动生成视频。'));
      }
    }catch(e){
      if(action==='motion'){
        if(sentGroup===group())get('motion-status').textContent=e.message;
        return;
      }
      connected=false;message(e.message+(action==='draft'?' 如已提交，请检查个人画布后再试。':''));}
    finally{busy=false;resetConsent();update();}
  }
  get('motion-preview').onclick=()=>{
    clearMotion();checked='';prompt.value=referencePrompt();request('motion');
  };
  get('login').onclick=()=>request('login');
  get('check').onclick=()=>request('check');
  get('test-pack').onclick=()=>request('preflight');
  get('send').onclick=()=>request('draft');
  get('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(prompt.value);message('提示词已复制。');}
    catch{prompt.select();message('请手动复制选中文字。');}
  };
  segment.onchange=refill;
  size.onchange=()=>{rate.value=size.value==='480p'?8:16;resetConsent();message('分辨率已变化，可重新预检。');update();};
  root.oninput=e=>{
    if(e.target===attachMotion){
      if(attachMotion.checked){attach.checked=false;detail.clear();}
      resetConsent();checked='';prompt.value=referencePrompt();
      message(attachMotion.checked?'已选择动作示范，请预检混合参考。':'动作示范仅在本地查看。');
    }
    if(e.target===attach){if(attach.checked){attachMotion.checked=false;detail.clear();}resetConsent();checked='';prompt.value=referencePrompt();message(attach.checked?'已附上动作参考帧，请重新预检。':'仅在本机比对，请重新预检。');}
    if(e.target===prompt||boxes.includes(e.target)){resetConsent();if(board.item&&boxes.includes(e.target))prompt.value=referencePrompt();message('内容已变化，可重新预检。');}
    update();
  };
  links();
  recovery=mountMedia({host:get('media'),onMedia,taskId,photos,cropSources,media,concept,history,token,onChange:()=>{
    if(!board||!recovery)return;
    resetConsent();
    message('参考图已变化，可重新预检。');
    if(!prompt.dataset.edited)prompt.value=referencePrompt();
    update();
  }});
  prompt.addEventListener('input',()=>prompt.dataset.edited='1');
  return (next,disabled)=>{
    blocked=disabled;
    const groups=next.edit.groups;
    if(!groups.length){
      get('consent').checked=false;get('send').disabled=true;
      root.hidden=true;board=null;return;
    }
    root.hidden=false;
    const previous=board;
    board=next;
    if(previous&&previous.edit.groups.length&&previous.variant===next.variant&&JSON.stringify(previous.rows)===JSON.stringify(next.rows)&&JSON.stringify(previous.shoot)===JSON.stringify(next.shoot)){update();return;}
    const plan=productionPlan(next);
    const hybrid=plan.some(p=>p.parts);
    get('route-box').hidden=!!next.item;
    get('route-title').textContent=hybrid?'推荐混剪 · 3 段模型画面 + 3 段本地素材 · 查看配套口播':'查看逐镜制作建议';
    get('route').replaceChildren(...plan.map(part=>{
      const line=document.createElement('p');
      line.textContent=part.from+'–'+part.end+' 秒 · '+(part.ai?'AI · ':'')+part.label+' · '+part.role+(part.voice?' ｜ '+part.voice:'');
      return line;
    }));
    if(hybrid){
      const note=document.createElement('p');
      note.textContent='独立混剪方案，保留原脚本。回收前两段后可在本机合成，第三段可选用抽纸末帧。';
      get('route').prepend(note);
    }
    const trial=next.total>5&&!next.shoot;
    const previousIndex=previous?segment.value:'0';
    const i=Math.max(trial?-1:0,Math.min(+segment.value,groups.length-1));
    segment.replaceChildren(...groups.map((g,j)=>new Option('第 '+(j+1)+' 段 · '+g.from+'–'+g.end+' 秒',j)));
    if(trial)segment.prepend(new Option('前 5 秒试片',-1));
    const action=!next.item&&next.total>5&&(!board.casting||['hands','pov'].includes(board.casting.mode))&&trialAction(board.product);
    if(action)segment.prepend(new Option('单动作试片 · 5 秒（独立于脚本）',actionTrial));
    if(hybrid)segment.prepend(...plan.flatMap((part,j)=>part.parts?[new Option('混剪 '+part.from+'–'+part.end+' 秒 · '+part.label,-2-j)]:[]));
    const preferred=action&&(!previous&&!board.shoot||+previousIndex===actionTrial)?actionTrial:hybrid&&!previous&&!board.shoot?-2:hybrid&&+previousIndex<=-2?previousIndex:i;
    segment.value=String(preferred);
    if(segment.selectedIndex<0)segment.value='0';
    refill();
  };
}

// A separate edit proposal keeps the saved script and its timing intact.
export function productionPlan(board){
  const hanging=/挂抽|悬挂.*抽纸|挂式抽纸/.test(board.product);
  const demo=(!board.casting||board.casting.mode==='hands')&&hanging&&board.type==='B'&&board.total===30&&/台面/.test(board.scene);
  if(demo&&!board.item)return [
    {label:'场景亮相',from:0,end:5,role:'商品全貌',ai:true,voice:'台面小，纸巾一定要放桌上吗？',
      parts:['0–2 秒　台面高度近景，白杯旁只有很窄的空位。第一秒画面上方已能看到挂抽的下缘。','2–5 秒　镜头缓慢上移，展示已挂在杯子左上方的单包挂抽，包装正面朝镜头，底部露出一点白纸。']},
    {label:'单手抽纸',from:5,end:10,role:'商品全貌',ai:true,voice:'挂在手边，往下一拉就能取纸。',
      parts:['0–1 秒　单包挂抽已挂在白杯左上方，底部抽口露出一小截白纸。固定近景。','1–4 秒　一只右手从下方入镜，拇指食指捏住纸端，向下抽出一张白纸，包装留在原位，杯子不动。','4–5 秒　手持抽出的纸离开画面，抽口保留下一张纸的边缘。全程一镜到底。']},
    {label:'空间关系',from:10,end:15,role:'商品全貌',ai:true,voice:'挂之前先比一下，手肘别碰到杯子。',
      parts:['0–5 秒　侧面中景，单包挂抽挂在白杯左上方。手向抽口伸去后停下，镜头缓慢拉远，露出台面空位。']},
    {label:'本地推近包装正面',from:15,end:20,role:'商品全貌',voice:'这款是'+board.product+'。'},
    {label:'本地裁切包装细节',from:20,end:25,role:'包装细节',voice:'先看每包抽数，再看一箱有几包。'},
    {label:'本地商品图收尾',from:25,end:30,role:'商品全貌',voice:'量好家里的空位，再选适合自己的规格。'}
  ];
  if(board.shoot)return board.shoot.segments.map(g=>({from:g.from,end:g.end,ai:g.ai,label:g.label,role:g.direct?'对镜口播':'画外音',
    voice:g.lines.map(l=>l.text).join(' ')}));
  return (board.rows||[]).map(r=>{
    const ai=r.role==='使用场景'&&r.asset?.kind!=='video'&&board.type!=='A';
    return {from:r.start,end:r.end,role:r.role,ai,label:ai?'模型演示':r.asset?.kind==='video'?'本地实拍剪辑':r.role==='核对资料'?'本地原图':'本地图片运镜'};
  });
}

export function productionPrompt(board,part){
  const specific=/维达.*线条小狗/.test(board.product)?
    '只取参考图正中间的深蓝色单包，保留顶部挂孔、白色品牌标记和下方插画。排除外箱、周围其他包装、赠品和广告背景。':'只展示参考图中的一包商品，保留真实外观。';
  return [board.product+'，5 秒，竖屏 9:16。自然侧光，浅色墙，窄洗手台，白杯固定在台面右侧。',specific,
    ...part.parts,'不添加价格、文字、字幕或配音。包装不变形，不新增标识。不出现人脸。'].join('\n');
}


// Local media is task-scoped. Only an explicit draft submission can upload it.
const cropMarkup=`    <details data-editor><summary>本地裁图 · 提取同款商品</summary>
      <div class="pack-picker"><canvas width="360" height="360" aria-label="拖动框选商品"></canvas>
        <div><label>商品原图<select data-source></select></label>
        <p>在左图拖动，框住完整商品，避开人物、广告文字和其他款式。可重复框选。</p>
        <canvas width="140" height="208" data-preview></canvas>
        <button type="button" class="button secondary small" data-crop>检查并保存裁图</button><p role="status" data-crop-status></p></div></div>
    </details>
`;

export function mountPackCrop(host,{sources,url,post,saved}){
  host.innerHTML=cropMarkup;
  const get=k=>host.querySelector('[data-'+k+']');
  const candidates=sources.filter(a=>a.category!=='单包正面'&&canCrop(a));
  if(!candidates.length){host.hidden=true;return;}
  candidates.forEach((a,i)=>get('source').add(new Option('图 '+(i+1)+' · '+a.category,a.id)));
  bindCrop({host,get,url,post,saved});
}

function bindCrop({host,get,url,post,saved,busy=()=>{}}){
  let working=false;
  const canvas=host.querySelector('canvas'),preview=get('preview');
  let img,rect,start;
  const draw=()=>{
    const ctx=canvas.getContext('2d'),p=preview.getContext('2d');
    const {x,y,w,h}=rect;
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(x,y,w,h);
    ctx.fillStyle='#05183599';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.putImageData(pixels,x,y);
    p.clearRect(0,0,140,208);
    const k=Math.min(140/w,208/h);
    p.drawImage(canvas,x,y,w,h,(140-w*k)/2,(208-h*k)/2,w*k,h*k);
    ctx.lineWidth=2;ctx.strokeStyle='#40fada';ctx.strokeRect(x,y,w,h);

  };
  get('source').onchange=()=>{
    img=new Image();rect=null;start=null;get('crop-status').textContent='';
    const current=img;
    get('crop').disabled=true;
    canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    preview.getContext('2d').clearRect(0,0,140,208);
    if(!get('source').value)return;
    img.onload=()=>{
      if(current!==img)return;
      canvas.height=Math.round(360*img.height/img.width);
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0,360,canvas.height);
      rect=!get('hybrid')||get('hybrid').hidden?{x:0,y:0,w:360,h:canvas.height}:suggestPack(ctx.getImageData(0,0,360,canvas.height));
      draw();get('crop').disabled=false;
    };
    img.src=url(get('source').value);
  };
  const point=e=>{
    const b=canvas.getBoundingClientRect();
    return {x:Math.max(0,Math.min(canvas.width,Math.round((e.clientX-b.left)/b.width*canvas.width))),
      y:Math.max(0,Math.min(canvas.height,Math.round((e.clientY-b.top)/b.height*canvas.height)))};
  };
  canvas.onpointerdown=e=>{
    if(!rect)return;
    start=point(e);canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!start||!rect)return;
    const {x,y}=point(e),w=Math.abs(x-start.x),h=Math.abs(y-start.y);
    if(w<4||h<4)return;
    rect={x:Math.min(x,start.x),y:Math.min(y,start.y),w,h};draw();
  };
  canvas.onpointerup=canvas.onpointercancel=()=>{start=null;};
  get('source').onchange();
  get('crop').onclick=async()=>{
    if(!rect||working)return;
    working=true;busy(true);get('crop').disabled=true;get('source').disabled=true;get('crop-status').textContent='正在本地处理裁图…';
    const crop={x:rect.x/360,y:rect.y/canvas.height,w:rect.w/360,h:rect.h/canvas.height};
    try{
      const {entries}=await post({action:'crop',id:get('source').value,crop});
      saved(entries);
      get('crop-status').textContent='';get('editor').open=false;
    }catch(e){get('crop-status').textContent=e.message;}
    finally{working=false;busy(false);get('crop').disabled=false;get('source').disabled=false;}
  };
}

function mountMedia({host,photos,cropSources,history,media,token,taskId,concept,onChange,onMedia}){
  const base='/api/video-production/'+encodeURIComponent(taskId);
  const url=id=>base+'/assets/'+encodeURIComponent(id);
  host.innerHTML=`
    <details data-recovered><summary>回收画布成片</summary>
    <div class="brief-between"><b>画布成片</b><button class="button secondary small" type="button" data-sync>回收画布视频</button></div>
    <div data-clips class="clip-row"></div>
    <p class="board-meta" data-sync-status role="status"></p>
    </details>
    ${cropMarkup}
    <div class="libtv-settings">
      <label>商品裁图<select data-pack></select></label>
      <label>衔接场景<select data-frame></select></label>
    </div>
    <div data-picks class="clip-row"></div>

    <details data-hybrid hidden>
      <summary>合成 30 秒审片稿 · 本地配音和字幕</summary>
      <div class="libtv-settings">
        <label>开场<select data-slot="0"></select></label>
        <label>抽纸<select data-slot="1"></select></label>
        <label>挂位<select data-slot="2"></select></label>
        <label>收尾商品图<select data-hero></select></label>
      </div>
      <div data-lines></div>
      <p>使用上方商品裁图。第 3 段可用抽纸末帧，后 15 秒用商品图。只在本机合成，不消耗积分。</p>
      <button class="button primary" type="button" data-mix>制作 30 秒审片稿</button>
      <p role="status" data-mix-status></p>
    </details>`;
  const get=k=>host.querySelector('[data-'+k+']');
  const slots=[...host.querySelectorAll('[data-slot]')];
  const post=async payload=>{
    const r=await fetch(base+'/libtv',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result=await r.json();
    if(!r.ok)throw new Error(result.error||'操作未完成。');
    return result;
  };
  function fill(select,items,placeholder,prefer,format){
    const current=select.value;
    select.replaceChildren(new Option(placeholder,''),...items.map((a,i)=>new Option(format(a,i),a.id)));
    select.value=items.some(a=>a.id===current)?current:prefer?.id||'';
  }
  const photoName=(a,i)=>'图 '+(i+1)+' · '+(a.category||'待核对');
  const hero=photos.find(a=>a.category==='商品全貌')||photos[0];
  get('editor').hidden=!cropSources.length;
  fill(get('source'),cropSources,'选择商品图',hero||cropSources[0],photoName);
  fill(get('hero'),photos,'选择商品图',hero,photoName);
  const root=host.closest('[data-libtv]');
  let syncing=false,working=false,timer,attempts=0;
  const imageId=()=>get('pack').value;
  const frameId=()=>get('frame').value;
  const clips=()=>media.filter(a=>a.kind==='video'&&!a.conflict).sort((a,b)=>(a.slot??99)-(b.slot??99));
  const link=(id,label)=>{
    const a=document.createElement('a');a.href=url(id);a.target='_blank';a.rel='noopener';
    const img=document.createElement('img');img.src=a.href;img.alt=label;
    a.append(img,document.createTextNode(label));return a;
  };
  let current;
  function picks(){
    const images=current?current.group.images.map((id,i)=>link(id,i?'同款补充图':'外观基准图')):
      imageId()?[link(imageId(),'商品裁图')]:[];
    if(frameId())images.push(link(frameId(),'场景末帧'));
    get('picks').replaceChildren(...images);
    onChange();
  }
  function alignFrames(){
    const {board,group}=current;
    const prev=board.shoot.segments[group.index-1];
    const last=!group.reset&&prev?.ai&&takeDescription(board,prev);
    const frames=last?media.filter(a=>a.category==='场景末帧'&&!a.conflict&&a.take===last):[];
    const select=get('frame');
    select.replaceChildren(new Option('不使用末帧',''),...frames.map((a,i)=>new Option('上一段末帧 '+(i+1),a.id)));
    select.closest('label').hidden=!frames.length;
    select.value=frames[0]?.id||'';
    get('pack').closest('label').hidden=true;
    get('pack').value='';
  }
  function redraw(){
    const list=clips();
    get('clips').replaceChildren(...list.map((a,i)=>{
      const card=document.createElement('div'),video=document.createElement('video');
      video.src=url(a.id);video.preload='metadata';video.controls=true;video.playsInline=true;
      const still=media.find(s=>s.parent===a.id);
      if(still)video.poster=url(still.id);
      const label=document.createElement('a');
      label.href=video.src;label.download=a.category+'.mp4';label.textContent=(i+1)+' · '+a.category+' ↓';
      card.append(video,label);return card;
    }));
    const available=media.filter(a=>!a.conflict);
    const packs=available.filter(a=>validPack(a,cropSources));
    fill(get('pack'),packs,'使用下方原图',null,(a,i)=>'裁图 '+(i+1)+' · '+a.width+'×'+a.height);
    fill(get('frame'),available.filter(a=>a.category==='场景末帧'),'不使用末帧',null,a=>{
      const i=list.findIndex(c=>c.id===a.parent);
      return '片段 '+(i+1)+' · '+(list[i]?.category||'末帧');
    });
    slots.forEach((el,i)=>fill(el,list.filter(a=>a.duration>=4.9&&a.duration<=5.3&&a.height>a.width),
      i===2?'抽纸末帧示意':'选择 5 秒片段',list.find(a=>a.slot===i),(a)=>'片段 '+(list.indexOf(a)+1)+' · '+a.category));
    get('recovered').hidden=!list.length&&!history.some(d=>d.ready);
    get('pack').closest('label').hidden=!packs.length;
    if(current)alignFrames();
    get('sync').disabled=syncing||!history.some(d=>d.ready);
    if(!get('sync-status').textContent)get('sync-status').textContent=list.length?'已保存在本机。画布重新若进度不更新，请打开对应画布刷新状态后再次回收，不用重新生成。':'在 LibTV 生成后，点击回收画布视频可取回视频和末帧。';
    picks();
  }
  function merge(entries){
    for(const item of entries)if(!media.some(a=>a.id===item.id))media.unshift(item);
  }
  async function sync(manual=false){
    if(syncing||working||!root.isConnected)return;
    clearTimeout(timer);
    const pending=history.filter(d=>d.ready&&(manual||!clips().some(a=>a.project===d.uuid)));
    if(!pending.length)return;
    if(manual)attempts=0;
    syncing=true;get('sync').disabled=true;
    const status=get('sync-status');
    status.textContent='正在检查画布成片…';
    let waiting=0,issue='',received=0,idle=0,hasGuide=false;
    const progress=[];
    for(const project of pending){
      try{
        const result=await post({action:'sync',uuid:project.uuid});
        if(result.notStarted){idle++;hasGuide||=!!project.guide;}
        else if(result.waiting){
          waiting++;
          if(result.progress>0)progress.push((project.rangeLabel||'生成中')+' '+result.progress+'%');
        }
        else {merge(result.entries);received++;}
      }catch(e){issue=e.message;break;}
    }
    syncing=false;
    if(received){redraw();onMedia('sync');}
    get('sync').disabled=false;
    const poll=waiting&&++attempts<10&&!issue;
    status.textContent=[
      issue,'本机已有 '+clips().length+' 段视频。',
      waiting?waiting+' 张画布生成中。'+(progress.length?progress.join('、')+'。':'')+(poll?'稍后自动检查。':'若进度不更新，请打开对应画布刷新状态后再次回收，不用重新生成。'):'',
      idle?idle+' 张画布未检测到生成任务，请查看画布是否已提交或出现审核提示。':'',
      hasGuide?'如果对标人物帧未通过审核，可取消附图，保留本地动作参考。':''
    ].filter(Boolean).join(' ');
    if(poll)timer=setTimeout(()=>{if(root.open&&root.isConnected)sync();},20000);
  }
  get('sync').onclick=()=>sync(true);
  root.addEventListener('toggle',()=>{if(!root.open)clearTimeout(timer);});
  get('pack').onchange=get('frame').onchange=picks;
  get('mix').onclick=async()=>{
    const btn=get('mix'),status=get('mix-status');
    btn.disabled=true;status.textContent='正在准备混剪…';
    try{
      const payload={action:'mix',previewToken:token,concept,pack:imageId(),hero:get('hero').value,
        clips:slots.map(el=>el.value||null),lines:[...get('lines').querySelectorAll('input')].map(el=>el.value)};
      const result=await post(payload);
      status.textContent='已开始制作，请到制作版本查看。';
      host.dispatchEvent(new CustomEvent('hybrid-started',{bubbles:true,detail:result.version}));
    }catch(e){status.textContent=e.message;}
    finally{btn.disabled=false;onChange();}
  };
  bindCrop({host,get,url,post,busy:value=>{working=value;},saved:entries=>{
    merge(entries);redraw();get('pack').value=entries[0].id;picks();onMedia('crop',entries[0]);
    get('sync-status').textContent='已保存商品裁图，原图保留。';
  }});
  redraw();
  return {imageId,frameId,afterDraft(){
    get('recovered').hidden=false;get('sync').disabled=false;attempts=0;clearTimeout(timer);

  },select(plan,index,group,board){
    const hybrid=!!plan[0]?.parts;
    get('hybrid').hidden=!hybrid;
    if(hybrid&&!get('lines').children.length)plan.forEach(p=>{
      const label=document.createElement('label'),input=document.createElement('input');
      input.value=p.voice;input.maxLength=30;
      label.append(p.from+'–'+p.end+' 秒',input);get('lines').append(label);
    });
    current=board.item?{group,board}:null;
    if(current){alignFrames();picks();return;}
    const chosen=group.images?.find(id=>media.some(a=>a.id===id&&validPack(a,cropSources)));
    if(!hybrid)get('pack').value=chosen||'';
    const part=hybrid&&index<=-2?-index-2:null;
    const prev=part>0?clips().find(c=>c.slot===part-1):null;
    get('frame').value=prev?media.find(a=>a.parent===prev.id)?.id||'':'';
    picks();
  }};
}

// Find a raised, light hanging tab above a dark blue pack. The box is always editable.
export function suggestPack({data,width,height}){
  const pixel=(x,y)=>4*(y*width+x);
  const pale=i=>data[i]>212&&data[i+1]>215&&data[i+2]>215;
  for(let y=Math.floor(height*.045);y<height*.24;y++){
    for(let x=Math.floor(width*.22);x<width*.75;x++){
      if(!pale(pixel(x,y)))continue;
      const left=x;
      while(x<width&&pale(pixel(x,y)))x++;
      const w=x-left;
      if(w<width*.12||w>width*.26||left+w*.5<width*.35||x>width*.7)continue;
      let blue=0;
      for(let j=left;j<x;j++){
        const i=pixel(j,y+Math.round(w*.51));
        if(data[i+2]>data[i]+60&&data[i+1]<150)blue++;
      }
      if(blue>w*.47)return {x:left-1,y:y-1,w:w+2,h:Math.min(height-y,Math.round(w*2.87))};
    }
  }
  return {x:Math.round(width*.33),y:Math.round(height*.12),w:Math.round(width*.34),h:Math.round(height*.72)};
}
