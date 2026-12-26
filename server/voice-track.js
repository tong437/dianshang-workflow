import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,rename,rm,readFile,writeFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {DiscoveryError} from './request-error.js';
import {ffmpegPath,inspectClip} from './video-render.js';
import {speakLocally} from './video-quick-draft.js';
import {captionCues} from './vertical-video.js';

const run=promisify(execFile);
const fail=message=>{throw new DiscoveryError(400,message);};
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const round=n=>Math.round(n*1000)/1000;
const model='cosyvoice-v3-flash';
const voices=['longanhuan','longanhuan_v3'];
export function cloudReady(env=process.env){
  return !!env.DASHSCOPE_API_KEY?.trim()&&/^[a-zA-Z0-9-]{1,64}$/.test(env.DASHSCOPE_WORKSPACE_ID||'');
}

// PCM avoids temporary signed download URLs and per-chunk WAV headers.
export async function synthesizeCloud({voice,rate,text,mood},file,{env=process.env,transport=fetch}={}){
  if(!cloudReady(env))fail('请在服务端配置北京地域百炼密钥和业务空间 ID，再重启工作台。');
  const input={text,voice,rate,word_timestamp_enabled:true,format:'pcm',sample_rate:24000};
  if(voice==='longanhuan'&&mood!=='auto')input.instruction='你说话的情感是'+mood+'。';
  try{
    const res=await transport('https://'+env.DASHSCOPE_WORKSPACE_ID+'.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer',{
      method:'POST',signal:AbortSignal.timeout(60000),redirect:'error',
      headers:{Authorization:'Bearer '+env.DASHSCOPE_API_KEY.trim(),'Content-Type':'application/json','X-DashScope-SSE':'enable'},
      body:JSON.stringify({model,input})});
    if(!res.ok)fail('CosyVoice 请求失败（HTTP '+res.status+'），请核对北京地域、音色和额度。');
    const raw=await res.text(),audio=[],words=new Map();
    let stop=false;
    for(const line of raw.split(/\r?\n/)){
      if(!line.startsWith('data:'))continue;
      const {output:o,code}=JSON.parse(line.slice(5));
      if(code||!o)fail('CosyVoice 合成失败，请核对参数和服务权限。');
      if(o.audio?.data)audio.push(Buffer.from(o.audio.data,'base64'));
      const s=o.sentence;
      for(const w of s?.words||[]){
        if(w.end_time>w.begin_time)words.set([s.index,w.begin_index,w.begin_time].join('/'),w);
      }
      if(o.finish_reason==='stop')stop=true;
    }
    if(!stop||!audio.length)fail('语音返回不完整，已停止合成。');
    await writeFile(file,Buffer.concat(audio));
    return [...words.values()];
  }catch(e){
    if(e instanceof DiscoveryError)throw e;
    fail('无法读取百炼语音响应，请检查网络和服务配置。');
  }
}

const letters=s=>s.replace(/[^\p{L}\p{N}]/gu,'');
export function timedCues(text,seconds,words=[]){
  const chunks=(text.match(/[^，。！？；、!?;,\n]+[，。！？；、!?;,]*/gu)||[text])
    .flatMap(c=>captionCues([{caption:c,start:0,duration:seconds}]).map(x=>x.text)).filter(c=>letters(c));
  const chars=[];
  for(const w of words){
    if(!Number.isFinite(w.begin_time)||!Number.isFinite(w.end_time)||w.begin_time<0||
      w.end_time<=w.begin_time||w.end_time>seconds*1000+60||w.begin_time<(chars.at(-1)?.begin||0))continue;
    for(const c of letters(String(w.text)))chars.push({c,begin:w.begin_time,end:w.end_time});
  }
  const total=letters(text).length;
  const exact=chars.length===total&&chars.map(x=>x.c).join('')===letters(text);
  let cursor=0;
  const cues=chunks.map(part=>{
    const left=cursor;
    cursor+=letters(part).length;
    return {text:part,from:round(exact?chars[left].begin/1000:seconds*left/total),
      end:round(exact?Math.min(seconds,chars[cursor-1].end/1000):seconds*cursor/total)};
  });
  if(exact&&cues.some((c,i)=>c.end<=c.from||c.from<cues[i-1]?.end))return timedCues(text,seconds);
  return {cues,exact};
}

export function trackContext(board,token,concept){
  return digest([token,concept,board.variant,board.casting?.person?.id,board.rows.map(r=>[r.key,r.line,r.start,r.end,r.direct])]);
}

