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

test('视觉补看只发送缺少的时段，锁定选段并保留首轮证据',async()=>{
  const batches=[];
  const result=await createScripts(product,[img],{...settings,completeVision:true},[ref],{},null,{
    key:'test',frames,transport:async(_,{body})=>{
      const {messages}=JSON.parse(body);
      const [brief,...parts]=messages[1].content;
      const ids=parts.filter(p=>p.type==='text').map(p=>JSON.parse(p.text).beat);
      batches.push(ids);
      const shots=batches.length===1?[visual]:ids.map(beat=>({...visual,beat,topic:beat===4?'耳侧指示':'正面试戴'}));
      if(batches.length>1){
        assert.deepEqual(JSON.parse(brief.text).starts,[8]);
        assert.equal(parts.filter(p=>p.type==='image_url').length,3*ids.length);
        shots.push({...visual,observed:'不允许覆盖'});
      }
      return Response.json({usage:{total_tokens:21},choices:[{message:{content:JSON.stringify({start:8,shots})}}]});
    }});
  assert.deepEqual(batches.slice(1),[[2,4,5,6],[7,8,9,10]]);
  assert.equal(result.director.vision.returned,9);
  assert.equal(result.director.vision.calls,3);
  assert.equal(result.director.vision.tokens,63);
  assert.doesNotMatch(JSON.stringify(result),/不允许覆盖|base64/);
});

test('手电筒第一人称跟拍保留手部动作，拦截异款材质和功能，开灯仍须同款实拍',async()=>{
  const clips=[
    ['拿起展示','人物坐在桌前，视线落在手电，双手拿起筒身，一手托住尾部、一手扶住灯头，抬至胸前停住。','有点重量这个。'],
    ['查看表面','人物保持坐姿，视线跟随手电，双手握住筒身缓慢转动，手指沿表面滑过。','确实是金属的。'],
    ['观察灯头','人物将手电举至眼前，一手握住筒身，另一手指向灯头外圈，随后把灯头转向镜头停住。','这个是铝合金的。'],
    ['推拉灯头','人物一手握住筒身，另一手捏住灯头向外拉，视线跟随灯头，拉出后停住。','这有个路边灯，它这还可以拉伸变焦的。'],
    ['暗场开灯','一手握住筒身，按下开关后墙面出现光斑。','这切黑啊。'],
    ['验证照明','人物举起手电，光斑覆盖墙面。','亮度还行啊。']
  ];
  const source={...ref,mediaAnalysis:{created:'torch',duration:35,fullDuration:35,scenes:[],
    windows:clips.map((_,i)=>({start:i*6,end:Math.min(i*6+6,35),lines:[]})),
    speech:clips.map((c,i)=>({start:i*6,end:i*6+2,text:c[2]}))}};
  const answer={start:0,shots:clips.map(([topic,direction,line],beat)=>({beat,topic,direction,line,question:beat?'':'实物拿在手里是什么样？',observed:topic,confidence:'高',camera:'固定',framing:'中景'}))};
  const product={name:'小手电筒'},asset={...img,profile:{...img.profile,color:''}};
  const generate=async(facts,actions=answer,sameProduct=false)=>createScripts(product,[asset],{...settings,sameProduct,casting:{mode:'pov',person:null},productLabel:product.name,facts},[source],{},
    async()=>assert.fail('no text request'),{key:'test',frames:async()=>clips.map((_,i)=>[1,3].map(t=>({time:i*6+t,thumb:'/9j/2Q=='}))),
      transport:async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(actions)}}]}))});
  const s=await generate([{text:'机械伸缩变焦',source:'本款灯头资料'}]);
  const b=buildBoard(s.concepts[0],[asset],s.structure);
  assert.equal(s.director.vision.directions,4);
  assert.deepEqual(b.rows.map(r=>r.source),['ai','ai','ai','ai','proof','proof']);
  assert.equal(b.rows[0].line,'实物拿在手里是什么样？');
  assert.match(b.rows[3].action,/捏住灯头向外拉/);
  const zoom=b.shoot.groups.findIndex(g=>g.from===b.rows[3].start);
  assert.notEqual(zoom,-1);
  assert.equal(b.shoot.groups[zoom].end,b.rows[3].end);
  assert.match(libtvPrompt(b,zoom),/套接.*细杆/);
  assert.deepEqual(b.rows[4].strategy.states,['环境亮','关室内灯并停顿','打开手电']);
  assert.equal(b.rows[4].strategy.advice,'同款连续实拍');
  assert.match(b.rows[3].line,/拉伸变焦/);
  assert.doesNotMatch(b.rows.map(r=>r.line+r.action).join(''),/铝合金|重量|金属|路边灯|这切黑|亮度还行|眼前|胸前|视线|人物/);
  assert.doesNotMatch(libtvPrompt(b,0),/钥匙|门锁/);
  const matched=await generate([],answer,true);
  const relaxed=buildBoard(matched.concepts[0],[asset],matched.structure);
  assert.deepEqual(relaxed.rows.slice(0,3).map(r=>r.line),clips.slice(0,3).map(c=>c[2]));
  assert.doesNotMatch(relaxed.rows.map(r=>r.line).join(''),/路边灯|这切黑|亮度还行|变焦/);
  assert.deepEqual(relaxed.rows.slice(-2).map(r=>r.source),['proof','proof']);
  const unverified=structuredClone(answer);
  unverified.shots[0].direction='双手拿起筒身，按下开关后照射墙面，亮起光斑。';
  const other=await generate([],unverified);
  const rows=buildBoard(other.concepts[0],[asset],other.structure).rows;
  assert.doesNotMatch(rows.map(r=>r.line+r.action).join(''),/变焦|向外拉|按下开关/);
});

