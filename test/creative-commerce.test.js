import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {templates,creativeFit,creativeQueries,inspiration} from '../dist/creative-templates.js';
import {ideas,rank,recommendWorks,mainWork} from '../dist/studio.js';
import {isSameProductVideoSample} from '../dist/pilot.js';
import {mergeCandidates} from '../dist/reference-intake.js';
import {buildBoard} from '../dist/ai-board.js';
import {libtvPrompt} from '../dist/libtv.js';
import {handoffText} from '../dist/script-editor.js';
import {studioStoryboard} from '../dist/video-production-page.js';
import {createScripts,brainstorm} from '../server/video-director.js';
import {creativeSignal} from '../server/creative-director.js';
import {editedBoard} from '../server/libtv-mix.js';
import {createVideoProduction} from '../server/video-production.js';
import {createWorkbenchServer} from '../server/index.js';

const product={name:'微笑鲨5003强光迷你手电筒'};
const photo={kind:'image',id:'photo',name:'本品',category:'白底图',rights:'owned',profile:{model:true,usable:true,flags:[]}};
const input={route:'creative',singlePlan:true,casting:{mode:'product'},seconds:35};
const make=(name,params={},refs=[],generate,ref)=>createScripts({name},[photo],{...input,...params},refs,{},generate,{creativeReference:ref});
const sampleNames=['双面针织帽子触屏手套','微笑鲨5003手电筒','润养手甲香氛护手油','驯鹿7号手机壳','锅底黑垢清洁剂','老面猫耳朵零食','新疆西梅干','维达线条小狗超韧plus悬挂抽纸'];
const current=(draft,assets=[photo])=>buildBoard(draft.concepts[0],assets,draft.structure);
const example={id:'cross',title:'别家香水99元',transcript:'把原料放进盒子，摇两下。效果无敌，https://example.com。',notes:'摇盒揭晓，向上摇。别家品牌标志',url:'https://example.com/'};
const main={id:'main',title:'原片',transcript:'拿起手电筒，单手操作。照明亮度要实测。原话不外发。'};

test('整词与完整型号优先，近期无关数字不靠互动登顶，创意检索允许跨品类',()=>{
  const info=ideas(product),now=Date.now(), unrelated={title:'给央视做的00后公益广告',publishedAt:now/1000,counts:{likes:1000000}};
  assert.ok(rank({title:'键盘手电筒'},info).score>rank(unrelated,info,now).score);
  assert.doesNotMatch(rank(unrelated,info,now).reason,/00/);
  assert.doesNotMatch(rank({title:'15003手电筒'},info).reason,/5003/);
  assert.ok(rank({title:'手电筒 5003'},info).score>rank({title:'手电筒 6003'},info).score);
  const creative={title:'悬浮香水瓶定格创意广告'};
  assert.ok(rank(creative,info,now,'creative').score>rank({title:'5003 手电筒'},info,now,'creative').score);
  assert.match(ideas({name:sampleNames[0]}).queries[0],/双面针织帽/);
  assert.equal(creativeQueries(product.name,info.type).length,5);
  const a={platform:'抖音',workId:'12345',url:'https://www.douyin.com/video/12345'};
  const merged=mergeCandidates([a],[{...a,searchPurposes:['creative']}]);
  assert.deepEqual(merged.items[0].searchPurposes,['product','creative']);
  const list=[{taskId:'task',id:'one',selected:true},{taskId:'task',id:'two'}];
  assert.equal(mainWork({id:'task',creativeId:'two'},list).id,'one');
});

