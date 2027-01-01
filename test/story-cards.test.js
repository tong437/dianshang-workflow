import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {storyCards} from '../dist/story-cards.js';
import {templates} from '../dist/creative-templates.js';
import {replicaPlan,replicaBoard} from '../dist/replica-plan.js';
import {buildBoard} from '../dist/ai-board.js';
import {handoffText} from '../dist/script-editor.js';
import {autoFinish} from '../dist/creative-finish.js';
import {createScripts} from '../server/video-director.js';
import {directReplica} from '../server/replica-director.js';
import {ffmpegPath} from '../server/video-render.js';
import {createVideoProduction} from '../server/video-production.js';
import {filmStory} from '../server/film-stories.js';

const image={kind:'image',id:'pic',name:'当前商品',category:'白底图',rights:'owned',profile:{model:true,usable:true,flags:[]}};
const input={route:'creative',singlePlan:true,casting:{mode:'product'},seconds:35};
const make=(name,params={},generate,archive)=>createScripts({name},[image],{...input,...params},[],{},generate,{archive});
const boardOf=draft=>buildBoard(draft.concepts[0],[image],draft.structure);
const planOf=draft=>draft.concepts[0].plan;

test('剧情与拍法分开选，八类商品三档时长，七镜保留实拍位置与六秒开场',async()=>{
  const names=['双面针织帽','微笑鲨5003手电筒','香氛护手油','驯鹿手机壳','锅底黑垢清洁剂','老面猫耳朵零食','新疆西梅干','维达悬挂抽纸'];
  for(const name of names){
    const baseline=await make(name);
    assert.equal(planOf(baseline).storyCard,undefined);
    const proof=d=>boardOf(d).rows.map(r=>r.source==='proof');
    for(const {id:storyId,title} of storyCards)for(const {id:templateId} of templates)for(const seconds of [30,35,40]){
      const d=await make(name,{storyId,templateId,seconds});
      const plan=planOf(d),board=boardOf(d);
      assert.equal(plan.storyCard.title,title);
      assert.equal(plan.creative.templateId,templateId);
      assert.equal(board.rows.length,7);
      assert.equal(board.rows[1].end,6);
      assert.equal(board.total,seconds);
      assert.deepEqual(board.issues,[]);
      assert.deepEqual(proof(d),proof(baseline));
      assert.notEqual(board.rows.at(-1).line,boardOf(baseline).rows.at(-1).line);
      assert.match(handoffText(board,d.concepts[0]),/反转镜号/);
    }
  }
  await assert.rejects(make('手电筒',{storyId:'obsolete'}),/故事卡/);
});

test('三款剧情用本品解释结尾，双面只在素材核对后启用',async()=>{
  const single=planOf(await make('双面针织帽',{storyId:'mistake'}));
  assert.doesNotMatch(JSON.stringify(single.shots),/翻过来|换面|另一面/);
  const both=await createScripts({name:'双面针织帽'},[image,{...image,id:'back'}],
    {...input,assetId:'pic',storyId:'mistake',materials:{baseId:'pic',reverseId:'back',proofIds:['back'],sku:'本款',confirmed:true}},[]);
  assert.match(planOf(both).shots.beat3.narration,/翻过来/);
  assert.equal(planOf(both).shots.beat1.side,'reverse');
  const torch=planOf(await make('微笑鲨5003手电筒',{storyId:'voice'}));
  assert.equal(torch.shots.hookA.narration,'别敲了！');
  assert.equal(torch.shots.close.narration,'这回行了。');
  assert.equal(torch.shots.beat2.needsFootage,true);
  assert.equal(torch.shots.beat3.needsFootage,true);
  const snack=planOf(await make('猫耳朵零食',{storyId:'share'}));
  assert.match(snack.shots.close.direction,/半圈/);
  assert.equal(snack.shots.beat2.needsFootage,true);
});

test('编导接收故事并选择转折镜。非法响应保留相同剧情，纯视觉不附卡',async()=>{
  let sent;
  const generate=async brief=>{
    sent=brief;
    return [{title:'是谁在找我',setting:'同一张桌面',promise:'它藏在哪儿？',storyTurn:6,
      shots:brief.examples.map((s,i)=>({...s,framing:'近景',camera:'固定',...(i===6?{narration:'现在听清了吗？'}:{})}))}];
  };
  const opts={storyId:'voice',useDeepSeek:true,templateId:'burst'};
  const d=await make('微笑鲨5003手电筒',opts,generate);
  assert.equal(d.director.provider,'deepseek',d.director.message);
  assert.match(sent.storyCard.turn,/螺丝/);
  assert.equal(planOf(d).storyTurn,6);
  assert.equal(planOf(d).shots.close.narration,'现在听清了吗？');
  const failed=await make('微笑鲨5003手电筒',opts,async b=>[{...(await generate(b))[0],storyTurn:8}]);
  assert.equal(failed.director.provider,'local');
  assert.equal(planOf(failed).storyCard.title,'隐藏视角');
  await make('手电筒',{useDeepSeek:true},generate);
  assert.ok(!sent.storyCard);
});

test('旧档案保留完整故事，动作串标明推断，纯视觉不强加剧情',()=>{
  const data={recipe:{title:'试片'},shots:[{method:'近景'},{method:'远景'}],product:'旧包装',mode:'旧演员'};
  const full=filmStory({...data,story:'旧演员舍不得放下旧包装。'});
  assert.equal(full.story,'主角舍不得放下商品。');
  assert.equal(full.storyCard.source,'legacy');
  assert.equal(filmStory({...data,story:'近景 → 远景'}).storyCard.source,'inferred');
  assert.equal(filmStory({...data,recipe:{storyMode:'visual'}}).storyCard,undefined);
});

