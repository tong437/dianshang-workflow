import {finishCuts,editSettings,mixFinish} from './creative-edit.js';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {writeFile,mkdir,copyFile} from 'node:fs/promises';
import {renderVertical,captionCues,subtitleFile} from './vertical-video.js';
import {canReference,compatible,planningAssets,checkMaterials} from '../dist/material-choice.js';
import {videoTimeline} from '../dist/video-plan.js';
import {takeIssue} from '../dist/production-cut.js';
import {prepareDraftMedia} from './video-quick-draft.js';
import {ffmpegPath,inspectClip} from './video-render.js';
import {replicaBoard} from '../dist/replica-plan.js';
import {buildBoard} from '../dist/ai-board.js';
import {autoFinish} from '../dist/creative-finish.js';
import {productionPlan,libtvPrompt} from '../dist/libtv.js';
import {DiscoveryError} from './request-error.js';

const exec=promisify(execFile);
const invalid=message=>new DiscoveryError(400,message);
export function assembleHybrid(state,input){
  const draft=state.storyboard;
  if(!draft?.previewToken||input.previewToken!==draft.previewToken||!Number.isInteger(input.concept)||!draft.concepts[input.concept])
    throw invalid('请刷新并选择当前方案。');
  const board=buildBoard(draft.concepts[input.concept],state.assets,draft.structure);
  const parts=productionPlan(board);
  if(!parts[0]?.parts||parts.length!==6)throw invalid('当前方案没有 30 秒挂抽混剪。');
  const find=(id,kind)=>[...(state.libtvMedia||[]),...state.assets].find(a=>a.id===id&&a.kind===kind&&!a.conflict);
  const pack=find(input.pack,'image'),hero=find(input.hero,'image');
  if(pack?.category!=='单包正面'||!hero||hero.category==='营销海报'||hero.category==='场景末帧')throw invalid('请先裁出单包并选择同款商品图。');
  if(!Array.isArray(input.clips)||input.clips.length!==3||!input.clips[0]||!input.clips[1])throw invalid('请选择开场和抽纸视频。');
  const clips=input.clips.map(id=>{
    if(!id)return null;
    const a=find(id,'video');
    if(!a?.project||a.duration<4.9||a.duration>5.3||!(a.height>a.width))throw invalid('请使用本任务已回收的 5 秒竖屏视频。');
    return a;
  });
  if(new Set(clips.filter(Boolean)).size!==clips.filter(Boolean).length)throw invalid('不同镜头请使用不同片段。');
  const still=state.libtvMedia.find(a=>a.parent===clips[1].id&&a.category==='场景末帧'&&!a.conflict);
  if(!clips[2]&&!still)throw invalid('缺少抽纸片段末帧，请重新回收。');
  const media=[clips[0],clips[1],clips[2]||still,pack,pack,hero];
  if(input.lines!==undefined&&(!Array.isArray(input.lines)||input.lines.length!==6))throw invalid('需要六段口播。');
  const shots={},order=[];
  parts.forEach((part,i)=>{
    const key=i?'part'+i:'hookA';
    if(i)order.push(key);
    const line=input.lines?.[i]??part.voice;
    if(typeof line!=='string'||!line.trim()||line.length>30||/[\r\n]/.test(line))throw invalid('每段口播请填写 1–30 字。');
    shots[key]={pictureId:media[i].id,duration:5,narration:line.trim(),caption:line.trim(),
      label:i===2&&!clips[2]?'抽纸末帧 · 本地挂位示意':part.label};
  });
  return {plan:{title:board.product+' · 台面留白',productLabel:board.product,previewOnly:true,order,shots},
    pictures:Object.fromEntries(media.map(a=>[a.id,a]))};
}

