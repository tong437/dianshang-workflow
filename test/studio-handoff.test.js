import test from 'node:test';
import assert from 'node:assert/strict';
import {createScripts} from '../server/video-director.js';
import {handoffText} from '../dist/script-editor.js';
import {buildBoard} from '../dist/ai-board.js';
import {planningAssets,validPack} from '../dist/material-choice.js';
import {libtvPrompt} from '../dist/libtv.js';
import {frameNote,takeDescription,takeIssue} from '../dist/production-cut.js';
import {collectLibTV} from '../server/libtv-media.js';
import {createMotionGuides,retimeMotion} from '../server/motion-guide.js';
import {createLibTV} from '../server/libtv.js';
import {assembleTimeline,editedBoard} from '../server/libtv-mix.js';
import {captionCues,subtitleFile} from '../server/vertical-video.js';
import {compositionHtml} from '../server/video-render.js';

const person={id:'person',name:'小禾',version:2,tone:'friendly',photos:['small-portrait-a.jpg','small-portrait-b.jpg'],look:'米色上衣'};
const image={id:'blue',productId:'item',kind:'image',name:'私有文件.jpg',category:'白底图',ext:'.jpg',rights:'preview',
  profile:{model:true,usable:true,color:'蓝',flags:[],words:['广告原词']}};
const source={...image,id:'poster',category:'商品全貌',profile:{...image.profile,model:false,flags:['广告文字']}};
const crop={...image,id:'crop',category:'单包正面',parent:source.id};
const red={...image,id:'red',profile:{...image.profile,color:'红'}};
const reference=(visuals,lines)=>({id:'ref',title:'对标私有标题',url:'https://example.org/private',
  mediaAnalysis:{scenes:[],duration:visuals.length*3,fullDuration:visuals.length*3,hasAudio:true,
    windows:visuals.map((visual,i)=>({visual,start:i*3,end:i*3+3,lines:[]})),
    speech:lines.map((text,i)=>({text,start:i*3+.1,end:i*3+2}))}});
const look=reference(['穿搭展示','穿搭展示','手持商品','穿搭展示','穿搭展示'],
  ['红色帽子手套组合套装只要99元','配色给你挑好了','这个是正面','戴上转头看侧面','私有原声最后下单']);
async function fixture({name='针织帽和手套',mode='half',ref=look,assets=[source],media=[crop],seconds=20,route='smart',extra={},generate}={}){
  const product={name},casting={mode,person:mode==='product'?null:person,automatic:true};
  const input={route,casting,seconds,productLabel:name,useDeepSeek:false,...extra};
  const stock=planningAssets(assets,media);
  const draft=await createScripts(product,stock,input,ref?[ref]:[],{},generate);
  const state={assets,storyboard:{...draft,previewToken:'token',input},libtvDrafts:[],libtvMedia:[...media]};
  const idea=draft.concepts[0];
  const edit=structuredClone(idea.plan);
  const request={previewToken:'token',concept:0,edit,variant:'A'};
  const board=buildBoard(idea,stock,draft.structure);
  const group=board.shoot.groups[0];
  const payload={...request,action:'preflight',ids:group?.images,seconds:group?.seconds,resolution:'480p',
    group:0,confirmed:true,prompt:libtvPrompt(board,0),delivery:group?.direct?'sync':'voice',
    portrait:group?.portraits.length?{id:person.id,version:2,mode,photos:group.portraits}:undefined,portraitConfirmed:true};
  return {state,board,idea,request,payload};
}

