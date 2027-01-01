import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {templates,creators,sampleTemplate,creativeFit,templateById} from '../dist/creative-templates.js';
import {creativeScene} from '../dist/creative-scenes.js';
import {replicaPlan,replicaBoard} from '../dist/replica-plan.js';
import {sampleFile,samplePreview} from '../server/creative-samples.js';
import {createVideoProduction} from '../server/video-production.js';
import {createLibTV} from '../server/libtv.js';
import {createWorkbenchServer} from '../server/index.js';
import {directReplica} from '../server/replica-director.js';

const image={id:'product',kind:'image',screened:true,rights:'owned',category:'商品全貌',ext:'.jpg',productId:'123',
  profile:{model:true,usable:true,version:1,flags:[]}};
const product={sourceProductId:'123',name:'双面针织帽',platform:'抖音',id:'p'};
const casting={mode:'product',person:null};
const ref=t=>({id:t.id,version:t.version,caseId:'sample'});
const input={assetId:image.id,label:'针织帽',casting};

test('三张 TikTok 卡和三个账号有可回看出处，旧模板不进入选品或创作',()=>{
  assert.deepEqual(templates.map(t=>t.id),['orbit','burst','unbox']);
  assert.equal(new Set(creators.map(c=>c.handle)).size,3);
  assert.equal(new Set(templates.map(t=>t.work)).size,3);
  for(const c of creators){
    assert.ok(c.followers>100000);
    assert.equal(c.video,c.profile+'/video/'+c.work);
    assert.ok(c.stats.endsWith('/'+c.handle+'/'));
  }
  for(const old of ['mirror','shake','macro','scale','shadow','stop','freeze','reverse','match','call','stage','beat']){
    assert.equal(templateById(old),undefined);
    assert.throws(()=>creativeScene('手电筒',old),/模板已变化/);
  }
  for(const name of ['手电筒','针织帽','香水','零食','咖啡','纸品','收纳箱','耳机','其他']){
    assert.deepEqual(new Set(creativeFit(name).ids),new Set(templates.map(t=>t.id)));
  }
  const clip=creativeScene('针织帽','orbit');
  assert.doesNotMatch(clip.template.mechanism+clip.shots[0].direction,/松开手|手掌/);
  assert.match(clip.shots[0].direction,/展台/);
  assert.match(creativeScene('针织帽','orbit',{mode:'hands'}).shots[0].direction,/手掌/);
});

test('选段与新片时钟分开，短版只用商品图，所有参考信息留在预览侧',()=>{
  for(const t of templates){
    assert.equal(t.url,'https://www.tiktok.com/@'+t.handle+'/video/'+t.work);
    assert.ok(t.clips.every(([a,b],i)=>a>=0&&b>a&&b<=t.sourceLength&&(!i||a>=t.clips[i-1][1])));
    assert.ok(t.beats.every(b=>t.clips.some(([from,end])=>b.time>=from&&b.time<end)));
    const archive=sampleTemplate(ref(t),product.name);
    const plan=replicaPlan(archive,casting,image,input);
    const b=replicaBoard(plan,[image]),g=b.shoot.groups[0];
    assert.equal(b.total,{orbit:5,burst:6,unbox:8}[t.id]);
    assert.deepEqual(b.rows.map(row=>row.sourceTime),t.beats.map(beat=>beat.time));
    assert.equal(b.rows[0].start,0);
    assert.equal(b.shoot.groups.length,1);
    assert.equal(b.shoot.billable,b.total);
    assert.deepEqual(g.images,[image.id]);
    assert.deepEqual(g.portraits,[]);
    assert.equal(g.direct,false);
    assert.match(g.prompt,/帽沿/);
    assert.doesNotMatch(g.prompt,/https?:|抹茶|椰壳|薯片|汉堡|沙发|人物参考图|\{\w+\}/);
    assert.ok(b.replica.post.shots.every((s,i)=>s.at<b.rows[i].duration&&s.effect!=='none'));
    assert.throws(()=>replicaPlan(archive,{mode:'half',person:{photos:['x']}},image,input),/仅使用商品图/);
    assert.throws(()=>replicaPlan(archive,casting,image,{...input,post:{...archive.post,mode:'sync'}}),/纯剧情或画外音/);
    assert.throws(()=>sampleTemplate({...ref(t),version:'retired'}),/已变化/);
  }
});

