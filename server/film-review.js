import {storyText} from '../dist/story-cards.js';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,copyFile,readFile,writeFile,rename,rm,mkdtemp,stat} from 'node:fs/promises';
import {ffmpegPath,inspectClip} from './video-render.js';
import {videoTimeline} from '../dist/video-plan.js';
import {effects,joins,scores} from '../dist/creative-finish.js';
import {DiscoveryError} from './request-error.js';

const exec=promisify(execFile);
const invalid=()=>new DiscoveryError(409,'成片资料不完整或与当前版本不符，请重新合成后再验收。');
const round=n=>Math.round(n*100)/100;

// Build from the immutable render folder, not the latest mutable replica.
export async function archiveFilm(directory,taskId,version){
  directory=resolve(directory);
  const manifest=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8').catch(()=>{throw invalid();}));
  const {plan,parts,assets,finish,cues,shoot,voiceTrack}=manifest;
  if(manifest.id!==version.id||manifest.replicaToken!==version.replicaToken||!(plan?.replica?.post||plan?.finish)||!shoot?.length||!finish)throw invalid();
  const final=join(directory,'final.mp4'),info=await inspectClip(final);
  if(!info.video||Math.abs(info.duration-plan.total)>.1)throw invalid();
  const review=join(directory,'review');
  if((await stat(join(review,'review.json')).catch(()=>null))?.isFile()){
    const saved=JSON.parse(await readFile(join(review,'review.json'),'utf8'));
    if(saved.id===version.id&&saved.taskId===taskId)return;
    throw invalid();
  }
  const dir=await mkdtemp(join(directory,'review-'));
  const ff=await ffmpegPath();
  const run=(...args)=>exec(ff,['-nostdin','-v','error','-y',...args],{cwd:dir,timeout:30000});
  const frame=(src,t,out)=>run('-ss',String(t),'-i',src,'-frames:v','1','-vf','scale=432:-2','-q:v','2',out);
  try{
    const seven=!!plan.creative;
    const {post,scene,replay,split,archive}=plan.replica||{post:plan.finish,scene:plan.continuity||'保持原有机位与光向',
      replay:0,split:0,archive:{title:plan.creative.name}};
    const shots=[],clips=[];
    for(const [i,g] of shoot.entries()){
      const p=parts.find(p=>p.from===g.from),a=assets[p?.id];
      if(!a||!/^[-a-zA-Z0-9_]+$/.test(a.id)||!/^\.(mp4|mov|webm|png|jpg|jpeg|webp)$/.test(a.ext))throw invalid();
      const source=join(directory,a.id+a.ext);
      if(g.local){
        await run('-ss',String(p.from),'-i',final,'-t',String(p.duration),'-an','-c:v','libx264','clip'+i+'.mp4');
      }else if(a.ext==='.mp4')await copyFile(source,join(dir,'clip'+i+'.mp4'));
      else await run('-i',source,'-c:v','libx264','-c:a','aac','clip'+i+'.mp4');
      await frame(g.local?join(dir,'clip'+i+'.mp4'):source,p.offset||0,'clip'+i+'.jpg');
      clips.push({...g,source:a.id,resolution:a.width+' × '+a.height,
        edit:'从 '+p.offset+' 秒开始 · '+p.speed+' 倍速 · '+joins[p.join]});
    }
    const rows=videoTimeline(manifest.variant||'A',plan);
    for(const [i,row] of rows.entries()){
      const s=plan.shots[row.key],from=row.start,end=round(from+row.duration),sample=round(from+row.duration*.5);
      const p=parts.find(p=>p.from<=from&&p.from+p.duration>from+.001);
      const k=clips.findIndex(c=>c.from===p.from||p.source==='replay'&&c.source===p.id);
      const dialogue=post.mode==='voice'&&voiceTrack?cues.filter(c=>c.from>=from&&c.from<end).map(c=>c.text).join(''):s.narration;
      const adapt=(s.direction||s.label).split(plan.productLabel).join('当前商品');
      await frame(final,sample,'cut'+i+'.jpg');
      await frame(join(dir,'clip'+k+'.mp4'),p.offset+(from-p.from)*p.speed,'ref'+i+'.jpg');
      shots.push({from,end,sample,time:from,range:'原段 '+(k+1)+' · '+from+' 秒入镜',method:s.label,
        action:s.direction,adapt,reset:!!s.reset,generate:Math.max(4,Math.min(15,Math.ceil(clips[k].seconds))),
        camera:s.reset?'切换新场景':scene,dialogue,delivery:dialogue?(post.mode==='sync'?'对镜':'旁白'):'',
        line:dialogue||s.label,source:clips[k].edit+' · '+effects[post.shots[i].effect]});
    }
    await run('-i',join(directory,'product.jpg'),'-frames:v','1','product.jpg');
    if(info.audio)await run('-i',final,'-vn','-c:a','copy','voice.m4a');
    const mix=[...cues.map(c=>({from:c.from,text:c.text})),...finish.events.map(e=>({from:e.time,text:effects[e.name]}))];
    if(finish.music!=='none')mix.push({from:0,text:'配乐 · '+scores[finish.music]});
    mix.sort((a,b)=>a.from-b.from);
    const card=plan.storyCard;
    const reusable=plan.storyPattern||card;
    // Archive the actual edited shots separately from the reusable story.
    const turn=rows.findIndex(row=>row.key===plan.storyTurnKey);
    const moment=shots[turn>=0?turn:(plan.storyTurn||5)-1];
    const story=card?[storyText(card),seven&&moment?'本片转折 · '+moment.action:'','收尾 · '+shots.at(-1).action].filter(Boolean).join('\n'):
      shots.map(s=>s.method).join(' → ');
    const data={id:version.id,taskId,kind:'creative',name:'已验收成片',product:plan.productLabel,seconds:plan.total,planned:plan.total,
      reference:{title:archive.title,sources:[]},span:shots.length+' 镜',director:'使用定稿镜头和实际合成参数。参考缩略图取自本次生成原段。',
      story,...(card?{storyCard:card}:{}),visual:plan.casting.person?'本款单品图与出镜人物':'本款单品图',mode:plan.casting.person?.name||'商品展示',speaker:manifest.audioSource,
      notes:'模板复用动作、节奏和声音设计。新商品需重新匹配单品图、人物和口播。',hasAudio:info.audio,
      recipe:{seven,...(card?{storyCard:reusable}:{storyMode:'visual'}),
        ...(plan.casting.mode==='product'?{productOnly:true}:{}),
        ...(seven&&(plan.item?.sides||Object.values(plan.shots).some(s=>s.needsFootage))?{archiveOnly:true}:{}),
        title:archive.title.replace(/ · [0-9.]+ 秒.*$/,'').slice(0,44)+' · '+plan.total+' 秒',scene,post:{...post,shots:post.shots.map((s,i)=>({...s,line:shots[i].dialogue}))},
        grouped:archive.caseId!=='film'||!!plan.replica?.grouped,replay,split},
      shots,clips,parts:shots.map(s=>({from:s.from,duration:round(s.end-s.from),source:s.method})),
      cues:mix.map((c,i)=>({...c,end:mix[i+1]?.from??plan.total}))};
    await writeFile(join(dir,'review.json'),JSON.stringify(data),{mode:0o600});
    await rename(dir,review);
  }finally{await rm(dir,{force:true,recursive:true});}
}