test('原时长改编保留档案动机与反应，使用文字请求和本品制作单',async()=>{
  const data={product:'老面猫耳朵零食',mode:'小悠 · 墨镜造型',recipe:{title:'车窗反转'},
    story:'小悠离开时忍不住又看了一眼猫耳朵。',shots:['发现商品','碎窗特效','伸手取走','街角跑出'].map(method=>({method}))};
  const {storyCard,story}=filmStory(data);
  const archive={id:'film1',version:'v',caseId:'film',storyCard,story,scene:'车内',title:'车窗',ranges:[[0,16]],
    shots:data.shots.map((s,i)=>({start:i*4,end:i*4+4,seconds:4,action:s.method,adapt:s.method,purpose:s.method}))};
  const opts={label:'针织帽',confirm:true};
  const result=await directReplica(archive,{name:'针织帽'},opts,{key:'fake',transport:async(_,r)=>{
    const req=JSON.parse(JSON.parse(r.body).messages[1].content);
    assert.doesNotMatch(r.body,/小悠|猫耳朵/);
    assert.match(req.story,/忍不住/);
    assert.match(req.storyCard.payoff,/低头/);
    const shots=req.shots.map(({i,action})=>({i,direction:action,line:'',effect:'none',at:0,join:'cut'}));
    return Response.json({choices:[{message:{content:JSON.stringify({mode:'none',music:'none',shots})}}]});
  }});
  const plan=replicaPlan(archive,{mode:'half',person:{name:'新角色',photos:['portrait']}},image,
    {...opts,...result,storyCard:{title:'伪造剧情'}});
  assert.deepEqual(plan.storyCard,storyCard);
  assert.doesNotMatch(JSON.stringify(replicaBoard(plan,[image]).shoot.groups),/小悠|猫耳朵|伪造剧情/);
});

test('真实归档和跨商品再读取使用渲染快照，保留可复用情节，隔离旧口播与素材',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'card-review-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const service=createVideoProduction({directory});
  const draft=await service.previewQuick('task',{...input,storyId:'voice',templateId:'unbox'},{name:'微笑鲨5003手电筒'},[]);
  const plan=planOf(draft);
  assert.equal(draft.input.storyId,'voice');
  const stored=await service.summary('task',null,{name:'微笑鲨5003手电筒'});
  assert.deepEqual(planOf(stored.storyboard).storyCard,plan.storyCard);
  const shots=['hookA',...plan.order].map(k=>plan.shots[k]);
  const {previewToken}=draft;
  const version={id:'v1',status:'ready',kind:'libtv',replicaToken:previewToken};
  const parent=join(directory,'task'),folder=join(parent,'versions','v1');
  await mkdir(folder,{recursive:true});
  const put=(path,value)=>writeFile(path,JSON.stringify(value));
  await put(join(parent,'production.json'),{versions:[version],assets:[],storyboard:{...draft,concepts:[]}});
  const ff=await ffmpegPath(),run=(...args)=>promisify(execFile)(ff,['-nostdin','-v','error','-y',...args],{cwd:folder});
  // A silent colour source exercises the actual frozen-manifest and review
  // extraction path. No model, network, account or user file is involved.
  await run('-f','lavfi','-i','color=blue:s=64x112:r=10:d=35','-c:v','libx264','final.mp4');
  await run('-i','final.mp4','-frames:v','1','product.jpg');
  const parts=[0,12,24].map((from,i)=>({id:'source',from,offset:0,duration:i===2?11:12,speed:1,join:'cut'}));
  const shoot=parts.map(p=>({from:p.from,seconds:p.duration,prompt:'旧提示词'}));
  plan.finish=autoFinish({shots},shots.map((s,i)=>({index:i,start:i*5,end:i*5+5,direction:s.direction})));
  plan.shots.close.narration='旧口播不要带走';
  await put(join(folder,'manifest.json'),{...version,plan,parts,shoot,assets:{source:{id:'final',ext:'.mp4',width:64,height:112}},
    finish:{events:[],music:'none'},cues:[],audioSource:'测试'});
  const film=await service.libtvAction('task',{}, {action:'accept-film',version:'v1',previewToken,approved:true});
  const review=JSON.parse(await readFile(join(folder,'review','review.json'),'utf8'));
  assert.match(review.story,/螺丝/);
  assert.equal(review.shots.at(-1).dialogue,'旧口播不要带走');
  assert.equal(film.storyCard.title,'隐藏视角');
  assert.equal(film.storyCard.source,'preset');
  assert.ok(film.seven);
  assert.doesNotMatch(JSON.stringify(film),/旧口播|旧提示词|微笑鲨|5003/);
  let request;
  const reuse=await make('手机壳',{useDeepSeek:true},async b=>{
    request=b;
    return [{title:'听见了',promise:'谁在说话',setting:'桌面上',storyTurn:5,shots:b.timeline.map((_,i)=>({
      direction:'手机壳的边缘露出画面',narration:'看看这边'+i,framing:'中景',camera:'固定'}))}];
  },film);
  assert.deepEqual(request.storyCard,film.storyCard);
  assert.doesNotMatch(JSON.stringify(request),/旧口播|旧提示词|微笑鲨|5003|final.mp4/);
  assert.deepEqual(planOf(reuse).storyCard,film.storyCard);
});
