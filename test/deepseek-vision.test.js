import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScripts} from '../server/video-director.js';
import {visionFrames} from '../server/deepseek-vision.js';
import {buildBoard} from '../dist/ai-board.js';
import {libtvPrompt} from '../dist/libtv.js';
import {editedBoard} from '../server/libtv-mix.js';

const product={name:'针织帽'};
const img={id:'front',kind:'image',category:'白底图',rights:'owned',profile:{model:true,usable:true,color:'蓝',flags:[],words:[]}};
const casting={mode:'half',automatic:true,person:{id:'p',photos:['private.jpg'],name:'私有人物'}};
const settings={productLabel:'针织帽',route:'smart',videoStyle:'C',casting,seconds:35,useDeepSeek:true,useVision:true,visionReferenceId:'ref'};
const tags=['无关前段','另一个前段','正面试戴','拨开头发','耳侧指示','脑后','整理帽顶','配色','转头看侧面','拍照','上身'];
const ref={id:'ref',title:'私有标题',url:'https://example.org/private',mediaAnalysis:{
  scenes:[],created:'one',duration:44,fullDuration:44,speech:[{text:'原声转写内容',start:1,end:2}],
  windows:tags.map((text,i)=>({start:i*4,end:i*4+4,visual:'穿搭展示',lines:[text]}))}};
const frames=async()=>tags.map((_,i)=>[2,1,3].map(n=>({time:i*4+n,thumb:'/9j/2Q=='})));
const direction='双手捏住耳侧帽沿轻拉，随后松开，视线回到正前方。';
const visual={beat:3,topic:'侧拉帽沿',observed:'拉帽沿后松手',confidence:'高',direction,camera:'固定',framing:'近景',
  question:'帽沿会压住耳朵吗？',line:'留意帽沿落在哪儿。'};
const run=(answer,{input={},source=ref,inspect=()=>{},read=frames}={})=>createScripts(product,[img],{...settings,...input},[source],{},
  async()=>assert.fail('No implicit second call'),{key:'test',frames:read,transport:async(url,opts)=>{
    inspect(url,JSON.parse(opts.body));
    return new Response(JSON.stringify({usage:{total_tokens:321},choices:[{message:{content:JSON.stringify(answer)}}]}));
  }});

test('vision selects a precise window, keeps evidence local, and passes approved choreography into the video prompt',async()=>{
  let calls=0;
  const s=await run({start:8,reason:'展示佩戴位置',shots:[visual,{...visual,beat:0}]},{inspect(url,data){
    calls++;
    assert.equal(url,'https://api.deepseek.com/chat/completions');
    assert.equal(data.model,'deepseek-flash');
    const parts=data.messages[1].content;
    assert.equal(parts.filter(p=>p.type==='image_url').length,33);
    assert.deepEqual(JSON.parse(parts[1].text).times,[1,2,3]);
    assert.match(JSON.stringify(parts),/原声转写内容/);
    assert.doesNotMatch(JSON.stringify(parts),/private|私有人物|私有标题|example.org/);
  }});
  assert.equal(calls,1);
  assert.equal(s.structure.span,'8–43 秒');
  assert.equal(s.director.vision.returned,1);
  assert.equal(s.director.vision.directions,1);
  assert.equal(s.director.vision.tokens,321);
  assert.doesNotMatch(JSON.stringify(s),/base64|\/9j\//);
  const concept=s.concepts[0];
  const b=buildBoard(concept,[img],s.structure);
  const prompts=b.shoot.groups.map((_,i)=>libtvPrompt(b,i)).join('');
  assert.match(prompts,/双手捏住耳侧帽沿轻拉/);
  assert.doesNotMatch(prompts,/原声转写内容|拉帽沿后松手/);
  assert.equal(b.total,35);
  assert.equal(b.edit.cuts.length,b.rows.length);
  const result=editedBoard({assets:[img],libtvMedia:[],storyboard:{...s,previewToken:'a'}},
    {concept:0,previewToken:'a',edit:concept.plan,variant:'A'});
  assert.equal(libtvPrompt(result.board,0),libtvPrompt(b,0));
});

test('review, missing confidence, unsafe product substitutions and unrelated beats cannot override the chosen shot',async()=>{
  for(const [reviewed,patch] of [['拨开发丝',{}],['跳过此段',{}],['',{confidence:'低'}],['',{direction:'转过去在背后加上红色图案和新品牌标识。'}]]){
    const source=structuredClone(ref);
    source.mediaAnalysis.windows[3].reviewed=reviewed;
    const result=await run({start:8,shots:[{...visual,...patch}]},{source});
    assert.equal(result.director.vision.directions,0);
    assert.ok(!Object.values(result.concepts[0].plan.shots).some(s=>s.direction===direction||s.direction.includes('红色图案')));
  }
});
test('visual opt-in is scoped to this reference, valid analysis and an allowed window',async()=>{
  for(const input of [{visionReferenceId:'other'},{useDeepSeek:false},{route:'quick'},{referenceTranscript:'不发送'}]){
    await assert.rejects(run({}, {input,read:()=>assert.fail('no access')}),/确认|需要/);
  }
  await assert.rejects(run({start:2,shots:[visual]}),/时间/);
  await assert.rejects(run({start:8,shots:[visual,visual]}),/重复/);
  await assert.rejects(run({start:8,shots:[]}),/有效画面/);
  await assert.rejects(visionFrames(ref,ref.mediaAnalysis,async()=>({created:'two'})),/拆解已变化/);
  await assert.rejects(run({}, {read:async()=>tags.map(()=>[])}),/连续关键帧不足/);
});
