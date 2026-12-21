import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createVideoPlan, normalizeVideoPlan, videoBlockers, videoTimeline } from '../dist/video-plan.js';
import { compositionHtml, renderSubtitles } from '../server/video-render.js';
import { createVideoProduction } from '../server/video-production.js';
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
    tasks: [{id:'paper',productId:'1',brief:null},{id:'note',productId:'2'}],
    products: [{id:'1',platform:'抖音'},{id:'2',platform:'小红书'}]
  } }) };
  const server = createWorkbenchServer({ buyin, production:createVideoProduction({directory}) });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/video-production/`;
  const fetchJson = (url,method,data) => fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await fetch(base+'note')).status,404);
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
