import test from 'node:test';
import assert from 'node:assert/strict';
import { extractReferenceStructure, scheduleReference } from '../server/video-reference-structure.js';
import { prepareQuickStoryboard } from '../server/video-quick-draft.js';
import { videoTimeline } from '../dist/video-plan.js';
import { assistVideoPlan } from '../server/video-deepseek.js';
const assets=[{id:'photo-1',name:'自有商品图',kind:'image'}];
const product={name:'维达线条小狗悬挂抽纸'};
const input={facts:[{text:'包装上有挂孔。',source:'已核对包装'}]};
const timed='WEBVTT\n\n00:00:00.000 --> 00:00:02.200\n先实测怎么抽。\n\n00:00:02.200 --> 00:00:11.200\n连续单手取纸。\n\n00:00:11.200 --> 00:00:14.000\n买前核对用法。';

test('one timed demonstration and one plain unboxing reference drive different timing and shots',()=>{
 const demo=prepareQuickStoryboard(assets,product,input,[{title:'实测',transcript:timed}]);
 const box=prepareQuickStoryboard(assets,product,input,[{title:'开箱',transcript:'先开箱看包装。下单前先核对包装规格。接下来看商品外观。'}]);
 assert.equal(demo.structure.source,'timed');
 assert.equal(box.structure.source,'transcript');
 assert.equal(demo.plan.timing.mode,'demo');
 assert.equal(box.plan.timing.mode,'product');
 assert.notDeepEqual(videoTimeline('A',demo.plan),videoTimeline('A',box.plan));
 assert.notDeepEqual(demo.plan.timing.order,box.plan.timing.order);
 assert.match(box.plan.shots.hookA.narration,/包装/);
 assert.match(demo.plan.shots.hookA.narration,/怎么用/);
 for(const d of [demo,box]){
  const a=videoTimeline('A',d.plan), b=videoTimeline('B',d.plan);
  assert.deepEqual(a.slice(1),b.slice(1));
  assert.equal(Math.round(a.reduce((n,s)=>n+s.duration,0)*10),150);
 }
});

test('title only never passes as analyzed timeline',async()=>{
 const draft=prepareQuickStoryboard(assets,product,input,[{title:'维达挂抽开箱测评'}]);
 assert.equal(scheduleReference(extractReferenceStructure({title:'维达挂抽开箱测评'})),null);
 let calls=0;
 const r=await assistVideoPlan(draft,{key:'test',transport:async()=>{calls++;}});
 assert.equal(calls,0);assert.match(r.message,/只有标题/);
});

test('DeepSeek receives only structural hints and keeps sourced facts unchanged',async()=>{
 const draft=prepareQuickStoryboard(assets,product,input,[{title:'参考',url:'https://example.com/reference',transcript:timed}]);
 const r=await assistVideoPlan(draft,{key:'test',transport:async(url,opts)=>{
  assert.equal(url,'https://api.deepseek.com/chat/completions');
  const body=JSON.parse(opts.body);
  assert.equal(body.response_format.type,'json_object');
  assert.equal(body.thinking.type,'disabled');
  const prompt=body.messages[1].content;
  assert.doesNotMatch(prompt,/单手取纸|example\.com|已核对包装/);
  return new Response(JSON.stringify({ choices:[{message:{content:JSON.stringify({shots:{
    hookA:{narration:'维达挂抽，怎么挂？'},
    middle:{narration:'全网最低，限量三提。',guide:'可配包装细节。'}
  }})}}] }));
 }});
 assert.equal(r.provider,'deepseek');
 assert.equal(draft.plan.shots.hookA.narration,'维达挂抽，怎么挂？');
 assert.equal(draft.plan.shots.middle.narration,'包装上有挂孔。');
 const fallback=await assistVideoPlan(draft,{key:'test',transport:async()=>new Response('',{status:429})});
 assert.equal(fallback.provider,'local');
});
