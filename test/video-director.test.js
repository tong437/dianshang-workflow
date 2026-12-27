import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScripts, creativeContext, compileConcept } from '../server/video-director.js';
import { mismatch } from '../server/asset-review.js';
import { createVideoProduction } from '../server/video-production.js';
import { videoTimeline } from '../dist/video-plan.js';
import { fillEmptyPictures, scriptText } from '../dist/script-editor.js';
import { renderSubtitles } from '../server/video-render.js';

const product={name:'维达线条小狗悬挂抽纸'};
const ref={id:'ref',title:'原视频私有标题',url:'https://example.org/secret',transcript:'一提两提，开箱才知道能有这么多。最后看规格。'};
const idea={title:'挂抽放哪儿',promise:'判断空位',hooks:['挂抽放这儿顺手吗？','挂抽的位置怎么选？'],
  body:[{line:'在洗手台前抬起手，试着够一下。',direction:'侧拍，伸手指向挂点。'},{line:'手会碰到台面，就另换个地方。'}]};

test('same SKU follows the chosen opening and changes the body and shooting notes',async()=>{
  const [a,b]=await Promise.all([ref,{...ref,transcript:'这款质量好吗？试着往下抽。'}].map(r=>createScripts(product,[],{},[r])));
  assert.equal(a.structure.lead,'数量悬念');
  assert.equal(b.structure.lead,'质疑验证');
  assert.equal(a.concepts.length,3);
  const [x,y]=[a,b].map(d=>d.concepts[0].plan.shots.middle);
  assert.notEqual(x.narration,y.narration);
  assert.notEqual(x.direction,y.direction);
  assert.equal(x.pictureId,'');
  assert.match(scriptText(b.concepts[0]),/侧面中景/);
  const title=await createScripts(product,[],{},[{title:'实测结果'}]);
  assert.ok(title.concepts[0].warnings.some(w=>w.includes('只有标题')));
});

test('AI context carries structure only, exact facts retain their local sources',async()=>{
  const facts=[{text:'每包有200抽',source:'秘密凭据'}];
  const media=[{kind:'image',id:'photo',name:'私人照片.png'}];
  const result=await createScripts(product,media,{facts,useDeepSeek:true,seconds:30},[ref],{},async context=>{
    assert.doesNotMatch(JSON.stringify(context),/私有标题|example.org|开箱才知道|秘密凭据|私人照片/);
    assert.deepEqual(context.verified,[facts[0].text]);
    assert.equal(context.reference.lead,'数量悬念');
    return [{...idea,body:[idea.body[0],{fact:0,line:'错误数据'},idea.body[1]]}];
  });
  const c=result.concepts[0];
  assert.equal(c.provider,'deepseek');
  assert.equal(c.plan.shots.beat1.narration,facts[0].text);
  assert.equal(c.plan.shots.beat1.evidence,facts[0].source);
  assert.equal(c.plan.shots.middle.direction,idea.body[0].direction);
  assert.equal(c.plan.total,30);
  assert.deepEqual(videoTimeline('A',c.plan).slice(1),videoTimeline('B',c.plan).slice(1));
  assert.equal(result.concepts[1].provider,'local');
});

test('copied lines, packaging assumptions, unverified claims and duplicate proposals are filtered',async()=>{
  const ctx=creativeContext(product,[],{},[ref]);
  for(const line of ['一提两提，开箱才知道能有这么多。','把包装翻到背面，找悬挂方式那行字。','全网最低的200抽']){
    assert.throws(()=>compileConcept({...idea,body:[{line},idea.body[1]]},ctx),/未通过|未经核实/);
  }
  const result=await createScripts(product,[],{useDeepSeek:true},[ref],{},async()=>[idea,idea]);
  assert.deepEqual(result.concepts.map(c=>c.provider),['deepseek','local','local']);
  assert.match(result.director.message,/方案相似/);
  const failure=await createScripts(product,[],{useDeepSeek:true},[],{},async()=>{throw Error('transport secrets');});
  assert.equal(failure.director.provider,'local');
  assert.doesNotMatch(failure.director.message,/secrets/);
});

test('wrong paper category and clips shorter than the shot cannot be auto-bound',async()=>{
  const conflict=mismatch(product.name,['维达','便携式餐巾纸']);
  assert.match(conflict,/便携式餐巾纸/);
  assert.equal(mismatch(product.name,['悬挂抽纸','餐巾纸']),'');
  const result=await createScripts(product,[{id:'x',kind:'image',conflict},{id:'y',kind:'video',duration:1}],{},[]);
  assert.deepEqual(result.conflicts,[conflict]);
  assert.ok(Object.values(result.concepts[0].plan.shots).every(s=>!s.pictureId));
});

