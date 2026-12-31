import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';

const exec=promisify(execFile);
const round=n=>Math.round(n*1000)/1000;

// Keep numbers and short phrases together, with one timed line on screen.
// The exact same cues drive the burned subtitles and the downloadable SRT.
export function captionCues(rows){
  return rows.flatMap(({start,duration,spokenDuration,caption})=>{
    const text=String(caption||'').replace(/\s+/g,' ').trim();
    if(!text)return [];
    const groups=[];
    let line='';
    for(const token of text.match(/\d+(?:[.:]\d+)?(?:ml|cm|kg|%|元|抽)?|[a-zA-Z]{1,14}|./giu)||[]){
      if([...line+token].length>14&&!/^[，。！？、,.!?:：]$/.test(token)){
        const p=line.search(/[，。！？、,!?：:][^，。！？、,!?：:]{0,9}$/);
        const stop=p>=4?p+1:line.length;
        groups.push(line.slice(0,stop));line=line.slice(stop);
      }
      line+=token;
    }
    if(line)groups.push(line);
    if(groups.length>1&&groups.at(-1).length<=3&&groups.at(-2).length>9&&!/[，。！？、,!?]$/.test(groups.at(-2))){
      const before=groups.at(-2),last=groups.at(-1);
      const split=Math.ceil((before.length+last.length)/2);
      if(!/[\da-zA-Z]/.test(before.slice(split-1,split+1))&&!/^[，。！？、,.!?]/.test(before.slice(split))){
        groups[groups.length-2]=before.slice(0,split);
        groups[groups.length-1]=before.slice(split)+last;
      }
    }
    const span=Math.min(duration,spokenDuration||duration);
    let offset=0;
    return groups.map((part,i)=>{
      const from=round(start+span*offset/text.length);
      offset+=part.length;
      const end=round(start+span*offset/text.length);
      return {from,end,text:part.trim().replace(i<groups.length-1?/[，、,]$/:/$/,'')};
    });
  });
}

export function subtitleFile(cues){
  const stamp=t=>new Date(Math.round(t*1000)).toISOString().slice(11,23).replace('.',',');
  return cues.map(({from,end,text},i)=>(i+1)+'\n'+stamp(from)+' --> '+stamp(end)+'\n'+text+'\n').join('\n');
}

// Isolated local canvas for CJK fonts. No headline, product card or progress bar.
async function layer({image,crop,caption}){
  const c=document.createElement('canvas');
  c.width=1080;c.height=image?1920:140;
  const ctx=c.getContext('2d');
  if(image){
    const img=new Image();
    img.src=image;await img.decode();
    const {x=0,y=0,w=1,h=1}=crop||{};
    const sx=img.width*x,sy=img.height*y,sw=img.width*w,sh=img.height*h;
    // Use the actual edge of the photo instead of a darkened copy behind
    // the subject. Stretch only background samples, never the product.
    const k=Math.min(1080/sw,1920/sh),width=sw*k,height=sh*k;
    const left=(1080-width)/2,top=(1920-height)/2;
    ctx.fillStyle='#f7f7f7';ctx.fillRect(0,0,1080,1920);
    ctx.drawImage(img,sx,sy,sw,sh,left,top,width,height);
    if(top>1||left>1){
      const vertical=top>1;
      const len=vertical?1080:1920;
      const margin=vertical?top:left;
      const edge=reverse=>{
        const pos=Math.round(reverse?(vertical?1920:1080)-margin-2:margin+1);
        const pixels=ctx.getImageData(vertical?0:pos,vertical?pos:0,vertical?len:1,vertical?1:len).data;
        const sample=i=>{
          const values=[[],[],[]];
          for(let j=i;j<i+Math.floor(len*.08);j++)
            for(let c=0;c<3;c++)values[c].push(pixels[j*4+c]);
          return 'rgb('+values.map(v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)]).join(',')+')';
        };
        const gradient=ctx.createLinearGradient(0,0,vertical?len:0,vertical?0:len);
        gradient.addColorStop(0,sample(0));gradient.addColorStop(1,sample(len-Math.floor(len*.08)));
        ctx.fillStyle=gradient;
        const start=reverse?Math.floor((vertical?1920:1080)-margin):0;
        if(vertical)ctx.fillRect(0,start,len,Math.ceil(margin));
        else ctx.fillRect(start,0,Math.ceil(margin),len);
      };
      edge(false);edge(true);
    }
    return c.toDataURL('image/jpeg',.96).split(',')[1];
  }
  ctx.font='600 54px "PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  ctx.strokeStyle='rgba(10,10,10,.86)';ctx.lineWidth=7;
  ctx.shadowColor='rgba(0,0,0,.48)';ctx.shadowBlur=8;ctx.shadowOffsetY=3;
  ctx.strokeText(caption,529,70,900);
  ctx.shadowColor='transparent';ctx.fillStyle='white';ctx.fillText(caption,529,70,900);
  return c.toDataURL('image/png').split(',')[1];
}

