import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLibTV} from '../server/libtv.js';
import {libtvPrompt} from '../dist/libtv.js';

function fixture(){
  const calls=[],saved=[];
  const state={storyboard:{previewToken:'abc'},assets:['img','side','old','other'].map(id=>({
    id,kind:id==='other'?'video':'image',conflict:id==='old',ext:'.jpg',rights:'preview'
  })),libtvDrafts:saved};
  const deps={load:async()=>state,remember:async p=>saved.unshift(p),path:a=>a.id};
  const payload={action:'draft',ids:['img','side'],previewToken:'abc',confirmed:true,resolution:'720p',seconds:10,prompt:'先看商品正面，再近景展示抽口'};
  const schema={modelName:'StarVideo 2.0 Mini',modelKey:'star-video2-mini',properties:{
    duration:{min:4,max:15},enableSound:{enum:[{value:'off'}]},resolution:{enum:[{value:'720p'}]},ratio:{enum:['9:16']},modeType:{items:{image2video:[1,9]}}
  }};
  const run=async args=>{
    calls.push(args);
    if(args[0]==='model') return {schema};
    if(args[0]==='project') return {projectMeta:{uuid:'abcdefgh1234'}};
  };
  const invoke=createLibTV({run,prepare:async()=>{}});
  return {calls,schema,state,deps,submit:(changes={})=>invoke('one',{...payload,...changes},deps)};
}
test('LibTV checks the exact Mini model, prepares only selected images and never runs or duplicates the job',async()=>{
  const {calls,submit}=fixture();
  assert.equal((await submit()).project.ready,true);
  await submit();
  assert.deepEqual(calls.map(c=>c[0]),['account','model','project','upload','upload','node']);
  assert.ok(calls.at(-1).includes('model=Seedance 2.0 Mini'));
  assert.ok(calls.at(-1).includes('duration=10'));
  assert.ok(calls.at(-1).includes('ratio=9:16'));
  assert.ok(!calls.flat().includes('--run'));
  assert.equal(calls.at(-1).filter(k=>k==='--left').length,2);
});
test('LibTV rejects unapproved, stale, conflicting and non-image submissions before network access',async()=>{
  const {calls,submit,schema}=fixture();
  for(const changes of [{confirmed:false},{previewToken:'stale'},{ids:['old']},{ids:['other']},{ids:['img','img']},{ids:[]},{seconds:16},{prompt:''}]){
    await assert.rejects(submit(changes));
  }
  assert.equal(calls.length,0);
  schema.modelKey='star-video2';
  await assert.rejects(submit(),/Mini 参数/);
  assert.deepEqual(calls.map(c=>c[0]),['account','model']);
});
test('LibTV prompt uses only the selected edit window and excludes reference notes',()=>{
  const prompt=libtvPrompt({product:'维达挂抽',scene:'自然光',reference:'私有链接',edit:{groups:[{parts:['第一镜']},{seconds:8,parts:['抽一张纸']}] }},1);
  assert.match(prompt,/8 秒.*自然光/);
  assert.match(prompt,/抽一张纸/);
  assert.doesNotMatch(prompt,/第一镜|私有链接/);
});
test('LibTV trial clips the crossing shot at five seconds without later actions',()=>{
  const edit={cuts:[{start:0,end:4,shot:'起身'},{start:4,end:7,shot:'伸手'},{start:7,end:10,shot:'抽纸'}]};
  const prompt=libtvPrompt({edit,product:'维达',scene:'自然光'},-1);
  assert.match(prompt,/4–5 秒　伸手/);
  assert.doesNotMatch(prompt,/抽纸/);
});

import { productionPlan } from '../dist/libtv.js';
test('hanging tissues use distinct five second trials and keep the original edit',()=>{
  const board={type:'B',scene:'窄台面',product:'维达线条小狗悬挂抽纸',total:30,edit:{groups:[{seconds:10,parts:['原有开头']}]}};
  const plan=productionPlan(board);
  assert.deepEqual(plan.map(p=>p.from),[0,5,10,15,20,25]);
  assert.equal(plan.filter(p=>p.ai).length,3);
  assert.match(libtvPrompt(board,-2),/上移/);
  assert.match(libtvPrompt(board,-3),/抽出一张/);
  assert.match(libtvPrompt(board,0),/原有开头/);
  assert.equal(productionPlan({...board,product:'洗手液'}).length,0);
});