function mock(state,readFrames,motion){
  const calls=[];
  const properties={portrait:true,enablePortraitCheck:{default:1},ratio:{enum:['9:16']},resolution:{enum:['480p']},
    enableSound:{enum:['off','on']},duration:{min:4,max:15},modeType:{items:{image2video:[1,9]}}};
  const run=async args=>{
    calls.push(args);
    if(args[0]==='model')return {schema:{modelKey:'star-video2-mini',properties}};
    if(args[0]==='project')return {uuid:'fake-studio'};
    if(!['account','upload','node'].includes(args[0]))throw Error('unexpected CLI action');
  };
  const deps={load:async()=>state,readFrames,path:a=>a.id,remember:async p=>state.libtvDrafts.unshift(p),
    presenters:{resolve:async()=>({person}),image:async()=>({bytes:Buffer.from('not a photo')})}};
  const send=createLibTV({run,prepare:async()=>{},motion});
  return {submit:input=>send('task',input,deps),calls,properties};
}

test('a chosen guide is fetched from the same segment and reference only, with separate consent and local preflight',async()=>{
  const lines=['正面试戴','拨开头发','侧拉帽沿','耳侧指示','背面展示','反面','配色','上身','拍照','试戴','试戴','试戴'];
  const ref=reference(lines.map(()=>'穿搭展示'),lines);
  const media=ref.mediaAnalysis;
  media.created='v1';
  media.windows.forEach(w=>{w.frames=[{time:w.start+1,available:true},{time:w.start+2,available:true}];});
  const {state,board,payload}=await fixture({ref,seconds:35,extra:{borrowSide:true,videoStyle:'C'}});
  state.storyboard.references=[ref];
  const files={created:media.created,windows:media.windows.map(w=>w.frames.map(f=>({...f,thumb:'/9j/2Q=='})))};
  let reads=0;
  const {submit,calls,properties}=mock(state,async r=>{reads++;assert.equal(r.url,ref.url);return files;});
  const g=board.shoot.groups[0],choice=g.guides.at(-1);
  assert.ok(choice.time!==g.guide.time);
  const extra={...payload,attachGuide:true,guideTime:choice.time,prompt:libtvPrompt(board,0,{attachGuide:true,guideTime:choice.time})};
  await assert.rejects(submit({...extra,action:'draft'}),/授权/);
  // The unsupported reverse side is now isolated and contributes no reference frames.
  assert.equal(board.shoot.groups[1].guide,undefined);
  const another=board.shoot.groups.slice(1).find(segment=>segment.guide);
  assert.ok(another);
  await assert.rejects(submit({...extra,guideTime:another.guide.time}),/对标帧/);
  assert.equal(reads,0);
  files.created='new';
  await assert.rejects(submit(extra),/更新/);
  files.created='v1';
  await assert.rejects(submit({...extra,prompt:payload.prompt}),/指令/);
  assert.equal(calls.length,0);
  const local=await submit(payload);
  assert.ok(!local.prepared.guide);
  assert.equal(reads,2);
  properties.modeType.items.image2video=[1,g.images.length+g.portraits.length];
  await assert.rejects(submit(extra),/参数/);
  properties.modeType.items.image2video=[1,9];
  assert.deepEqual((await submit(extra)).prepared.guide,choice);
  assert.ok(!calls.some(c=>c[0]==='upload'));
  const {project}=await submit({...extra,action:'draft',guideConfirmed:true});
  assert.deepEqual(project.guide,choice);
  assert.equal(calls.filter(c=>c[0]==='upload'&&c[1]==='动作参考').length,1);
  assert.ok(!calls.flat().includes('--run'));
});

