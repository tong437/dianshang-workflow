import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCreativeArchive,parseAnalysis,recognize} from '../server/creative-vision.js';
import {directReplica,directorHistory} from '../server/replica-director.js';
import {replicaPlan,replicaBoard,replicaDefaults,templateSound} from '../dist/replica-plan.js';
import {libtvPrompt} from '../dist/libtv.js';

const frames=[80,80.1,80.2,80.8,81.8,82,82.1,83.6].map(time=>({time,thumb:'local-frame'}));
const ranges=[[80,83.7]];
const answer={title:'离手环绕',sourceLabel:'饮品',shots:[
  {first:0,last:1,pivot:1,action:'80秒手托饮品，80.1秒松开，饮品悬空',camera:'固定近景',transition:'开场'},
  {first:2,last:4,pivot:3,action:'配料从前后绕行',trajectory:'饮品向左倾斜',pace:'逐渐加速',layers:'先前景后背面',light:'左上柔光',transition:'连续'},
  {first:5,last:7,pivot:6,action:'饮品向右倾斜，换景定格',transition:'换景'}
]};
const image={id:'bottle',kind:'image',profile:{usable:true,model:true},rights:'owned',width:600};
const casting={mode:'product'};
const reply=obj=>Response.json({usage:{total_tokens:12},choices:[{message:{content:JSON.stringify(obj)}}]});

test('精拆、核对、换品、导演检查、Seedance 编排和制作记录使用同一组选段证据',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ad-pipeline-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  let calls=0;
  const a=createCreativeArchive({directory:dir,resolve:()=>({id:'123456789012',url:'local-only'}),
    read:async()=>({duration:84,digest:'video',frames}),request:input=>recognize(input,{key:'mock',transport:async(_,req)=>{
      const messages=JSON.parse(req.body).messages;
      calls++;
      assert.match(messages[0].content,/pivot/);
      assert.match(messages[0].content,/trajectory/);
      assert.equal(messages[1].content.filter(x=>x.type==='image_url').length,frames.length);
      return reply(answer);
    }})});
  let doc=await a.run({action:'open'});
  const run=(action,fields={})=>a.run({action,id:doc.id,revision:doc.revision,caseId:doc.cases[0]?.id,...fields});
  doc=await run('prepare',{ranges});
  doc=await run('recognize',{confirm:true});
  const edit=structuredClone(doc.cases[0].analysis);
  edit.shots[1].pivot=0;
  edit.shots[1].pace='先快后慢';
  doc=await run('review',{edit:{...edit,productOnly:true,completeAd:true}});
  const c=doc.cases[0];
  const archive=await a.template({id:doc.id,caseId:c.id,version:c.version});
  assert.equal(archive.shots[1].pivotTime,80.8);
  assert.equal(archive.shots[1].pace,'先快后慢');
  assert.equal(c.analysis.shots[1].pace,'逐渐加速');
  const label='玫瑰油',base=replicaDefaults(archive,label);
  assert.doesNotMatch(base.beats[0].direction,/80秒|80.1秒/);
  const opts={label,appearance:'一只玻璃瓶',assetId:image.id,scene:'固定近景',confirm:true,post:templateSound(archive,base,label)};
  const result=await directReplica(archive,{name:label},opts,{key:'mock',transport:async(_,req)=>{
    calls++;
    const messages=JSON.parse(req.body).messages;
    assert.match(messages[0].content,/Seedance/);
    assert.match(messages[0].content,/光向/);
    assert.doesNotMatch(req.body,/local-frame|local-only|base64/);
    const beat=JSON.parse(messages[1].content).shots[1];
    assert.equal(beat.pivotOffset,.6);
    assert.equal(beat.layers,'先前景后背面');
    return reply({shots:['手松开瓶子，瓶子悬浮','花瓣在前后绕行','瓶身右倾特写定格'].map((direction,i)=>({i,direction,line:''}))});
  }});
  const history=directorHistory();
  history.record('task',archive,opts,result);
  const selection={...opts,...result};
  const adaptation=history.match('task',archive,selection);
  assert.equal(history.match('other',archive,selection),undefined);
  assert.equal(history.match('task',archive,{...selection,directions:['修改']}),undefined);
  const plan=replicaPlan({...archive,adaptation},casting,image,selection);
  const info=plan.replica.production;
  assert.equal(info.breakdown.frames,8);
  assert.equal(info.breakdown.skill,'ad-breakdown@1');
  assert.deepEqual(info.adaptation.skills,[info.compiler,info.director]);
  assert.match(info.checks.join(''),/离手/);
  const board=replicaBoard(plan,[image]);
  const prompt=libtvPrompt(board,0);
  assert.match(prompt,/按时间轴切镜/);
  assert.match(prompt,/主体向左倾斜/);
  assert.match(prompt,/绕到主体背后/);
  assert.match(prompt,/先快后慢/);
  assert.match(prompt,/左上柔光/);
  assert.match(prompt,/约 0.8 秒/);
  assert.doesNotMatch(prompt,/饮品|80\.8|单个连续镜头/);
  assert.equal(board.shoot.billable,4);
  assert.equal(board.total,3.7);
  assert.equal(calls,2);
});

test('错误帧编号不能变成证据，低把握运动不会强加到已改动作',()=>{
  const bad=structuredClone(answer);
  bad.shots[1].pivot=5;
  assert.throws(()=>parseAnalysis(bad,{frames,ranges}),/镜头依据/);
  const ad={...parseAnalysis(answer,{frames,ranges}),ranges,productOnly:true};
  ad.shots[1].confidence='低';
  const plan=replicaPlan(ad,casting,image,{label:'新商品',directions:['静止','镜头环绕商品','停留']});
  assert.match(plan.replica.production.checks.join(''),/机位冲突/);
  const board=replicaBoard(plan,[image]);
  assert.doesNotMatch(libtvPrompt(board,0),/向左倾|环绕物|逐渐加速/);
});

test('旧精拆可单独准备新版帧，重复准备复用缓存，不重写旧稿或自动请求识别',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ad-upgrade-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  let calls=0,reads=0;
  const a=createCreativeArchive({directory,resolve:()=>({id:'123456789012',url:'original'}),
    read:async()=>{reads++;return {duration:84,digest:'clip',frames};},
    request:async()=>{calls++;return {model:'old',answer};}});
  let doc=await a.run({action:'open'});
  const run=(action,fields={})=>a.run({action,id:doc.id,revision:doc.revision,caseId:doc.cases[0]?.id,...fields});
  doc=await run('prepare',{ranges});
  doc=await run('recognize',{confirm:true});
  doc=await run('review',{edit:answer});
  const old=doc.cases[0];
  doc=await run('prepare',{ranges,upgrade:true});
  doc=await run('prepare',{ranges,upgrade:true});
  assert.deepEqual(doc.cases[0],old);
  assert.equal(doc.cases[1].upgradeOf,old.id);
  assert.equal(doc.cases.length,2);
  assert.equal(calls,1);
  assert.equal(reads,3);
});