test('视觉选段后整稿复用画面依据，照明待实拍，重写只处理未通过的句子',async()=>{
  const clips=[
    ['拿起展示','双手从桌面拿起筒身，一只手托住尾部。','先看这支小手电。'],
    ['查看表面','双手缓慢转动筒身，手指沿表面滑过。','手电筒是铝合金的。'],
    ['观察灯头','一手握住筒身，另一手指向灯头外圈。','咱们看前面这一截。'],
    ['推拉灯头','双手分别握住灯头和筒身，轻轻向外拉。','它这还可以拉伸变焦的。'],
    ['暗场开灯','关灯后照向墙面。','先别开灯，看得清墙面吗？'],
    ['验证照明','灯光落在墙壁上。','测出来亮度确实很亮。']
  ];
  const mediaAnalysis={created:'one',duration:43,fullDuration:55,scenes:[],
    windows:[0,4,10,16,22,28,34,39].map((start,i,a)=>({start,end:a[i+1]??43,lines:[]})),
    speech:[{start:1,end:2,text:'原片的前文'},{start:40,end:42,text:'片段之外的结尾'}]};
  const answer={start:4,reason:'上手到关灯',shots:clips.map(([topic,direction],i)=>({
    beat:i+1,topic,observed:'观察'+topic,confidence:'高',direction,camera:'固定',framing:'近景'}))};
  let visualCalls=0;
  const input={...settings,casting:{mode:'pov'},productLabel:'手电筒',useNarration:true,narrationReferenceId:'ref',
    facts:[{text:'机械伸缩变焦',source:'私有事实来源'}],narrationDifferences:'本款无侧灯'};
  const requests=[];
  const s=await createScripts({name:'手电筒'},[img],input,[{...ref,mediaAnalysis}],{},async brief=>{
    requests.push(brief);
    if(requests.length===1)return [{lines:clips.map((c,i)=>({beat:i+1,line:c[2]}))}];
    return [{lines:[{beat:1,line:'不能改其他行。'},{beat:2,line:'转过来看看这一圈。'},{beat:6,line:'看墙面，光斑边缘在哪儿？'}]}];
  },{key:'test',frames:async()=>mediaAnalysis.windows.map(w=>[1,2].map(t=>({time:w.start+t,thumb:'/9j/2Q=='}))),
    transport:async()=>{visualCalls++;return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}]}));}});
  assert.equal(visualCalls,1);
  assert.equal(requests.length,2);
  const [first,repair]=requests;
  assert.equal(first.transcript[0].voice,'原片的前文');
  assert.equal(first.transcript.at(-1).voice,'片段之外的结尾');
  assert.equal(first.reason,'上手到关灯');
  assert.equal(first.partial,true);
  assert.equal(first.shots[3].observed,'观察推拉灯头');
  assert.equal(first.shots.at(-1).source,'待补实拍');
  assert.doesNotMatch(JSON.stringify(first),/原片私有|私有事实来源|example.org|base64|私有人物/);
  assert.deepEqual(repair.requested,[2,6]);
  assert.equal(s.director.narration.accepted,6);
  const board=buildBoard(s.concepts[0],[img],s.structure);
  assert.equal(board.total,35);
  assert.equal(board.rows[0].line,clips[0][2]);
  assert.equal(board.rows[1].line,'转过来看看这一圈。');
  assert.equal(board.rows[5].source,'proof');
});