// Rebuild the timeline from the saved product, reference, cast and allowed
// editor fields. Never use a client path, client-supplied asset or shot kind.
export function editedBoard(state,input){
  const draft=state.storyboard;
  const {concept,previewToken,edit,variant}=input;
  if(!previewToken||draft?.previewToken!==previewToken||!Number.isInteger(concept)||!draft.concepts[concept])
    throw invalid('脚本已更换，请刷新后重试。');
  const idea=structuredClone(draft.concepts[concept]),plan=idea.plan;
  if(!plan.item||!plan.casting||!['A','B'].includes(variant)||!edit||!Array.isArray(edit.order)||
    edit.order.length!==plan.order.length||new Set(edit.order).size!==plan.order.length||edit.order.some(k=>!plan.order.includes(k)))
    throw invalid('请用当前商品和人物重新编排完整分镜。');
  if(plan.replica){
    if(variant!=='A'||edit.order.some((k,i)=>k!==plan.order[i]))throw invalid('请按已保存的复刻稿制作。');
    const assets=planningAssets(state.assets,state.libtvMedia);
    try{return {board:replicaBoard(plan,assets),plan,assets};}catch(e){throw invalid(e.message);}
  }
  plan.order=edit.order;
  if(typeof edit.continuity==='string')plan.continuity=edit.continuity.trim().slice(0,120);
  for(const [key,shot] of Object.entries(plan.shots)){
    const change=edit.shots?.[key];
    if(!change||!Number.isFinite(change.duration)||change.duration<1.5||change.duration>20||
        Math.abs(change.duration-Math.round(change.duration*10)/10)>.0001||
        typeof change.narration!=='string'||!change.narration.trim()||change.narration.length>(key.startsWith('hook')?18:36))
      throw invalid('镜头时长或台词有误，请检查分镜。');
    if(shot.fact&&shot.narration!==change.narration&&(!change.evidence?.trim()||shot.evidence===change.evidence))
      throw invalid('修改了商品资料，请核对依据。');
    if(change.manualDirection||change.direction!==shot.direction){
      shot.manualDirection=true;shot.camera='';shot.framing='';
    }
    for(const [field,limit] of Object.entries({direction:100,acting:100,pictureId:80,narration:36,evidence:280})){
      if(change[field]==null)continue;
      if(typeof change[field]!=='string'||change[field].length>limit||/[\u0000-\u0008]/.test(change[field]))
        throw invalid('请检查镜头内容。');
      shot[field]=change[field];
    }
    if(['direct','voice',''].includes(change.delivery))shot.delivery=change.delivery;
    if(['ai','still',''].includes(change.sourceMode))shot.sourceMode=change.sourceMode;
    shot.manualPicture=!!change.manualPicture;
    shot.duration=change.duration;
    shot.caption=shot.narration;
  }
  if(plan.shots.hookA.duration!==plan.shots.hookB.duration)throw invalid('两个开头应等长。');
  const all=planningAssets(state.assets,state.libtvMedia);
  try{checkMaterials(plan,all);}catch(e){throw invalid(e.message);}
  const assets=all.filter(a=>!a.alternate&&!a.conflict&&(!a.profile||a.profile.usable));
  const board=buildBoard(idea,assets,draft.structure,variant);
  if(board.total>90||!board.shoot)throw invalid('当前时间轴无效或超过 90 秒。');
  if(board.issues.length)throw invalid(board.issues[0]);
  return {board,plan,assets};
}