test('qualified single crop drives the edit and every matching Mini segment, with no borrowed SKU or raw text',async()=>{
  const {board,idea}=await fixture();
  assert.ok(validPack(crop,[source]));
  for(const invalid of [{productId:'other'},{profile:{...red.profile}},{profile:{...image.profile,edgeText:true}},{conflict:'旧图'}])
    assert.equal(validPack({...crop,...invalid},[source]),false);
  assert.equal(board.product,'针织帽');
  assert.equal(board.shoot.baseId,'crop');
  assert.ok(board.rows.every(r=>r.asset?.id==='crop'));
  assert.deepEqual(board.issues,[]);
  assert.ok(board.rows[0].duration<=3);
  assert.equal(board.shoot.billable,20);
  assert.equal(board.shoot.groups.length,2);
  for(const [i,g] of board.shoot.groups.entries()){
    assert.deepEqual(g.images,['crop']);
    assert.deepEqual(g.portraits,person.photos);
    const prompt=libtvPrompt(board,i);
    assert.match(prompt,/蓝色/);assert.match(prompt,/闭合/);assert.match(prompt,/禁止上下横幅/);
    assert.doesNotMatch(prompt,/手套|套装|红色|99元|私有|example.org|广告原词|小禾/);
    for(const l of g.lines)assert.ok(prompt.includes(l.text));
  }
  assert.match(libtvPrompt(board,1),/上段已完成/);
  assert.match(idea.warnings.join(''),/套装/);
  const sheet=handoffText(board,idea);
  assert.match(sheet,/对标　0–3 秒/);
  assert.match(sheet,/人物参考　正面、侧面/);
  assert.match(sheet,/原片结构　.+\n本片改编　/);
  assert.ok(sheet.includes(libtvPrompt(board,0)));
  assert.doesNotMatch(sheet,/example.org|对标私有|99元|私有原声|开头 B/);
});

test('switching the master changes story, blocking, shot evidence and cueing instead of only a label',async()=>{
  const a=await fixture();
  const b=await fixture({ref:reference(['标签特写','手持商品','包装细节','人物口播'],['正品的标签','包装开箱','材质','下单前看一下'])});
  assert.notEqual(a.board.rows[1].line,b.board.rows[1].line);
  assert.notEqual(a.board.rows[0].action,b.board.rows[0].action);
  assert.notEqual(libtvPrompt(a.board,0),libtvPrompt(b.board,0));
  for(const {board} of [a,b]){
    const sequence=board.rows.filter(r=>r.cue).map(r=>r.cue.i);
    assert.ok(sequence.length>=3&&sequence.every((x,i)=>!i||x>sequence[i-1]));
    assert.equal(board.rows.at(-1).end,20);
  }
  await assert.rejects(fixture({ref:{title:'标题'}}),/拆解/);
  const free=await fixture({ref:null});
  assert.ok(free.board.rows.every(r=>!r.cue));
  assert.doesNotMatch(free.idea.transfer,/借用/);
});

test('reference timing without a visual has no fabricated shot analysis',async()=>{
  const {board,state}=await fixture({ref:reference(['未确定','未确定','未确定'],[])});
  assert.match(board.arc,/只借切镜节奏/);
  assert.equal(state.storyboard.guide.known,0);
  assert.ok(board.rows.every(r=>!r.cue?.action));
});

test('current product wins over a conflicting narrative, model action, background fact or changed colour',async()=>{
  let seen;
  const generate=async c=>{
    seen=c;
    return [{title:'参考商品',promise:'换一顶',hooks:['试一下这顶帽子？','还要不要试戴？'],
      openings:[{direction:'换成红色针织帽'}],body:[{line:'试试你喜欢的款式。'},{line:'最后再看看正面。'}]}];
  };
  const {idea,request,state}=await fixture({extra:{useDeepSeek:true},generate});
  assert.equal(idea.provider,'local');
  assert.doesNotMatch(JSON.stringify(seen),/99元|小禾|红色|私有|广告原词|example.org/);
  assert.ok(seen.arc.steps.length>1);
  request.edit.shots.middle.narration='现在换成红色帽子。';
  assert.throws(()=>editedBoard(state,request),/颜色/);
  await assert.rejects(fixture({extra:{facts:[{text:'红色',source:'核对包装'}]}}),/颜色|款式/);
  await assert.rejects(fixture({extra:{productLabel:'手电筒'}}),/品类/);
});