import {collectLibTV} from '../server/libtv-media.js';
import {assembleHybrid} from '../server/libtv-mix.js';
import {suggestPack} from '../dist/libtv.js';

test('reuse only completed results on the same task and never start generation',async()=>{
  const uuid='123456789abc';
  const state={libtvDrafts:[{ready:true,uuid}],libtvMedia:[]};
  const calls=[];
  const opts={state,input:{action:'sync',uuid},run:async args=>{
    calls.push(args);
    return {data:{type:'video',taskInfo:{taskId:'1',status:2},url:['result']}};
  }};
  await assert.rejects(collectLibTV({...opts,input:{action:'sync',uuid:'foreign'}}),/当前任务/);
  assert.equal(calls.length,0);
  const waiting=await collectLibTV({...opts,run:async()=>({data:{taskInfo:{loading:true,progressPercent:48}}})});
  assert.equal(waiting.progress,48);
  await assert.rejects(collectLibTV({...opts,run:async()=>({data:{taskInfo:{
    status:3,failedReason:'视频总像素过低，宽高乘积须不小于 407696'}}})}),/重新提取/);
  const idle=await collectLibTV({...opts,run:async()=>({data:{type:'video',params:{},url:[]}})});
  assert.deepEqual(idle,{notStarted:true});
  state.libtvMedia=['image','video'].map(kind=>({project:uuid,job:'1',kind}));
  assert.deepEqual((await collectLibTV(opts)).entries,state.libtvMedia);
  assert.deepEqual(calls,[['node','商品短片','-p',uuid]]);
});

test('crop proposal locates the raised tab, rejects oversized selections and foreign images',async()=>{
  const data=new Uint8ClampedArray(200*200*4);
  for(let x=82;x<115;x++){
    data.fill(255,4*(18*200+x),4*(18*200+x)+3);
    data[4*(35*200+x)+2]=240;
  }
  const box=suggestPack({width:200,height:200,data});
  assert.equal(box.x,81);assert.equal(box.y,17);
  const state={assets:[{kind:'image',id:'own'}]};
  for(const [id,w] of [['foreign',.4],['own',1.2],['own',-1]]){
    await assert.rejects(collectLibTV({state,input:{action:'crop',id,crop:{x:0,y:0,w,h:1}}}),/框出/);
  }
});

test('mixed draft keeps six timed shots and uses the correct frame only when no third clip is selected',()=>{
  const concept={plan:{productLabel:'维达挂抽',order:[],shots:{hookA:{label:'开头',duration:30,narration:'台面太小',direction:'镜头上移'}}}};
  const state={storyboard:{previewToken:'ok',concepts:[concept]},assets:[{id:'main',kind:'image'}],
    libtvMedia:[...['a','b','c'].map(id=>({id,kind:'video',project:'1234',width:496,height:864,duration:5.04})),
    {id:'frame',kind:'image',category:'场景末帧',parent:'b'},{id:'pack',kind:'image',category:'单包正面'}]};
  const input={previewToken:'ok',concept:0,hero:'main',pack:'pack',clips:['a','b',null]};
  const {plan}=assembleHybrid(state,input);
  assert.equal(Object.values(plan.shots).reduce((s,p)=>s+p.duration,0),30);
  assert.equal(plan.shots.part2.pictureId,'frame');
  assert.equal(assembleHybrid(state,{...input,clips:['a','b','c']}).plan.shots.part2.pictureId,'c');
  assert.throws(()=>assembleHybrid(state,{...input,clips:['a','a',null]}),/不同片段/);
  assert.throws(()=>assembleHybrid(state,{...input,previewToken:'old'}),/刷新/);
  assert.throws(()=>assembleHybrid(state,{...input,lines:[]}),/六段/);
  state.libtvMedia[1].conflict='wrong product';
  assert.throws(()=>assembleHybrid(state,input),/已回收/);
});

