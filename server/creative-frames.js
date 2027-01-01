import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {readdir,readFile,rm,mkdtemp,stat} from 'node:fs/promises';
import {channelsLibrary,channelsWork} from './creative-channels.js';
import {join} from 'node:path';
import {homedir,tmpdir} from 'node:os';
import {infer} from './reference-inference.js';
import {inspectClip,ffmpegPath} from './video-render.js';
import {createReferenceMedia,normalizeDouyinWork,resolveDouyinWork} from './video-reference-media.js';
import {DiscoveryError} from './request-error.js';

const exec=promisify(execFile);
export const fail=(msg,status=400)=>{throw new DiscoveryError(status,msg)};
export const hash=data=>createHash('sha256').update(data).digest('hex');
function tiktokWork(value){
  let u;
  try{u=new URL(value);}catch{return null;}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.tiktok.com','tiktok.com'].includes(u.hostname))return null;
  const match=u.pathname.match(/^\/@([\w.]{1,64})\/video\/(\d{10,25})\/?$/);
  if(!match||/^\.+$/.test(match[1]))return null;
  const [,author,id]=match;
  return {id,author,url:'https://www.tiktok.com/@'+author+'/video/'+id};
}
export async function resolveSource(value,channelRoot){
  const text=String(value||'').replaceAll('\\','');
  const link=text.match(/https?:\/\/[^\s，。；！？【】<>“”]+/)?.[0];
  const channel=channelsWork(link);
  if(channel){
    const [match]=await channelsLibrary(channelRoot,channel);
    return match?.work||channel;
  }
  const local=tiktokWork(link);
  if(local)return local;
  const work=normalizeDouyinWork(link);
  if(!work)fail('请粘贴抖音分享文案、视频号作品链接或已采集的 TikTok 完整作品链接。');
  return resolveDouyinWork(work).catch(()=>fail('短链解析失败，请粘贴作品完整链接。'));
}

// Only consider the local CreatorHub share library. The caller supplies a work ID, never a path.
async function sharedFile(id){
  const root=join(homedir(),'.local/share/affiliate-workbench/creatorhub/data/media/share');
  const list=dir=>readdir(dir,{withFileTypes:true}).catch(()=>[]);
  for(const author of await list(root)){
    if(!author.isDirectory())continue;
    const dir=join(root,author.name);
    const entry=(await list(dir)).find(d=>d.isFile()&&d.name.startsWith(id+'_')&&/\.mp4$/i.test(d.name));
    if(entry)return join(dir,entry.name);
  }
}

// TikTok imports only reuse local CreatorHub files. Never follow a shared URL
// or fall back to the Douyin downloader when the collection is absent.
async function collectedVideo({author,id},root){
  const list=dir=>readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
  for(const job of await list(root)){
    if(!job.isDirectory()||!/^job_\d+$/.test(job.name))continue;
    const dir=join(root,job.name);
    for(const keyword of await list(dir)){
      if(!keyword.isDirectory())continue;
      const folder=join(dir,keyword.name);
      const user=(await list(folder)).find(d=>d.isDirectory()&&d.name.toLowerCase()===author.toLowerCase());
      if(!user)continue;
      const files=join(folder,user.name);
      const video=(await list(files)).find(f=>f.isFile()&&f.name.startsWith(id+'_')&&/\.mp4$/i.test(f.name));
      if(video)return join(files,video.name);
    }
  }
  fail('CreatorHub 本机采集库没有这条 TikTok 视频，请确认作者、作品链接和本地视频文件。',404);
}

export async function readSource(work,analyze,collectionRoot=join(homedir(),'.local/share/affiliate-workbench/creatorhub/data/media/keyword-collections')){
  const channel=channelsWork(work.url);
  if(channel||work.id?.startsWith('wx-')){
    if(channel?.id!==work.id)fail('视频号编号与链接不一致。');
    const [record]=await channelsLibrary(join(collectionRoot,'../..'),channel);
    if(!record)fail('CreatorHub 本机没有这条视频号的 MP4。请在 CreatorHub 完成视频下载，或从下拉列表选择本机作品。',404);
    return analyze(record.path);
  }
  const local=tiktokWork(work.url);
  if(local){
    if(local.id!==work.id)fail('作品编号与链接不一致。');
    return analyze(await collectedVideo(local,collectionRoot));
  }
  const file=await sharedFile(work.id);
  if(file)return analyze(file);
  const result=await createReferenceMedia({analyze})(work);
  if(!result.frames?.length||result.itemId!==work.id)fail(result.message||'未找到该作品的可用画面。',422);
  return result;
}

export function checkRanges(ranges,duration){
  if(!Array.isArray(ranges)||!ranges.length||ranges.length>8)fail('选择 1–8 个片段。');
  let last=0,total=0;
  for(const r of ranges){
    if(!Array.isArray(r)||r.length!==2||!r.every(Number.isFinite)||r[0]<last||r[1]>duration||r[1]-r[0]<0.19)
      fail('请按原片顺序选择不重叠的片段，每段至少 0.2 秒，不能超出原片。');
    total+=r[1]-r[0];last=r[1];
  }
  if(total>40.001)fail('单个案例最长 40 秒，请缩短或拆开选择。');
  return ranges;
}

