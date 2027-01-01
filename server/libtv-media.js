import {inspectProfiles} from './material-profile.js';
import {canCrop,validPack} from '../dist/material-choice.js';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,copyFile,readdir,rm,stat} from 'node:fs/promises';
import {cli,prepareImage} from './libtv.js';
import {inspectClip,ffmpegPath} from './video-render.js';
import {DiscoveryError} from './request-error.js';

const exec=promisify(execFile);
const invalid=message=>new DiscoveryError(400,message);
const fresh=(kind,category,extra)=>({
  id:randomUUID(),kind,category,name:category,rights:'preview',addedAt:new Date().toISOString(),
  ext:kind==='video'?'.mp4':'.jpg',mime:kind==='video'?'video/mp4':'image/jpeg',...extra
});

export async function saveDerived({entries,folder,path,commit}) {
  const written=[];
  try {
    for(const a of entries){
      const src=join(folder,a.id+a.ext);
      const info=await inspectClip(src);
      if(!info.video||!info.width||!info.height||info.width>4096||info.height>4096||
        (a.kind==='video'&&(!info.duration||info.duration>180||info.codec!=='h264'&&info.codec!=='hevc'))||
        (a.kind==='image'&&(info.codec!=='mjpeg'||Math.min(info.width,info.height)<96)))
        throw invalid('素材尺寸或视频格式不合适，请检查画布成片或放大选区。');
      Object.assign(a,{...(a.kind==='video'?{audio:info.audio}:{}),width:info.width,height:info.height,duration:info.duration||null,bytes:(await stat(src)).size});
      await copyFile(src,path(a));
      written.push(path(a));
    }
    await commit(entries);
  }catch(error){
    await Promise.all(written.map(file=>rm(file,{force:true})));
    throw error;
  }
}

export function cropIssue(p){
  if(!p)return '本地识别失败，请重新检查原图。';
  if(p.edgeText)return '裁图边缘仍有文字，请避开残留广告字并保留完整商品。';
  if(p.flags.length)return '裁图检测到'+p.flags.join('、')+'，请重新框选。';
  if(p.multi)return '裁图可能含多个款式，请只保留一种。';
  if(!p.model)return '裁图识别为'+p.category+'，请换用主体清晰、没有人物或手部遮挡的单品图。';
  return '';
}

export async function collectLibTV({state,input,path,commit,productId,run=cli,inspect=inspectProfiles}){
  const files=state.libtvMedia||[];
  const folder=await mkdtemp(join(tmpdir(),'wb-clip-'));
  try {
    if(input.action==='crop'){
      const original=state.assets.find(a=>a.kind==='image'&&a.id===input.id&&!a.conflict);
      const {x,y,w,h}=input.crop||{};
      if(!original||!canCrop(original)||![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>1.000001||y+h>1.000001)
        throw invalid('请选择本任务中的商品图并框出商品区域。');
      const region={x,y,w,h};
      const prior=files.find(a=>a.parent===original.id&&JSON.stringify(a.region)===JSON.stringify(region));
      if(prior&&validPack(prior,state.assets))return {entries:[prior]};
      const pack=fresh('image','单包正面',{parent:original.id,region,productId});
      if(original.category==='真人展示'&&w*h>=.35)throw invalid('请避开人物和广告，只框选完整单包。');
      if(original.category==='营销海报'&&w*h>=.65)throw invalid('请只框选单品，避开海报标题和促销内容。');
      await prepareImage({...original,crop:region},path(original),join(folder,pack.id+'.jpg'));
      if(original.profile){
        try{[pack.profile]=await inspect([join(folder,pack.id+'.jpg')],{crop:true});}
        catch{throw invalid('本地识别失败，裁图尚未保存，请稍后重试。');}
        const reason=cropIssue(pack.profile);
        if(reason)throw invalid(reason);
        if(['营销海报','真人展示'].includes(original.category))pack.screenedDetail=true;
        if(original.category==='真人展示'&&!pack.profile.packageFace)throw invalid('未识别到完整独立包装，请重新框选。');
        if(!validPack(pack,state.assets))throw invalid('裁图和原图的颜色或规格不一致，请只保留同一款。');
      }
      await saveDerived({entries:[pack],folder,path,commit});
      return {entries:[pack]};
    }
    const project=state.libtvDrafts?.find(d=>d.uuid===input.uuid&&d.ready);
    if(!project||!/^[-\w]{8,80}$/.test(project.uuid))throw invalid('找不到当前任务的画布。');
    const args=['-p',project.uuid];
    const {data}=await run(['node','商品短片',...args],folder);
    const task=data?.taskInfo;
    // A canvas can be saved successfully while generation-time review
    // prevents LibTV from creating any task. Don't poll that as a render.
    if(!task)return {notStarted:true};
    if(task.loading)return {waiting:true,progress:Number(task.progressPercent)||0};
    if(task.status===3&&/视频总像素过低/.test(task.failedReason||''))
      throw invalid('LibTV 拒绝了低分辨率的动作示范。请重新提取并核对动作视频，不要重复运行为旧示范创建的任务。积分返还以平台记录为准。');
    if(task.status!==2||!task.taskId||!data.url?.length||data.type!=='video')throw invalid('画布没有可回收的视频，请核对生成结果。');
    const prior=files.filter(a=>a.project===project.uuid&&a.job===task.taskId);
    if(prior.length===2&&prior.every(a=>!a.conflict))return {entries:prior};
    if(prior.length)throw invalid('画布素材与当前商品不符。');
    const prompt=String(data.params?.prompt||'');
    if(project.promptDigest&&prompt.trim()&&createHash('sha256').update(prompt.trim()).digest('hex')!==project.promptDigest)
      throw invalid('画布指令已修改，无法与当前分镜自动匹配。请核对原画布，或按最新分镜重新准备。');
    await run(['download',...args,'-n','商品短片','-o',folder],folder);
    const matches=(await readdir(folder,{withFileTypes:true})).filter(f=>f.isFile()&&/\.mp4$/i.test(f.name));
    if(matches.length!==1)throw invalid('画布需要一个 MP4 结果，请核对生成数量。');
    const src=join(folder,matches[0].name);
    if((await stat(src)).size>80*1024*1024)throw invalid('画布结果超过 80 MB。');
    const slot=project.slot??(/台面高度近景/.test(prompt)?0:/向下抽出一张/.test(prompt)?1:/露出台面空位/.test(prompt)?2:null);
    const meta={project:project.uuid,job:task.taskId,productId,slot,delivery:project.delivery,take:project.take,rangeLabel:project.rangeLabel,frameFrom:project.frameFrom};
    const title=project.rangeLabel||['场景亮相','单手抽纸','空间关系'][slot]||'生成片段';
    const clip=fresh('video',title,meta);
    const frame=fresh('image','场景末帧',{...meta,parent:clip.id});
    await copyFile(src,join(folder,clip.id+'.mp4'));
    // Keep the very last decoded video frame, including VFR files.
    await exec(await ffmpegPath(),['-nostdin','-v','error','-sseof','-1','-i',src,'-an','-update','1','-q:v','2',join(folder,frame.id+'.jpg')],{timeout:20000});
    await saveDerived({entries:[clip,frame],folder,path,commit});
    return {entries:[clip,frame]};
  } finally {await rm(folder,{recursive:true,force:true});}
}
