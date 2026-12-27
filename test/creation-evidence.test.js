import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createBreakdowns} from '../server/reference-breakdown.js';
import {windowFrames} from '../server/video-reference-media.js';
import {createScripts} from '../server/video-director.js';
import {buildBoard} from '../dist/ai-board.js';
import {libtvPrompt} from '../dist/libtv.js';
import {editedBoard,assembleTimeline} from '../server/libtv-mix.js';
import {checkMaterials} from '../dist/material-choice.js';

const name='双面针织帽';
const image=(id,color='蓝')=>({id,kind:'image',productId:'a',rights:'owned',category:'白底图',
  profile:{color,model:true,usable:true,flags:[],words:[]}});
const front=image('base'),back=image('other');
const poster={...image('proof'),category:'营销海报',profile:{multi:true,usable:false,model:false,words:['双面双色']}};
const stock=[front,back,poster];
const materials={baseId:'base',reverseId:'other',sku:'冰渊蓝',confirmed:true,proofIds:['proof']};
const casting={mode:'half',automatic:true,person:{id:'our-model',photos:['face'],tone:'friendly'}};
const url='https://www.douyin.com/video/71999999999999123';
function analysis(){
  const prompts=['复古','正面试戴','头发披下来','耳机也可以用','帽顶有余量','反面','配色','上身','拍照'];
  return {duration:36,fullDuration:36,scenes:[],sampledFrames:27,speech:[],visionAvailable:true,
    windows:prompts.map((t,i)=>({start:i*4,end:i*4+4,visual:'穿搭展示',lines:[t],thumb:'private',time:i*4+1,
      frames:[0,1,2].map(k=>({time:i*4+k,thumb:'private',pose:i===4?'背面展示':''}))}))};
}
const run=(mediaAnalysis=analysis(),overrides={},generate)=>createScripts({name},stock,{
  productLabel:'针织帽',route:'smart',assetId:'base',casting,seconds:35,...overrides
},[{url,title:'原作',mediaAnalysis}],{},generate);

test('time sampling stays inside short, partial and full windows',()=>{
  assert.deepEqual(windowFrames(0,4,10),[0,1,3]);
  assert.deepEqual(windowFrames(4,8,10),[4,5,6]);
  assert.deepEqual(windowFrames(5.2,5.6,10),[]);
  assert.deepEqual(windowFrames(5,6.25,10),[4]);
  assert.deepEqual(windowFrames(12.5,15,10),[]);
});

test('indexed review overrides inferred gestures, survives reload and never attaches images to a script',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'shot-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const service=createBreakdowns({directory,read:async()=>analysis()});
  const {created}=await service.analyze({url});
  await assert.rejects(service.analyze({url,action:'review',created:'stale',edits:[{i:2,action:'侧拉帽沿'}]}),/刷新/);
  await assert.rejects(service.analyze({url,action:'review',created,edits:[{i:200,action:'侧拉帽沿'}]}),/无效/);
  await assert.rejects(service.analyze({url,action:'review',created,edits:[{i:2,action:'改写所有镜头'}]}),/无效/);
  const before=await run(await service.forPlan(url));
  assert.match(before.structure.beats[2].evidence.topic,/发丝/);
  await service.analyze({url,action:'review',created,edits:[{i:2,action:'侧拉帽沿'},{i:7,action:'跳过此段'}]});
  const loaded=createBreakdowns({directory});
  assert.equal((await loaded.frames(url)).windows[2].length,3);
  const media=await loaded.forPlan(url);
  assert.ok(!JSON.stringify(media).includes('private'));
  const result=await run(media);
  assert.equal(result.structure.analysisCreated,created);
  const b=buildBoard(result.concepts[0],stock,result.structure);
  assert.match(b.rows.find(r=>r.cue.i===2).action,/拉开/);
  assert.ok(!b.rows.some(r=>r.cue.i===7));
  assert.equal(b.rows.find(r=>r.cue.i===2).cue.evidence.basis,'人工核对');
  assert.match(b.rows.find(r=>r.cue.i===4).action,/转背/);
  assert.doesNotMatch(b.rows.map(r=>r.line+r.action).join(''),/耳机|折边|尖角|另一面/);
  assert.equal(b.total,35);
});