function normalize(settings){
  const {voice,rate,paragraphs}=settings||{};
  if(!['local',...voices].includes(voice)||!Number.isFinite(rate)||rate<.8||rate>1.3||
    !Array.isArray(paragraphs)||!paragraphs.length||paragraphs.length>8)fail('请检查音色、语速及段落数量。');
  const parts=paragraphs.map(p=>{
    if(typeof p?.text!=='string'||!letters(p.text)||/[\u0000-\u001f<>]|\[\[/.test(p.text)||
      !['auto','neutral','happy','surprised'].includes(p.mood))fail('请使用普通口播文字，检查段落和情绪。');
    return {text:p.text.trim(),voice,rate,mood:voice==='longanhuan'?p.mood:'auto'};
  });
  if(parts.reduce((n,p)=>n+p.text.length,0)>600)fail('口播请控制在 600 字内。');
  return parts;
}

export function voiceStudio({speech=speakLocally,cloud=synthesizeCloud}={}){
  const pending=new Map();
  async function cached(folder,id,build){
    const target=join(folder,id);
    if(pending.has(target))return pending.get(target);
    const job=(async()=>{
      await mkdir(folder,{recursive:true,mode:0o700});
      try{
        const meta=JSON.parse(await readFile(join(target,'meta.json'),'utf8'));
        if((await stat(join(target,'voice.wav'))).size===meta.size)return {...meta,cached:true};
      }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
      // Only quarantine an incomplete cache entry. Never mutate a rendered version.
      await rename(target,target+'.invalid-'+Date.now()).catch(e=>{if(e.code!=='ENOENT')throw e;});
      const tmp=await mkdtemp(join(folder,'work-'));
      try{
        const file=join(tmp,'voice.wav');
        const info={...await build(tmp,file),id,size:(await stat(file)).size};
        await writeFile(join(tmp,'meta.json'),JSON.stringify(info));
        await rename(tmp,target);
        return info;
      }finally{await rm(tmp,{recursive:true,force:true});}
    })().finally(()=>pending.delete(target));
    pending.set(target,job);
    return job;
  }
  async function preview(folder,context,total,settings){
    const parts=normalize(settings);
    const id=digest(['track-v1',context,total,parts]);
    return cached(folder,id,async(tmp,file)=>{
      const ffmpeg=await ffmpegPath();
      const encode=(...args)=>run(ffmpeg,['-v','error','-nostdin',...args],{timeout:30000});
      let duration=0,exact=true;
      const cues=[],inputs=[],segments=[];
      for(const part of parts){
        const key=digest([model,'segment-v1',part]);
        const audio=await cached(join(folder,'segments'),key,async(dir,dest)=>{
          const local=part.voice==='local',source=join(dir,local?'source.aiff':'source.pcm');
          let words=[];
          if(local)await speech(part.text,source,Math.round(188*part.rate));
          else words=await cloud(part,source);
          await encode(...(local?[]:['-f','s16le','-ar','24000','-ac','1']),'-i',source,'-ar','24000','-ac','1',dest);
          await rm(source);
          const seconds=(await inspectClip(dest)).duration;
          if(!seconds||seconds>300)fail('语音时长异常，请缩短口播。');
          return {seconds,...timedCues(part.text,seconds,words)};
        });
        inputs.push('-i',join(folder,'segments',key,'voice.wav'));
        exact&&=audio.exact;
        segments.push({start:round(duration),...part});
        for(const c of audio.cues)cues.push({...c,from:c.from+duration,end:c.end+duration});
        duration+=audio.seconds;
      }
      const tempo=duration>total&&duration<=total*1.06?duration/(total-.04):1;
      const graph=parts.map((_,i)=>'['+i+':a]').join('')+'concat=n='+parts.length+':v=0:a=1'+(tempo===1?'':',atempo='+tempo);
      await encode(...inputs,'-filter_complex',graph,file);
      const seconds=(await inspectClip(file)).duration;
      if(!seconds)fail('没有生成可用声音。');
      const fit=seconds<=total+.01;
      const scale=seconds/duration;
      for(const c of cues){c.from=round(c.from*scale);c.end=round(c.end*scale);}
      for(const s of segments)s.start=round(s.start*scale);
      return {context,total,seconds,fit,exact,cues,segments,tempo:round(tempo),model:parts[0].voice==='local'?'婷婷':model};
    });
  }
  return {preview};
}

export async function readTrack(folder,id,context){
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))fail('请先确认配音。');
  const meta=await readFile(join(folder,id,'meta.json'),'utf8').then(JSON.parse).catch(()=>null);
  const path=join(folder,id,'voice.wav');
  if(!meta||meta.context!==context||!meta.fit||meta.size!==(await stat(path).catch(()=>null))?.size)
    fail('配音已过期或超出时长，请重新试听。');
  return {meta,path};
}
