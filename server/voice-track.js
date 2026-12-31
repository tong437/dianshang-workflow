import {infer} from './reference-inference.js';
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

// A cut is safe only at a detected pause between matching spoken clauses.
// A missing ASR model, edited wording or uncertain boundary keeps the WAV intact.
export function seedTiming(rows,speech,seconds,pauses){
  if(!rows?.length||!speech?.length||!Number.isFinite(seconds))return null;
  const clauses=[];
  let previous=0;
  for(const s of speech){
    if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<previous||s.end<=s.start||s.end>seconds+.1)return null;
    clauses.push(s);
    previous=s.end;
  }
  function boundary(i){
    const a=clauses[i-1].end,b=clauses[i].start;
    if(!pauses)return round((a+b)/2);
    // A breath may occupy the midpoint between ASR phrases. Split only
    // inside a measured quiet interval, preferably before the next breath.
    const gaps=pauses.map(p=>[Math.max(a-.05,p.from),Math.min(b+.05,p.end)])
      .filter(([start,end])=>end-start>=.08).sort((x,y)=>(y[1]-y[0])-(x[1]-x[0]));
    return gaps.length?round((gaps[0][0]+gaps[0][1])/2):null;
  }
  let cursor=0;
  const parts=[];
  for(const row of rows){
    const target=letters(row.line);
    const start=cursor;
    let heard='';
    while(cursor<clauses.length&&heard.length<target.length){
      heard+=letters(clauses[cursor++].text);
      if(heard.length===target.length-1&&target.includes(heard))break;
    }
    if(cursor===start||!target||Math.abs(heard.length-target.length)>1)return null;
    const similar=[...heard].filter((c,i)=>target.slice(Math.max(0,i-1),i+2).includes(c)).length;
    if(similar<target.length*.8)return null;
    const first=clauses[start];
    if(start&&first.start-clauses[start-1].end<.16)return null;
    const from=start?parts.at(-1).end:0;
    const end=cursor<clauses.length?boundary(cursor):seconds;
    if(end==null)return null;
    const duration=row.end-row.start;
    if(!(duration>0)||end-from>duration*1.12)return null;
    const tempo=Math.max(.88,round((end-from)/(duration-.08)));
    const offset=round(row.start+Math.max(0,duration-(end-from)/tempo)*.35);
    parts.push({from,end,tempo,offset,text:row.line});
  }
  return cursor===clauses.length?parts:null;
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
  async function importSeed(folder,context,board,job,source){
    if(job.state!=='ready'||!job.text||!job.id)fail('请选用已完成的小悠配音。');
    const total=board.total;
    const bytes=await readFile(source);
    const id=digest(['seed-v2',context,total,job.id,job.text,createHash('sha256').update(bytes).digest('hex')]);
    return cached(folder,id,async(dir,dest)=>{
      const wav=join(dir,'take.wav');
      await writeFile(wav,bytes);
      const info=await inspectClip(wav);
      if(!info.audio||info.video||!info.duration||info.duration>300)fail('配音文件异常。');
      const ffmpeg=await ffmpegPath();
      const matches=letters(job.text)===letters(board.rows.map(r=>r.line).join(''));
      const speech=matches?await infer(dir,ffmpeg,wav,info.duration,true,[]).then(r=>r.speech).catch(()=>null):null;
      const pauses=[];
      if(speech?.length){
        const {stderr}=await run(ffmpeg,['-nostdin','-hide_banner','-i',wav,'-af','silencedetect=n=-40dB:d=0.08','-f','null','-'],{timeout:20000});
        for(const m of stderr.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g))
          pauses.push({from:Number(m[1])-Number(m[2]),end:Number(m[1])});
      }
      const parts=seedTiming(board.rows.filter(r=>letters(r.line)),speech,info.duration,pauses);
      const cues=[];
      const segments=[];
      if(parts){
        const filters=parts.map(({from,end,tempo,offset,text},i)=>{
          segments.push({start:offset,text});
          for(const cue of timedCues(text,(end-from)/tempo).cues)
            cues.push({...cue,from:round(offset+cue.from),end:round(offset+cue.end)});
          return '[0:a]atrim=start='+from+':end='+end+',asetpts=PTS-STARTPTS,atempo='+tempo+
            ',adelay='+Math.round(offset*1000)+':all=1[a'+i+']';
        });
        filters.push(parts.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+parts.length+':normalize=0,apad=whole_dur='+total);
        await run(ffmpeg,['-nostdin','-v','error','-i',wav,'-filter_complex',filters.join(';'),'-t',String(total),dest],{timeout:30000});
      }else{
        await rename(wav,dest);
        segments.push({start:0,text:job.text});
        cues.push(...timedCues(job.text,info.duration).cues);
      }
      for(const f of ['take.wav','speech.wav'])await rm(join(dir,f),{force:true});
      const seconds=(await inspectClip(dest)).duration;
      return {context,total,seconds,fit:seconds>0&&seconds<=total+.01,exact:false,cues,segments,
        aligned:!!parts,match:job.match,model:'小悠 · Seed Audio 1.5'};
    });
  }
  return {preview,importSeed};
}

export async function readTrack(folder,id,context){
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))fail('请先确认配音。');
  const meta=await readFile(join(folder,id,'meta.json'),'utf8').then(JSON.parse).catch(()=>null);
  const path=join(folder,id,'voice.wav');
  if(!meta||meta.context!==context||!meta.fit||meta.size!==(await stat(path).catch(()=>null))?.size)
    fail('配音已过期或超出时长，请重新试听。');
  return {meta,path};
}
