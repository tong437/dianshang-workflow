import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {homedir,tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {access,mkdtemp,readFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {ffmpegPath,inspectClip} from './video-render.js';
import {createReferenceMedia} from './video-reference-media.js';
import {DiscoveryError} from './request-error.js';

const home=join(homedir(),'.local/share/affiliate-workbench/analysis');
const python=join(home,'.venv/bin/python');
const script=fileURLToPath(new URL('./motion-guide.py',import.meta.url));
const run=promisify(execFile);
const fail=msg=>{throw new DiscoveryError(409,msg);};
const hash=data=>createHash('sha256').update(data).digest('hex');

export async function extractMotion(path,start,seconds){
  const {stdout}=await run(python,[script,'extract',await ffmpegPath(),path,String(start),String(seconds)],
    {timeout:120000,maxBuffer:2_000_000});
  return JSON.parse(stdout);
}

export async function renderMotionGuide(poses){
  const folder=await mkdtemp(join(tmpdir(),'studio-motion-'));
  try{
    const dest=join(folder,'motion.mp4');
    const job=run(python,[script,'render',await ffmpegPath(),dest],{timeout:45000});
    job.child.stdin.on('error',()=>{}); // A Python startup failure is reported by execFile.
    job.child.stdin.end(JSON.stringify(poses));
    await job;
    const {width,height}=await inspectClip(dest);
    if(!(width*height>=407696))fail('动作示范分辨率过低，请重新生成至少 407696 像素的视频。');
    return await readFile(dest);
  }finally{await rm(folder,{recursive:true,force:true});}
}

// A cropped arm may be reported at the other arm's position. Reject it
// before smoothing so one bad estimate cannot pull its neighbours across.
function usableJoint(pose,k){
  const p=pose[k];
  if(!p)return false;
  if(k===2||k===3){
    const shoulder=pose[k-2],opposite=pose[5-k];
    if(opposite&&Math.abs(p[0]-shoulder[0])>.48&&Math.hypot(p[0]-opposite[0],p[1]-opposite[1])<.16)return false;
  }
  return true;
}

function cameraHint(samples){
  const valid=samples.map(s=>s?.[1]).filter(Boolean);
  const uncertain='运镜不确定，按分镜控制机位。';
  if(valid.length<samples.length*.45)return uncertain;
  // Signed background translation is the inverse of an apparent pan.
  for(const axis of [0,1]){
    const direction=valid.reduce((sum,v)=>sum+Math.sign(v[axis]),0)/valid.length;
    if(Math.abs(direction)>.7){
      const toward=axis?(direction>0?'上':'下'):(direction>0?'左':'右');
      return '背景位移提示可能向'+toward+'摇摄，轻缓跟随，优先保持示范构图。';
    }
  }
  const fixed=valid.filter(d=>d.every(v=>Math.abs(v)<=1)).length;
  return fixed>=valid.length*.9?'背景基本稳定，机位保持稳定，保留人物在画面中的移动。':uncertain;
}

// Resample inside each shot, including shots split across two LibTV groups.
// Never bridge a long dropout or borrow gestures from an adjacent beat.
export function retimeMotion(frames,start,rows,group){
  const poses=[],samples=[];
  for(let i=0;i<group.seconds*16;i++){
    const time=Math.min(group.end-.001,group.from+(i+.5)/16);
    const row=rows.find(r=>r.start<=time&&time<r.end);
    const cue=row?.cue;
    if(!cue||!(cue.end>cue.start))fail('本段缺少按时间拆解的动作，请重新编排。');
    const from=Math.round((cue.start-start)*8),until=Math.round((cue.end-start)*8);
    const at=from+(time-row.start)/(row.end-row.start)*(until-from)-.5;
    const index=Math.round(at);
    const sample=frames[index];
    samples.push(sample);
    const near=[index,index-1,index+1,index-2,index+2].filter(j=>j>=from&&j<until&&frames[j]?.[0]?.length);
    if(!near.length)fail('本段人物持续遮挡或出画，无法可靠跟拍。请保留文字动作指令。');
    const pose=frames[near[0]][0];
    const points=pose.slice(0,9).map((p,k)=>{
      // No invented trajectory for an occluded wrist or elbow.
      if(!usableJoint(pose,k))return null;
      const q=near.filter(j=>Math.abs(j-at)<1.45&&usableJoint(frames[j][0],k)&&
        (frames[j][0][9]===2)===(pose[9]===2));
      const weights=q.map(j=>1.5-Math.abs(j-at));
      const sum=weights.reduce((a,b)=>a+b,0);
      return sum?p.map((_,axis)=>q.reduce((a,j,n)=>a+weights[n]*frames[j][0][k][axis],0)/sum):p;
    });
    poses.push([...points,pose[9]]);
  }
  const ratio=fn=>Math.round(100*samples.filter(fn).length/samples.length);
  const body=ratio(s=>s?.[0]?.length),wrists=ratio(s=>s?.[0]?.[4]&&s[0][5]);
  if(body<85||wrists<40)fail('本段肩部或双腕可见时间太短，请用分镜文字指导动作。');
  const camera=cameraHint(samples);
  return {poses,body,wrists,camera};
}

async function sourceFrames(ref,start,seconds){
  await Promise.all([access(python),access(join(home,'rtmpose-m.onnx'))])
    .catch(()=>fail('缺少本地姿态模型，请运行 sh server/setup-motion-model.sh。'));
  const read=createReferenceMedia({analyze:async path=>({frames:await extractMotion(path,start,seconds)})});
  const result=await read(ref);
  if(!result.frames)fail(result.message||'未读到原片，无法提取动作。');
  return result;
}

export function createMotionGuides({extract=sourceFrames,render=renderMotionGuide}={}){
  const sources=new Map(),clips=new Map();
  function keep(cache,key,value,max){
    cache.set(key,value);
    if(cache.size>max)cache.delete(cache.keys().next().value);
  }
  return async function get({taskId,input,board,draft,readFrames,preview=false}){
    const group=board.shoot.groups[input.group];
    const ref=draft.references?.[0];
    const {start,end,analysisCreated}=draft.structure;
    const source=board.item.followSource||board.item.guideSource;
    if(!group||!Number.isInteger(input.group)||!group.portraits.length||!source||
        !Number.isFinite(start)||start<0||!(end>start&&end<=180&&end-start<=42))
      fail('动作示范需要已拆解的主对标、跟拍时间段和本段人物图。');
    if(!ref?.id||source.id!==ref.id||!analysisCreated||analysisCreated!==source.created||!readFrames)
      fail('主对标已变化，请重新编排。');
    const media=await readFrames(ref);
    if(media?.created!==analysisCreated)fail('原片已重新拆解，请重新编排。');
    const key=JSON.stringify([taskId,ref.id,ref.url,analysisCreated,start,end]);
    const binding=hash(JSON.stringify([key,draft.previewToken,input.concept,input.variant,input.group,group,board.rows]));
    const cached=clips.get(binding);
    if(!preview&&(!cached||input.motionDigest!==cached.digest))
      fail('动作预览已失效，请重新提取并核对本段。');
    if(cached)return cached;
    if(!sources.has(key))keep(sources,key,extract(ref,start,end-start),3);
    let result;
    try{result=await sources.get(key);}catch(err){sources.delete(key);throw err;}
    if(media.itemId&&result.itemId!==media.itemId)fail('对标视频已变化，请重新拆解。');
    const {poses,...info}=retimeMotion(result.frames,start,board.rows,group);
    const bytes=await render(poses).catch(e=>{
      if(e instanceof DiscoveryError)throw e;
      fail('动作示范编码失败，请检查本机 FFmpeg 和分析环境。');
    });
    const value={bytes,info,digest:hash(Buffer.concat([Buffer.from(binding),bytes]))};
    keep(clips,binding,value,9);
    return value;
  };
}
