import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,readdir,rename,writeFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {cli} from './libtv.js';
import {DiscoveryError} from './request-error.js';
import {inspectClip,ffmpegPath} from './video-render.js';
import {infer} from './reference-inference.js';
import {timedCues} from './voice-track.js';
import {subtitleFile} from './vertical-video.js';

const run=promisify(execFile);
const model='Seed Audio 1.5';
const moods={
  natural:'自然分享，带着微笑，像跟好朋友聊天。',
  bright:'分享新发现时带一点惊喜，问句轻轻上扬，揭晓时明快。',
  gentle:'柔和亲切，放松地讲解细节，句尾轻收。'
};
const invalid=message=>new DiscoveryError(400,message);
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const clean=s=>s.replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();

export function seedSpec(input){
  const {text,rate,mood,reference=null}=input||{};
  if(typeof text!=='string'||!clean(text)||text.length>600||/[\u0000-\u0009\u000b-\u001f]/u.test(text))
    throw invalid('请输入 1–600 字的口播稿。');
  if(!Number.isInteger(rate)||rate<80||rate>130||typeof mood!=='string'||!Object.hasOwn(moods,mood)||
    (reference!==null&&!validId(reference)))throw invalid('请检查语速、语气和参考音色。');
  const script=text.trim();
  const prompt=(reference?'只参考输入音频中的女性音色，不复述参考内容。':'')+
    '录音棚干声，只有一位22岁左右的年轻中国女生在说话。邻家甜美女声，清亮亲切，普通话，生活化，避免播音腔。'+
    moods[mood]+' 全程只有人声，无音乐、无音效、无环境声、无其他人。只说引号里的台词，不要朗读提示或增删内容。\n女生说：“'+script+'”';
  const key=createHash('sha256').update(JSON.stringify([model,prompt,rate,reference])).digest('hex');
  return {text:script,rate,mood,reference,model,prompt,key};
}

export async function prepareTake(dir,file,job,recognize=infer){
  const info=await inspectClip(file);
  if(!info.audio||info.video||info.duration<.2||info.duration>300)throw invalid('回收结果不是有效的短配音。');
  const ffmpeg=await ffmpegPath();
  const wav=join(dir,'voice.wav');
  await run(ffmpeg,['-v','error','-nostdin','-y','-i',file,'-vn','-ac','1','-ar','24000','-c:a','pcm_s16le',wav],{timeout:30000});
  const seconds=(await inspectClip(wav)).duration;
  const {stdout}=await run(ffmpeg,['-v','error','-nostdin','-i',wav,'-ar','8000','-f','s16le','pipe:1'],
    {encoding:'buffer',maxBuffer:5000000,timeout:15000});
  const bars=Array(160).fill(0);
  for(let i=0;i<stdout.length;i+=2){
    const k=Math.floor(i*bars.length/stdout.length);
    bars[k]=Math.max(bars[k],Math.abs(stdout.readInt16LE(i)));
  }
  const peak=Math.max(...bars);
  if(peak<100)throw invalid('音频接近静音，请在画布检查。');
  const transcript=await recognize(dir,ffmpeg,wav,seconds,true,[]).then(r=>r.speech?.map(x=>x.text).join('')||'').catch(()=>'');
  const cues=timedCues(job.text,seconds).cues;
  await writeFile(join(dir,'captions.srt'),subtitleFile(cues));
  return {seconds,cues,transcript,match:transcript?clean(transcript)===clean(job.text):null,
    bars:bars.map(n=>Math.round(100*Math.sqrt(n/peak)))};
}

