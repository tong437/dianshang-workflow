import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {motionTrace} from './creative-frames.js';
import {DiscoveryError} from './request-error.js';
import {joins,effects,scores} from '../dist/creative-finish.js';

const exec=promisify(execFile);
const round=n=>Math.round(n*1000)/1000;
const audioFile=name=>fileURLToPath(new URL('./audio/'+name+'.m4a',import.meta.url));

// Keep the output length fixed. Sync dialogue and a teaser's source are locked.
export function editSettings(segment,asset,change,replay){
  if(change==null)return {locked:!!(segment.direct||replay)};
  const {offset,speed,join}=change;
  if(segment.direct||replay||!Number.isFinite(offset)||offset<0||!Number.isFinite(speed)||speed<.5||speed>2||
    offset+segment.length*speed>asset.duration+.025||typeof join!=='string'||!Object.hasOwn(joins,join))
    throw new DiscoveryError(400,'精剪时间超出素材、变速不在 0.5–2 倍，或修改了锁定的口播与回放。');
  return {offset,speed,join};
}

export function motionEdit(trace,duration,length){
  const margin=Math.max(0,Math.min(duration-length,length*.35));
  if(margin<.1||!trace.length)return {offset:0,speed:1};
  const levels=trace.slice(1).sort((a,b)=>a-b);
  const floor=Math.max(2,(levels[Math.floor(levels.length*.25)]||0)*1.45);
  const active=trace.flatMap((v,i)=>v>floor?[i/10]:[]);
  if(active.length<2)return {offset:0,speed:1};
  const first=active[0],last=active.at(-1);
  // Prefer the intended opening, remove empty lead-in, include late action
  // when this can be done with modest acceleration.
  const offset=round(Math.min(.32,duration-length,Math.max(0,first-.2)));
  const speed=Math.floor(Math.min(1.35,(duration-offset)/length,Math.max(1,(last+.15-offset)/length))*100)/100;
  return {offset,speed:Math.max(1,speed)};
}

export async function finishCuts(parts,assets,rows,plan,directory,ffmpeg){
  const post=plan.replica?.post||plan.finish;
  for(const [i,part] of parts.entries()){
    const asset=assets[part.id],r=rows.findIndex(row=>row.start<=part.from&&row.start+row.duration>part.from+.001);
    const {locked,speed,offset,join:transition}=part.edit;
    part.join=i?transition??post.shots[r].join:'cut';
    if(locked||speed!=null){
      Object.assign(part,{speed:speed??1,offset:offset??0});
      continue;
    }
    const {stdout}=await exec(ffmpeg,['-nostdin','-v','error','-i',join(directory,asset.id+asset.ext),'-t','16',
      '-vf','fps=10,scale=48:48,format=gray','-f','rawvideo','pipe:1'],{encoding:'buffer',timeout:30000});
    Object.assign(part,motionEdit(motionTrace(stdout),asset.duration,part.duration));
    if(i===parts.length-1&&/跑出|离场|退出|走出/.test(rows[r].direction||'')){
      part.speed=Math.min(1.35,Math.floor(asset.duration/part.duration*100)/100);
      part.offset=round(Math.max(0,asset.duration-part.speed*part.duration-.04));
    }
  }
  return {music:post.music,events:post.shots.flatMap((s,i)=>s.effect==='none'?[]:[{name:s.effect,time:round(rows[i].start+s.at)}])};
}

// Deterministic non-musical foley. Use separate transient envelopes instead of
// looping a sample over every shot. Render the entire effects bus in one pass.
function foley(events,total){
  const rate=48000,buffer=Buffer.alloc(Math.round(total*rate)*2);
  let seed=1245;
  for(const {name,time} of events){
    if(name==='glass'||name==='none'||!Object.hasOwn(effects,name))continue;
    let phase=0,lp=0;
    const seconds={steps:1.28,swish:.39,tap:.15,pop:.21,rustle:.52,siren:2.7}[name];
    for(let i=0;i<rate*seconds;i++){
      const index=(Math.round(time*rate)+i)*2;
      if(index>=buffer.length)break;
      const t=i/rate,u=t/seconds;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const noise=seed/2147483648-1;
      lp+=.16*(noise-lp);
      let x=0;
      if(name==='steps'){
        const b=t%.36;
        x=(.23*Math.sin(2*Math.PI*86*b)+lp*.55)*Math.exp(-36*b);
      }else if(name==='tap')x=(.34*Math.sin(t*1800)+.4*noise)*Math.exp(-49*t);
      else if(name==='rustle')x=(noise-lp)*(.09+.3*Math.sin(105*t)**6)*Math.sin(Math.PI*u);
      else if(name==='swish')x=lp*.86*Math.sin(Math.PI*u)**2;
      else if(name==='pop')x=.52*Math.sin(2*Math.PI*(740*t-1230*t*t))*Math.exp(-24*t);
      else if(name==='siren'){
        phase+=2*Math.PI*(755+214*Math.sin(7*t))/rate;
        x=.155*Math.sin(phase)*Math.sin(Math.PI*u);
      }
      const sample=buffer.readInt16LE(index)+Math.round(19000*x*Math.min(1,i/84,(seconds*rate-i)/240));
      buffer.writeInt16LE(Math.min(32767,Math.max(-32768,sample)),index);
    }
  }
  return buffer;
}

export async function mixFinish({run,directory,finish,total,audio,track,filename}){
  const args=['-i','picture.mp4'],filters=[],labels=[];
  const add=(options,fx)=>{
    const i=labels.length+1;
    args.push(...options);
    filters.push('['+i+':a]'+fx+',aresample=48000,aformat=channel_layouts=stereo[m'+i+']');
    labels.push('[m'+i+']');
  };
  const audible=!!(track||audio.length);
  if(track)add(['-i','voice.wav'],'asetpts=PTS-STARTPTS');
  for(const row of audio){
    const offset=row.native?.offset??0;
    add(['-i',filename(row.native?.id||row.voiceId)],'atrim=start='+offset+':duration='+row.duration+',asetpts=PTS-STARTPTS,adelay='+Math.round(row.start*1000)+':all=1');
  }
  if(finish.music!=='none'&&Object.hasOwn(scores,finish.music)){
    const fade=Math.min(.65,total/3);
    add(['-stream_loop','-1','-i',audioFile(finish.music)],'atrim=duration='+total+',asetpts=PTS-STARTPTS,volume='+(audible ? .105 : .32)+',afade=t=in:d='+fade+',afade=t=out:st='+(total-fade)+':d='+fade);
  }
  for(const e of finish.events.filter(e=>e.name==='glass')){
    add(['-i',audioFile('shatter')],'volume='+(audible ? .24 : .56)+',adelay='+Math.round(e.time*1000)+':all=1');
  }
  if(finish.events.some(e=>e.name!=='glass')){
    await writeFile(join(directory,'effects.pcm'),foley(finish.events,total));
    add(['-f','s16le','-ar','48000','-ac','1','-i','effects.pcm'],'volume='+(audible ? .42 : 1));
  }
  if(!labels.length)return false;
  filters.push(labels.join('')+'amix=inputs='+labels.length+':duration=longest:normalize=0,alimiter=limit=0.91:level=false:latency=true,apad,atrim=duration='+total+'[mix]');
  await run(...args,'-filter_complex',filters.join(';'),'-map','0:v','-map','[mix]','-c:v','copy','-c:a','aac','-b:a','160k',
    '-t',String(total),'-movflags','+faststart','final.mp4');
  return true;
}