test('product motion and framing differ, physical proof cannot be reassigned to generated effects',async()=>{
  for(const [name,mode,match] of [['护手油','hands',/合上电脑|合盖/],['手电筒','pov',/侧袋/],['悬挂抽纸','hands',/纸端/]]){
    const {board,request,state}=await fixture({name,mode,assets:[red],media:[]});
    assert.match(board.shoot.groups.map((_,i)=>libtvPrompt(board,i)).join(''),match);
    assert.ok(board.shoot.groups.every(g=>!g.portraits.length));
    request.edit.shots.middle.direction='同一曝光下连续实拍';
    request.edit.shots.middle.sourceMode='ai';
    assert.equal(editedBoard(state,request).board.rows[1].source,'proof');
  }
  const {board}=await fixture({name:'手机壳',mode:'product',ref:null,assets:[image],media:[]});
  assert.ok(board.shoot.groups.length&&board.shoot.segments.some(g=>!g.ai));
  assert.ok(board.shoot.groups.every(g=>!g.portraits.length));
});

test('model preflight is bound to the current cut, checks the anchor, and never writes a canvas',async()=>{
  const {state,payload}=await fixture();
  const {submit,calls}=mock(state);
  state.assets.push(red);
  for(const change of [{ids:['red']},{portrait:undefined},{variant:'B'},{prompt:'其他内容'},{seconds:5},{previewToken:'old'},{group:8}]){
    await assert.rejects(submit({...payload,...change}));
  }
  assert.equal(calls.length,0);
  assert.equal((await submit(payload)).prepared.portraits,2);
  assert.deepEqual(calls.map(a=>a[0]),['account','model']);
  assert.equal(state.libtvDrafts.length,0);
});

test('explicit direct performance carries exact dialogue, requires sound and cannot run silently',async()=>{
  const ref=reference(['人物口播','人物口播','手部操作'],['下班了','分享','拿起']);
  const {payload,board,state}=await fixture({mode:'face',name:'护手油',ref});
  assert.ok(board.rows[0].direct);
  assert.equal(payload.delivery,'sync');
  assert.ok(payload.prompt.includes('对镜说普通话「'+board.rows[0].line+'」'));
  assert.match(payload.prompt,/口型逐字同步/);
  assert.doesNotMatch(payload.prompt,/人物不说话|全程无声/);
  const {calls,submit,properties}=mock(state);
  properties.enableSound.enum=['off'];
  await assert.rejects(submit(payload),/有声/);
  assert.ok(calls.every(a=>['model','account'].includes(a[0])));
  properties.enableSound.enum.push('on');
  await assert.rejects(submit({...payload,delivery:'voice'}),/无声|声音/);
  const {project}=await submit({...payload,action:'draft'});
  assert.equal(project.delivery,'sync');
  assert.ok(calls.at(-1).includes('enableSound=on'));
  assert.ok(!calls.flat().includes('--run'));
  assert.equal(project.take,takeDescription(board,board.shoot.groups[0]));
});

const clipsFor=board=>board.shoot.groups.map((g,i)=>({id:'video'+i,kind:'video',duration:g.seconds,project:'saved',
  take:takeDescription(board,g),audio:g.direct,delivery:g.direct?'sync':'voice',width:496,height:864,ext:'.mp4'}));
test('only the exact preceding segment can supply a continuity frame, with a product first',async()=>{
  const {state,board,payload}=await fixture();
  const {submit,calls}=mock(state);
  const prior=clipsFor(board)[0],g=board.shoot.groups[1];
  const still={id:'frame',kind:'image',category:'场景末帧',parent:prior.id,project:'saved',ext:'.jpg',rights:'preview',take:prior.take};
  state.libtvMedia.push(prior,still);
  const next={...payload,group:1,seconds:g.seconds,ids:['crop','frame'],prompt:libtvPrompt(board,1)+frameNote(2)};
  await assert.rejects(submit({...next,ids:['frame','crop']}));
  still.take='older plan';
  await assert.rejects(submit(next),/衔接帧/);
  assert.equal(calls.length,0);
  still.take=prior.take;
  assert.equal((await submit(next)).prepared.images,2);
});