test('短版改编只发文字，按商品替换布景，不带社媒链接、账号和素材路径',async()=>{
  const archive=sampleTemplate(ref(templates[2]),'手电筒');
  const transport=async(_url,req)=>{
    const payload=JSON.parse(JSON.parse(req.body).messages[1].content);
    assert.match(payload.cast,/仅商品/);
    assert.match(payload.shots[1].design,/键帽/);
    assert.doesNotMatch(JSON.stringify(payload),/https?:|stevenwommack|eric.jung46|\.jpg|抖音|base64/);
    const content=JSON.stringify({...archive.post,shots:archive.post.shots.map((s,i)=>({...s,i,direction:payload.shots[i].design}))});
    return {ok:true,json:async()=>({choices:[{message:{content}}]})};
  };
  const adapted=await directReplica(archive,{name:'手电筒'},{label:'手电筒',confirm:true},{key:'mock',transport});
  assert.equal(adapted.post.mode,'none');
  assert.match(adapted.directions[2],/灯头/);
});

test('模板库只读本地预览，短版在真实路由校验版本、隔离存稿并通过模拟 LibTV 预检',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'sample-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  await mkdir(join(directory,'task'));
  await writeFile(join(directory,'task','production.json'),JSON.stringify({assets:[image],versions:[],storyboard:{previewToken:'keep'}}));
  assert.throws(()=>sampleFile('unbox-v9'),/选段/);
  await assert.rejects(samplePreview('orbit-v1',10,directory),/参考画面/);
  assert.equal((await samplePreview('orbit-v1',1,directory)).mime,'image/svg+xml');
  const calls=[];
  const libtv=createLibTV({prepare:async()=>{},run:async args=>{
    calls.push(args[0]);
    return {schema:{modelKey:'star-video2-mini',properties:{duration:{min:4,max:15},enableSound:{enum:['off']},
      ratio:{enum:['9:16']},resolution:{enum:['480p']},modeType:{items:{image2video:[1,9]}}}}};
  }});
  const production=createVideoProduction({directory,libtv});
  const state={tasks:[{id:'task',productId:product.id}],products:[product]};
  const server=createWorkbenchServer({production,buyin:{workspace:()=>({state}),close:async()=>{}},
    creativeArchive:{template:()=>assert.fail('短版不读取外部拆解档案')}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  for(const path of ['/creative-library','/creative-library.css','/creative-library.js'])
    assert.equal((await fetch(base+path)).status,200);
  assert.equal((await fetch(base+'/api/creative-samples/old-v1/clip.mp4')).status,404);
  const post=body=>fetch(base+'/api/video-production/task/replica',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post({...input,archive:{...ref(templates[0]),version:'old'}})).status,409);
  let previous;
  for(const sample of templates){
    const response=await post({...input,previous,archive:{...ref(sample),shots:[{adapt:'forged'}]}});
    const draft=await response.json();
    assert.equal(response.status,200,draft.error);
    previous=draft.previewToken;
    const plan=draft.concepts[0].plan,g=replicaBoard(plan,[image]).shoot.groups[0];
    assert.doesNotMatch(g.prompt,/forged/);
    const result=await production.libtvAction('task',product,{action:'preflight',concept:0,group:0,variant:'A',edit:{order:plan.order},
      previewToken:previous,ids:g.images,seconds:g.seconds,resolution:'480p',prompt:g.prompt},null,null,{template:()=>assert.fail()});
    assert.equal(result.prepared.images,1);
    assert.equal(result.prepared.portraits,0);
  }
  assert.deepEqual(calls,['account','model','account','model','account','model']);
  assert.equal((await production.summary('task',null,product)).storyboard.previewToken,'keep');
});
