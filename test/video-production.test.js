import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createVideoPlan, normalizeVideoPlan, videoBlockers, videoTimeline } from '../dist/video-plan.js';
import { compositionHtml, renderSubtitles } from '../server/video-render.js';
import { createVideoProduction } from '../server/video-production.js';
import { studioVersions, studioStoryboard } from '../dist/video-production-page.js';
import { createWorkbenchServer } from '../server/index.js';

const assets = [
  { id: 'photo', kind: 'image' },
  { id: 'video', kind: 'video', duration: 7 },
  { id: 'voice', kind: 'voice', duration: 2 }
];
const allSlots = ['hookA', 'hookB', 'middle', 'close'];
const draft = () => ({
  title: '演示',
  shots: Object.fromEntries(allSlots.map(key => [key, {
    visual: '使用过程', narration: key, caption: key, evidence: '已核对的包装与操作记录',
    confirmed: true, pictureId: 'photo', voiceId: 'voice'
  }]))
});

test('production plan imports text from saved briefs and never assumes evidence approval', () => {
  const plan = createVideoPlan({ title: '产品', hookA: '台面', hookB: '动作', scene1Asset: '台面实拍', scene2Basis: '连续抽取' });
  assert.equal(plan.shots.hookA.visual, '台面实拍');
  assert.equal(plan.shots.hookB.caption, '动作');
  assert.equal(plan.shots.middle.evidence, '连续抽取');
  assert.equal(plan.shots.middle.confirmed, false);
  assert.ok(videoBlockers(plan, []).some(item => item.includes('缺画面')));
});

test('final version requires valid rights-attached bindings, verified evidence and clip durations', () => {
  const plan = draft();
  assert.deepEqual(videoBlockers(normalizeVideoPlan(plan, assets), assets), []);
  plan.shots.hookB.confirmed = false;
  assert.deepEqual(videoBlockers(plan, assets, ['A']), []);
  assert.match(videoBlockers(plan, assets, ['B']).join(''), /依据/);
  plan.shots.close.pictureId = 'outside';
  assert.throws(() => normalizeVideoPlan(plan, assets), /无效/);
  const short = assets.map(asset => asset.kind === 'video' ? { ...asset, duration: 2 } : asset);
  plan.shots.close.pictureId = 'video';
  assert.match(videoBlockers(plan, short, ['A']).join(''), /短于 6 秒/);
});

test('timeline shares everything after 3 seconds and subtitles escape untrusted HTML', () => {
  assert.deepEqual(videoTimeline('A').slice(1), videoTimeline('B').slice(1));
  const plan = draft();
  assert.match(renderSubtitles(plan, 'A'), /00:00:00,000 --> 00:00:03,000\nhookA/);
  assert.equal(renderSubtitles(plan, 'A').split('2\n')[1], renderSubtitles(plan, 'B').split('2\n')[1]);
  assert.match(compositionHtml([{ key: 'hookA', start: 0, duration: 3, kind: 'image', picture: 'file.png', caption: '<svg/onload=evil>' }]), /&lt;svg/);
});

test('video state persists independently, has a render preflight, and isolates tasks', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'workbench-video-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const buyin = { close: async () => {}, workspace: () => ({ state: {
    tasks: [{id:'paper',productId:'1',brief:null},{id:'note',productId:'2'},{id:'wechat',productId:'3'}],
    products: [{id:'1',platform:'抖音'},{id:'2',platform:'小红书'},{id:'3',platform:'视频号',name:'新疆西梅干',sourceProductId:'123456789012'}]
  } }) };
  const server = createWorkbenchServer({ buyin, production:createVideoProduction({directory}) });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/video-production/`;
  const fetchJson = (url,method,data) => fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await fetch(base+'note')).status,404);
  assert.deepEqual(await (await fetch(base+'note/assets')).json(),{assets:[]});
  assert.equal((await fetch(base+'note/materials',{method:'POST'})).status,404);
  const wechat=await (await fetch(base+'wechat')).json();
  assert.equal(wechat.canSource,false);
  assert.equal(wechat.buyinTarget,null);
  await mkdir(join(directory,'wechat'),{recursive:true});
  await writeFile(join(directory,'wechat','production.json'),JSON.stringify({
    assets:[],versions:[{id:'absent',kind:'libtv',status:'ready'}]
  }));
  assert.equal((await fetch(base+'wechat/versions/absent/final.mp4')).status,404);
  assert.equal((await fetch(base+'wechat')).status,200);
  const initial = await fetch(base+'paper');
  assert.equal(initial.status,200);
  assert.equal((await initial.json()).plan.title,'');
  assert.equal((await fetch(base+'other/assets/photo')).status,404);
  assert.equal((await fetchJson(base+'paper','PUT',createVideoPlan({title:'准备'}))).status,200);
  const loaded = await (await fetch(base+'paper')).json();
  assert.equal(loaded.plan.title,'准备');
  assert.equal(loaded.versions.length,0);
  const broken = await fetchJson(base+'paper/renders','POST',{selection:'both'});
  assert.equal(broken.status,400);
  assert.match((await broken.json()).error,/缺画面/);
});

test('review media is scoped to the finished version and excludes drafts and unrelated files',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'studio-review-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const production=createVideoProduction({directory});
  const id='12345678-1234-4567-8901-123456789abc';
  const root=join(directory,'demo'),folder=join(root,'versions',id,'review');
  await mkdir(folder,{recursive:true});
  const save=status=>writeFile(join(root,'production.json'),JSON.stringify({
    assets:[],versions:[{id,kind:'libtv',status}]
  }));
  const file=name=>production.getFile('demo','versions',id,name);
  for(const name of ['voice.m4a','clip0.mp4','private.json','review.json'])await writeFile(join(folder,name),'{}');
  await save('pending');
  assert.equal((await production.summary('demo')).featured,undefined);
  await assert.rejects(file('clip0.mp4'));
  await save('ready');
  assert.equal((await production.summary('demo')).featured,id);
  assert.equal((await file('voice.m4a')).mime,'audio/mp4');
  assert.equal((await file('clip0.mp4')).path,join(folder,'clip0.mp4'));
  await assert.rejects(file('private.json'));
  await assert.rejects(file('../review.json'));
  await assert.rejects(file('clip3.mp4'));
});

test('ordinary projects hide old alternatives while keeping current previews and LibTV films',()=>{
  const plan={item:{kind:'product'}};
  const draft={input:{route:'smart',seconds:35},concepts:[{plan}]};
  assert.equal(studioStoryboard(draft),draft);
  assert.equal(studioStoryboard({...draft,concepts:[{plan},{plan},{plan}]}),null);
  assert.equal(studioStoryboard({...draft,input:{route:'quick',seconds:35}}),null);
  assert.equal(studioStoryboard({...draft,input:{route:'director',seconds:20}}),null);
  const current={kind:'quick-draft',singleOpening:true},film={kind:'libtv'};
  const all=[{variant:'A'},{kind:'quick-draft',variant:'B'},current,film];
  assert.deepEqual(studioVersions(all),[current,film]);
  assert.equal(all.length,4);
});