test('saved proposals reject stale references, incomplete edits and missing media before rendering',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'script-board-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const service=createVideoProduction({directory});
  const draft=await service.previewQuick('task',{},product,[ref]);
  const {storyboard}=await createVideoProduction({directory}).summary('task');
  assert.deepEqual(storyboard.previewToken,draft.previewToken);
  const {order,shots}=draft.concepts[0].plan;
  const payload={previewToken:draft.previewToken,concept:0,order,shots,referenceId:'ref'};
  const run=options=>service.startQuick('task',{...payload,...options},product);
  await assert.rejects(run({previewToken:'old'}),/方案已更新/);
  await assert.rejects(run({referenceId:'other'}),/对标已更换/);
  await assert.rejects(run({order:order.slice(1)}),/镜头顺序/);
  await assert.rejects(run({shots:{...shots,hookB:{duration:10}}}),/相同时长/);
  await assert.rejects(run({}),/素材不可用/);
  const {hookB,...visible}=shots;
  await assert.rejects(run({singleOpening:true,shots:visible}),/素材不可用/);
  assert.equal((await service.summary('task')).busy,false);
});

test('reordered shots drive both script export and subtitles across a minute boundary',async()=>{
  const c=(await createScripts(product,[],{},[])).concepts[0];
  c.plan.order.reverse();
  for(const s of Object.values(c.plan.shots)) s.duration=17;
  const srt=renderSubtitles(c.plan,'B');
  assert.match(srt,/00:00:51,000 --> 00:01:08,000/);
  assert.ok(srt.indexOf(c.plan.shots.close.caption)<srt.indexOf(c.plan.shots.middle.caption));
  assert.ok(scriptText(c).includes('51–68 秒'));
});

test('fill empty shots with a chosen product photo without replacing existing bindings',async()=>{
  const {plan}=(await createScripts(product,[],{},[])).concepts[0];
  const assets=[{id:'other',kind:'video'}, {id:'wrong',kind:'image',conflict:'不匹配'},
    {id:'safe',kind:'image',name:'商品正面.png'}];
  plan.shots.middle.pictureId='other';
  plan.shots.close.pictureId='removed';
  for(const id of ['other','wrong','unknown']) assert.equal(fillEmptyPictures(plan,assets,id),0);
  assert.equal(fillEmptyPictures(plan,assets,'safe'),Object.keys(plan.shots).length-1);
  assert.equal(plan.shots.middle.pictureId,'other');
  assert.equal(plan.shots.close.pictureId,'safe');
  assert.equal(plan.shots.hookB.pictureName,'商品正面.png');
  assert.equal(fillEmptyPictures(plan,assets,'safe'),0);
});

test('verified details are optional, never a checklist or a mandatory opening',async()=>{
  const facts=[{text:'30ml',source:'外盒'},{text:'香型',source:'标签'}];
  const ctx=creativeContext(product,[],{facts},[ref]);
  assert.doesNotThrow(()=>compileConcept(idea,ctx));
  for(const body of [[{fact:0},...idea.body],[...idea.body,{fact:1}],[idea.body[0],{fact:0},{fact:1},idea.body[1]]])
    assert.throws(()=>compileConcept({...idea,body},ctx),/正文中间/);
  const d=await createScripts({name:'润养手甲护手油'},[],{facts},[]);
  for(const c of d.concepts)assert.ok(Object.values(c.plan.shots).every(s=>!s.fact));
});

test('clues are traceable, skip discounts and stay out of unconfirmed model input',async()=>{
  const {productClues}=await import('../dist/material-choice.js');
  const asset={id:'pic',kind:'image',name:'原包装.jpg',profile:{words:['30ml','原价99元','赠送50ml','不支持USB充电','水润嫩白']}};
  assert.deepEqual(productClues([asset]).map(x=>[x.text,x.id]),[['30ml','pic']]);
  assert.deepEqual(productClues([{...asset,conflict:'错品'}]),[]);
  const ctx=creativeContext(product,[asset],{},[ref]);
  assert.doesNotMatch(JSON.stringify(ctx.context),/30ml|原包装|水润嫩白/);
});

test('studio requests one complete script for a new original project',async()=>{
  const result=await createScripts(product,[],{route:'director',seconds:35,singlePlan:true},[]);
  assert.equal(result.concepts.length,1);
  assert.equal(result.concepts[0].plan.total,35);
});
