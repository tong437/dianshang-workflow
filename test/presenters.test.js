import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createPresenterLibrary} from '../server/presenters.js';
import {createVideoProduction} from '../server/video-production.js';
import {createScripts} from '../server/video-director.js';
import {castingFor} from '../dist/casting.js';
import {buildBoard,boardText} from '../dist/ai-board.js';
import {scriptText} from '../dist/script-editor.js';
import {libtvPrompt} from '../dist/libtv.js';

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'wb-presenters-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const lib=createPresenterLibrary(dir);
  const people=await lib.list();
  return {dir,lib,people};
}
test('automatic casting, manual selection and archived talent',async t=>{
  const {people,lib}=await fixture(t);
  const select=(label,kind,mode,id)=>castingFor(label,{kind},'C',people,mode,id);
  assert.equal(select('手电筒','手部演示').person.id,'ajie');
  assert.equal(select('手电筒','手部演示').mode,'pov');
  assert.equal(select('针织帽','穿搭展示').mode,'half');
  assert.equal(select('护手油','人物分享').mode,'face');
  assert.equal(select('挂抽','手部演示').mode,'hands');
  assert.equal(select('护手油','人物分享','hands','ajie').person.id,'ajie');
  assert.equal(select('护手油','人物分享','product').person,null);
  const archived=await lib.update({action:'archive',id:'xiaoyou',version:1});
  await assert.rejects(lib.resolve({mode:'face',id:'xiaoyou',version:1}),/变更/);
  assert.equal(castingFor('护手油',{},'B',archived).person.id,'ajie');
  const restored=await lib.update({action:'archive',id:'xiaoyou',version:2});
  assert.equal(restored[0].archived,false);
});
test('replacing the face keeps old picture and version on existing projects and drops the old side view',async t=>{
  const {lib,dir,people}=await fixture(t);
  const production=createVideoProduction({directory:join(dir,'projects')});
  const casting=await lib.resolve({mode:'half',id:'xiaoyou',version:1});
  await production.previewQuick('hat',{casting,route:'smart'}, {name:'针织帽'},[]);
  const front='data:image/png;base64,'+(await lib.image('xiaoyou-side')).bytes.toString('base64');
  const change={...people[0],name:'新形象',action:'save',front,source:'原创虚拟人物',confirmed:true};
  await assert.rejects(lib.update({...change,confirmed:false}),/权限/);
  await assert.rejects(lib.update({...change,front:'data:image/png;base64,YWJj'}),/格式/);
  const [next]=await lib.update(change);
  assert.equal(next.version,2);
  assert.equal(next.photos.length,1);
  assert.equal((await lib.image(next.photos[0])).mime,'image/jpeg');
  assert.equal((await createPresenterLibrary(dir).list())[0].name,'新形象');
  await assert.rejects(lib.update(change),/刷新/);
  await assert.rejects(lib.image('../library.json'),/不存在/);
  const saved=(await production.summary('hat')).storyboard;
  assert.deepEqual(saved.concepts[0].plan.casting,casting);
  assert.equal(saved.input.casting.person.name,'小悠');
  assert.equal((await lib.image(casting.person.photos[0])).mime,'image/png');
  assert.match(scriptText(saved.concepts[0]),/小悠 · v1/);
});
test('performance reaches the script and board without passing portrait identity to the writer or product assets',async t=>{
  const {lib}=await fixture(t);
  for(const mode of ['face','half','hands','pov','product']){
    const casting=await lib.resolve({mode,id:'ajie',version:1});
    let context;
    const draft=await createScripts({name:'微笑鲨5003手电筒'},[],{casting,route:'smart',useDeepSeek:true},[],{},async c=>{context=c;return [];});
    assert.ok(context.performance.mode);
    assert.doesNotMatch(JSON.stringify(context),/阿杰|ajie|墨绿/);
    const concept=draft.concepts[0];
    const board=buildBoard(concept,[],draft.structure);
    const prompt=libtvPrompt(board,0);
    assert.match(boardText(board),/出镜安排/);
    assert.equal(board.rows.some(r=>r.asset),false);
    if(mode==='product')assert.equal(board.type,'A');
    if(['face','half'].includes(mode))assert.match(prompt,/墨绿/);
    else assert.doesNotMatch(prompt,/墨绿/);
    if(mode==='hands'||mode==='pov')assert.match(prompt,/不出现人脸/);
  }
});

test('only the person is editable and library navigation stays in the workbench', async t=>{
  const {people}=await fixture(t);
  const {pickerHtml}=await import('../dist/presenters.js');
  const html=pickerHtml({input:{casting:{requestedId:'ajie',requestedMode:'face'}}},people);
  assert.match(html,/value="ajie" selected/);
  assert.match(html,/href="#presenters"/);
  assert.doesNotMatch(html,/castMode|target="_blank"/);
});
test('automatic role follows content, with a no-person fallback and a product-only style',async t=>{
  const {people}=await fixture(t);
  const {autoCast}=await import('../dist/casting.js');
  const rec={kind:'人物分享',demo:true,talkDominant:false};
  assert.equal(autoCast('护手油',rec,'B',people).mode,'hands');
  assert.equal(autoCast('护手油',{...rec,talkDominant:true},'C',people).mode,'face');
  assert.equal(autoCast('针织帽',rec,'C',people,'ajie').person.id,'ajie');
  assert.equal(autoCast('针织帽',rec,'C',people,'ajie').mode,'half');
  assert.equal(autoCast('手电筒',rec,'C',people).mode,'pov');
  assert.equal(autoCast('针织帽',rec,'A',people,'ajie').person,null);
  assert.equal(autoCast('针织帽',rec,'C',[]).mode,'product');
  assert.equal(autoCast('手机壳',{kind:'商品展示'},'B',people,'ajie','手部拆箱').person.id,'ajie');
});
