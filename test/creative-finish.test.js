import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {autoFinish,validateFinish} from '../dist/creative-finish.js';
import {replicaBoard,replicaDefaults,replicaPlan} from '../dist/replica-plan.js';
import {takeDescription} from '../dist/production-cut.js';
import {createVideoProduction} from '../server/video-production.js';
import {createScripts} from '../server/video-director.js';
import {recognize} from '../server/creative-vision.js';
import {directReplica} from '../server/replica-director.js';
import {motionEdit,editSettings} from '../server/creative-edit.js';
import {assembleTimeline,editedBoard} from '../server/libtv-mix.js';
const image={id:'photo',name:'帽子',kind:'image',category:'白底图',rights:'owned',profile:{model:true,usable:true,flags:[]}};
const casting={mode:'half',person:{id:'p',name:'小悠',look:'白衣',photos:['front','side']}};
const a={id:'work',caseId:'film',version:'v',ranges:[[0,7]],scene:'桌面',title:'探头',
  shots:[{first:0,last:0,start:0,end:3,action:'拿起',purpose:'拿起',adapt:'提起商品',seconds:4,dialogue:'这顶很特别',delivery:'对镜'},
    {first:1,last:1,start:3,end:7,action:'走近',purpose:'走近',adapt:'走近看商品',seconds:4,reset:true}]};
const base=replicaDefaults(a,'针织帽');
const post=autoFinish(a,base.beats);
const make=overrides=>replicaPlan(a,casting,image,{label:'针织帽',post,...overrides});
const clips=board=>board.shoot.groups.map((g,i)=>({id:'c'+i,kind:'video',width:490,height:860,project:'canvas',duration:g.seconds,
  take:takeDescription(board,g),audio:g.direct,delivery:g.direct?'sync':'voice'}));
const args={concept:0,previewToken:'a',variant:'A',narrator:'captions'};

test('口播跟随台词证据，纯剧情不补讲解，按包装和镜头安排拟音',()=>{
  assert.equal(post.mode,'sync');
  assert.equal(post.music,'none');
  assert.equal(post.shots[1].join,'fade');
  const silent=autoFinish({shots:[{},{}]},base.beats,'袋装零食');
  assert.equal(silent.mode,'none');
  assert.equal(silent.shots[0].effect,'rustle');
  assert.throws(()=>validateFinish({...post,music:'unknown'},base));
  assert.throws(()=>make({post:{...post,shots:post.shots.map(s=>({...s,at:4}))}}));
  assert.throws(()=>make({post:{...post,shots:post.shots.map(s=>({...s,line:'字'.repeat(31)}))}}),/缩短/);
});
test('对镜按生成段开声音，只混入台词所在区间，强制核对且不能变速',()=>{
  const plan=make(),board=replicaBoard(plan,[image]);
  const [g1,g2]=board.shoot.groups;
  assert.match(g1.prompt,/对镜说普通话「这顶很特别」/);
  assert.match(g1.prompt,/口型逐字同步/);
  assert.doesNotMatch(g1.prompt,/无声/);
  assert.equal(g2.direct,false);
  const state={storyboard:{concepts:[{plan}],previewToken:'a'},assets:[image],libtvMedia:clips(board)};
  const input={...args,clips:['c0','c1'],edit:plan};
  assert.throws(()=>assembleTimeline(state,input),/口型/);
  input.lipReviewed=true;
  const selection=assembleTimeline(state,input);
  assert.deepEqual(selection.plan.shots.hookA.native,{id:'c0',offset:0});
  assert.equal(selection.parts[0].edit.locked,true);
  assert.throws(()=>assembleTimeline(state,{...input,cuts:[{speed:1,offset:.1,join:'cut'}]}),/口播/);
  state.libtvMedia[0].audio=false;
  assert.throws(()=>assembleTimeline(state,input),/原声/);
});
test('视觉请求带选段转写，编导请求只发送文字，拒绝乱序和越界响应',async()=>{
  const speech=[{start:1,end:2,text:'你看这里'}];
  const response=data=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(data)}}]})});
  await recognize({speech,frames:[{time:1,thumb:'AA'}],duration:3},{key:'x',transport:async(_,opts)=>{
    const content=JSON.parse(opts.body).messages[1].content;
    assert.deepEqual(JSON.parse(content[0].text).speech,speech);
    return response({});
  }});
  let sent=0;
  const run=(change,confirm=true)=>directReplica(a,{name:'新帽子'},{label:'针织帽',confirm,assetId:'privatePhoto'},{key:'x',transport:async(_,opts)=>{
    sent++;assert.doesNotMatch(opts.body,/privatePhoto|base64/);assert.match(opts.body,/这顶很特别/);
    return response({...post,shots:post.shots.map((s,i)=>({...s,i,direction:'轻捏帽沿',...change}))});
  }});
  await assert.rejects(run({},false),/确认/);
  assert.equal(sent,0);
  assert.deepEqual((await run({})).directions,['轻捏帽沿','轻捏帽沿']);
  await assert.rejects(run({i:0}),/校验/);
  assert.equal(sent,2);
});
test('动作剪辑保持时间轴，手动覆盖禁止越界和非法转场',()=>{
  const trace=Array(41).fill(0);trace[7]=20;trace[37]=21;
  const {speed,offset}=motionEdit(trace,4,3);
  assert.ok(speed>1&&offset>0&&offset+speed*3<=4.001);
  const edit=x=>editSettings({length:3},{duration:4},{offset:0,speed:1.2,join:'fade',...x},false);
  assert.equal(edit({}).speed,1.2);
  for(const x of [{speed:2},{offset:1},{join:'filter'},{speed:-1}])assert.throws(()=>edit(x));
});
test('七镜创意保留实拍，合成时带上声音和剪辑依据',async()=>{
  const draft=await createScripts({name:'老面猫耳朵零食'},[image],{route:'creative',singlePlan:true,casting:{mode:'product'},seconds:35},[],{});
  const edit=structuredClone(draft.concepts[0].plan);
  const state={assets:[image,{id:'proof',kind:'video',rights:'owned',duration:9}],storyboard:{...draft,previewToken:'a'}};
  for(const shot of Object.values(edit.shots))if(shot.needsFootage)shot.pictureId='proof';
  const {board}=editedBoard(state,{...args,edit});
  state.libtvMedia=clips(board);
  const selection=assembleTimeline(state,{...args,edit,clips:state.libtvMedia.map(m=>m.id)});
  assert.equal(selection.plan.finish.shots.length,7);
  assert.ok(selection.parts.find(p=>p.id==='proof').edit.locked);
  assert.ok(selection.shoot.every(g=>g.prompt));
});
test('归档只接受已验收的同一成片，模型配音需要明确确认',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'film-approval-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const plan=make({post:{...post,mode:'voice'}});
  await mkdir(join(directory,'demo'));
  await writeFile(join(directory,'demo','production.json'),JSON.stringify({storyboard:{concepts:[{plan}],previewToken:'a'},assets:[image],
    versions:[{id:'v',kind:'libtv',status:'ready',replicaToken:'a'}]}));
  const service=createVideoProduction({directory,vision:true});
  const run=data=>service.libtvAction('demo',{},data);
  await assert.rejects(run({...args,action:'accept-film',version:'v'}),/验收/);
  await assert.rejects(run({...args,action:'accept-film',version:'v',approved:true,previewToken:'b'}),/请选择/);
  await assert.rejects(run({...args,action:'seed-start',edit:plan,settings:{paragraphs:[{text:'试听'}]}}),/确认/);
});
