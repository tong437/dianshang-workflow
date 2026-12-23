import test from 'node:test';
import assert from 'node:assert/strict';
import { ideas, rank, mainWork } from '../dist/studio.js';
import { creatorHub } from '../server/reference-search.js';
import { mergeCandidates } from '../dist/reference-intake.js';

test('project keywords and ranking distinguish products and deprioritize old unrelated hits',()=>{
  const info=ideas({name:'维达线条小狗悬挂抽纸无香'});
  assert.equal(info.type,'悬挂抽纸');
  assert.equal(ideas({name:'新疆西梅干软糯香甜'}).label,'新疆西梅干');
  assert.equal(ideas({name:'其他'},{type:'雨伞',scene:'通勤'}).queries[2],'雨伞 通勤');
  const now=Date.now();
  assert.ok(rank({title:'维达悬挂抽纸',publishedAt:now/1000},info,now).score >
    rank({title:'其他',publishedAt:12345,counts:{likes:30000}},info,now).score);
});
test('history is scoped to project and explicit deselection survives refresh',()=>{
  const refs=[{taskId:'1',id:'a'},{taskId:'1',id:'b'},{taskId:'2',id:'c'}];
  const history={referenceId:'b'};
  assert.equal(mainWork({id:'1'},refs,history).id,'b');
  assert.equal(mainWork({id:'1',mainId:'a'},refs,history).id,'a');
  assert.equal(mainWork({id:'2'},refs,history),undefined);
  assert.equal(mainWork({id:'1',mainId:''},refs,history),undefined);
});
test('CreatorHub uses the selected read account and imports only public video fields', async()=>{
  let sent;
  const hub=creatorHub(async(url,options)=>{
    const data=url.includes('accounts?')?[{id:1,platform:'douyin',has_storage:true,status:'active',account_role:'crawler'}]:
      options.body?(sent=JSON.parse(options.body),{id:9,status:'pending'}):
      url.includes('/contents?')?{pages:1,items:[{platform:'douyin',aweme_id:'7777777777777777777',desc:'视频',like_count:0,local_path:'private'}]}:
      {id:9,platform:'douyin',status:'completed'};
    return Response.json(data);
  });
  await hub.start({account:1,keyword:'维达，挂抽'});
  assert.deepEqual(sent.keywords,['维达','挂抽']);
  assert.equal(sent.download_media,false);
  assert.equal(sent.max_comments_per_content,0);
  const {items}=await hub.read(9);
  assert.equal(items[0].local_path,undefined);
  assert.deepEqual(items[0].counts,{likes:0});
  assert.equal(mergeCandidates(items,items).merged,1);
});
test('CreatorHub rejects publish accounts and empty searches',async()=>{
  const hub=creatorHub(async()=>Response.json([{id:2,platform:'douyin',has_storage:true,status:'active',account_role:'publish'}]));
  await assert.rejects(hub.start({account:2,keyword:'测试'}),/采集/);
  await assert.rejects(hub.start({keyword:'  '}),/关键词/);
});

import {createScripts} from '../server/video-director.js';
test('six product briefs retain key terms and get distinct local shots without invented claims',async()=>{
  const hooks=new Set();
  for(const [name,term,style] of [
    ['微笑鲨5003强光手电筒','手电筒','B'],['御冬针织帽子触屏手套','针织帽','A'],
    ['【官方正品】润养手甲香氛护手油','护手油','A'],['驯鹿7号适用于多型号手机壳','手机壳','A'],
    ['锅底黑垢清洁剂','锅底','B'],['【活动中*拍一发二】老面猫耳朵零食','猫耳朵','A']
  ]){
    const p={name},info=ideas(p);
    assert.ok(info.label.includes(term));
    assert.doesNotMatch(info.label,/官方正品|拍一发二/);
    const {concepts}=await createScripts(p,[],{videoStyle:style,seconds:20,productLabel:info.label},[]);
    const {plan}=concepts[0];
    hooks.add(plan.shots.hookA.narration);
    assert.equal(plan.total,20);
    assert.ok(!Object.values(plan.shots).some(s=>s.fact));
    assert.doesNotMatch(plan.shots.hookA.narration,/放哪儿合适|整组都包含/);
  }
  assert.equal(hooks.size,6);
  assert.equal(ideas({name:'手机壳'},{label:'自定义'}).label,'自定义');
});
