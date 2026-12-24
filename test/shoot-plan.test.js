import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBoard,boardText,planHtml} from '../dist/ai-board.js';
import {everydayVariant} from '../dist/shoot-plan.js';
import {libtvPrompt,productionPlan} from '../dist/libtv.js';

const person={name:'小禾',version:1,tone:'friendly',look:'浅蓝衬衫',photos:['front','side']};
const base={id:'a',kind:'image',category:'白底图',rights:'owned',profile:{model:true,usable:true,flags:[],color:'红',spec:'30ml'}};
function idea(mode='face'){
  const shots={};
  for(const key of ['hookA','hookB','middle','demo','close']){
    shots[key]={label:key,duration:5,narration:'怎么放更顺手？',direction:'把瓶子放在右侧',pictureId:'a',framing:'中景'};
  }
  shots.hookA.reference={notes:'0–3 秒 · 抛出问题'};
  return {title:'试排',plan:{productLabel:'护手油',videoStyle:'C',casting:{mode,person},shots,order:['middle','demo','close']}};
}

test('face performance, shot boundaries, matched photos and structural reference only',()=>{
  const c=idea();
  const b=buildBoard(c,[base]);
  assert.deepEqual(b.rows.map(r=>r.direct),[true,false,false,true]);
  assert.equal(b.rows[0].cuts.length,1);
  assert.match(b.rows[0].acting,/抬眉/);
  assert.equal(b.shoot.groups.length,2);
  assert.equal(b.shoot.billable,20);
  assert.deepEqual(b.shoot.groups[0].refs,['0–3 秒 · 抛出问题']);
  assert.deepEqual(b.shoot.groups[0].images,['a']);
  assert.deepEqual(b.shoot.groups[0].portraits,['front']);
  assert.match(boardText(b),/浅蓝衬衫/);
  const prompt=libtvPrompt(b,0);
  assert.match(prompt,/直视镜头/);
  assert.doesNotMatch(prompt,/front|抛出问题|怎么放更顺手/);
  assert.equal(productionPlan(b).length,2);
  assert.equal(buildBoard(c,[base],null,'B').shoot.groups[0].refs.length,0);
});

test('hand-only and POV cannot request face, manual actions and continuity are retained',()=>{
  const c=idea('hands');
  const a=c.plan.shots.hookA;
  a.delivery='direct';
  const hands=buildBoard(c,[base]);
  assert.ok(hands.rows.every(r=>!r.direct));
  assert.ok(hands.shoot.groups.every(g=>!g.portraits.length));
  assert.match(hands.rows[0].issues.join(''),/旁白/);
  c.plan.casting.mode='pov';
  assert.match(buildBoard(c,[base]).rows[0].acting,/不反打/);
  c.plan.casting.mode='face';
  c.plan.continuity='<右侧放笔筒>';
  a.manualDirection=true;
  a.acting='笑着点头';
  const b=buildBoard(c,[base]);
  assert.match(libtvPrompt(b,0),/把瓶子放在右侧。笑着点头/);
  assert.match(planHtml(b,[base],'task'),/&lt;右侧放笔筒&gt;/);
  a.delivery='voice';
  assert.equal(buildBoard(c,[base]).rows[0].direct,false);
});

test('local edits interrupt generation and only AI segments have rounding or trim',()=>{
  const c=idea('half');
  const s=c.plan.shots;
  s.hookA.duration=2.7;
  s.middle.sourceMode='still';
  s.demo.fact=true;
  s.close.duration=4.1;
  const b=buildBoard(c,[base]);
  assert.deepEqual(b.shoot.segments.map(g=>g.source),['ai','still','card','ai']);
  assert.deepEqual(b.shoot.groups.map(g=>[g.seconds,g.trim]),[[4,1.3],[5,0.9]]);
  assert.deepEqual(b.shoot.groups[0].portraits,['front','side']);
  assert.equal(b.shoot.billable,9);
  assert.match(b.shoot.groups[1].continuity,/切回/);
  assert.equal(everydayVariant(c),null);
  const local=buildBoard(idea('product'),[base]);
  assert.equal(local.shoot.billable,0);
  assert.match(libtvPrompt(local,0),/没有需生成/);
});

