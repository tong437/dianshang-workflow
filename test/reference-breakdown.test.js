import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBreakdowns,breakdown} from '../server/reference-breakdown.js';
import {prepareQuickStoryboard} from '../server/video-quick-draft.js';

const url='https://www.douyin.com/video/7682821959990682011';
const media={itemId:'7682821959990682011',duration:10,fullDuration:20,hasAudio:true,scenes:[{},{}],
  speech:[{start:0,end:2,text:'一提两提到手几提？'},{start:4,end:6,text:'现在来测一下'}],
  windows:[{start:0,end:3,visual:'拆箱展示',lines:[],thumb:'abc'},
    {start:3,end:7,visual:'手部操作',lines:['湿水测试']},{start:7,end:10,lines:[],visual:'未确定'}]};
test('report separates visual inference, OCR and time-aligned voice and marks truncation',()=>{
  const report=breakdown(media);
  assert.equal(report.timeline[1].role,'使用演示');
  assert.equal(report.timeline[1].voice,'现在来测一下');
  assert.equal(report.cards.at(-1).name,'截取末段');
  assert.equal(report.cards[0].text,'用数量制造悬念');
  const silent=breakdown({...media,speech:[],hasAudio:false});
  assert.equal(silent.timeline[0].voice,'');
  assert.equal(silent.timeline[0].role,'商品展示');
});
test('single-flight, persistent cache, reload, failure preservation, no reference frames or claims in plan',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'analysis-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  let calls=0;
  const local=createBreakdowns({directory,read:async()=>++calls===1?media:{message:'取片失败'}});
  await assert.rejects(local.analyze({url:'https://invalid.example'}),/抖音/);
  await Promise.all([local.analyze({url}),local.analyze({url})]);
  assert.equal(calls,1);
  await assert.rejects(local.analyze({url,action:'refresh'}),/取片失败/);
  const reopened=createBreakdowns({directory});
  const mediaAnalysis=await reopened.forPlan(url);
  assert.equal(mediaAnalysis.windows[0].thumb,undefined);
  const draft=prepareQuickStoryboard([{kind:'image',id:'mine'}],{name:'挂抽'},{},[{url,mediaAnalysis}]);
  assert.equal(draft.structure.source,'analysis');
  assert.match(draft.plan.shots.middle.reference.notes,/原声转写/);
  assert.ok(Object.values(draft.plan.shots).every(s=>s.pictureId==='mine'&&!s.narration.includes('一提')));
  assert.equal((await reopened.analyze({url})).timeline[0].thumb,'abc');
});


test('interpretation is opt-in, text only, uses existing timestamps and rejects invented indices',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'analysis-test-'));
  const previous=process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY='test';
  t.after(async()=>{
    if(previous===undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY=previous;
    await rm(directory,{recursive:true,force:true});
  });
  let calls=0;
  const service=createBreakdowns({directory,read:async()=>media,transport:async(_,input)=>{
    calls++;
    assert.ok(!input.body.includes(url)&&!input.body.includes('abc'));
    const notes=[{name:'开头',text:'数量',at:0},{name:'错误',text:'虚构',at:10}];
    return Response.json({choices:[{message:{content:JSON.stringify({notes})}}]});
  }});
  await service.analyze({url});
  assert.equal(calls,0);
  const report=await service.analyze({url,action:'interpret'});
  assert.equal(calls,1);
  assert.equal(report.notes.length,1);
  assert.equal((await service.forPlan(url)).notes,undefined);
  assert.deepEqual((await service.forPlan(url)).windows[0].insights,[{name:'开头',text:'数量',at:0}]);
});

test('buy prompt before a short tail is attributed to the correct source segment',()=>{
  const report=breakdown({...media,fullDuration:10,speech:[{start:5,end:6,text:'点开小黄车'}]});
  assert.equal(report.cards.at(-1).at,1);
  assert.match(report.cards.at(-1).text,/引导购买/);
});