test('timeline assembly matches the selected opening and refuses stale, missing, short and silent direct takes',async()=>{
  const {state,request,board}=await fixture();
  const clips=clipsFor(board);
  state.libtvMedia.push(...clips);
  request.clips=clips.map(a=>a.id);
  assert.equal(assembleTimeline(state,request).parts.reduce((n,p)=>n+p.duration,0),20);
  assert.throws(()=>assembleTimeline(state,{...request,variant:'B'}),/旧分镜/);
  assert.throws(()=>assembleTimeline(state,{...request,clips:[]}),/回收/);
  assert.throws(()=>assembleTimeline(state,{...request,clips:['foreign','video1']}),/回收/);
  const g=board.shoot.groups[0];
  assert.match(takeIssue(board,g,{...clips[0],duration:1}),/时长/);
  assert.match(takeIssue(board,{...g,direct:true},{...clips[0],take:undefined}),/音轨/);
  request.edit.shots.middle.direction='向右侧转身';
  assert.throws(()=>assembleTimeline(state,request),/旧分镜/);
});

test('current 15, 20, 30 and 45 second timelines have continuous ranges and intact delivery',async()=>{
  for(const seconds of [15,20,30,45]){
    const {board}=await fixture({seconds});
    let at=0;
    for(const g of board.shoot.segments){
      assert.equal(g.from,at);at=g.end;
      if(g.ai)assert.ok(g.seconds>=4&&g.seconds<=15&&g.seconds>=g.length);
    }
    assert.equal(at,board.total);
    assert.equal(board.shoot.groups.flatMap(g=>g.lines.filter(l=>l.key)).length,board.rows.length);
    assert.ok(board.rows.every(r=>r.duration<=15));
  }
});

test('full-screen captions break at a natural pause and respect speech duration, without slide UI',()=>{
  const rows=[{key:'hookA',kind:'image',layout:'reason',picture:'photo.jpg',caption:'这顶针织帽，正面和侧面都看一眼。',start:59,duration:5,spokenDuration:4}];
  const cues=captionCues(rows);
  assert.deepEqual(cues.map(s=>s.text),['这顶针织帽','正面和侧面都看一眼。']);
  assert.equal(cues[0].from,59);assert.equal(cues.at(-1).end,63);
  assert.equal(cues[0].end,cues[1].from);
  assert.match(subtitleFile(cues),/00:01:03,000/);
  assert.doesNotMatch(compositionHtml(rows,64,true),/story-card|draft-label|购买理由|商品介绍|买前核对/);
});

test('fresh packaging classification applies only to a screened same-product crop and never to its source poster',async()=>{
  const {profile}=await import('../server/material-profile.js');
  const {materialGap,canReference}=await import('../dist/material-choice.js');
  const original={...source,category:'营销海报',profile:{...source.profile,usable:false,flags:['价格','广告文字']}};
  const raw={label:'单品包装',white:.3,colors:['蓝']};
  const regions=['保湿','纸品','抽纸','商标'].map((text,i)=>({text,x:.2,y:.3+i*.12,width:.5,height:.03}));
  const checked={...crop,region:{x:.2,y:.1,w:.2,h:.6},profile:profile(raw,{regions})};
  assert.equal(canReference(original),false);
  assert.equal(validPack(checked,[original]),true);
  assert.equal(validPack({...checked,profile:undefined},[original]),false);
  for(const changed of [{alternate:true},{productId:'other'},{profile:{...original.profile,flags:['疑似水印']}}])
    assert.equal(validPack(checked,[{...original,...changed}]),false);
  for(const extra of [{text:'¥59'},{text:'边角',x:.01},{text:'赠送'},{text:'抖音号'}]){
    const p=profile(raw,{regions:[...regions,{...regions[0],...extra}]});
    assert.equal(validPack({...checked,profile:p},[original]),false);
  }
  assert.match(materialGap([source]),/广告字/);
  assert.match(materialGap([{...source,category:'真人展示'}]),/人物/);
});