export async function renderVertical(cwd,output,parts,ffmpeg,cues=captionCues(parts)){
  const dir=await mkdtemp(join(cwd,'frames-'));
  const run=(...args)=>exec(ffmpeg,['-nostdin','-v','error','-y',...args],{cwd:dir,timeout:180000});
  let browser;
  try{
    browser=await chromium.launch({channel:process.env.REFERENCE_BROWSER_CHANNEL||'msedge',headless:true});
    const page=await browser.newPage({offline:true});
    const files=[];
    for(const [i,part] of parts.entries()){
      const picture=resolve(cwd,part.sceneFile||part.picture);
      const video=!!part.sceneFile||part.kind==='video';
      const frames=Math.round(part.duration*30);
      const args=[],filters=[];
      if(video){
        args.push('-i',picture);
        const speed=part.speed??1;
        const fade=Math.min(.18,part.duration/2);
        const transition=part.join==='flash'?',fade=t=in:c=white:d='+Math.min(.10,fade):part.join==='fade'?',fade=t=in:d='+fade:'';
        const trim='trim=start='+(part.offset||0)+':duration='+(part.duration*speed)+',setpts=(PTS-STARTPTS)/'+speed+',fps=30'+transition;
        filters.push('[0:v]'+trim+',scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,tpad=stop_mode=clone:stop_duration=0.25[v0]');
      }else{
        const mime=/\.png$/i.test(picture)?'png':/\.webp$/i.test(picture)?'webp':'jpeg';
        const image='data:image/'+mime+';base64,'+await readFile(picture,'base64');
        const jpg=await page.evaluate(layer,{image,crop:part.crop});
        await writeFile(join(dir,'photo.jpg'),Buffer.from(jpg,'base64'));
        args.push('-i','photo.jpg');
        const zoom=part.layout==='detail'?'1.04+0.08*on/'+frames:
          part.key==='hookB'||i===parts.length-1||i%2?'1.05-0.05*on/'+frames:'1+0.05*on/'+frames;
        filters.push("[0:v]format=yuv444p,zoompan=z='"+zoom+"':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d="+frames+":s=1080x1920:fps=30,setsar=1[v0]");
      }
      let n=0;
      for(const at of part.glass||[]){
        const file=fileURLToPath(new URL('./effects/shatter.mp4',import.meta.url));
        args.push('-i',file);
        const input=++n;
        filters.push('['+input+':v]scale=1080:1920,format=rgba,colorkey=0x000000:0.045:0.34,setpts=PTS-STARTPTS+'+at+'/TB[glass'+n+']');
        filters.push('[v'+(n-1)+'][glass'+n+']overlay=eof_action=pass:repeatlast=0[v'+n+']');
      }
      for(const cue of cues){
        if(cue.end<=part.start||cue.from>=round(part.start+part.duration))continue;
        const png=await page.evaluate(layer,{caption:cue.text});
        const file='caption'+(++n)+'.png';
        await writeFile(join(dir,file),Buffer.from(png,'base64'));
        args.push('-i',file);
        const begin=Math.max(0,round(cue.from-part.start)),end=round(cue.end-part.start);
        filters.push('[v'+(n-1)+']['+n+":v]overlay=0:1440:enable='gte(t,"+begin+")*lt(t,"+end+")'[v"+n+']');
      }
      // The concat demuxer copies the first segment's codec parameters.
      // Normalize full-range product stills and limited-range clips before joining.
      filters.push('[v'+n+']scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709[normalized]');
      const name='part-'+i+'.mp4';
      await run(...args,'-filter_complex',filters.join(';'),'-map','[normalized]','-an','-frames:v',String(frames),
        '-pix_fmt','yuv420p','-c:v','libx264','-crf','18','-preset','veryfast','-threads','4',name);
      files.push("file '"+name+"'");
    }
    await writeFile(join(dir,'parts.txt'),files.join('\n'));
    await run('-f','concat','-safe','1','-i','parts.txt','-an','-c:v','copy','-movflags','+faststart',resolve(cwd,output));
  }finally{
    await browser?.close().catch(()=>{});
    await rm(dir,{recursive:true,force:true});
  }
}