test('cached frames can be reclassified locally once and without a video read',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'poses-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const old=analysis();
  old.windows.forEach(w=>delete w.frames);
  let calls=0;
  const service=createBreakdowns({directory,read:async()=>old,classify:async()=>{calls++;return [{pose:'背面展示'}];}});
  await service.analyze({url});
  assert.equal((await service.forPlan(url)).windows[0].frames[0].pose,'背面展示');
  assert.equal((await service.frames(url)).windows[0][0].thumb,'private');
  assert.equal(calls,1);
});

test('paired views bind different references across a mandatory edit, not a continuous morph',async()=>{
  for(const seconds of [30,35,40]){
    const draft=await run(analysis(),{materials,seconds});
    const c=draft.concepts[0],p=c.plan,b=buildBoard(c,stock,draft.structure);
    assert.equal(b.total,seconds);
    assert.deepEqual(b.issues,[]);
    assert.match(b.rows[0].line,/两面/);
    const change=b.rows.find(r=>r.method==='换面展示');
    assert.equal(change.asset.id,'other');
    const next=b.shoot.groups.find(g=>g.from===change.start);
    assert.equal(next.reset,true);
    assert.match(next.continuity,/直接切/);
    b.shoot.groups.forEach((g,i)=>{
      assert.deepEqual(g.images,[g.from<change.start?'base':'other']);
      assert.doesNotMatch(libtvPrompt(b,i),/private|冰渊蓝|折边|耳机|原作/);
    });
    const state={assets:stock,storyboard:{...draft,previewToken:'token'}};
    const input={edit:p,previewToken:'token',variant:'A',concept:0};
    assert.deepEqual(editedBoard(state,input).board.shoot,b.shoot);
    assert.throws(()=>editedBoard({...state,assets:[front,back]},input),/关联图/);
    assert.throws(()=>assembleTimeline({...state,libtvMedia:[{id:'old',kind:'video',project:'p',duration:15,height:1280,width:720}]},
      {...input,reviewed:true,clips:b.shoot.groups.map(()=>'old')}),/绑定/);
    const modified=structuredClone(p);
    modified.shots[change.key].pictureId='base';
    assert.throws(()=>editedBoard(state,{...input,edit:modified}),/两面图/);
  }
});

test('supplementing a missing reverse still needs a matching listing and an available in-range frame',async()=>{
  const media=analysis();
  media.created='v1';
  media.windows.forEach(w=>w.frames.forEach(f=>{f.available=true;delete f.thumb;}));
  const options={borrowSide:true,materials:{...materials,reverseId:''}};
  const draft=await run(media,options);
  const p=draft.concepts[0].plan,b=buildBoard(draft.concepts[0],stock,draft.structure);
  const reverse=b.shoot.groups.findIndex(g=>g.side==='reverse');
  assert.ok(reverse>0);
  assert.equal(b.shoot.groups[reverse].guide.time,22);
  assert.equal(b.shoot.groups[reverse].reset,true);
  assert.ok(b.shoot.groups.every(g=>g.images.join()==='base'));
  assert.match(libtvPrompt(b,reverse),/深浅颜色互换/);
  assert.doesNotMatch(libtvPrompt(b,reverse),/动作参考|private/);
  assert.match(libtvPrompt(b,reverse,{attachGuide:true}),/动作参考.*换面展示/);
  assert.deepEqual(b.issues,[]);
  checkMaterials(p,stock);
  assert.throws(()=>checkMaterials(p,[front,back,{...poster,profile:{words:['其他款']}}]),/依据/);
  const confirmed=await run(media,{borrowSide:true,materials});
  assert.ok(!confirmed.concepts[0].plan.item.supplement);
  assert.match(confirmed.concepts[0].plan.shots.hookA.narration,/两面/);
  for(const params of [{borrowSide:true},{...options,borrowSide:false},{...options,facts:[{text:'仅单面试戴',source:'商品页'}]}]){
    const single=await run(media,params);
    assert.ok(!single.concepts[0].plan.item.sides);
  }
  const listed=[front,...[1,2].map(i=>({...poster,id:'details'+i,rights:'preview'}))];
  const automatic=await createScripts({name},listed,{productLabel:'针织帽',route:'smart',casting,seconds:35,borrowSide:true},[{url,mediaAnalysis:media}]);
  const plan=automatic.concepts[0].plan;
  assert.deepEqual(plan.item.supplement.ids,['details1','details2']);
  checkMaterials(plan,listed);
  assert.throws(()=>checkMaterials(plan,[front,listed[1],{...listed[2],productId:'foreign'}]),/依据/);
  media.windows[5].frames=[{time:25,available:true},{time:21,available:false}];
  assert.ok(!(await run(media,options)).concepts[0].plan.item.sides);
});