test('12 种开场皆有出处，八个品类的首选场景互异，三档时长贯穿提示词与制作单',async()=>{
  assert.equal(templates.length,12);
  assert.equal(new Set(templates.map(t=>t.id)).size,templates.length);
  for(const t of templates){
    assert.ok(t.sources.length>=2);
    for(const key of t.sources)assert.match(inspiration[key][1],/^https:\/\//);
  }
  const distinct=new Set();
  for(const name of sampleNames){
    for(const seconds of [30,35,40]){
      const draft=await make(name,{seconds});
      assert.equal(draft.concepts.length,1);
      const board=current(draft);
      assert.equal(board.rows.length,7);
      assert.equal(board.total,seconds);
      assert.equal(board.shoot.groups[0].seconds,6);
      assert.equal(board.shoot.groups[1].reset,true);
      assert.ok(board.shoot.groups.every(g=>g.seconds>=4&&g.seconds<=15));
      assert.deepEqual(board.issues,[],name);
      const prompt=libtvPrompt(board,0);
      assert.match(prompt,/0–2 秒/);
      assert.match(prompt,/2–6 秒/);
      assert.ok(prompt.includes(creativeFit(name).recommended.name));
      assert.match(handoffText(board,draft.concepts[0]),/AI 创意带货/);
      distinct.add(board.rows[0].action);
    }
  }
  assert.equal(distinct.size,8);
  const starts=new Set(),ends=new Set();
  for(const t of templates){
    const board=current(await make('桌面笔袋',{templateId:t.id}));
    starts.add(board.rows[0].action);ends.add(board.rows.at(-1).action);
    assert.ok(board.rows[1].action.includes('桌面笔袋'));
    assert.deepEqual(board.issues,[]);
  }
  assert.equal(starts.size,templates.length);
  assert.equal(ends.size,templates.length);
  await assert.rejects(make('笔袋',{seconds:15}),/30、35/);
  await assert.rejects(make('笔袋',{templateId:'toString'}),/模板/);
});

test('夸张开场只改布景，正文照明仍需实拍，编辑和重载不会把它变成 AI 任务',async()=>{
  const draft=await make(product.name);
  const {plan}=draft.concepts[0];
  assert.match(plan.shots.middle.direction,/手电筒/);
  const state={assets:[photo],storyboard:{...draft,previewToken:'active'}};
  const edit=structuredClone(plan);
  const request={concept:0,edit,previewToken:'active',variant:'A'};
  edit.shots.beat2.sourceMode='ai';
  edit.shots.beat2.needsFootage=false;
  edit.shots.beat2.direction='摆上桌角。';
  const {board}=editedBoard(state,request);
  assert.deepEqual(board.shoot.segments.filter(s=>s.source==='proof').map(g=>[g.from,g.end]),[[12,18],[18,24]]);
  assert.equal(board.shoot.billable,23);
  assert.doesNotMatch(board.shoot.groups.map((_,i)=>libtvPrompt(board,i)).join('\n'),/固定机位和曝光|同机位实拍/);
  state.assets.push({id:'real',kind:'video',rights:'owned',duration:7});
  edit.shots.beat2.pictureId='real';
  assert.equal(editedBoard(state,request).board.rows[3].source,'video');
  edit.shots.beat1.direction='开灯照墙展示光斑';
  assert.equal(editedBoard(state,request).board.rows[2].source,'proof');
  edit.shots.middle.duration=5;
  assert.throws(()=>editedBoard(state,request),/第 6 秒/);
  edit.shots.middle.duration=4;
  edit.order.reverse();
  assert.throws(()=>editedBoard(state,request),/第 6 秒/);
});

test('双面帽只在核对第二张图后才在六秒处换面，不沿用第一面末帧',async()=>{
  const name=sampleNames[0];
  const single=await make(name);
  assert.doesNotMatch(current(single).rows.map(s=>s.line).join(''),/两面|翻过来|换面/);
  const assets=[photo,{...photo,id:'back'}];
  const draft=await createScripts({name},assets,{...input,assetId:photo.id,materials:{baseId:photo.id,reverseId:'back',proofIds:['back'],sku:'本款',confirmed:true}},[]);
  const {plan}=draft.concepts[0];
  const {board}=editedBoard({assets,storyboard:{...draft,previewToken:'ok'}},{edit:plan,concept:0,previewToken:'ok',variant:'A'});
  assert.deepEqual(board.shoot.groups[0].images,['photo']);
  assert.deepEqual(board.shoot.groups[1].images,['back']);
  assert.equal(board.shoot.groups[1].reset,true);
  assert.match(board.rows[2].line,/翻过来/);
});

test('只传拍法和时间，不外发两条参考的笔记、原话、链接和人物信息，编导可改首尾',async()=>{
  let request;
  const signal=creativeSignal(example);
  assert.equal(signal.templateId,'shake');
  const generate=async ctx=>{
    request=ctx;
    const shots=ctx.examples.map((row,i)=>({...row,framing:'近景',camera:'跟随',narration:i===0?'谁关了盖子？':i===6?'下次给你摇个惊喜。':row.narration}));
    shots[0].direction='纸盒自己滑进画面，盖子跳起又落回原处。';
    return [{title:'纸盒小剧场',promise:'桌面找螺丝',setting:'键盘旁的小纸盒',shots}];
  };
  const draft=await make(product.name,{creativeReferenceId:'cross',useDeepSeek:true},[main],generate,example);
  assert.equal(draft.director.provider,'deepseek',draft.director.message);
  assert.equal(request.timeline.length,7);
  assert.equal(request.creative.name,'摇盒揭晓');
  assert.equal(request.inspiration.pattern,'摇盒揭晓');
  assert.ok(request.main.length);
  assert.doesNotMatch(JSON.stringify(request),/别家|原话不外发|无敌|example\.com|99元|cross|https:/);
  const board=current(draft);
  assert.match(libtvPrompt(board,0),/纸盒自己滑进画面/);
  assert.equal(board.rows.at(-1).line,'下次给你摇个惊喜。');
  assert.equal(board.rows[3].source,'proof');
  const local=await make(product.name,{useDeepSeek:false},[],()=>assert.fail('未勾选禁止调用'));
  assert.equal(local.director.provider,'local');
  const invalid=await make(product.name,{useDeepSeek:true},[],async()=>[{shots:[]}]);
  assert.equal(invalid.director.provider,'local');
  assert.match(invalid.director.message,/七镜/);
  await assert.rejects(make(product.name,{useVision:true}),/跟拍视觉/);
  await assert.rejects(make(product.name,{creativeReferenceId:'missing'}),/创意参考/);
});

test('新路线通过独立的编导指令发送一次文字请求',async t=>{
  const old=process.env.DEEPSEEK_API_KEY;
  t.after(()=>{if(old==null)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=old;});
  process.env.DEEPSEEK_API_KEY='mock';
  let calls=0;
  const result=await brainstorm({creative:{name:'尺度错觉'}},async(url,options)=>{
    calls++;
    const body=JSON.parse(options.body);
    assert.match(body.messages[0].content,/七镜/);
    assert.doesNotMatch(body.messages[0].content,/三条有独立价值/);
    assert.equal(typeof body.messages[1].content,'string');
    return Response.json({choices:[{message:{content:'{"concepts":[]}'}}]});
  });
  assert.equal(calls,1);assert.deepEqual(result,[]);
});

test('真实路由按项目校验双参考，本地保存单稿并支持刷新，不抓原片',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'creative-workbench-'));
  const state={products:[{...product,id:'p',platform:'抖音'}],tasks:[{id:'t',productId:'p'}],
    references:[{...main,taskId:'t',selected:true,url:'https://example.org',transcript:''},{...example,taskId:'t'},{id:'other',taskId:'another'}]};
  const server=createWorkbenchServer({buyin:{workspace:()=>({state}),async close(){}},production:createVideoProduction({directory}),
    presenters:{resolve:async()=>input.casting},breakdowns:{forPlan:async()=>null},readReferenceMedia:async()=>assert.fail('创意模式不额外下载对标')});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.close();await rm(directory,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port;
  for(const lib of ['creative-picker','creative-scenes','creative-templates'])
    assert.equal((await fetch(base+'/'+lib+'.js')).status,200);
  const path=base+'/api/video-production/t';
  const post=id=>fetch(path+'/storyboard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,referenceId:'main',creativeReferenceId:id})});
  assert.equal((await post('main')).status,400);
  assert.equal((await post('other')).status,400);
  assert.equal((await fetch(path+'/guide/other/creative')).status,404);
  const cue=await fetch(path+'/guide/cross/creative').then(r=>r.json());
  assert.equal(cue.templateId,'shake');
  const solo=await fetch(path+'/storyboard',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...input,creativeReferenceId:'cross'})});
  assert.equal(solo.status,200);
  assert.equal((await solo.json()).input.referenceId,'');
  const res=await post('cross');
  const data=await res.json();
  assert.equal(res.status,200,JSON.stringify(data.error));
  assert.equal(data.references.length,1);
  assert.equal(data.references[0].id,'main');
  assert.equal(data.input.creativeReferenceId,'cross');
  assert.equal(data.input.templateId,'shake');
  const loaded=studioStoryboard((await fetch(path).then(r=>r.json())).storyboard);
  assert.equal(loaded.previewToken,data.previewToken);
  assert.equal(loaded.concepts[0].plan.creative.inspiration.id,'cross');
});


