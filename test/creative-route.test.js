import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm} from 'node:fs/promises';
import {recommend} from '../dist/creative-route.js';
import {routeGuide,createScripts} from '../server/video-director.js';
import {createVideoProduction} from '../server/video-production.js';

const product={name:'维达悬挂抽纸'};
const ref={id:'saved',title:'原作标题',url:'https://example.org/not-for-model',
  mediaAnalysis:{duration:8,fullDuration:8,scenes:[],hasAudio:true,
    speech:[{start:0,end:1,text:'原片私有转写'}],
    windows:[{start:0,end:2,lines:[],visual:'标签特写'},
      {start:2,end:6,lines:[],visual:'手持商品'},
      {start:6,end:8,lines:[],visual:'穿搭展示'}]}};
test('reference guide separates estimated screen time, clothing, speech and unknown visuals',()=>{
  const g=routeGuide(ref);
  assert.equal(g.ratio,25);
  assert.equal(g.median,2);
  assert.match(g.sound,/待确认/);
  assert.equal(recommend(g,'针织帽').kind,'穿搭展示');
  assert.equal(recommend(g,'护手油').kind,'手部演示');
  assert.doesNotMatch(JSON.stringify(g),/原片私有转写|example.org/);
  const onlyText=routeGuide({...ref,transcript:'包装是什么样？'});
  assert.equal(onlyText.known,0);
  assert.equal(onlyText.ratio,null);
  assert.equal(routeGuide({title:'真人表演'}).total,0);
  assert.equal(recommend(null,'挂抽',false).route,'director');
});
test('quick is local even with stale AI consent, tracks selected shots and persists one draft',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'creative-route-'));
  t.after(()=>rm(directory,{force:true,recursive:true}));
  let calls=0;
  const service=createVideoProduction({directory,generate:async()=>{calls++;return [];}});
  const draft=await service.previewQuick('sample',{route:'quick',useDeepSeek:true},product,[ref]);
  assert.equal(calls,0);
  assert.equal(draft.input.useDeepSeek,false);
  assert.equal(draft.input.videoStyle,'C');
  assert.equal(draft.concepts.length,1);
  assert.equal(draft.concepts[0].plan.shots.hookA.reference.beat,0);
  await assert.rejects(service.previewQuick('sample',{route:'quick'},product,[]),/主对标/);
  const saved=(await service.summary('sample')).storyboard;
  assert.equal(saved.input.route,'quick');
  assert.equal(saved.previewToken,draft.previewToken);
});
test('smart uses one concept and only categorized evidence, local fallback and director stay distinct',async()=>{
  let sent;
  const result=await createScripts(product,[],{route:'smart',useDeepSeek:true},[ref],{},async context=>{
    sent=context;
    return [0,1,2].map(i=>({title:'选题'+i,promise:'判断放置位置',hooks:['伸手就能拿到纸吗？','洗手台边还能放下吗？'],
      body:[{line:'在洗手台前自然伸手。'},{line:'手肘碰到杯子就另换个地方。'}]}));
  });
  assert.equal(result.concepts.length,1);
  assert.equal(result.director.provider,'deepseek');
  assert.equal(sent.adaptation.format,'手部演示');
  assert.doesNotMatch(JSON.stringify(sent),/原片私有转写|原作标题|example.org/);
  const fallback=await createScripts(product,[],{route:'smart',useDeepSeek:true},[ref],{},async()=>{throw Error('down')});
  assert.equal(fallback.concepts.length,1);
  assert.equal(fallback.concepts[0].plan.shots.hookA.reference.beat,1);
  assert.equal(fallback.director.provider,'local');
  assert.equal((await createScripts(product,[],{route:'director'},[ref])).concepts.length,3);
  await assert.rejects(createScripts(product,[],{route:'other'},[ref]),/创作路线/);
});
test('switching references changes local adaptation and keeps original evidence separate',async()=>{
  const shots=await Promise.all(['一提两提，开箱。','这款质量好吗？试试抽取。'].map(async transcript=>{
    const draft=await createScripts(product,[],{route:'smart'},[{...ref,transcript}]);
    return draft.concepts[0].plan.shots;
  }));
  assert.notEqual(shots[0].middle.narration,shots[1].middle.narration);
  assert.notEqual(shots[0].middle.direction,shots[1].middle.direction);
});
