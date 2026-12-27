import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {synthesizeCloud,timedCues,voiceStudio,trackContext,readTrack} from '../server/voice-track.js';
import {directVoice,rhythm,volumePeaks} from '../server/voice-direction.js';

const settings={voice:'longanhuan',rate:1,paragraphs:[{text:'你好。',mood:'happy'}]};
const env={DASHSCOPE_API_KEY:'private',DASHSCOPE_WORKSPACE_ID:'test-id'};
const words=[{text:'你',begin_time:120,end_time:350},{text:'好',begin_time:470,end_time:900}];
async function folder(t){
  const path=await mkdtemp(join(tmpdir(),'voice-test-'));
  t.after(()=>rm(path,{force:true,recursive:true}));
  return path;
}
test('CosyVoice SSE combines PCM and deduplicates word events without exposing credentials',async t=>{
  const path=join(await folder(t),'stream.pcm');
  const transport=async(url,opts)=>{
    assert.ok(url.startsWith('https://test-id.cn-beijing.maas.aliyuncs.com/'));
    assert.equal(opts.headers['X-DashScope-SSE'],'enable');
    const {input}=JSON.parse(opts.body);
    assert.equal(input.instruction,'你说话的情感是happy。');
    assert.equal(input.word_timestamp_enabled,true);
    const chunk={sentence:{index:0,words},audio:{data:'AAE='}};
    return new Response([chunk,chunk,{finish_reason:'stop'}].map(output=>'data:'+JSON.stringify({output})+'\r\n').join('\n'));
  };
  assert.deepEqual(await synthesizeCloud({...settings,...settings.paragraphs[0]},path,{env,transport}),words);
  assert.deepEqual([...await readFile(path)],[0,1,0,1]);
  await assert.rejects(synthesizeCloud({},path,{env,transport:async()=>new Response('private',{status:403})}),/HTTP 403/);
  await assert.rejects(synthesizeCloud({},path,{env,transport:async()=>new Response('data:{"output":{}}')}),/不完整/);
  await assert.rejects(synthesizeCloud({},path,{env:{}}),/业务空间/);
});
test('字幕时间依据实际文字，缺失和句内时间重置时整段回退',()=>{
  assert.deepEqual(timedCues('你，好。',1,words),{exact:true,cues:[{from:.12,end:.35,text:'你，'},{from:.47,end:.9,text:'好。'}]});
  assert.equal(timedCues('你好啊。',1,words).exact,false);
  assert.equal(timedCues('你好，你好。',2,[...words,...words]).exact,false);
});
test('连续音轨复用段落，合成绑定当前开头和台词，阻止超长截断',async t=>{
  const path=await folder(t);
  let calls=0;
  const studio=voiceStudio({cloud:async(p,file)=>{calls++;await writeFile(file,Buffer.alloc(48000));return words;}});
  const [a,b]=await Promise.all([1,2].map(()=>studio.preview(path,'a',3,settings)));
  assert.equal(calls,1);assert.equal(a.id,b.id);assert.ok(a.exact);
  assert.equal((await studio.preview(path,'a',3,settings)).cached,true);
  assert.equal((await readTrack(path,a.id,'a')).meta.seconds,1);
  await assert.rejects(readTrack(path,a.id,'b'),/过期/);
  await assert.rejects(readTrack(path,'../','b'),/确认/);
  const two={...settings,paragraphs:[...settings.paragraphs,{text:'再见。',mood:'auto'}]};
  const long=await studio.preview(path,'a',1.5,two);
  assert.equal(calls,2);assert.equal(long.fit,false);assert.equal(long.cues.at(-1).from,1);
  await assert.rejects(readTrack(path,long.id,'a'),/超出/);
  const short=await studio.preview(path,'a',1.95,two);
  assert.ok(short.fit&&short.tempo>1);
  assert.equal(calls,2);
  await assert.rejects(studio.preview(path,'a',3,{...settings,rate:2}),/语速/);
  const ctx=b=>trackContext({rows:[{line:'你好'}],variant:'A',...b},'token',0);
  assert.notEqual(ctx(),ctx({variant:'B'}));assert.notEqual(ctx(),ctx({rows:[{line:'你好呀'}]}));
});
test('节奏仅统计选段中的转写，避免重叠和引用原话',()=>{
  const g=rhythm({duration:30,peaks:[2,11,15],speech:[
    {start:9,end:11,text:'小猫小狗'},{start:10,end:12,text:'小猫小狗'},{start:13,end:15,text:'小猫小狗'}]},'10–14 秒');
  assert.equal(g.cps,2);assert.equal(g.density,.75);assert.deepEqual(g.pauses,[{at:2,seconds:1}]);
  assert.deepEqual(g.peaks,[1]);assert.ok(!JSON.stringify(g).includes('小猫'));
  assert.equal(rhythm({duration:10,speech:[]}),null);
  const pcm=Buffer.alloc(3200*20);pcm.fill(12,32000,35200);
  assert.deepEqual(volumePeaks(pcm),[1]);
});
test('DeepSeek 得到动作、节奏，无参考音视频，锁定事实并拒绝新增数字',async()=>{
  const board={rows:[{line:'蓝色',key:'a',action:'转身',cue:{voice:'他人原话'}}],total:10};
  const plan={shots:{a:{fact:true}}};
  const generate=text=>directVoice(board,plan,{cps:4},{key:'x',transport:async(url,opts)=>{
    assert.match(opts.body,/转身/);assert.match(opts.body,/cps/);assert.doesNotMatch(opts.body,/他人原话/);
    return Response.json({choices:[{message:{content:JSON.stringify({paragraphs:[{text,mood:'neutral'}]})}}]});
  }});
  assert.equal((await generate('看这个蓝色')).paragraphs[0].mood,'neutral');
  await assert.rejects(generate('绿色'),/锁定事实/);
  await assert.rejects(generate('蓝色只要9元'),/额外宣称/);
});

test('小悠导入按同稿停顿对齐画面，不在连续语音中间切分',async()=>{
  const {seedTiming}=await import('../server/voice-track.js');
  const rows=[{line:'看看这顶帽子。',start:0,end:4},{line:'反面呢？',start:4,end:8}];
  const speech=[{text:'看看这顶帽子',start:.1,end:2.1},{text:'反面呢',start:2.6,end:4.1}];
  const parts=seedTiming(rows,speech,4.2);
  assert.equal(parts[0].end,2.35);
  assert.equal(seedTiming(rows,speech,4.2,[]),null);
  assert.equal(seedTiming(rows,speech,4.2,[{from:2.1,end:2.3}])[0].end,2.2);
  assert.equal(parts[1].from,parts[0].end);
  assert.ok(parts[1].offset>=4);
  assert.equal(seedTiming(rows,[speech[0],{...speech[1],start:2.15}],4.2),null);
  assert.equal(seedTiming(rows,[speech[0],{...speech[1],text:'换台词'}],4.2),null);
  assert.equal(seedTiming(rows,[],4.2),null);
});
