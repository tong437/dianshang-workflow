import test from 'node:test';
import assert from 'node:assert/strict';
import {createScripts,routeGuide} from '../server/video-director.js';
import {buildBoard} from '../dist/ai-board.js';
import {libtvPrompt} from '../dist/libtv.js';
import {handoffText} from '../dist/script-editor.js';
import {editedBoard} from '../server/libtv-mix.js';

const product={name:'户外针织帽'};
const image={id:'blue',kind:'image',category:'白底图',rights:'owned',profile:{model:true,usable:true,color:'蓝',flags:[],words:[]}};
const casting={mode:'half',automatic:true,person:{id:'ours',name:'自己的模特',photos:['front','side'],tone:'friendly'}};
const actions=['复古的感觉','这个是正面','头发披下来','戴耳机','帽顶有余量','看看反面','红色的配色','转头看侧面','户外拍照'];
function refFor(lines,step=4){
  return {title:'原片私有标题',url:'https://example.org/private',mediaAnalysis:{
    scenes:[],duration:lines.length*step,fullDuration:lines.length*step,
    windows:lines.map((text,i)=>({start:i*step,end:(i+1)*step,lines:[text],visual:'穿搭展示'}))}};
}
const promo=Array(12).fill('红色手套 99元 领券下单');
const ref=refFor([...promo,...actions,...promo]);
const run=(options={},reference=ref,generate)=>createScripts(product,[image],{
  route:'smart',casting,productLabel:product.name,...options
},[reference],{},generate);

test('continuous late window drives the ordered shoot, visible cast, handoff and edit reconstruction',async()=>{
  const guide=routeGuide(ref,product);
  for(const seconds of [undefined,30,40]){
    const d=await run({seconds});
    const c=d.concepts[0],p=c.plan;
    const target=seconds??35;
    assert.equal(d.structure.end-d.structure.start,target);
    assert.ok(d.structure.start>=44);
    assert.equal(d.structure.span,guide.selections[target].span);
    assert.equal(p.total,target);
    const b=buildBoard(c,[image],d.structure);
    assert.ok(b.rows.length>=7);
    assert.ok(b.rows.every((r,i)=>r.cue&&(!i||r.cue.i>b.rows[i-1].cue.i)));
    assert.ok(b.rows.every(r=>r.cue.start>=d.structure.start&&r.cue.end<=d.structure.end));
    assert.ok(b.shoot.groups.every(g=>g.seconds<=15&&g.seconds>=4&&g.portraits.includes('front')));
    assert.equal(b.shoot.segments.at(-1).end,target);
    const prompts=b.shoot.groups.map((_,i)=>libtvPrompt(b,i)).join('');
    assert.match(prompts,/耳朵/);
    assert.doesNotMatch(prompts,/耳机|尖角|折边/);
    assert.match(prompts,/往后拢/);
    assert.doesNotMatch(prompts,/红色|99元|手套|领券|原片私有|example.org|自己的模特|外套/);
    assert.match(handoffText(b,c),/未绑定同款两面/);
    const state={assets:[image],libtvMedia:[],storyboard:{...d,previewToken:'t'}};
    const restored=editedBoard(state,{edit:p,previewToken:'t',variant:'A',concept:0});
    assert.deepEqual(restored.board.shoot,b.shoot);
  }
});

test('DeepSeek can only polish keyed lines, keeping actions when a line drifts or a response fails',async()=>{
  const base=await run();
  const result=await run({useDeepSeek:true},ref,async brief=>{
    assert.doesNotMatch(JSON.stringify(brief),/99元|红色|自己的模特|原片私有|example.org/);
    const pick=topic=>brief.sequence.find(s=>s.topic===topic).beat;
    return [{setting:'错误的场景',lines:[
      {beat:pick('整理帽顶'),line:'帽顶捏一下，再往后拨。',direction:'换衣服'},
      {beat:pick('耳侧指示'),line:'耳朵旁的红色手套一起买。'},
      {beat:pick('正面试戴'),line:'正面这样搭配外套。'},
      {beat:999,line:'完全另起炉灶。'}
    ]}];
  });
  assert.equal(result.director.provider,'deepseek');
  const p=result.concepts[0].plan,old=base.concepts[0].plan;
  assert.equal(p.continuity,old.continuity);
  assert.deepEqual(p.order,old.order);
  const changed=p.order.filter(k=>p.shots[k].narration!==old.shots[k].narration);
  assert.equal(changed.length,1);
  assert.equal(p.shots[changed[0]].direction,old.shots[changed[0]].direction);
  assert.match(p.shots[changed[0]].narration,/帽顶捏/);
  const failed=await run({useDeepSeek:true},ref,async()=>{throw Error('timeout');});
  assert.deepEqual(failed.concepts,base.concepts);
});

test('only verified facts enter the script, static inserts use our own material',async()=>{
  const d=await run({facts:[{text:'双面双色',source:'本款商品页'}]});
  const c=d.concepts[0],b=buildBoard(c,[image],d.structure);
  const fact=b.rows.find(r=>r.source==='card');
  assert.equal(fact.line,'双面双色');
  assert.equal(fact.asset.id,image.id);
  assert.equal(c.plan.shots[fact.key].evidence,'本款商品页');
  assert.ok(b.shoot.billable<35);
  assert.doesNotMatch(b.shoot.groups.map((_,i)=>libtvPrompt(b,i)).join(''),/红色|翻面/);
});

test('late actions past index 60 remain addressable, untimed transcripts do not get invented timestamps',async()=>{
  const late=await run({},refFor([...Array(70).fill('领券下单'),...actions],2));
  const p=late.concepts[0].plan;
  assert.ok(p.shots.close.reference.beat>60);
  const manual=await run({referenceTranscript:actions.join('。')});
  assert.match(manual.structure.span,/逐字稿/);
  assert.equal(manual.structure.start,undefined);
  assert.match(manual.concepts[0].warnings.join(''),/没有时间码/);
  const weak=await run({},refFor(['看到没有','现在','下单'],2));
  assert.equal(weak.structure.span,undefined);
  assert.match(weak.concepts[0].warnings.join(''),/动作不足/);
});
