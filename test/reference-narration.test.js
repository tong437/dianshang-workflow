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

test('strict mode for a different product: unsafe clauses, unverifiable claims and a missing reverse view stay out of the script and model brief',async()=>{
  const lines=[...quotes];
  lines[0]='这个是正面，点链接领券只要99元。';
  lines[1]='手套防滑还可以触屏。';
  lines[2]='我戴着完全不勒，保暖透气。';
  lines[3]='它后面这个地方有余量。';
  lines[4]='再来看另一面。';
  lines[5]='红色帽子特别适合我。';
  lines[7]='户外拍个照，太有氛围感了。这个帽子是特殊的混纺纱线。';
  let sent;
  const d=await run(reference(lines),{useDeepSeek:true,sameProduct:false},async brief=>{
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

const whole={useDeepSeek:true,useNarration:true,narrationReferenceId:'r'};

test('同款默认保留原片材质和试戴感受，配色变化只去掉颜色，整条编排也能沿用',async()=>{
  const lines=[...quotes];
  lines[0]='这顶红色的帽子不勒。';
  lines[1]='蓝色的帽子很透气。';
  lines[2]='我戴着完全不紧，点链接领券只要99元。';
  lines[3]='这种混纺纱线有弹力。';
  const ref=reference(lines);
  const local=ordered(await run(ref));
  assert.deepEqual(local.slice(0,4).map(s=>s.narration),['这顶帽子不勒。',lines[1],'戴着完全不紧。',lines[3]]);
  let request;
  const d=await run(ref,whole,async b=>{
    request=b;
    return [{lines:b.shots.map(({beat,preferred})=>({beat,line:beat===0?'这顶红色的帽子戴着不勒。':preferred}))}];
  });
  assert.equal(request.sameProduct,true);
  assert.deepEqual(request.shots.map(s=>s.preferred),local.map(s=>s.narration));
  assert.equal(ordered(d)[0].narration,'这顶帽子戴着不勒。');
  assert.deepEqual(ordered(d)[2].voiceSource,local[2].voiceSource);
  assert.deepEqual(d.director.narration.fallback,[]);
});

test('同款排除明确冲突，不从否定句或 OCR 推断材质',async()=>{
  const lines=[...quotes];
  lines[1]='这顶帽子有羊毛。';
  lines[2]='它不是纯棉的。';
  const r=reference(lines);
  r.mediaAnalysis.windows[3].lines=['羊绒'];
  const d=await run(r,{...whole,narrationDifferences:'新款不含羊毛'},async b=>[{
    lines:b.requested.map(beat=>({beat,line:({1:lines[1],2:'帽子是纯棉的。',3:'帽子是羊绒的。'})[beat]||quotes[beat]}))
  }]);
  assert.equal(d.director.narration.fallback.length,3);
  assert.doesNotMatch(ordered(d).map(s=>s.narration).join(''),/羊毛|纯棉|羊绒/);
});

test('整条编排读到上下文，允许沿用长原话并修正已有句子，保留顺序和动作',async()=>{
  const r=reference();
  r.url='https://example.org/private';
  r.mediaAnalysis.windows[1].lines=['无关海报'];
  let calls=0;
  const base=await run(r);
  const d=await run(r,{...whole,narrationDifferences:'不带手套'},async b=>{
    calls++;
    assert.equal(b.narration,true);
    assert.equal(b.transcript[4].voice,quotes[4]);
    assert.equal(b.differences,'不带手套');
    assert.equal(b.shots.length,8);
    assert.ok(b.shots.every(s=>s.action&&s.source&&!s.locked));
    assert.doesNotMatch(JSON.stringify(b),/无关海报|example.org|private|ours/);
    return [{lines:b.requested.map(beat=>({beat,line:beat===0?'帽沿拉开一点，后面会怎样？':quotes[beat],direction:'丢掉镜头'})).reverse()}];
  });
  assert.equal(calls,1);
  assert.equal(d.director.narration.accepted,8);
  assert.equal(d.director.narration.retained,7);
  assert.equal(ordered(d)[0].voiceSource.kind,'DeepSeek 编排');
  assert.equal(ordered(d)[4].narration,quotes[4]);
  assert.equal(ordered(d)[4].voiceSource.kind,'原声转写');
  assert.deepEqual(ordered(d).map(s=>s.direction),ordered(base).map(s=>s.direction));
  assert.equal(d.concepts[0].plan.total,35);
  assert.match(handoffText(buildBoard(d.concepts[0],[picture],d.structure),d.concepts[0]),/DeepSeek 编排/);
});

test('逐句修正一次，重复镜号和遗漏均拒收，其他句不可被二次请求覆盖',async()=>{
  const calls=[];
  const d=await run(reference(),whole,async b=>{
    calls.push(b);
    if(calls.length===1)return [{lines:[...b.requested.filter(x=>x!==3).map(beat=>({beat,line:beat===1?'保暖防风绝对不勒。':quotes[beat]})),{beat:2,line:'重复镜号。'}]}];
    return [{lines:[{beat:0,line:'覆盖已通过的开头。'},{beat:1,line:'把帽沿往旁边拉一拉。'},{beat:2,line:'点链接领券。'},{beat:3,line:quotes[3]}]}];
  });
  assert.deepEqual(calls[1].requested,[1,2,3]);
  assert.equal(calls[1].shots[0].current,quotes[0]);
  assert.equal(calls[1].shots[0].locked,true);
  assert.equal(calls.length,2);
  assert.deepEqual(ordered(d).slice(0,4).map(s=>s.narration),[quotes[0],'把帽沿往旁边拉一拉。',quotes[2],quotes[3]]);
  assert.deepEqual(d.director.narration.fallback.map(f=>f.beat),[2]);
});

test('整条编排绑定本次主对标，通信失败保留本地稿，不重发',async()=>{
  let calls=0;
  const fail=async()=>{calls++;throw Error('timeout');};
  for(const input of [{route:'quick'},{useDeepSeek:false},{narrationReferenceId:'other'},{videoStyle:'A'}])
    await assert.rejects(run(reference(),{...whole,...input},fail),/整条口播/);
  assert.equal(calls,0);
  const draft=await run(reference(),whole,fail);
  assert.equal(calls,1);
  assert.equal(draft.director.provider,'local');
  assert.deepEqual(ordered(draft).map(s=>s.narration),quotes);
  assert.match(draft.director.message,/未再次提交/);
});