test('same opening with a different turn changes what the hands do in the middle, even in local mode',async()=>{
  const make=async text=>fixture({name:'护手油',mode:'hands',ref:reference(['手持商品','手部操作','手部操作','手持商品','手持商品'],
    ['你是不是也会忘','手伸过去',text,'下班回家','下单前看看'])});
  const contrast=await make('但是换个地方试试');
  const benefit=await make('摸起来很舒服');
  assert.equal(contrast.board.rows[0].line,benefit.board.rows[0].line);
  assert.notEqual(contrast.board.rows[2].line,benefit.board.rows[2].line);
  assert.notEqual(contrast.board.rows[2].action,benefit.board.rows[2].action);
  assert.notEqual(libtvPrompt(contrast.board,0),libtvPrompt(benefit.board,0));
  assert.doesNotMatch(libtvPrompt(benefit.board,0),/摸起来很舒服/);
});

test('short reference preserves its last beat for the payoff. Missing evidence is not invented in between',async()=>{
  const {board}=await fixture({ref:reference(['穿搭展示','手持商品'],['搭配','下单前看看'])});
  assert.deepEqual(board.rows.filter(r=>r.cue).map(r=>r.cue.i),[0,1]);
  assert.equal(board.rows.at(-1).cue.i,1);
  assert.ok(board.rows.slice(1,-1).every(r=>!r.method));
});

test('wearing plus speech elsewhere is insufficient for a talking head. Actual sync needs reviewed sound',async()=>{
  const mixed=reference(['穿搭展示','穿搭展示','人物口播','手部操作'],['衣服','侧面','说话','收尾']);
  assert.ok((await fixture({ref:mixed,mode:'face'})).board.rows.every(r=>!r.direct));
  const ref=reference(['人物口播','人物口播','手部操作'],['有没有发现','说话','拿起']);
  const {state,board,request}=await fixture({name:'护手油',ref,mode:'face'});
  const clips=clipsFor(board);
  state.libtvMedia.push(...clips);
  request.clips=clips.map(a=>a.id);
  assert.throws(()=>assembleTimeline(state,request),/口型/);
  request.lipReviewed=true;
  const {plan}=assembleTimeline(state,request);
  assert.equal(plan.shots.hookA.native.id,clips[0].id);
  assert.equal(plan.shots.hookA.native.offset,0);
  assert.ok(!plan.shots.middle.native);
  clips[0].audio=false;
  assert.throws(()=>assembleTimeline(state,request),/音轨/);
  ref.mediaAnalysis.hasAudio=false;
  assert.ok((await fixture({ref,mode:'face'})).board.rows.every(r=>!r.direct));
});

test('changing the previous take invalidates a chained frame even with the same plan',async()=>{
  const {state,board,request}=await fixture();
  const clips=clipsFor(board);
  const alternate={...clips[0],id:'another'};
  clips[1].frameFrom=clips[0].id;
  state.libtvMedia.push(...clips,alternate);
  request.clips=clips.map(a=>a.id);
  assert.doesNotThrow(()=>assembleTimeline(state,request));
  request.clips[0]=alternate.id;
  assert.throws(()=>assembleTimeline(state,request),/衔接末帧/);
});

test('edits cannot swap a new product photo behind the board or smuggle in layout and conflicting speech',async()=>{
  const {state,payload}=await fixture();
  const {submit,calls}=mock(state);
  state.assets.push({...image,id:'other-blue'});
  await assert.rejects(submit({...payload,ids:['other-blue']}),/商品图已变化/);
  payload.edit.continuity='纯白墙面，红色针织帽放在桌面上';
  await assert.rejects(submit(payload),/颜色/);
  payload.edit.continuity='商品在蓝色背景前';
  payload.edit.shots.middle.direction='让画面弹出文字';
  await assert.rejects(submit(payload),/字幕/);
  payload.edit.shots.middle.direction='张嘴对镜说普通话';
  await assert.rejects(submit(payload),/声音安排/);
  assert.deepEqual(calls,[]);
});

