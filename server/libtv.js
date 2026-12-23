import {canReference,compatible} from '../dist/material-choice.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DiscoveryError } from './request-error.js';
import { ffmpegPath } from './video-render.js';

const exec = promisify(execFile);
const model = 'Seedance 2.0 Mini';
const fail = (status, message) => { throw new DiscoveryError(status, message); };

async function binary() {
  for (const path of [process.env.LIBTV_CLI, fileURLToPath(new URL('../local-data/bin/libtv',import.meta.url)),join(homedir(),'.libtv','libtv')].filter(Boolean)) {
    try { await access(path, constants.X_OK); return path; } catch {}
  }
  fail(503,'未安装 LibTV CLI，请按 README 配置 LIBTV_CLI。');
}

export async function cli(args, cwd) {
  const path = await binary();
  // Do not pass the workbench's model keys or an implicit project to the CLI.
  const env = Object.fromEntries(['HOME','PATH','TMPDIR','LANG','USER','LOGNAME','SystemRoot'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  try {
    const job = exec(path,args,{cwd,env,timeout:args[0]==='login'?180000:60000,maxBuffer:4*1024*1024});
    job.child.stdin.end();
    const {stdout}=await job;
    if ((args[0]==='node'&&args[1]!=='--x')||args[0]==='project' || args[0]==='model') return JSON.parse(stdout);
  } catch (e) {
    if (/未登录|401|登录失效/.test(e.stderr||'')) fail(401,'请先登录 LibTV，再检查连接。');
    const stage={account:'检查账号',model:'读取模型参数',project:'创建个人画布',upload:'上传参考图',node:'读写视频节点',download:'下载画布视频',login:'浏览器登录'}[args[0]];
    fail(502,'LibTV '+stage+(e.killed?'超时':'未完成')+'，请检查网络、账号权限和画布。');
  }
}

export async function prepareImage(asset, file, output) {
  const {x=0,y=0,w=1,h=1}=asset.crop||{};
  if(![x,y,w,h].every(Number.isFinite)||Math.min(x,y)<0||Math.min(w,h)<=0||x+w>1.00001||y+h>1.00001)
    fail(400,'图片裁切范围异常，请重新取图。');
  try {
    await exec(await ffmpegPath(),['-nostdin','-v','error','-i',file,'-frames:v','1','-vf',
      'crop=iw*'+w+':ih*'+h+':iw*'+x+':ih*'+y,'-map_metadata','-1','-q:v','2',output],{timeout:15000});
  } catch { fail(400,'无法准备所选图片，请检查素材或 FFmpeg。'); }
}

export function createLibTV({run=cli,prepare=prepareImage}={}) {
  const running=new Set();
  let login=false;
  return async function libtv(taskId,input,{load,remember,path}) {
    const action=input?.action;
    if(!['login','check','draft'].includes(action)) fail(400,'未知的 LibTV 操作。');
    if(login || running.has(taskId)) fail(409,'LibTV 正在处理，请稍候。');
    running.add(taskId);
    login=action==='login';
    let folder,project;
    try {
      folder=await mkdtemp(join(tmpdir(),'workbench-libtv-'));
      const call=(...args)=>run(args,folder);
      let selected,hash;
      if(action==='draft'){
        const {prompt,seconds,ids,resolution,previewToken}=input;
        if(input.confirmed!==true || typeof prompt!=='string'||!prompt.trim()||prompt.length>3000||prompt.includes('\0')||
          !Number.isInteger(seconds)||seconds<4||seconds>15||!['480p','720p'].includes(resolution)||
          !Array.isArray(ids)||ids.length<1||ids.length>3||new Set(ids).size!==ids.length)
          fail(400,'请确认图片授权、提示词和 4–15 秒的单段设置。');
        const state=await load();
        if(!previewToken || state.storyboard?.previewToken!==previewToken)fail(409,'分镜已更新，请刷新后再试。');
        selected=ids.map(id=>[...state.assets,...(state.libtvMedia||[])].find(a=>a.id===id&&a.kind==='image'&&!a.conflict&&canReference(a)&&
          ['owned','licensed','preview'].includes(a.rights)&&/^[a-zA-Z0-9_-]{1,80}$/.test(id)&&/^\.(jpg|jpeg|webp|png)$/.test(a.ext)));
        if(selected.some(a=>!a))fail(400,'所选图片已失效或不符合条件，请重新选图。');
        if(selected.some(a=>selected.some(b=>!compatible(a,b))))fail(400,'参考图颜色或规格不同，请选择同款。');
        hash=createHash('sha256').update(JSON.stringify([previewToken,prompt,seconds,resolution,selected.map(a=>[a.id,a.crop])])).digest('hex');
        const prev=state.libtvDrafts?.find(d=>d.hash===hash&&d.ready);
        if(prev)return {project:prev};
      }
      if(login)await call('login','web','--open');
      await call('account','info');
      const {schema}=await call('model',model);
      const p=schema?.properties;
      const supports=(field,value)=>p?.[field]?.enum?.some(v=>(v.value??v)===value);
      const n=selected?.length||1;
      const range=p?.modeType?.items?.image2video;
      // The CLI lists Seedance but returns StarVideo in schema.modelName. Match the stable key.
      if(schema?.modelKey!=='star-video2-mini'||!supports('ratio','9:16')||
        !supports('resolution',input.resolution||'720p')||!supports('enableSound','off')||
        !(range?.[0]<=n&&range[1]>=n)||!(p.duration?.min<=(input.seconds||4)&&p.duration.max>=(input.seconds||15)))
        fail(409,'LibTV 的 Mini 参数有变化，请核对模型。未切换其他模型。');
      if(action!=='draft')return {connected:true,model};
      const names=[];
      for(const [i,asset] of selected.entries()){
        const name='参考图'+(i+1);
        await prepare(asset,path(asset),join(folder,name+'.jpg'));
        names.push(name);
      }
      const created=await call('project','create','工作台短片 '+new Date().toISOString().slice(0,19),'--team-id','0');
      const uuid=created?.projectMeta?.uuid||created?.uuid||created?.projectUuid||created?.data?.uuid;
      if(typeof uuid!=='string'||!/^[-\w]{8,80}$/.test(uuid))fail(502,'没有读到画布编号，请先在 LibTV 查看个人项目。');
      project={uuid,hash,slot:[0,1,2].includes(input.slot)?input.slot:null,seconds:input.seconds,resolution:input.resolution,createdAt:new Date().toISOString(),ready:false};
      await remember(project);
      for(const [i,name] of names.entries()){
        await call('upload',name,'-p',uuid,'-f',join(folder,name+'.jpg'),'--y',String(i*550));
      }
      // No --run. Generation and billing require a separate action on the canvas.
      await call('node','--x','900','create','商品短片','-p',uuid,'-t','video','--prompt='+input.prompt,
        '-s','model='+model,'-s','modeType=image2video','-s','ratio=9:16','-s','count=1',
        '-s','resolution='+input.resolution,'-s','duration='+input.seconds,'-s','enableSound=off',
        ...names.flatMap(name=>['--left',name]));
      project={...project,ready:true};
      await remember(project);
      return {project};
    }catch(e){
      if(project)return {project:{...project,ready:false},warning:e instanceof DiscoveryError?e.message:'画布记录未保存，请前往 LibTV 核对。'};
      throw e;
    }finally{
      running.delete(taskId);
      if(action==='login')login=false;
      if(folder)await rm(folder,{force:true,recursive:true}).catch(()=>{});
    }
  };
}