// Frame indices are on the same 10 Hz clock in both passes. Keep content changes in
// individual tiles visible even if the rest of the frame is a static background.
export function motionTrace(data){
  const trace=[0],size=48*48;
  for(let off=size;off+size<=data.length;off+=size){
    const tiles=new Float32Array(36);
    let sum=0;
    for(let i=0;i<size;i++){
      const d=Math.abs(data[off+i]-data[off+i-size]);
      tiles[Math.floor(i/384)*6+Math.floor((i%48)/8)]+=d;
      sum+=d;
    }
    trace.push(+(sum/size+Math.max(...tiles)/256).toFixed(2));
  }
  return trace;
}

export function sampleIndices(trace,ranges,detail){
  const kept=new Set(),extras=[];
  const cap=detail?96:80;
  const dense=detail&&ranges.reduce((sum,[s,e])=>sum+Math.ceil(e*10)-Math.ceil(s*10),0)<=cap;
  for(const [start,end] of ranges){
    const a=Math.ceil(start*10),b=Math.min(trace.length-1,Math.ceil(end*10)-1);
    if(b<a)fail('片段内没有可用画面。');
    kept.add(a);kept.add(b);
    // Preserve brief contacts and reversals at the native analysis rate for short ads.
    if(dense){
      for(let i=a+1;i<b;i++)kept.add(i);
      continue;
    }
    const stride=detail?Math.max(5,Math.ceil(ranges.reduce((s,r)=>s+r[1]-r[0],0)*10/48)):Math.max(10,Math.ceil(trace.length/52));
    for(let i=a;i<=b;i+=stride){
      let best=i;
      for(let j=i;j<=Math.min(b,i+stride-1);j++)if(trace[j]>trace[best])best=j;
      kept.add(trace[best]>=4?best:i);
    }
    for(let i=a+1;i<b;i++){
      const v=trace[i];
      if(v<3)continue;
      if(!detail&&v<12)continue;
      if(v<9&&i%2)continue;
      extras.push([i,v]);
      if(v>=13)extras.push([i-1,v*.82]);
    }
  }
  for(const [i] of extras.sort((a,b)=>b[1]-a[1])){
    if(kept.size>=cap)break;
    kept.add(i);
  }
  return [...kept].sort((a,b)=>a-b);
}

export async function extractFrames(file,ranges,expected){
  if((await stat(file)).size>80*1024*1024)fail('原片超过 80 MB。');
  const digest=hash(await readFile(file));
  if(expected&&digest!==expected)fail('原片文件已变化，不能沿用旧镜头时间。',409);
  const info=await inspectClip(file);
  if(!info.video||!info.duration||info.duration>180)fail('创意拆解支持 180 秒以内的可读视频。');
  const duration=info.duration,ff=await ffmpegPath();
  if(ranges)checkRanges(ranges,duration);
  const args=['-nostdin','-v','error','-i',file,'-an','-t',String(duration),'-vf'];
  const base='fps=10:start_time=0';
  const {stdout}=await exec(ff,[...args,base+',scale=48:48,format=gray','-f','rawvideo','pipe:1'],
    {encoding:'buffer',timeout:60000,maxBuffer:5000000});
  if(stdout.length<2304)fail('无法读取视频帧。');
  const trace=motionTrace(stdout);
  const spans=ranges||[[0,duration]];
  // Do not resend a static run at each sampling tick. Always retain the ends
  // of a span and never remove a repeated event after intervening motion.
  const indices=sampleIndices(trace,spans,!!ranges).filter((i,j,all)=>
    !j||spans.some(([a,b])=>i===Math.ceil(a*10)||i===Math.ceil(b*10)-1)||
    j===all.length-1||trace.slice(all[j-1]+1,i+1).some(v=>v>0.6));
  const dir=await mkdtemp(join(tmpdir(),'creative-scan-'));
  try{
    const filter=base+",select='"+indices.map(i=>'eq(n,'+i+')').join('+')+"',scale=384:576:force_original_aspect_ratio=decrease";
    await exec(ff,[...args,filter,'-fps_mode','vfr','-q:v','5',join(dir,'%03d.jpg')],{timeout:60000});
    const files=(await readdir(dir)).sort();
    if(files.length!==indices.length)fail('时间码与抽帧数量不匹配。');
    const frames=await Promise.all(files.map(async(f,i)=>({time:indices[i]/10,thumb:await readFile(join(dir,f),'base64')})));
    // Only run the local speech recognizer once for the complete source.
    if(ranges)return {duration,digest,frames};
    const transcript=info.audio?await infer(dir,ff,file,duration,true,[]).catch(()=>null):{speech:[]};
    return {duration,digest,frames,speech:transcript?.speech??null};
  }finally{await rm(dir,{recursive:true,force:true});}
}