export function assembleTimeline(state,input){
  const {board,plan,assets}=editedBoard(state,input);
  if(!Array.isArray(input.clips)||input.clips.length!==board.shoot.groups.length)
    throw invalid('请为每个生成段匹配已回收视频。');
  const base=assets.find(a=>a.id===board.item.anchor);
  if(plan.creative){
    const shots=board.rows.map(r=>({dialogue:r.line,delivery:r.direct?'对镜':'旁白',action:r.action}));
    plan.finish=autoFinish({shots},board.rows.map((r,index)=>({...r,index})),board.product);
    plan.finish.shots.forEach((s,i)=>{if(board.rows[i].source==='proof'){s.effect='none';s.join='cut';}});
  }
  const pictures={},parts=[],used=new Set(),native=new Map();
  let next=0;
  for(const segment of board.shoot.segments){
    let asset;
    if(segment.ai){
      const id=input.clips[next++];
      asset=(state.libtvMedia||[]).find(a=>a.id===id&&a.kind==='video'&&!a.conflict&&a.project);
      const mismatch=takeIssue(board,segment,asset);
      if(mismatch)throw invalid(mismatch);
      if(asset.frameFrom&&asset.frameFrom!==parts.at(-1)?.id)throw invalid('前一段与衔接末帧不匹配。');
      if(segment.direct&&input.lipReviewed!==true)throw invalid('请先回看并核对对镜原声、台词与口型。');
      if(!asset.take&&input.reviewed!==true)throw invalid('旧试片需手动确认商品、人物和动作。');
      if(used.has(id))throw invalid('不能重复使用同一个生成片段。');
      used.add(id);
      for(const l of segment.lines.filter(l=>l.direct)){
        if(l.end>segment.end)throw invalid('对镜台词不能跨段，请缩短台词。');
        native.set(l.key,{id,offset:Math.round((l.at-segment.from)*10)/10});
      }
    }else{
      if(segment.source==='proof')throw invalid('效果镜头必须使用同款实拍。');
      const row=board.rows.find(r=>r.start===segment.from);
      asset=row?.asset;
      if(!asset||!compatible(base,asset)||asset.kind==='image'&&(!canReference(asset)||asset.profile?.flags?.length)||
        asset.kind==='video'&&(!['owned','licensed'].includes(asset.rights)||asset.duration<segment.length))
        throw invalid('有镜头缺少足够时长的实拍或同款干净原图。');
    }
    pictures[asset.id]=asset;
    const edit=plan.replica?.post||plan.finish?(!segment.ai?{locked:true}:
      editSettings(segment,asset,input.cuts?.[next-1],plan.replica?.replay&&segment.from===plan.replica.split)):null;
    parts.push({...(edit?{edit}:{}),id:asset.id,from:segment.from,duration:segment.length,source:segment.source,layout:plan.shots[segment.lines[0]?.key]?.layout});
  }
  if(plan.replica){
    const voice=plan.replica.post?.mode==='voice';
    if(voice?input.narrator!=='track':input.narrator!=='captions')throw invalid(voice?'请先生成并确认连续配音。':'无声画面或对镜原声不能覆盖旁白。');
    const {replay,split}=plan.replica;
    if(replay){
      const take=parts.find(p=>p.from===split);
      if(!take||take.duration<replay)throw invalid('缺少可回放的完整动作。');
      parts.unshift({...take,from:0,duration:replay,source:'replay'});
    }
  }
  for(const row of board.rows){
    const shot=plan.shots[row.key];
    shot.native=native.get(row.key);
    shot.pictureId=parts.find(p=>p.from<=row.start&&p.from+p.duration>row.start+.0001).id;
    shot.pictureName=pictures[shot.pictureId].name;
  }
  plan.previewOnly=true;
  plan.total=board.total;
  plan.title=plan.replica?board.title:board.title+' · 开头 '+board.variant;
  return {plan,pictures,parts,variant:board.variant,...(plan.replica?.post||plan.finish?{productAsset:base,
    shoot:board.shoot.segments.map(g=>({from:g.from,end:g.end,seconds:g.seconds||g.length,local:!g.ai,
      prompt:g.ai?(g.prompt||libtvPrompt(board,board.shoot.groups.indexOf(g))):'本地商品素材',label:g.label}))}:{}),captionsOnly:input.narrator==='captions'};
}

// A comma between adjacent excerpts is a single utterance. Keep the
// continuation close to the cut without moving native audio or the picture.
export function narrationTimeline(rows){
  return rows.map((r,i)=>{
    const next=rows[i+1];
    if(!r.voiceId||!next?.voiceId||r.native||next.native||!r.voiceSource||!next.voiceSource||
        r.narration!==r.voiceSource.line||next.narration!==next.voiceSource.line||
        r.voiceSource.beat+1!==next.voiceSource.beat||!/[，,]$/.test(r.narration)||!(r.spokenDuration>0))return r;
    const delay=Math.max(0,r.duration-r.spokenDuration-.12);
    return {...r,start:r.start+delay,duration:r.duration-delay};
  });
}