test('逐镜匹配本款局部，海报只作分析，复杂动作单独成段，图片不进入保存稿',async()=>{
  const media=structuredClone(ref);
  media.mediaAnalysis.windows[3].frames=[{time:13,available:true},{time:14,available:true}];
  const assets=[img,{...img,id:'detail-private',category:'商品特写'},{...img,id:'poster-private',category:'营销海报'}];
  const options={key:'fake',frames,products:assets.slice(1).map(a=>({id:a.id,thumb:'/9j/2Q=='})),
    transport:async(_,opts)=>{
      const body=JSON.parse(opts.body);
      const parts=body.messages[1].content;
      assert.deepEqual(JSON.parse(parts[1].text),{productImage:0});
      assert.equal(parts.filter(x=>x.type==='image_url').length,35);
      assert.doesNotMatch(opts.body,/detail-private|poster-private/);
      const response={start:8,productNotes:[{index:0,detail:'帽沿接缝'},{index:1,detail:'海报'}],
        shots:[{...visual,kind:'结构',states:['自然贴合','侧拉','松手'],images:[99,1,0,0],purpose:'看形状变化',fixed:'帽顶',moving:'帽沿'}]};
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(response)}}]}));
    }};
  const s=await createScripts(product,assets,settings,[media],{},async()=>assert.fail(),options);
  assert.doesNotMatch(JSON.stringify(s),/base64|\/9j\//);
  const board=buildBoard(s.concepts[0],assets,s.structure);
  const row=board.rows.find(r=>r.cue?.i===3);
  assert.deepEqual(row.strategy.states,['自然贴合','侧拉','松手']);
  assert.equal(row.strategy.purpose,'看形状变化');
  const g=board.shoot.groups.find(g=>g.from===row.start);
  assert.equal(g.end,row.end);
  assert.deepEqual(g.images,['front','detail-private']);
  assert.deepEqual(g.cropFrames.map(f=>f.time).sort(),[13,14]);
  assert.equal(g.guide,undefined);
  const prompt=libtvPrompt(board,board.shoot.groups.indexOf(g));
  assert.match(prompt,/图二只补充/);
  assert.match(prompt,/固定帽顶，移动帽沿。可见动作顺序：自然贴合 → 侧拉 → 松手/);
  assert.doesNotMatch(prompt,/poster-private|海报|detail-private/);
  const strict=await createScripts(product,assets,{...settings,sameProduct:false},[media],{},async()=>assert.fail(),options);
  assert.ok(buildBoard(strict.concepts[0],assets,strict.structure).shoot.groups.every(g=>!g.cropFrames.length));
});

test('商品图读取只接受当前任务内去重的授权图片',async()=>{
  const {productFrames}=await import('../server/deepseek-vision.js');
  for(const ids of [['unknown'],['front','front'],['person'],['other'],['clip'],['stale'],Array.from({length:9},(_,i)=>i)]){
    await assert.rejects(productFrames(ids,[img,{...img,id:'person',category:'真人展示'},{...img,id:'other',conflict:'失效'},
      {...img,id:'clip',kind:'video'},{...img,id:'stale',rights:'none'}],()=>assert.fail()),/商品图|资料图/);
  }
});
