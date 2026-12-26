import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {voiceServer} from '../server/voice-server.js';
import {seedStudio,seedSpec} from '../server/seed-voice.js';

const draft={text:'你们猜，这顶帽子是什么颜色？',mood:'natural',rate:100,approved:true};
async function setup(t){
  const directory=await mkdtemp(join(tmpdir(),'seed-mock-'));
  t.after(()=>rm(directory,{force:true,recursive:true}));
  const calls=[],nodes=new Map();
  const mock={loading:false,wrong:false};
  const call=async(args,cwd)=>{
    calls.push(args);
    if(args[0]==='model')return {schema:{modelKey:'seed-audio-1.5',config:{audioToolScenes:{speech:'Text-to-Speech'}}}};
    if(args[0]==='project')return {uuid:'voiceproject'};
    if(args[0]==='node'&&args.includes('create')){
      const name=args[args.indexOf('create')+1];
      const card=args.find(a=>a.startsWith('voiceCard='));
      const speed=args.find(a=>a.startsWith('speed='));
      nodes.set(name,{type:'audio',params:{model:'Seed Audio 1.5',scene:'Text-to-Speech',
        prompt:args.find(a=>a.startsWith('--prompt=')).slice(9),count:1,
        advancedSettings:{speech_rate:Number(speed.slice(6)),speakers:card&&!mock.reject?JSON.parse(card.slice(10)):[]}},taskInfo:{},
        url:['https://libtv-res.liblib.art/sample.wav']});
    }else if(args.includes('--run')){
      const name=args[args.indexOf('-p')-1];
      nodes.get(name).taskInfo={status:2,taskId:name};
    }else if(args[0]==='node'){
      const data=structuredClone(nodes.get(args[1]));
      if(mock.loading)data.taskInfo.loading=true;
      if(mock.wrong)data.params.prompt='另一条口播';
      return {data};
    }else if(args[0]==='download')await writeFile(join(cwd,'sample.wav'),'test');
  };
  async function prepare(dir){
    await writeFile(join(dir,'voice.wav'),'test');
    await writeFile(join(dir,'captions.srt'),'1');
    return {seconds:7.5};
  }
  const studio=seedStudio({directory,call,prepare});
  const done=async j=>{
    for(let i=0;i<200&&j.state==='running';i++){await wait(5);j=await studio.get(j.id);}
    assert.notEqual(j.state,'running');
    return j;
  };
  return {studio,calls,done,mock,directory};
}
test('小悠的默认指令明确单人、邻家甜美、纯人声，拒绝越界输入',()=>{
  const {prompt}=seedSpec(draft);
  for(const term of ['年轻中国女生','邻家甜美','无音乐',draft.text])assert.ok(prompt.includes(term));
  for(const bad of [{text:''},{text:'。'},{text:'a'.repeat(601)},{rate:300},{mood:'toString'},{reference:'../other'}])
    assert.throws(()=>seedSpec({...draft,...bad}));
});
test('配音完成时并发轮询不会误报中断，重启后仍可识别未完成记录',async t=>{
  const {studio,done,directory}=await setup(t);
  const job=await studio.start(draft);
  const poll=async()=>{
    for(let i=0;i<50;i++){
      const {state}=await studio.get(job.id);
      if(state!=='running')return state;
    }
    return (await done(job)).state;
  };
  const results=await Promise.all(Array.from({length:8},poll));
  assert.ok(results.every(state=>state==='ready'),results.join(','));
  const record=join(directory,job.id,'job.json');
  await writeFile(record,JSON.stringify(job));
  const restarted=seedStudio({directory});
  assert.equal((await restarted.get(job.id)).state,'interrupted');
});

test('整篇只提交一次，生成须确认，引用仅限已校验的已完成音频',async t=>{
  const {studio,calls,done,mock}=await setup(t);
  await assert.rejects(studio.start({...draft,approved:false}),/积分/);
  assert.equal(calls.length,0);
  const j=await studio.start(draft);
  await assert.rejects(studio.start(draft),/稍候/);
  const a=await done(j);assert.equal(a.state,'ready');
  const cached=await studio.start(draft);assert.equal(cached.cached,true);
  const b=await done(await studio.start({...draft,text:'你喜欢哪款？',reference:a.id,rate:115}));
  assert.equal(b.state,'ready');
  mock.reject=true;
  const refused=await done(await studio.start({...draft,text:'试试',reference:a.id}));
  assert.equal(refused.state,'failed');assert.match(refused.error,/未接受/);
  assert.equal(calls.filter(args=>args.includes('--run')).length,2);
  const runs=calls.filter(args=>args.includes('create')&&args[0]==='node').slice(0,2);
  assert.equal(runs.length,2);
  assert.ok(runs[0].includes('scene=Text-to-Speech'));
  assert.ok(runs[1].includes('speed=15'));
  assert.ok(runs[1].some(v=>v.includes('voiceCard=')&&v.includes('sample.wav')));
  assert.equal(calls.filter(args=>args[0]==='project').length,1);
  await assert.rejects(studio.file(b.id,'job.json'));
  await assert.rejects(studio.get('../../other'));
});
test('等待、错误与重新回收均不重复扣分，不接收改过台词的文件',async t=>{
  const {studio,mock,calls,done}=await setup(t);
  mock.loading=true;
  const job=await done(await studio.start(draft));assert.equal(job.state,'waiting');
  await assert.rejects(studio.start(draft),/重复扣分/);
  mock.loading=false;mock.wrong=true;
  assert.equal((await done(await studio.start({recover:job.id}))).state,'failed');
  assert.ok(!calls.some(a=>a[0]==='download'));
  mock.wrong=false;
  assert.equal((await done(await studio.start({recover:job.id}))).state,'ready');
  assert.equal(calls.filter(args=>args.includes('--run')).length,1);
});
test('独立服务无视频入口，拒绝跨站生成，支持音频范围读取和字幕下载',async t=>{
  const {studio,done}=await setup(t);
  const server=voiceServer(studio);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const host='http://127.0.0.1:'+server.address().port;
  const api=host+'/api/voices';
  const post=origin=>fetch(api,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(draft)});
  assert.equal((await post('https://example.com')).status,403);
  const job=await done(await (await post(host)).json());
  assert.equal((await fetch(host+'/api/video-production')).status,404);
  const file=await fetch(api+'/'+job.id+'/voice.wav',{headers:{range:'bytes=1-2'}});
  assert.equal(file.status,206);assert.equal(await file.text(),'es');
  assert.equal(await (await fetch(api+'/'+job.id+'/captions.srt')).text(),'1');
});