export async function renderHybrid({version,selection,directory,path,speech}){
  await mkdir(directory,{recursive:true,mode:0o700});
  const {variant='A',captionsOnly=false,track}=selection;
  const {plan,assets}=await prepareDraftMedia({...selection,original:path,variants:[variant],directory,speech,
    skipVoice:shot=>!!track||captionsOnly||!!shot.native});
  const ffmpeg=await ffmpegPath();
  const run=(...args)=>exec(ffmpeg,['-nostdin','-y','-v','error',...args],{cwd:directory,timeout:180000});
  if(selection.productAsset)await run('-i',path(selection.productAsset),'-frames:v','1','product.jpg');
  const rows=videoTimeline(variant,plan).map(s=>({...plan.shots[s.key],...s}));
  const spoken=narrationTimeline(rows);
  const cues=plan.replica&&!plan.replica.post?[]:track?.meta.cues||captionCues(spoken);
  const parts=selection.parts||rows.map(r=>({id:r.pictureId,from:r.start,duration:r.duration,layout:r.layout}));
  const filename=id=>assets[id].id+assets[id].ext;
  const finish=plan.replica?.post||plan.finish?await finishCuts(parts,assets,rows,plan,directory,ffmpeg):null;
  const scenes=parts.map(p=>({start:p.from,
    glass:finish?.events.filter(e=>e.name==='glass'&&e.time>=p.from&&e.time<Math.round((p.from+p.duration)*100)/100).map(e=>e.time-p.from),offset:p.offset,speed:p.speed,join:p.join,duration:p.duration,layout:p.layout,picture:filename(p.id),kind:assets[p.id].kind,crop:assets[p.id].crop}));
  await renderVertical(directory,'picture.mp4',scenes,ffmpeg,cues);
  const total=Math.round(rows.reduce((n,r)=>n+r.duration,0)*10)/10;
  const audio=spoken.filter(r=>r.native||r.voiceId);
  const args=['-i','picture.mp4'];
  const filters=[];
  for(const [i,row] of audio.entries()){
    const id=row.native?.id||row.voiceId;
    args.push('-i',filename(id));
    // Keep the original samples of each direct line. No time stretching,
    // dubbing over a speaking mouth or carrying sound from adjacent shots.
    filters.push('['+(i+1)+':a]atrim=start='+(row.native?.offset||0)+':duration='+row.duration+
      ',asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,adelay='+Math.round(row.start*1000)+':all=1[a'+i+']');
  }
  if(track){
    await copyFile(track.path,join(directory,'voice.wav'));
    args.push('-i','voice.wav','-map','0:v','-map','1:a','-af','apad','-c:a','aac','-b:a','160k');
  }else if(audio.length){
    filters.push(audio.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+audio.length+':normalize=0,apad,atrim=duration='+total+'[voice]');
    args.push('-filter_complex',filters.join(';'),'-map','0:v','-map','[voice]','-c:a','aac','-b:a','160k');
  }else args.push('-map','0:v','-an');
  const mixed=finish&&await mixFinish({run,directory,finish,total,audio,track,filename});
  if(!mixed)await run(...args,'-c:v','copy','-t',String(total),'-movflags','+faststart','final.mp4');
  const info=await inspectClip(join(directory,'final.mp4'));
  if(info.audio!==!!(mixed||track||audio.length)||info.width!==1080||info.height!==1920||Math.abs(info.duration-total)>.1)
    throw new Error('成片未通过时长、音轨或尺寸检查。');
  await writeFile(join(directory,'captions.srt'),subtitleFile(cues));
  const audioSource=finish?[track?.meta.model,audio.some(r=>r.native)&&'LibTV 对镜原声',audio.some(r=>r.voiceId)&&'本地旁白',finish.events.length&&'动作音效',finish.music!=='none'&&'原创配乐'].filter(Boolean).join(' + ')||'无声':plan.replica?'无声复刻':track?track.meta.model+' 连续配音':[rows.some(r=>r.native)&&'LibTV 对镜原声',rows.some(r=>r.voiceId)&&'本地旁白'].filter(Boolean).join(' + ')||'仅字幕';
  await writeFile(join(directory,'manifest.json'),JSON.stringify({...version,status:'ready',variant,plan,parts,cues,finish,shoot:selection.shoot,voiceTrack:track?.meta,assets,audioSource,info},null,2));
}