test('proof cannot be switched to AI, everyday rewrite is reversible and keeps timings',()=>{
  for(const label of ['手电筒','护手油']){
    const c=idea('hands');
    c.plan.productLabel=label;
    const a=c.plan.shots.demo;
    a.direction=label==='手电筒'?'同一曝光验证亮度':'演示油印';
    a.sourceMode='ai';
    const b=buildBoard(c,[base]);
    assert.equal(b.rows[2].source,'proof');
    assert.equal(b.shoot.billable,15);
    const next=buildBoard(everydayVariant(c),[base]);
    assert.equal(next.total,b.total);
    assert.ok(next.rows.every(r=>r.source!=='proof'));
    assert.match(a.direction,/曝光|油印/);
    a.pictureId='video';
    const clip=buildBoard(c,[base,{kind:'video',id:'video',rights:'owned',duration:3}]);
    assert.equal(clip.rows[2].source,'video');
    assert.match(clip.shoot.segments[1].problems.join(''),/时长不足/);
  }
});

test('different variants, promo posters and missing anchors are flagged or excluded',()=>{
  const c=idea();
  c.plan.shots.demo.pictureId='b';
  const b=buildBoard(c,[base,{...base,id:'b',profile:{...base.profile,color:'蓝'}}]);
  assert.ok(b.shoot.groups.every(g=>g.images.join()==='a'));
  assert.match(b.shoot.groups.flatMap(g=>g.problems).join(''),/款式不一致/);
  const blank=buildBoard(c,[{...base,category:'营销海报'}]);
  assert.equal(blank.shoot.groups[0].images.length,0);
  assert.match(blank.shoot.groups[0].problems.join(''),/缺同款/);
});

test('a long line crosses model segments only once, with a warning for direct speech',()=>{
  const c=idea();
  c.plan.shots.hookA.duration=19.8;
  c.plan.shots.hookA.narration='这句只录一遍';
  const b=buildBoard(c,[base]);
  const groups=b.shoot.groups;
  assert.ok(groups.every(g=>g.seconds<=15&&g.seconds>=4));
  assert.ok(groups.some(g=>g.problems.some(s=>s.includes('口播过长'))));
  assert.equal(groups.flatMap(g=>g.lines).filter(l=>l.text==='这句只录一遍').length,1);
  assert.equal(groups[1].lines[0].voice,'承接前句');
  assert.equal(groups.at(-1).end,b.total);
});

test('finger close-up is an action, with no post-production instructions in model cuts',()=>{
  const c=idea('hands');
  Object.assign(c.plan.shots.middle,{duration:8,direction:'焦点移到指缘',narration:'看看指缘。'});
  const b=buildBoard(c,[base]);
  assert.equal(b.rows[1].source,'ai');
  assert.ok(b.rows[1].cuts.length>1);
  const all=b.shoot.groups.map((g,i)=>libtvPrompt(b,i)).join(' ');
  assert.match(all,/指尖自然停住/);
  assert.doesNotMatch(all,/改用字幕/);
});

test('automatic presenter intro uses silent acting followed by a close-up, manual drafts keep direct speech',()=>{
  const c=idea();
  c.plan.casting.automatic=true;
  const b=buildBoard(c,[base]);
  assert.ok(b.rows.every(r=>!r.direct));
  assert.match(b.rows[0].action,/不开口/);
  assert.equal(b.rows[1].framing,'特写');
  assert.match(libtvPrompt(b,0),/人物不说话/);
  assert.doesNotMatch(boardText(b),/正面看镜头引出问题/);
  assert.ok(buildBoard(idea(),[base]).rows[0].direct);
});
