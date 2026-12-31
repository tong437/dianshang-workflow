import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {replicaPlan,replicaBoard,compareTime} from '../dist/replica-plan.js';
import {canCrop,canReference,validPack} from '../dist/material-choice.js';
import {takeDescription} from '../dist/production-cut.js';
import {libtvPrompt} from '../dist/libtv.js';
import {assembleTimeline} from '../server/libtv-mix.js';
import {createLibTV} from '../server/libtv.js';
import {createVideoProduction} from '../server/video-production.js';

const casting={mode:'half',person:{name:'小悠',look:'深棕色头发',id:'x',version:1,photos:['front','side']}};
const image={id:'snack',kind:'image',screened:true,rights:'preview',category:'商品全貌',productId:'123',ext:'.jpg',
  profile:{model:true,usable:true,version:1,flags:[]}};
function reference(){
  const descriptions=['举石','车窗碎裂','停顿','走近','压低墨镜','拖影','重播破窗','握住炸鸡桶','取走','两名警察迟到'];
  return {id:'12345678901234',caseId:'case',version:'review',ranges:[[0,5.92],[7.08,13.68]],edit:'破窗后回放',title:'车窗',
    shots:[0,.2,.5,1.6,3.2,5.9,7.1,8.9,10.4,12.1].map((start,i)=>({start,end:start,action:descriptions[i],camera:'固定',interaction:'伸手',purpose:'示例',first:i,last:i}))};
}
const input={label:'老面猫耳朵零食',assetId:image.id};
test('review timing cuts the insert once and reuses the exact second take for the teaser',()=>{
  const plan=replicaPlan(reference(),casting,image,input);
  const board=replicaBoard(plan,[image]);
  assert.equal(board.total,12.5);
  assert.equal(board.shoot.billable,12);
  assert.deepEqual(board.rows.map(r=>r.start),[0,.2,.5,1.6,3.2,5.9,7.7,9.2,10.9]);
  assert.equal(compareTime(board.rows[6],10.2),9);
  assert.equal(compareTime(board.rows[7],10.5),9.3);
  assert.deepEqual(board.shoot.groups.map(g=>[g.seconds,g.length]),[[5,4.3],[7,6.6]]);
  const prompt=libtvPrompt(board,1);
  assert.match(prompt,/捏紧袋顶/);assert.match(prompt,/小悠/);
  assert.doesNotMatch(prompt,/炸鸡桶|肯德基|https?:|base64/);
  const libtvMedia=board.shoot.groups.map((g,i)=>({id:'take'+i,kind:'video',width:480,height:854,duration:g.seconds,project:'one',take:takeDescription(board,g)}));
  const state={storyboard:{previewToken:'rev',concepts:[{plan}]},assets:[image],libtvMedia};
  const data={previewToken:'rev',concept:0,edit:{order:plan.order},variant:'A',narrator:'captions',clips:['take0','take1']};
  const selected=assembleTimeline(state,data);
  assert.deepEqual(selected.parts.map(p=>[p.id,p.from,p.duration]),[['take1',0,1.6],['take0',1.6,4.3],['take1',5.9,6.6]]);
  assert.equal(selected.plan.shots.hookA.pictureId,'take1');
  assert.throws(()=>assembleTimeline(state,{...data,narrator:'track'}),/无声/);
  assert.throws(()=>assembleTimeline(state,{...data,clips:[...data.clips].reverse()}),/旧分镜/);
  libtvMedia[0].take='';
  assert.throws(()=>assembleTimeline(state,{...data,reviewed:true}),/绑定/);
});
test('arbitrary archives preserve total time and support edited action, without a canned replay',()=>{
  for(const duration of [2.4,12,15.1,24,40]){
    const a={...reference(),ranges:[[3,3+duration]],shots:[{start:3,end:3+duration,action:'转身',camera:'跟拍',purpose:'开场'}]};
    const plan=replicaPlan(a,casting,image,{label:'帽子',directions:['接住帽子']});
    const b=replicaBoard(plan,[image]);
    assert.equal(b.total,duration);
    assert.equal(b.replica.replay,0);
    assert.ok(b.shoot.groups.every(g=>g.seconds>=4&&g.seconds<=15&&g.prompt.includes('接住帽子')&&!g.prompt.includes('车窗')));
    assert.equal(Math.round(10*b.shoot.groups.reduce((n,g)=>n+g.length,0)),duration*10);
  }
});
test('a portrait poster remains blocked, only a separately inspected small package is usable',()=>{
  const src={...image,category:'真人展示',profile:{category:'真人展示',flags:['广告文字'],model:false}};
  const pack={...image,id:'crop',parent:src.id,profile:{...image.profile,packageFace:true},category:'单包正面',region:{w:.35,h:.45},screenedDetail:true};
  assert.equal(canReference(src),false);
  assert.equal(canCrop(src),true);
  assert.equal(canCrop({...src,screened:false}),false);
  assert.equal(validPack(pack,[src]),true);
  for(const patch of [{screenedDetail:false},{profile:image.profile},{productId:'456'},{region:{w:.8,h:.8}},{profile:{...pack.profile,edgeText:true}}])
    assert.equal(validPack({...pack,...patch},[src]),false);
  assert.throws(()=>replicaPlan(reference(),casting,src,input),/单品图/);
});
test('independent saved replica, optimistic save and LibTV preflight with a fake CLI',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'replica-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  await mkdir(join(directory,'task'));
  await writeFile(join(directory,'task','production.json'),JSON.stringify({storyboard:{previewToken:'original'},assets:[image],versions:[]}));
  const calls=[];
  const libtv=createLibTV({prepare:async()=>{},run:async args=>{
    calls.push(args[0]);
    return {schema:{modelKey:'star-video2-mini',properties:{duration:{min:4,max:15},enableSound:{enum:['off']},
      ratio:{enum:['9:16']},resolution:{enum:['480p']},modeType:{items:{image2video:[1,9]}},portrait:true,enablePortraitCheck:{default:1}}}};
  }});
  const prod=createVideoProduction({directory,libtv}),product={sourceProductId:'123',name:'猫耳朵'};
  const save=changes=>prod.prepareReplica('task',product,{...input,...changes},reference(),casting);
  const {previewToken,concepts}=await save();
  assert.equal((await save({previous:previewToken})).previewToken,previewToken);
  assert.equal((await prod.summary('task',null,product)).storyboard.previewToken,'original');
  await assert.rejects(save(),/已更新/);
  const plan=concepts[0].plan,b=replicaBoard(plan,[image]);
  const preflight=(g,changes={})=>prod.libtvAction('task',product,{action:'preflight',concept:0,group:g.index,variant:'A',edit:{order:plan.order},previewToken,
    ids:g.images,seconds:g.seconds,resolution:'480p',prompt:g.prompt,portrait:{id:'x',version:1,mode:'half',photos:g.portraits},...changes},
    {resolve:async()=>casting,image:async()=>({bytes:Buffer.from('test')})});
  for(const g of b.shoot.groups){
    const {prepared}=await preflight(g);
    assert.equal(prepared.images,1);assert.equal(prepared.portraits,2);
    await assert.rejects(preflight(g,{prompt:'已改写'}),/生成指令/);
  }
  assert.deepEqual(calls,['account','model','account','model']);
});