test('incorrect product, colour, dimensions, unreviewed and missing views are rejected',async()=>{
  for(const change of [{reverseId:'proof'},{reverseId:'base'},{confirmed:false},{sku:'石墨灰'},{proofIds:[]},{baseId:'wrong'}]){
    await assert.rejects(run(analysis(),{materials:{...materials,...change}}),/图|规格|款式/);
  }
  const d=await run(analysis(),{materials});
  const p=d.concepts[0].plan;
  for(const bad of [image('other','红'),{...back,productId:'b'},{...back,profile:{...back.profile,spec:'100ml'}}, {...back,conflict:'待确认'}]){
    assert.throws(()=>checkMaterials(p,[front,bad,poster]),/同款/);
  }
  const single=await run(analysis(),{materials:{...materials,reverseId:''}});
  assert.equal(single.concepts[0].plan.item.sides,undefined);
  assert.doesNotMatch(single.concepts[0].plan.shots.hookA.narration,/两面/);
});

test('the writing brief uses tagged evidence, no raw review text, subtitles or frame bytes, and protects the reveal',async()=>{
  const media=analysis();
  const reveal=media.windows[5];
  reveal.insights=[{name:'对比转折',text:'私有笔记 500元'}];
  reveal.lines.push('私有台词');
  let sent;
  const draft=await run(media,{materials,useDeepSeek:true},async brief=>{
    sent=brief;
    return [{lines:[{beat:0,line:'私自换掉开头'},{beat:5,line:'另一面是送的'},{beat:3,line:'耳机能完全盖住耳朵。'},{beat:4,line:'再转过去，看看脑后这块。'}]}];
  });
  assert.match(sent.spine,/换面展示/);
  assert.equal(sent.sequence.find(s=>s.beat===5).locked,true);
  assert.ok(sent.sequence.find(s=>s.beat===5).guide.includes('展示差异'));
  assert.doesNotMatch(JSON.stringify(sent),/私有|500元|private|douyin|our-model|冰渊蓝/);
  const rows=buildBoard(draft.concepts[0],stock,draft.structure).rows;
  assert.equal(rows.find(r=>r.cue.i===4).line,'再转过去，看看脑后这块。');
  assert.doesNotMatch(rows.map(r=>r.line).join(''),/耳机|私自|送的/);
});

test('a buyer question can connect the opening and ending while the product reveal stays locked',async()=>{
  const draft=await run(analysis(),{materials,useDeepSeek:true},async ({sequence})=>{
    const first=sequence[0],last=sequence.at(-1);
    return [{lines:[
      {beat:first.beat,question:'两面戴起来差在哪儿？',line:'这顶帽子两面差在哪儿？'},
      {beat:last.beat,question:'两面里更喜欢哪一面？',line:'两面都试过，你选哪一面？'},
      {beat:5,question:'另一面什么样？',line:'另一面还送手套。'}
    ]}];
  });
  const {shots}=draft.concepts[0].plan;
  assert.equal(shots.hookA.question,'两面戴起来差在哪儿？');
  assert.equal(shots.hookA.narration,'这顶帽子两面差在哪儿？');
  assert.equal(shots.close.narration,'两面都试过，你选哪一面？');
  assert.doesNotMatch(JSON.stringify(shots),/另一面还送/);
});

test('只在有换面证据和实际换面镜头时改写平淡开场，保留已有提问',async()=>{
  const media=analysis();
  media.speech=[{start:.1,end:3.8,text:'这个是正面。'}];
  const first=async opts=>(await run(media,opts)).concepts[0].plan.shots.hookA;
  const hook=await first({materials});
  assert.equal(hook.voiceSource.kind,'换面提问');
  assert.match(hook.narration,/翻过来什么样/);
  assert.equal((await first({})).narration,'这个是正面。');
  media.speech[0].text='你们喜欢哪一面？';
  assert.equal((await first({materials})).narration,media.speech[0].text);
});
