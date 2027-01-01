import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {motionTrace,sampleIndices,checkRanges,resolveSource,readSource} from '../server/creative-frames.js';
import {createCreativeArchive,parseAnalysis,recognize} from '../server/creative-vision.js';
import {createScripts} from '../server/video-director.js';
import {createWorkbenchServer} from '../server/index.js';

const id='123456789010';
const url='https://www.douyin.com/video/'+id;
const frames=[0,.1,.5,2.2,3,3.8].map(time=>({time,thumb:'test-only-'+time}));
const ranges=[[0,1],[2,4]];
const answer={title:'借物',shots:[{first:0,last:2,action:'停下观察'},{first:3,last:5,action:'拿起道具'}]};
const summary={summary:'选段',cases:[{title:'第一条',ranges}],skip:[{start:1,end:2,why:'插页'}]};

test('TikTok 完整链接从 CreatorHub 本地采集任务读取，选段与再次打开复用原作',async t=>{
  const root=await mkdtemp(join(tmpdir(),'creator-local-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const original='https://www.tiktok.com/@demo.lab/video/'+id;
  const folder=join(root,'job_9','AI product video','demo.lab');
  await mkdir(folder,{recursive:true});
  const video=join(folder,id+'_demo.mp4');
  await writeFile(video,'test');
  let reads=0;
  const archive=createCreativeArchive({directory:join(root,'analysis'),
    read:(work,inspect)=>readSource(work,inspect,root),
    inspect:async(path,range,digest)=>{
      assert.equal(path,video);
      if(reads++){assert.deepEqual(range,ranges);assert.equal(digest,'local');}
      return {frames,duration:4,digest:'local'};
    }});
  const doc=await archive.run({action:'open',url:'分享 '+original+'?lang=en&t=discard'});
  assert.equal(doc.url,original);
  const updated=await archive.run({action:'prepare',id,revision:doc.revision,ranges});
  assert.equal(updated.cases.length,1);
  assert.equal((await archive.run({action:'open',url:original})).revision,updated.revision);
  await assert.rejects(archive.run({action:'open',url}),/平台和作者/);
  await assert.rejects(archive.run({action:'open',url:original.replace('demo.lab','other')}),/平台和作者/);
  assert.equal(reads,2);
});

test('TikTok 缺少对应作者的本地视频时停止，封面或近似编号不能代替原片',async t=>{
  const root=await mkdtemp(join(tmpdir(),'creator-missing-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const folder=join(root,'job_1','ads','maker');
  await mkdir(folder,{recursive:true});
  await writeFile(join(folder,id+'_cover.jpg'),'');
  await writeFile(join(folder,id+'1_other.mp4'),'');
  const work=await resolveSource('https://tiktok.com/@maker/video/'+id+'/');
  await assert.rejects(readSource(work,()=>assert.fail('不应读取其他作品'),root),/CreatorHub/);
  await assert.rejects(resolveSource('https://vm.tiktok.com/short/'),/完整作品链接/);
});

test('分享文案可解析，抽帧时保留区间边界、局部动作峰与原片时间',async()=>{
  assert.equal((await resolveSource('视频 '+url+' 其他文字')).id,id);
  await assert.rejects(resolveSource('https://example.org/video/'+id),/分享/);
  const gray=Buffer.alloc(48*48*40);
  for(let i=0;i<6;i++)gray.fill(160,25*2304+i*48,25*2304+i*48+6);
  const trace=motionTrace(gray);
  assert.ok(trace[25]>10);
  const picks=sampleIndices(trace,ranges,true);
  for(const i of [0,9,20,25,26,39])assert.ok(picks.includes(i));
  assert.ok(picks.every(i=>i<10||i>=20));
  assert.ok(sampleIndices(Array(1800).fill(30),[[0,180]],false).length<=80);
  assert.ok(sampleIndices(Array(400).fill(30),[[0,40]],true).length<=96);
  for(const invalid of [[],[[0,3],[2,4]],[[null,1]],[[0,1.2],[1.1,2]],[[0,41]],[[0,.05]],[[1,Infinity]]])
    assert.throws(()=>checkRanges(invalid,90));
});

test('视觉请求只发送实际抽帧和时间，不发来源地址、原声、商品或笔记，失败不补发',async()=>{
  let calls=0;
  const transport=async(url,{body})=>{
    calls++;
    const p=JSON.parse(body);
    assert.equal(p.messages[1].content.filter(x=>x.type==='image_url').length,frames.length);
    assert.doesNotMatch(body,/do-not-send|douyin.com/);
    assert.equal(p.model,'deepseek-flash');
    assert.match(body,/2.2/);
    return new Response('',{status:429});
  };
  await assert.rejects(recognize({url,frames,ranges,duration:4,notes:'do-not-send'},{key:'unit-test',transport}),/429/);
  assert.equal(calls,1);
});

test('镜头卡只能引用所选原片帧，不能跨插页',()=>{
  const ctx={frames,ranges,duration:4};
  assert.equal(parseAnalysis(answer,ctx).shots[1].start,2.2);
  for(const bad of [{first:0,last:3},{first:-1,last:2},{first:4,last:3},{first:4,last:9}])
    assert.throws(()=>parseAnalysis({title:'x',shots:[{...bad,action:'x'}]},ctx),/模型/);
  assert.throws(()=>parseAnalysis({cases:[{title:'x',ranges:[[3,1]]}]},{duration:4}),/模型/);
});

test('同一作品共享缓存，付费操作逐次确认，校正与原稿分别保存，改编只读核对稿',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'creative-archive-'));
  t.after(()=>rm(directory,{force:true,recursive:true}));
  let reads=0,calls=0;
  const a=createCreativeArchive({directory,read:async()=>{reads++;return {duration:4,digest:'original',frames}},
    request:async input=>{calls++;return {answer:input.ranges?answer:summary,tokens:100,model:'mock'}}});
  const open=()=>a.run({action:'open',url});
  let d=await open();
  const call=(action,extra={})=>a.run({id,revision:d.revision,action,...extra});
  await assert.rejects(call('recognize'),/确认/);
  assert.equal(calls,0);
  const old=d.revision;
  d=await call('recognize',{confirm:true});
  await assert.rejects(call('recognize',{revision:old,confirm:true}),/刷新/);
  await call('recognize',{confirm:true});
  assert.equal(calls,1);
  assert.deepEqual((await open()).overview.analysis.skip,summary.skip);
  d=await call('prepare',{ranges});
  await call('prepare',{ranges});
  const caseId=d.cases[0].id;
  await assert.rejects(call('recognize',{caseId}),/确认/);
  d=await call('recognize',{caseId,confirm:true});
  assert.equal(calls,2);
  assert.equal(reads,2);
  await assert.rejects(a.template({id,caseId}),/核对/);
  const edit={...structuredClone(answer),goal:'想带走商品',turn:'拿到才发现拿错了',payoff:'回头确认',sound:'留白',unrelated:'无关'};
  edit.shots[0]={first:1,last:5,action:'停下回头'};
  d=await call('review',{caseId,edit});
  const version=d.cases[0].version;
  const saved=createCreativeArchive({directory});
  const entry=(await saved.run({action:'list'}))[0].cases[0];
  assert.equal(entry.approved,true);
  assert.equal(entry.ad,undefined);
  assert.equal(entry.storyCard,undefined);
  assert.equal((await open()).cases[0].analysis.shots[0].action,'停下观察');
  const archive=await saved.template({id,caseId,version});
  assert.equal(archive.payoff,edit.payoff);
  assert.equal(archive.goal,edit.goal);
  assert.equal(archive.unrelated,undefined);
  assert.equal(archive.turn,edit.turn);
  assert.equal(archive.shots[0].action,'停下回头');
  assert.equal(archive.shots[0].first,0);
  assert.doesNotMatch(JSON.stringify(archive),/test-only/);
  d=await call('review',{caseId,edit:{...edit,completeAd:true,productOnly:true,sourceLabel:'杯子'}});
  const listed=(await a.run({action:'list'}))[0].cases[0];
  assert.equal(listed.ad.productOnly,true);
  assert.equal(listed.ad.seconds,3);
  assert.equal(listed.ad.count,2);
  assert.equal(listed.ad.thumb,frames[0].thumb);
  assert.equal((await a.template({id,caseId,version:listed.version})).sourceLabel,'杯子');
  d=await call('review',{caseId,edit:{...edit,title:'修订'}});
  assert.equal((await a.run({action:'list'}))[0].cases[0].ad,undefined);
  await assert.rejects(a.template({id,caseId,version:listed.version}),/刷新/);
  await assert.rejects(a.template({id,caseId,version}),/刷新/);
  assert.equal(calls,2);
});

test('视觉档案作为单独的创意来源传入编导，复用时与主对标和分镜预览隔离',async()=>{
  const archive={...answer,id,caseId:'case',version:'v1',ranges};
  let seen;
  const product={name:'猫耳朵零食'};
  const assets=[{kind:'image',id:'p',name:'本品',category:'白底图',rights:'owned',profile:{model:true,usable:true,flags:[]}}];
  const input={route:'creative',singlePlan:true,casting:{mode:'product'},seconds:35,useDeepSeek:true};
  const draft=await createScripts(product,assets,input,[],{},async brief=>{
    seen=brief;
    return [{title:'寻找零食',setting:'桌面上',promise:'谁动了这袋零食',
      shots:brief.timeline.map((_,i)=>({direction:'零食包装摆在桌面中央',narration:'看到啦'+i,framing:'中景',camera:'固定'}))}];
  },{archive});
  assert.equal(seen.archive.shots[0].action,'停下观察');
  assert.ok(!seen.examples&&!seen.archive.id);
  assert.equal(draft.director.provider,'deepseek');
  assert.equal(draft.director.creative.archive.version,'v1');
  assert.equal(draft.director.creative.name,'寻找零食');
});

test('拆解入口、样式及脚本可用，阻止外站发起模型请求',async t=>{
  const server=createWorkbenchServer({buyin:{close:async()=>{}},creativeArchive:{run:async()=>[]}});
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(()=>server.close());
  const root='http://127.0.0.1:'+server.address().port;
  for(const ext of ['','.js','.css'])assert.equal((await fetch(root+'/creative-analysis'+ext)).status,200);
  const post=origin=>fetch(root+'/api/references/creative',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:'{"action":"list"}'});
  assert.equal((await post('https://example.org')).status,403);
  assert.deepEqual(await (await post(root)).json(),[]);
});

test('精拆只带选段转写，缺乏对应证据的广告台词不进入复刻',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'speech-case-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const speech=[{start:.1,end:.7,text:'看看这个！'},{start:1.15,end:1.9,text:'教程插页'}];
  const archive=createCreativeArchive({directory,read:async()=>({duration:4,digest:'clip',frames,speech}),
    request:async data=>{
      assert.deepEqual(data.speech,[speech[0]]);
      return {answer:{...answer,shots:answer.shots.map((s,i)=>({...s,dialogue:i?'编造的台词':'看看这个',delivery:'旁白'}))}};
    }});
  const opened=await archive.run({action:'open',url});
  const doc=await archive.run({id,action:'prepare',revision:opened.revision,ranges});
  const out=await archive.run({id,action:'recognize',revision:doc.revision,caseId:doc.cases[0].id,confirm:true});
  assert.deepEqual(out.cases[0].analysis.shots.map(s=>[s.dialogue,s.delivery]),[['看看这个','旁白'],['','']]);
});
