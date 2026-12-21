import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFrameEvidence, createReferenceMedia, normalizeDouyinWork, getDouyinVideoCandidates } from '../server/video-reference-media.js';
import { prepareQuickStoryboard } from '../server/video-quick-draft.js';
import { assistVideoPlan } from '../server/video-deepseek.js';

const url = 'https://www.douyin.com/video/1234500000000000003';
const workId = '1234500000000000003';
const cdn = 'https://v26-web.douyinvod.com/video/test.mp4';
const short = 'https://v.douyin.com/ShortCode/';

test('normalizes canonical and short links but rejects arbitrary pages', () => {
  assert.equal(normalizeDouyinWork(url+'?ignored=yes').id,workId);
  assert.equal(normalizeDouyinWork(short).url,short);
  assert.equal(normalizeDouyinWork('https://v.douyin.com.evil.test/ShortCode/'),null);
  assert.equal(normalizeDouyinWork('https://www.douyin.com/user/abc'),null);
});

test('only exact work details can supply official playback URLs',()=>{
  const data={status_code:0,aweme_detail:{aweme_id:workId,video:{
    play_addr:{url_list:[cdn,'https://douyinvod.com.invalid/x','http://v26-web.douyinvod.com/x','https://www.douyin.com/user/x']}
  }}};
  assert.deepEqual(getDouyinVideoCandidates(data,workId),[cdn]);
  assert.deepEqual(getDouyinVideoCandidates(data,'11111'),[]);
  assert.deepEqual(getDouyinVideoCandidates({...data,status_code:1},workId),[]);
});

test('standalone cold read resolves a short link, streams the media, and caches analysis',async ()=>{
  let reads=0,analyzed=0,media=0;
  const read=createReferenceMedia({
    readWork:async target=>{reads++;assert.equal(target.id,workId);return {urls:[cdn]};},
    analyze:async()=>{analyzed++;return {sampledFrames:30};},
    transport:async address=>{
      if(address===short) return new Response(null,{status:302,headers:{location:url}});
      assert.equal(address,cdn); media++;
      return new Response('video',{headers:{'content-type':'video/mp4'}});
    }
  });
  const results=await Promise.all([read({url:short}),read({url:short})]);
  assert.equal(results[0].sampledFrames,30);
  assert.equal(results[1].itemId,workId);
  assert.equal((await read({url})).itemId,workId);
  assert.deepEqual([reads,analyzed,media],[1,1,1]);
});

test('a playback redirect outside the platform CDN is not fetched',async ()=>{
  const read=createReferenceMedia({readWork:async()=>({urls:[cdn]}),
    analyze:async()=>assert.fail('must not analyze'),
    transport:async address=>{
      assert.equal(address,cdn);
      return new Response(null,{status:302,headers:{location:'http://localhost/private'}});
    }
  });
  assert.match((await read({url})).message,/未能获取/);
});

const product = {name:'维达线条小狗悬挂抽纸'};
const assets = [{id:'mine',name:'本商品图片',kind:'image'}];
test('no pasted transcript: real frame evidence changes plan, notes cite timestamps and reference claims stay out of narration',async () => {
  const scenes = buildFrameEvidence({duration:18,cuts:[3.2,7,15],frames:[
    {frame:0,lines:['视频为AI配音 非真人发声', '打开包装', '到手整整九大提']},
    {frame:4,lines:['产品名称:某某抽取式纸面巾']}, {frame:7,lines:['湿水后揉搓']}, {frame:13,lines:['下单前记得看规格']}
  ]});
  const ref = {title:'同类商品',url,mediaAnalysis:{scenes,duration:18,cutScan:true,hasAudio:true,sampledFrames:4}};
  const generated = prepareQuickStoryboard(assets,product,{},[ref]);
  const generic = prepareQuickStoryboard(assets,product,{},[{title:'同类商品',url}]);
  assert.equal(generated.structure.source,'ocr');
  assert.equal(generated.plan.timing.mode,'product');
  assert.notDeepEqual(generated.plan.timing,generic.plan.timing);
  assert.match(generated.plan.shots.hookA.reference.notes,/原片 0–3\.2 秒.*打开包装/);
  assert.match(generated.plan.shots.middle.reference.notes,/7–15 秒.*湿水后揉搓/);
  assert.equal(generated.structure.beats[1].role,'product');
  assert.doesNotMatch(generated.plan.shots.hookA.reference.notes,/非真人发声/);
  assert.match(generated.plan.shots.hookB.narration,/怎么用/);
  for (const shot of Object.values(generated.plan.shots)) {
    assert.doesNotMatch(shot.narration,/九大提|湿水后揉搓/);
    assert.equal(shot.pictureId,'mine');
  }
  await assistVideoPlan(generated,{key:'test',transport:async(_,options)=>{
    assert.doesNotMatch(options.body,/打开包装|九大提|湿水后揉搓|douyin\.com/);
    return new Response('',{status:503});
  }});
});

test('no recognized text borrows only real cut rhythm and makes no invented semantic claim',()=>{
  const draft = prepareQuickStoryboard(assets,product,{},[{title:'对标',url,mediaAnalysis:{
    duration:12,scenes:[{start:0,end:3,lines:[]},{start:3,end:10,lines:[]},{start:10,end:12,lines:[]}],cutScan:true,sampledFrames:0
  }}]);
  assert.equal(draft.structure.source,'cuts');
  assert.match(draft.plan.shots.middle.reference.notes,/未识别用途/);
});
