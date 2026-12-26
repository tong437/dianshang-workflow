import {createMotionGuides} from './motion-guide.js';
import {editedBoard} from './libtv-mix.js';
import {takeDescription,frameNote} from '../dist/production-cut.js';
import {libtvPrompt} from '../dist/libtv.js';
import {canReference,compatible,validPack} from '../dist/material-choice.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
    if(args[0]==='account'){
      const uuid=JSON.parse(stdout)?.user?.uuid;
      if(typeof uuid!=='string'||!uuid)throw Error('account');
      return {suffix:uuid.slice(-4)};
    }
    if ((args[0]==='node'&&args[1]!=='--x')||args[0]==='project' || args[0]==='model') return JSON.parse(stdout);
  } catch (e) {
    if (/未登录|401|登录失效/.test(e.stderr||'')) fail(401,'请先登录 LibTV，再检查连接。');
    const stage={account:'检查账号',model:'读取模型参数',project:'创建个人画布',upload:'上传参考素材',node:'读写视频节点',download:'下载画布视频',login:'浏览器登录'}[args[0]];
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

export function createLibTV({run=cli,prepare=prepareImage,motion=createMotionGuides()}={}) {
  const running=new Set();
  let login=false;
  return async function libtv(taskId,input,{load,remember,path,presenters,readFrames}) {
    const action=input?.action;
    if(!['login','check','preflight','draft','motion'].includes(action)) fail(400,'未知的 LibTV 操作。');
    if(login || running.has(taskId)) fail(409,'LibTV 正在处理，请稍候。');
    running.add(taskId);
    login=action==='login';
    let folder,project;
    try {
      if(action==='motion'){
        const state=await load();
        const {board}=editedBoard(state,input);
        const {bytes,info,digest}=await motion({taskId,input,board,draft:state.storyboard,readFrames,preview:true});
        return {motion:{...info,digest,video:bytes.toString('base64')}};
      }
      folder=await mkdtemp(join(tmpdir(),'workbench-libtv-'));
      const call=(...args)=>run(args,folder);
      let selected,hash,take,rangeLabel,guideImage,guide,clip;
      const portraits=[];
      const sync=input.delivery==='sync';
      const sound=sync?'on':'off';
      const draft=action==='draft';
      if(draft||action==='preflight'){
        const {prompt,seconds,ids,resolution,previewToken}=input;
        if((draft&&input.confirmed!==true) || typeof prompt!=='string'||!prompt.trim()||prompt.length>3000||prompt.includes('\0')||
          !Number.isInteger(seconds)||seconds<4||seconds>15||!['480p','720p'].includes(resolution)||
          !Array.isArray(ids)||ids.length<1||ids.length>3||new Set(ids).size!==ids.length)
          fail(400,'请确认图片授权、提示词和 4–15 秒的单段设置。');
        const state=await load();
        if(!previewToken || state.storyboard?.previewToken!==previewToken)fail(409,'分镜已更新，请刷新后再试。');
        selected=ids.map(id=>[...state.assets,...(state.libtvMedia||[])].find(a=>a.id===id&&a.kind==='image'&&!a.conflict&&canReference(a)&&
          ['owned','licensed','preview'].includes(a.rights)&&/^[a-zA-Z0-9_-]{1,80}$/.test(id)&&/^\.(jpg|jpeg|webp|png)$/.test(a.ext)));
        if(selected.some(a=>!a))fail(400,'所选图片已失效或不符合条件，请重新选图。');
        if(selected.some(a=>a.category==='单包正面'&&!validPack(a,state.assets)))
          fail(400,'旧裁图未通过当前检查，请重新裁图或选择同款商品图。');
        if(selected.every(a=>a.category==='场景末帧'))fail(400,'末帧只能辅助衔接，请选择商品图。');
        if(selected.some(a=>selected.some(b=>!compatible(a,b))))fail(400,'参考图颜色或规格不同，请选择同款。');
        if(sync&&(!input.portrait||!prompt.includes('对镜说普通话「')||!prompt.includes('口型逐字同步')||/人物不说话|全程无声/.test(prompt)))
          fail(400,'对镜段需要人物图、逐句台词和口型同步指令。若不需要人声，请在分镜中改为画外音。');
        if(!sync&&prompt.includes('对镜说普通话「'))fail(400,'无声片段不能要求人物开口，请在分镜中修改声音安排。');
        const current=state.storyboard.concepts?.[input.concept]?.plan;
        if(current?.item||state.storyboard.concepts?.some(c=>c.plan?.item)){
          const {board,assets}=editedBoard(state,input);
          const g=board.shoot.groups[input.group];
          if(!g||!Number.isInteger(input.group)||g.seconds!==seconds||g.direct!==sync||
              JSON.stringify(input.portrait?.photos||[])!==JSON.stringify(g.portraits))
            fail(409,'分镜时长、人物或声音已变化，请核对新方案。');
          if(g.direct&&g.lines.some(l=>l.direct&&l.end>g.end))fail(409,'请缩短对镜台词，不要跨生成段。');
          const anchor=assets.find(a=>a.id===board.shoot.baseId);
          if(!anchor||
             selected[0].category==='场景末帧'||!compatible(anchor,selected[0]))
            fail(409,'所选商品与当前分镜基准不符。');
          const photos=selected.filter(a=>a.category!=='场景末帧').map(a=>a.id);
          if(JSON.stringify(photos)!==JSON.stringify(g.images))fail(409,'商品图已变化，请按本段分镜重新预检。');
          const frames=selected.filter(a=>a.category==='场景末帧');
          const previous=board.shoot.segments[g.index-1];
          if(frames.length&&(g.reset||frames.length!==1||selected.at(-1)!==frames[0]||!previous?.ai||
              frames[0].take!==takeDescription(board,previous)))fail(409,'衔接帧必须来自紧邻的上一段同版本画面。');
          if(input.motionDigest!=null){
            if(input.attachGuide===true||!input.portrait||draft&&input.motionConfirmed!==true)
              fail(400,'动作示范须单独确认授权并使用人物图，不能同时上传对标帧。');
            clip=await motion({taskId,input,board,draft:state.storyboard,readFrames});
          }
          if(input.attachGuide===true){
            const {references,structure}=state.storyboard;
            const source=board.item.guideSource;
            guide=g.guides?.find(f=>f.time===input.guideTime);
            if(!guide||!source?.id||!source.created||source.id!==references?.[0]?.id||
               source.created!==structure.analysisCreated||!readFrames||
               draft&&input.guideConfirmed!==true)fail(400,'请核对本段对标帧和上传授权。');
            const media=await readFrames(references[0]);
            const frame=media?.windows?.[guide.beat]?.find(f=>f.time===guide.time);
            if(media?.created!==source.created||!frame?.thumb)fail(409,'对标帧已更新或缺失，请重新编排。');
            guideImage=Buffer.from(frame.thumb,'base64');
            if(guideImage.length<4||guideImage.readUInt16BE(0)!==0xffd8)fail(409,'对标帧不可用，请重新拆解。');
          }
          const expected=libtvPrompt(board,input.group,{sync:true,attachGuide:!!guideImage,guideTime:guide?.time,motion:clip?.info})+(frames.length?frameNote(selected.length):'');
          if(prompt!==expected)fail(409,'生成指令与当前分镜不一致，请在分镜中调整后重新预检。');
          take=takeDescription(board,g);rangeLabel=g.from+'–'+g.end+' 秒 · '+board.variant;
        }
        const refs=[previewToken,prompt,seconds,resolution,sound,take,selected.map(a=>[a.id,a.crop])];
        if(input.attachGuide===true&&!guideImage)fail(400,'当前分镜不支持补充对标帧。');
        if(input.motionDigest!=null&&!clip)fail(400,'当前分镜不能附加动作示范。');
        if(clip)refs.push(clip.digest);
        if(guideImage)refs.push(createHash('sha256').update(guideImage).digest('hex'));
        if(input.portrait!=null){
          const {id,version,mode,photos}=input.portrait;
          if(!presenters||!['face','half'].includes(mode)||!Array.isArray(photos)||!photos.length||
            (draft&&input.portraitConfirmed!==true))fail(400,'请核对人物图和上传授权。');
          const saved=state.storyboard.input?.casting;
          if(saved&&(saved.mode!==mode||saved.person?.id!==id||saved.person?.version!==version))
            fail(409,'人物与已保存的分镜不符，请重新生成方案。');
          const {person}=await presenters.resolve({id,version,mode});
          const allowed=person.photos.slice(0,mode==='half'?2:1);
          if(JSON.stringify(allowed)!==JSON.stringify(photos))fail(409,'人物图已更换，请重新核对。');
          portraits.push(...allowed);
          refs.push([id,version,mode,allowed]);
        }
        hash=createHash('sha256').update(JSON.stringify(refs)).digest('hex');
        const prev=state.libtvDrafts?.find(d=>d.hash===hash&&d.ready);
        if(draft&&prev)return {project:prev};
      }
      if(login)await call('login','web','--open');
      const account=await call('account','info');
      const {schema}=await call('model',model);
      const p=schema?.properties;
      const supports=(field,value)=>p?.[field]?.enum?.some(v=>(v.value??v)===value);
      if(sync&&!supports('enableSound','on'))fail(409,'当前 Mini 未确认支持有声生成。请把对镜台词改为画外音后重新预检。');
      const n=(selected?.length||1)+portraits.length+Number(!!guideImage);
      const mode=clip?'mixed2video':'image2video';
      const range=p?.modeType?.items?.[mode];
      const config=p?.modeType?.mixed2videoConfig;
      if(clip&&!(config?.videoMax>=1&&config?.imageMax>=n&&range?.[1]>=n+1))
        fail(409,'当前 Mini 未确认支持本组图和动作视频混合参考。请取消附加示范后重试。');
      // The CLI lists Seedance but returns StarVideo in schema.modelName. Match the stable key.
      if(schema?.modelKey!=='star-video2-mini'||!supports('ratio','9:16')||
        !supports('resolution',input.resolution||'720p')||!supports('enableSound',sound)||
        !(range?.[0]<=n+Number(!!clip)&&range[1]>=n+Number(!!clip))||!(p.duration?.min<=(input.seconds||4)&&p.duration.max>=(input.seconds||15)))
        fail(409,'LibTV 的 Mini 参数有变化，请核对模型。未切换其他模型。');
      if(portraits.length&&(p.portrait!==true||p.enablePortraitCheck?.default!==1))
        fail(409,'当前 Mini 人物参考或真人校验参数有变化，请在画布确认。');
      const connection={connected:true,model,accountSuffix:account?.suffix};
      if(!selected)return connection;
      const names=[];
      for(const [i,asset] of selected.entries()){
        const name='参考图'+(i+1);
        await prepare(asset,path(asset),join(folder,name+'.jpg'));
        names.push(name);
      }
      if(guideImage){
        await writeFile(join(folder,'动作参考.jpg'),guideImage,{mode:0o600});
        names.push('动作参考');
      }
      for(const [i,key] of portraits.entries()){
        const name=i?'人物侧面':'人物正面';
        const {bytes}=await presenters.image(key);
        const source=join(folder,'portrait-'+i);
        await writeFile(source,bytes,{mode:0o600});
        await prepare({},source,join(folder,name+'.jpg'));
        names.push(name);
      }
      if(clip)await writeFile(join(folder,'动作示范.mp4'),clip.bytes,{mode:0o600});
      const motionInfo=clip?{motion:{...clip.info,digest:clip.digest}}:{};
      // Preflight shares real preparation and capability checks, but stops before any write to LibTV.
      if(!draft)return {...connection,prepared:{...motionInfo,...(sync?{delivery:'sync'}:{}),...(guide?{guide}:{}),images:selected.length,portraits:portraits.length,seconds:input.seconds,resolution:input.resolution}};
      const created=await call('project','create','工作台短片 '+new Date().toISOString().slice(0,19),'--team-id','0');
      const uuid=created?.projectMeta?.uuid||created?.uuid||created?.projectUuid||created?.data?.uuid;
      if(typeof uuid!=='string'||!/^[-\w]{8,80}$/.test(uuid))fail(502,'没有读到画布编号，请先在 LibTV 查看个人项目。');
      const prevFrame=selected.find(a=>a.category==='场景末帧');
      project={uuid,hash,take,rangeLabel,...motionInfo,...(guide?{guide}:{}),
        ...(take?{promptDigest:createHash('sha256').update(input.prompt.trim()).digest('hex'),frameFrom:prevFrame?.parent}:{}),delivery:sync?'sync':'voice',slot:[0,1,2].includes(input.slot)?input.slot:null,seconds:input.seconds,resolution:input.resolution,createdAt:new Date().toISOString(),ready:false};
      await remember(project);
      for(const [i,name] of names.entries()){
        await call('upload',name,'-p',uuid,'-f',join(folder,name+'.jpg'),'--y',String(i*550));
      }
      if(clip){
        await call('upload','动作示范','-p',uuid,'-f',join(folder,'动作示范.mp4'),'--y',String(names.length*550));
        names.push('动作示范');
      }
      // No --run. Generation and billing require a separate action on the canvas.
      await call('node','--x','900','create','商品短片','-p',uuid,'-t','video','--prompt='+input.prompt,
        '-s','model='+model,'-s','modeType='+mode,'-s','ratio=9:16','-s','count=1',
        '-s','resolution='+input.resolution,'-s','duration='+input.seconds,'-s','enableSound='+sound,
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
