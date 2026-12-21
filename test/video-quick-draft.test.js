import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseDraftPicture, planQuickDraft, reviseQuickOpening } from '../server/video-quick-draft.js';
import { compositionHtml, renderSubtitles } from '../server/video-render.js';

const photo = { id: 'picture1', kind: 'image' };
const product = { name: '某某抽纸 30 提 无香' };

test('quick draft prefers a local photo and never invents facts from a product title or reference', () => {
  const selected = chooseDraftPicture([{ id:'short', kind:'video', duration:2 }, { id:'long',kind:'video',duration:8 }, photo]);
  assert.equal(selected.id, photo.id);
  assert.throws(() => chooseDraftPicture([{ id:'voice',kind:'voice' }]), /商品图/);
  assert.throws(() => chooseDraftPicture([photo], 'outside'), /商品图/);
  const draft = planQuickDraft({ product, picture:photo, references:[{purpose:'hook', notes:'强推 40 提 不掉屑'}] });
  for (const shot of Object.values(draft.plan.shots)) {
    assert.equal(shot.pictureId, photo.id);
    assert.equal(shot.confirmed, false);
    assert.doesNotMatch(shot.narration, /30 提|无香|40 提|不掉屑/);
  }
  assert.notEqual(draft.plan.shots.hookA.narration, draft.plan.shots.hookB.narration);
});

test('fact inputs require sources; revising one opening preserves the other and the shared segments', () => {
  assert.throws(() => planQuickDraft({ product, picture:photo, input:{ facts:[{text:'三层'}] } }), /一起填写/);
  const {plan,facts} = planQuickDraft({ product, picture:photo, input:{facts:[{text:'包装是蓝色。',source:'实拍包装'}]} });
  assert.equal(facts[0].source,'实拍包装');
  assert.equal(plan.shots.middle.narration,'包装是蓝色。');
  const revised = reviseQuickOpening(plan,'B','先看下包装。');
  assert.equal(revised.shots.hookB.caption,'先看下包装。');
  for(const key of ['hookA','middle','close']) assert.deepEqual(revised.shots[key],plan.shots[key]);
  assert.throws(() => reviseQuickOpening(plan,'C','看包装'), /请选择/);
});

test('quick composition labels the video as a draft and captions follow measured voice duration', () => {
  const {plan}=planQuickDraft({product,picture:photo});
  plan.shots.hookA.spokenDuration=1.57;
  assert.match(renderSubtitles(plan,'A'), /00:00:00,000 --> 00:00:01,570/);
  const render=compositionHtml([{key:'hookA',start:0,duration:3,spokenDuration:1.57,kind:'image',picture:'image.png',caption:'包装'}],3,true);
  assert.match(render,/data-duration="1.57"/);
  assert.match(render,/介绍草稿/);
  assert.match(render,/data-composition-id="main".*data-duration="3"/);
});

test('storyboard exposes source roles, item identity, distinct layouts and confirmed facts', async () => {
  const { prepareQuickStoryboard } = await import('../server/video-quick-draft.js');
  const item = { name:'维达线条小狗超韧悬挂抽纸无香' };
  const options = { facts:[{text:'包装有悬挂结构。',source:'已核对包装'}] };
  const ref = { title:'场景构图', purpose:'hook', notes:'厨房开头，先给场景',url:'https://www.douyin.com/video/12345' };
  const q = prepareQuickStoryboard([photo], item, options,[ref]);
  assert.match(q.plan.shots.hookA.narration,/厨房.*维达/);
  assert.match(q.plan.shots.hookB.narration,/维达.*包装/);
  assert.equal(q.plan.shots.hookA.reference.title,ref.title);
  assert.equal(new Set(Object.values(q.plan.shots).map(x=>x.layout)).size,4);
  assert.equal(q.plan.shots.middle.evidence,'已核对包装');
  assert.ok(q.warnings.some(w=>w.includes('一份画面素材')));
  assert.throws(() => prepareQuickStoryboard([photo],item,{...options,shots:{middle:{narration:'新卖点'}}},[ref]),/请补一句依据/);
});

test('automatic assignment uses the task media pool, not reference footage', async () => {
  const { prepareQuickStoryboard } = await import('../server/video-quick-draft.js');
  const {plan}=prepareQuickStoryboard([photo, {id:'detail-photo',kind:'image'}, {id:'demo-video',kind:'video',duration:8}],
    product, {}, [{title:'竞品',purpose:'demo',notes:'看连续演示'}]);
  assert.equal(plan.shots.hookA.pictureId,'picture1');
  assert.equal(plan.shots.hookB.pictureId,'detail-photo');
  assert.equal(plan.shots.middle.pictureId,'demo-video');
  assert.match(plan.shots.middle.technique,/自有视频/);
});

test('one title-only reference provides a marked suggestion without asserting watched footage', async () => {
  const {prepareQuickStoryboard}=await import('../server/video-quick-draft.js');
  const q=prepareQuickStoryboard([photo],{name:'维达线条小狗悬挂抽纸'},{},[{title:'厨房挂抽测评 送20提',url:'https://www.douyin.com/video/12345'}]);
  assert.match(q.plan.shots.hookA.narration,/厨房/);
  assert.match(q.plan.shots.hookA.reference.sourceStatus,/根据标题或文案推测.*待看片/);
  assert.match(q.plan.shots.middle.reference.notes,/自己的实拍/);
  assert.doesNotMatch(q.plan.shots.middle.narration,/20提/);
});
