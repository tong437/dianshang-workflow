import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScripts} from '../server/video-director.js';
import {buildBoard} from '../dist/ai-board.js';
import {libtvPrompt} from '../dist/libtv.js';
import {handoffText} from '../dist/script-editor.js';
import {narrationTimeline} from '../server/libtv-mix.js';
import {captionCues} from '../server/vertical-video.js';

const item={name:'针织帽'};
const picture={id:'hat',kind:'image',category:'白底图',rights:'owned',profile:{color:'蓝',usable:true,model:true,flags:[],words:[]}};
const casting={mode:'half',automatic:true,person:{id:'ours',photos:['face','side'],tone:'friendly'}};
const topics=['正面试戴','侧拉帽沿','耳侧指示','背面展示','整理帽顶','展示配色','上身展示','拍照看效果'];
const quotes=['这个是正面。','先把帽沿轻轻拉开一点点。','你看耳朵就在这里。','后面这个地方有余量。','把它稍微拢一下，慵懒感就出来了。','这两个色调搭在一起多有意思。','冬天下雪的时候，','户外拍个照，太有氛围感了。'];
const setup={casting,videoStyle:'C',route:'smart',seconds:35};
function reference(lines=quotes){
  return {id:'r',mediaAnalysis:{created:'v',scenes:[],duration:32,fullDuration:32,
    windows:topics.map((reviewed,i)=>({start:4*i,end:4*i+4,visual:'穿搭展示',reviewed,lines:[]})),
    speech:lines.map((text,i)=>({start:4*i+.1,end:4*i+3.9,text}))}};
}
const run=(ref,extra,generate)=>createScripts(item,[picture],{...setup,...extra},[ref],{},generate);
const ordered=d=>{
  const p=d.concepts[0].plan;
  return ['hookA',...p.order].map(k=>p.shots[k]);
};

test('preserves the original delivery including opener, connectors and closing in both script and handoff',async()=>{
  let called=false;
  const d=await run(reference(),{useDeepSeek:true},async()=>{called=true;return [];});
  assert.equal(called,false);
  assert.equal(d.director.narration.retained,8);
  assert.deepEqual(ordered(d).map(s=>s.narration),quotes);
  assert.ok(ordered(d).every(s=>s.caption===s.narration&&s.voiceSource.kind==='原声转写'));
  const concept=d.concepts[0],board=buildBoard(concept,[picture],d.structure);
  assert.equal(board.total,35);
  assert.match(handoffText(board,concept),/主对标口播 · 原句/);
  assert.match(libtvPrompt(board,0),/先把帽沿轻轻拉开一点点/);
  assert.equal(concept.plan.shots.hookB.voiceSource,undefined);
});

test('unsafe clauses, unverifiable claims and a missing reverse view stay out of the script and model brief',async()=>{
  const lines=[...quotes];
  lines[0]='这个是正面，点链接领券只要99元。';
  lines[1]='手套防滑还可以触屏。';
  lines[2]='我戴着完全不勒，保暖透气。';
  lines[3]='它后面这个地方有余量。';
  lines[4]='再来看另一面。';
  lines[5]='红色帽子特别适合我。';
  lines[7]='户外拍个照，太有氛围感了。这个帽子是特殊的混纺纱线。';
  let sent;
  const d=await run(reference(lines),{useDeepSeek:true},async brief=>{
    sent=brief;
    return [{lines:[{beat:0,line:'偷偷换掉正面的原句。'},{beat:1,line:'手套防滑。'}]}];
  });
  assert.equal(sent.sequence[0].locked,true);
  assert.doesNotMatch(JSON.stringify(sent),/点链接|99元|它后面这个地方有余量|特殊的混纺/);
  const all=ordered(d);
  assert.equal(all[0].narration,'这个是正面。');
  assert.equal(all.at(-1).narration,quotes.at(-1));
  assert.doesNotMatch(all.map(r=>r.narration).join(''),/手套|99元|换掉|保暖|不勒|透气|反面|另一面|红色|混纺/);
});

test('uses timed subtitles when speech is missing, never OCR, and shortens by complete clauses',async()=>{
  const ref=reference([]);
  ref.mediaAnalysis.transcript='1\n00:00:00,100 --> 00:00:03,850\n正面看就是这个样子。\n\n2\n00:00:04,200 --> 00:00:07,500\n帽沿这样轻轻一拉，'+('很长的描述'.repeat(10))+'。';
  ref.mediaAnalysis.windows[2].lines=['屏幕里单独出现的广告文字'];
  const d=await run(ref);
  const all=ordered(d);
  assert.equal(all[0].voiceSource.kind,'字幕');
  assert.equal(all[1].narration,'帽沿这样轻轻一拉。');
  assert.equal(all[2].voiceSource,undefined);
  assert.ok(!all[2].narration.includes('广告文字'));
  const manual=await run({transcript:topics.map((t,i)=>t+'，'+quotes[i]).join('\n')});
  assert.ok(ordered(manual).some(s=>s.voiceSource?.kind==='逐字稿'));
});

test('joins adjacent clauses in local narration and captions without moving native dialogue or edited lines',()=>{
  const rows=quotes.slice(-2).map((line,i)=>({start:i*5,duration:5,voiceId:'v'+i,narration:line,caption:line,
    spokenDuration:2,voiceSource:{line,beat:i}}));
  const result=narrationTimeline(rows);
  const cues=captionCues(result);
  assert.equal(rows[0].start,0);
  assert.equal(cues[0].end,4.88);
  assert.equal(cues[1].from,5);
  assert.equal(narrationTimeline([{...rows[0],native:{}},rows[1]])[0].start,0);
  assert.equal(narrationTimeline([rows[0],{...rows[1],narration:'用户手写'}])[0].start,0);
});