import {actionTrial} from '../dist/libtv.js';
import {canCrop,canReference} from '../dist/material-choice.js';
import {cropIssue} from '../server/libtv-media.js';
import {profile} from '../server/material-profile.js';

test('single action trials keep saved cuts and do not leak product or marketing copy',()=>{
  for(const [product,action] of [['手电筒','弱暖灯'],['针织帽和手套','一顶针织帽'],['护手油','不开盖']]){
    const board={product:'大促'+product,edit:{cuts:[{start:0,end:4.1,shot:'桌面空镜'}]}};
    const prompt=libtvPrompt(board,actionTrial);
    assert.ok(prompt.includes(action));
    assert.match(prompt,/第一秒开始动作/);
    assert.doesNotMatch(prompt,/桌面空镜|大促|挂抽/);
    assert.match(libtvPrompt(board,-1),/桌面空镜/);
  }
});
test('advertising source can be cropped locally but cannot be submitted unchanged',()=>{
  const a={kind:'image',rights:'preview',profile:{usable:true,model:false,flags:['广告文字']}};
  assert.ok(canCrop(a));
  assert.equal(canReference(a),false);
  assert.equal(canCrop({...a,alternate:true}),false);
  assert.equal(canCrop({...a,profile:{...a.profile,flags:['疑似水印']}}),false);
  const raw={colors:['蓝'],white:0,label:'商品全貌'};
  const clipped=profile(raw,{regions:[{x:.927,y:.014,width:.071,height:.039,text:'醒日'}]});
  assert.match(cropIssue(clipped),/边缘/);
  assert.equal(cropIssue(profile(raw,{regions:[]})),'');
  assert.match(cropIssue(profile({...raw,label:'手部展示'},{regions:[]})),/手部/);
});

function withPerson(){
  const f=fixture();
  const photos=['front','side'];
  const person={id:'tester',version:2,photos};
  f.state.storyboard.input={casting:{mode:'half',person}};
  f.deps.presenters={resolve:async()=>({person}),image:async()=>({bytes:Buffer.from('local')})};
  Object.assign(f.schema.properties,{portrait:true,enablePortraitCheck:{default:1}});
  return {...f,portrait:{...person,mode:'half'}};
}

test('preflight checks the combined image count, prepares references locally and makes no remote changes',async()=>{
  const {submit,portrait,schema,calls,state}=withPerson();
  const info=await submit({action:'preflight',confirmed:false,portrait});
  assert.deepEqual(info.prepared,{images:2,portraits:2,seconds:10,resolution:'720p'});
  assert.deepEqual(calls.map(c=>c[0]),['account','model']);
  assert.equal(state.libtvDrafts.length,0);
  schema.properties.modeType.items.image2video=[1,3];
  await assert.rejects(submit({action:'preflight',portrait}),/Mini 参数/);
  schema.properties.modeType.items.image2video=[1,9];
  schema.properties.enablePortraitCheck.default=0;
  await assert.rejects(submit({action:'preflight',portrait}),/真人校验/);
  assert.ok(calls.every(c=>['account','model'].includes(c[0])));
});

test('portrait draft requires separate consent, current version and exact picture keys, never auto-runs',async()=>{
  const {submit,portrait,calls}=withPerson();
  await assert.rejects(submit({portrait}),/授权/);
  const send=changes=>submit({portraitConfirmed:true,portrait:{...portrait,...changes}});
  await assert.rejects(send({version:1}),/不符/);
  await assert.rejects(send({photos:['x','y']}),/已更换/);
  await assert.rejects(send({mode:'hands'}),/人物图/);
  assert.equal(calls.length,0);
  await send();await send();
  assert.deepEqual(calls.filter(c=>c[0]==='upload').map(c=>c[1]),['参考图1','参考图2','人物正面','人物侧面']);
  assert.equal(calls.at(-1).filter(k=>k==='--left').length,4);
  assert.equal(calls.flat().includes('--run'),false);
  assert.equal(calls.flat().includes('enablePortraitCheck=0'),false);
});