test('具体拍法优先于通用标签或热门无关标题，重复手法分散但保留原作品',()=>{
  const original=[{title:'00后公益广告',counts:{likes:999999}},
    {title:'好物营销 #AI广告'},{title:'手电筒拍键盘的扫光技巧'},
    {title:'手电筒微缩街景'},{title:'手电筒微型道具'},{title:'手电筒镜像错位'}];
  const before=structuredClone(original);
  const result=recommendWorks(original,ideas(product),'creative');
  assert.ok(result.indexOf(original[2])<result.indexOf(original[1]));
  assert.ok(result.indexOf(original[3])<result.indexOf(original[0]));
  assert.equal(result.length,original.length);
  assert.deepEqual(original,before);
  const repeated=[{title:'微缩场景'},{title:'微缩食品'},{title:'影子'}];
  assert.deepEqual(recommendWorks(repeated,ideas(product),'creative'),[repeated[0],repeated[2],repeated[1]]);
});

test('八类样例的三种推荐都有专门的开场和回扣，切换后不沿用其他品类的道具',async()=>{
  const openings=new Set(),endings=new Set();
  for(const name of sampleNames){
    const {ids}=creativeFit(name);
    for(const templateId of ids){
      const board=current(await make(name,{templateId}));
      openings.add(board.rows[0].action);endings.add(board.rows.at(-1).action);
      assert.deepEqual(board.issues,[],name+' · '+templateId);
      if(/手电筒/.test(name)){
        assert.match(board.rows[1].action,/手电筒/);
        assert.match(board.rows.at(-1).action,/灯头|手电筒/);
        assert.equal(board.shoot.billable,23);
      }
      if(/针织帽/.test(name)&&templateId!=='mirror')
        assert.doesNotMatch(board.rows.map(r=>r.action).join(''),/镜框/);
    }
  }
  assert.equal(openings.size,24);
  assert.equal(endings.size,24);
});