// Each request has a durable local record before a billable --run. Recovery can only read and download.
export function seedStudio({directory=join(homedir(),'.config','affiliate-workbench','seed-voice'),call=cli,prepare=prepareTake}={}){
  const dir=id=>join(directory,id);
  let active=null;
  async function save(job){
    const tmp=join(dir(job.id),randomUUID()+'.tmp');
    await writeFile(tmp,JSON.stringify(job),{mode:0o600});
    await rename(tmp,join(dir(job.id),'job.json'));
  }
  async function get(id){
    if(!validId(id))throw invalid('配音编号无效。');
    // A read can open the running snapshot before the final atomic rename,
    // then resolve after the worker has already cleared active.
    const runningAtRead=active===id;
    const job=await readFile(join(dir(id),'job.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(!job||job.id!==id)throw new DiscoveryError(404,'配音记录不存在。');
    if(job.state==='running'&&!runningAtRead&&active!==id)job.state='interrupted';
    return job;
  }
  async function list(){
    await mkdir(directory,{recursive:true,mode:0o700});
    const records=await Promise.all((await readdir(directory)).filter(validId).map(id=>get(id).catch(()=>null)));
    return records.filter(Boolean).sort((a,b)=>b.created.localeCompare(a.created));
  }
  async function check(){
    await mkdir(directory,{recursive:true,mode:0o700});
    await call(['account','info'],directory);
    const {schema}=await call(['model','seed-audio-1.5'],directory);
    if(schema?.modelKey!=='seed-audio-1.5'||schema.config?.audioToolScenes?.speech!=='Text-to-Speech')
      throw invalid('当前 LibTV 未提供 Seed Audio 1.5 文字转语音。');
    return {model};
  }
  async function recover(job){
    const {data}=await call(['node',job.name,'-p',job.project],dir(job.id));
    if(data?.taskInfo?.loading){job.state='waiting';job.error='LibTV 仍在生成，稍后可再次回收。';return;}
    if(data?.type!=='audio'||data.params?.model!==model||data.params.scene!=='Text-to-Speech'||
      data.params.prompt!==job.prompt||data.taskInfo?.status!==2||!data.taskInfo.taskId||!data.url?.length)
      throw invalid('未找到与本稿匹配的已完成音频，请检查画布。');
    const tmp=await mkdtemp(join(dir(job.id),'audio-'));
    try{
      await call(['download','-p',job.project,'-n',job.name,'-o',tmp],tmp);
      const files=(await readdir(tmp,{withFileTypes:true})).filter(f=>f.isFile()&&/\.(wav|mp3|m4a|aac|flac)$/i.test(f.name));
      if(files.length!==1)throw invalid('未回收到单条音频。');
      const source=join(tmp,files[0].name);
      if((await stat(source)).size>40*1024*1024)throw invalid('音频超过 40 MB。');
      const result=await prepare(tmp,source,job);
      for(const f of ['voice.wav','captions.srt'])await rename(join(tmp,f),join(dir(job.id),f));
      Object.assign(job,result,{state:'ready',taskId:String(data.taskInfo.taskId),error:''});
    }finally{await rm(tmp,{recursive:true,force:true});}
  }
  async function generate(job,ref){
    await check();
    let speaker;
    if(ref){
      const {data}=await call(['node',ref.name,'-p',ref.project],dir(job.id));
      if(data?.type!=='audio'||data.taskInfo?.status!==2||String(data.taskInfo.taskId)!==ref.taskId||
        data.params?.prompt!==ref.prompt)throw invalid('参考声音在画布中已变更，请重新选择。');
      speaker=data.url?.[0];
      if(typeof speaker!=='string'||!/^https:\/\/libtv-res\.liblib\.art\//.test(speaker))
        throw invalid('没有取得参考声音，请检查 LibTV 资源。');
      job.project=ref.project;
    }else{
      const created=await call(['project','create','小悠配音 '+job.id.slice(0,8),'--team-id','0'],dir(job.id));
      const uuid=created?.projectMeta?.uuid||created?.uuid||created?.projectUuid||created?.data?.uuid;
      if(typeof uuid!=='string'||!/^[-\w]{8,80}$/.test(uuid))throw invalid('未读到个人画布编号。');
      job.project=uuid;
    }
    job.phase='准备音色';
    await save(job);
    const args=['node','--x',ref?'660':'0','--y',String(job.y),'create',job.name,'-t','audio','-p',job.project,
      '--prompt='+job.prompt,'-s','scene=Text-to-Speech','-s','model='+model,
      '-s','expression='+(job.mood==='bright'?'丰富':job.mood==='gentle'?'平静':'自然'),
      '-s','speed='+(job.rate-100),'-s','language=zh',
      ...(ref?['-s','voiceCard='+JSON.stringify([{name:'小悠',voiceUrl:speaker}])]:[])];
    await call(args,dir(job.id));
    const {data}=await call(['node',job.name,'-p',job.project],dir(job.id));
    const params=data?.params;
    if(data?.type!=='audio'||params?.model!==model||params.scene!=='Text-to-Speech'||
      params.prompt!==job.prompt||params.count!==1||data.taskInfo?.taskId)
      throw invalid('画布内容与预期不符，未提交生成。');
    const settings=params.advancedSettings;
    if(ref&&settings?.speakers?.[0]?.voiceUrl!==speaker)
      throw invalid('LibTV 未接受参考音色，已停止，未提交生成。');
    if(settings?.speech_rate!==job.rate-100)throw invalid('画布语速未生效，未提交生成。');
    job.phase='生成声音';
    await save(job);
    // A lost CLI response may still have created a task. Never submit a second time.
    try{await call(['node',job.name,'-p',job.project,'--run'],dir(job.id));}
    catch(e){if(e.status===401)throw e;}
    job.phase='回收与校对';
    await save(job);
    await recover(job);
  }
  async function start(input){
    if(active)throw new DiscoveryError(409,'正在处理另一条配音，请稍候。');
    let job,ref;
    active='starting';
    try{
      if(input?.recover){
        job=await get(input.recover);
        if(job.state==='ready'||!job.project)throw invalid('这条配音无需回收。');
        Object.assign(job,{phase:'重新回收',error:'',state:'running'});
      }else{
        const spec=seedSpec(input);
        const history=await list();
        const last=history.find(j=>j.key===spec.key);
        if(last&&input.again!==true){
          if(last.state==='ready'){active=null;return {...last,cached:true};}
          if(last.project)throw invalid('已有相同任务，请先回收，避免重复扣分。');
        }
        if(input.approved!==true)throw invalid('请确认本次使用 LibTV 积分。');
        if(spec.reference){
          ref=await get(spec.reference);
          if(ref.state!=='ready'||!ref.project||!(ref.seconds>=2&&ref.seconds<=30))throw invalid('请选择 2–30 秒的已完成配音作为参考。');
        }
        const id=randomUUID();
        await mkdir(dir(id),{mode:0o700});
        job={...spec,id,created:new Date().toISOString(),name:'小悠-'+id.slice(0,8),
          y:ref?history.filter(j=>j.project===ref.project).length*420:0,state:'running',phase:'检查账号和模型'};
      }
      active=job.id;
      await save(job);
    }catch(e){active=null;throw e;}
    const result={...job};
    void (input.recover?recover(job):generate(job,ref)).catch(e=>{
      job.state='failed';
      job.error=e instanceof DiscoveryError?e.message.replace('画布视频','画布音频').replace('视频节点','音频节点').replace('上传参考图','设置参考音色'):'处理失败，请检查本机 FFmpeg 和 LibTV 画布。';
    }).finally(async()=>{try{await save(job);}finally{active=null;}}).catch(()=>console.error('无法保存配音记录'));
    return result;
  }
  async function file(id,name){
    if(!['voice.wav','captions.srt'].includes(name)||(await get(id)).state!=='ready')throw invalid('音频尚未就绪。');
    return {path:join(dir(id),name),mime:name==='voice.wav'?'audio/wav':'text/plain; charset=utf-8'};
  }
  async function preset(){
    const id=await readFile(join(directory,'xiaoyou.txt'),'utf8').catch(()=>'');
    return validId(id.trim())?id.trim():null;
  }
  return {start,get,list,file,check,preset};
}