test('product-only films open on a relevant object instead of handing off the same still instruction',async()=>{
  for(const [name,motif] of [['手电筒','钥匙'],['悬挂抽纸','杯'],['手机壳','开孔'],['护手油','笔筒'],['针织帽','衣领'],['清洁剂','锅底'],['零食','茶杯']]){
    const {board}=await fixture({name,mode:'product',ref:null,assets:[image],media:[]});
    assert.ok(libtvPrompt(board,0).includes(motif));
    assert.ok(!board.shoot.segments.at(-1).ai);
    assert.equal(board.shoot.groups.length,1);
    assert.deepEqual(board.issues,[],name);
  }
});

test('a changed canvas prompt is detected before downloading media',async()=>{
  const calls=[],project={uuid:'old-draft-1',ready:true,promptDigest:'expected'};
  const run=async args=>{
    calls.push(args[0]);
    return {data:{type:'video',taskInfo:{status:2,taskId:'job'},url:['demo'],params:{prompt:'changed'}}};
  };
  await assert.rejects(collectLibTV({state:{libtvDrafts:[project]},input:{action:'sync',uuid:project.uuid},run}),/指令已修改/);
  assert.deepEqual(calls,['node']);
});

test('a real same-item clip can show the lamp on without enabling fabricated light, claims or alternate colours',async()=>{
  const clip={id:'real',kind:'video',category:'使用场景',rights:'owned',duration:15};
  const {idea,state}=await fixture({name:'手电筒',mode:'pov',assets:[image],media:[]});
  const shot=idea.plan.shots.middle;
  Object.assign(shot,{direction:'打开灯，照亮钥匙',manualDirection:true,manualPicture:true,pictureId:image.id});
  const build=()=>buildBoard(idea,[image,clip],state.storyboard.structure);
  assert.match(build().issues.join(''),/同款实拍/);
  shot.pictureId=clip.id;
  const board=build();
  assert.deepEqual(board.issues,[]);
  assert.equal(board.rows.find(r=>r.key==='middle').source,'video');
  assert.ok(board.shoot.groups.every((_,i)=>!libtvPrompt(board,i).includes('照亮钥匙')));
  shot.direction='换红色筒身，打开灯';
  assert.match(build().issues.join(''),/颜色/);
});

test('long director alternatives stay editable, even when a local clip exceeds the generation window',async()=>{
  for(const [name,mode] of [['挂抽','hands'],['护手油','hands'],['针织帽','half'],['手电筒','pov'],['手机壳','product'],['锅底清洁剂','product'],['猫耳朵零食','product']]){
    const {state}=await fixture({name,mode,seconds:45,route:'director',ref:null});
    const {concepts,structure}=state.storyboard;
    assert.equal(new Set(concepts.map(c=>c.title)).size,3);
    for(const c of concepts){
      const board=buildBoard(c,[source,crop],structure);
      assert.deepEqual(board.issues,[],name);
      assert.equal(board.total,45);
      assert.ok(board.rows.every(r=>r.duration<=20));
      assert.ok(board.shoot.groups.every(g=>g.seconds<=15));
    }
  }
  const {idea,state}=await fixture();
  Object.assign(idea.plan.shots.middle,{duration:20,sourceMode:'still'});
  const cut=buildBoard(idea,[source,crop],state.storyboard.structure);
  assert.ok(cut.shoot.segments.some(s=>s.source==='still'&&s.length===20));
  assert.equal(cut.shoot.segments.at(-1).end,cut.total);
});