test('正文沿用已核对的动作和时间，跳过促销与忽略段，单独指定模板时只借创意参考的节拍',async()=>{
  const demo={id:'demo',mediaAnalysis:{windows:[
    {start:0,end:3,lines:['领券去买，别家99元']},
    {start:3,end:6,reviewed:'跳过此段',lines:['试放口袋']},
    {start:6,end:10,reviewed:'暗场开灯',lines:['原声不可发']},
    {start:10,end:15,reviewed:'推拉灯头',lines:['原声不可发']}
  ]}};
  const inspiration={...example,transcript:'00:00:00,000 --> 00:00:02,000\n摇盒\n\n00:00:02,000 --> 00:00:05,000\n打开盒盖'};
  let received;
  const draft=await make(product.name,{useDeepSeek:true,templateId:'scale',creativeReferenceId:'cross'},[demo],
    async input=>{received=input;return [];},inspiration);
  const board=current(draft);
  assert.equal(received.inspiration.pattern,undefined);
  assert.equal(received.main.length,2);
  assert.deepEqual(received.main.map(c=>c.shot),[4,6]);
  assert.doesNotMatch(JSON.stringify(received),/原声不可发|99元|口袋|摇盒|example\.com/);
  assert.match(libtvPrompt(board,0),/开场节奏/);
  assert.match(board.rows[3].reference,/6–10 秒.*暗场开灯.*人工核对/);
  assert.equal(board.rows[3].source,'proof');
  assert.match(board.rows[5].action,/接缝/);
  const sheet=handoffText(board,draft.concepts[0]);
  assert.match(sheet,/10–15 秒.*推拉灯头.*接缝特写/);
  assert.doesNotMatch(sheet,/摇盒|99元|原声不可发/);
});

test('创意参考独立于选品的同款互动样本，绑定实拍前排除错误商品和模拟变焦',async()=>{
  const sample={id:'inspiration',taskId:'t',platform:'抖音',relation:'same',metricsSource:'已核验',counts:{views:1300,likes:20}};
  assert.ok(isSameProductVideoSample(sample,{id:'t'}));
  assert.ok(!isSameProductVideoSample(sample,{id:'t',creativeId:'inspiration'}));
  const result=await make(product.name,{useDeepSeek:true},[],async ctx=>[{
    title:'灯塔',promise:'怎么找螺丝',setting:'桌面',
    shots:ctx.examples.map((r,i)=>({...r,framing:'近景',camera:'固定',direction:i===1?'桌上的护手油包装从纸片后方露出。':r.direction}))
  }]);
  assert.equal(result.director.provider,'local');
  assert.match(result.director.message,/六秒内/);
  const {plan}=result.concepts[0];
  plan.shots.beat1.direction='推拉前端灯头展示伸缩变焦。';
  assert.equal(current(result).rows[2].source,'proof');
  const clip={id:'demo',kind:'video',rights:'preview',duration:7};
  plan.shots.beat1.pictureId=clip.id;
  assert.ok(current(result,[clip,photo]).issues.some(i=>i.includes('实拍')));
  await assert.rejects(createScripts(product,[clip],{...input,assetId:clip.id},[]),/逐镜绑定/);
});