test('an unscreened historical poster crop or a last frame alone cannot be used as the product',async()=>{
  const {state,submit,calls}=fixture();
  state.assets[0].category='营销海报';
  state.libtvMedia=[{...state.assets[0],id:'pack',category:'单包正面',parent:'img'},{...state.assets[0],id:'frame',category:'场景末帧'}];
  await assert.rejects(submit({ids:['pack']}),/旧裁图/);
  await assert.rejects(submit({ids:['frame']}),/末帧/);
  assert.equal(calls.length,0);
});

test('同款结构裁图只从当前分段和当前拆解读取，不能借用整帧或其他分段',async()=>{
  const {prepareDetail}=await import('../server/libtv.js');
  const source={id:'r',created:'stamp'},group={cropFrames:[{beat:1,time:5}]};
  const storyboard={references:[{id:'r'}],structure:{analysisCreated:'stamp'},input:{sameProduct:true}};
  const selection={beat:1,time:5,x:.1,y:.3,w:.35,h:.4};
  const args={group,source,storyboard,selection,readFrames:async()=>({created:'stale'})};
  for(const patch of [{w:1,h:1,x:0,y:0},{time:6},{beat:2},{w:.96},{x:-1},{h:NaN}]){
    await assert.rejects(prepareDetail({...args,selection:{...selection,...patch}}),/局部/);
  }
  await assert.rejects(prepareDetail(args),/更新/);
  await assert.rejects(prepareDetail({...args,storyboard:{...storyboard,input:{sameProduct:false}}}),/同款/);
});

test('结构补图从本地原帧裁出并重算摘要，有文字或人物时不放行',async t=>{
  const {prepareDetail}=await import('../server/libtv.js');
  const {ffmpegPath,inspectClip}=await import('../server/video-render.js');
  const {mkdtemp,readFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {execFileSync}=await import('node:child_process');
  const folder=await mkdtemp(tmpdir()+'/detail-test-');
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const jpeg=execFileSync(await ffmpegPath(),['-v','error','-f','lavfi','-i','testsrc=size=320x240','-frames:v','1','-vcodec','mjpeg','-f','image2pipe','pipe:1']);
  const selection={beat:2,time:6,x:.25,y:.25,w:.5,h:.5};
  const props={selection,source:{id:'ref',created:'a'},group:{cropFrames:[{beat:2,time:6}]},
    storyboard:{references:[{id:'ref'}],structure:{analysisCreated:'a'},input:{sameProduct:true}},
    readFrames:async()=>({created:'a',windows:{2:[{time:6,thumb:jpeg.toString('base64')}]}}),folder};
  const run=async profile=>prepareDetail({...props,inspect:async()=>[profile]});
  const saved=await run({model:true});
  assert.match(saved.digest,/^[a-f0-9]{64}$/);
  const out=folder+'/结构局部.jpg';
  const size=await inspectClip(out);
  assert.deepEqual([size.width,size.height],[426,320]);
  assert.deepEqual([saved.width,saved.height],[size.width,size.height]);
  const {createHash}=await import('node:crypto');
  assert.equal(saved.digest,createHash('sha256').update(await readFile(out)).digest('hex'));
  // Real Mini rejection: the 92x40 joint was uploaded at its native size.
  await rm(out);
  const detail=await prepareDetail({...props,selection:{...selection,w:92/320,h:40/240},inspect:async()=>[{model:true}]});
  assert.deepEqual([detail.width,detail.height],[736,320]);
  await rm(out);
  const vertical=await prepareDetail({...props,selection:{...selection,w:40/320,h:92/240},inspect:async()=>[{model:true}]});
  assert.deepEqual([vertical.width,vertical.height],[320,736]);
  assert.ok(!jpeg.equals(await readFile(out)));
  for(const profile of [{model:false},{model:true,words:['购买']}]){
    await rm(out);
    await assert.rejects(run(profile),/干净商品局部/);
  }
});