const sample=x=>[Array.from({length:9},()=>[x,.35]).concat(0),[0,0]];
test('motion retiming respects a reordered cut, a split shot and missing detections',()=>{
  const frames=Array.from({length:64},(_,i)=>sample(i<32?.2:.8));
  const rows=[{start:0,end:4,cue:{start:24,end:28}},{start:4,end:8,cue:{start:20,end:24}}];
  const group={from:2,end:6,seconds:4};
  const clip=retimeMotion(frames,20,rows,group);
  assert.equal(clip.poses.length,64);
  assert.ok(clip.poses.slice(0,32).every(p=>p[4][0]>.79));
  assert.ok(clip.poses.slice(32).every(p=>p[4][0]<.21));
  assert.match(clip.camera,/稳定/);
  const crossed=frames.map(([p])=>[[[.15,.4],[.91,.4],[.06,.46],[.08,.44],...p.slice(4)],[-2,0]]);
  const moving=retimeMotion(crossed,20,rows,group);
  assert.match(moving.camera,/向右/);
  assert.equal(moving.poses[0][3],null);
  assert.throws(()=>retimeMotion(frames,20,[],group),/缺少/);
  assert.throws(()=>retimeMotion(frames.map(()=>[[],null]),20,rows,group),/遮挡/);
  frames.forEach(([p])=>{p[4]=null;});
  assert.throws(()=>retimeMotion(frames,20,rows,group),/双腕/);
});

test('mixed video guide is rendered locally, scoped to a saved cut, and never uploads a source frame',async()=>{
  const actions=['正面试戴','拨开头发','侧拉帽沿','耳侧指示','背面展示','反面','配色','上身','拍照','试戴','试戴','试戴'];
  const ref=reference(actions.map(()=>'穿搭展示'),actions);
  ref.mediaAnalysis.created='v1';
  const {state,board,payload}=await fixture({ref,seconds:35,extra:{borrowSide:false,videoStyle:'C'}});
  state.storyboard.references=[ref];
  let count=0;
  const motion=createMotionGuides({
    extract:async()=>{count++;return {itemId:'ref',frames:Array.from({length:280},()=>sample(.5))};},
    render:async poses=>{assert.equal(poses.length,payload.seconds*16);return Buffer.from('guide');}
  });
  let created='v1';
  const {submit,calls,properties}=mock(state,async()=>({created,itemId:'ref',windows:[]}),motion);
  const preview={...payload,action:'motion'};
  const {motion:info}=await submit(preview);
  assert.equal(Buffer.from(info.video,'base64').toString(),'guide');
  assert.equal(calls.length,0);
  const req={...payload,motionDigest:info.digest,prompt:libtvPrompt(board,0,{motion:info})};
  assert.match(req.prompt,/动作示范/);
  await assert.rejects(submit({...req,action:'draft'}),/授权/);
  await assert.rejects(submit({...req,attachGuide:true}),/同时上传/);
  await assert.rejects(submit({...req,motionDigest:'other'}),/失效/);
  await assert.rejects(submit({...req,prompt:payload.prompt}),/指令/);
  assert.equal(calls.length,0);
  await assert.rejects(submit(req),/混合参考/);
  properties.modeType.items.mixed2video=[1,15];
  properties.modeType.mixed2videoConfig={imageMax:9,videoMax:3};
  assert.equal((await submit(req)).prepared.motion.digest,info.digest);
  assert.ok(calls.every(([op])=>['account','model'].includes(op)));
  created='new';
  await assert.rejects(submit(req),/重新拆解/);
  created='v1';
  const {project}=await submit({...req,action:'draft',motionConfirmed:true});
  assert.ok(project.ready);
  assert.equal(project.motion.digest,info.digest);
  assert.equal(count,1);
  const node=calls.find(([op])=>op==='node');
  assert.ok(node.includes('modeType=mixed2video'));
  assert.ok(!node.includes('--run')&&!node.includes('动作参考'));
  assert.ok(calls.some(args=>args[0]==='upload'&&args.some(x=>x.endsWith('动作示范.mp4'))));
});
