import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {prepareDraftMedia} from './video-quick-draft.js';
import {ffmpegPath,inspectClip,renderSubtitles} from './video-render.js';
import {buildBoard} from '../dist/ai-board.js';
import {productionPlan} from '../dist/libtv.js';
import {DiscoveryError} from './request-error.js';

const exec=promisify(execFile);
const invalid=message=>new DiscoveryError(400,message);
export function assembleHybrid(state,input){
  const draft=state.storyboard;
  if(!draft?.previewToken||input.previewToken!==draft.previewToken||!Number.isInteger(input.concept)||!draft.concepts[input.concept])
    throw invalid('请刷新并选择当前方案。');
  const board=buildBoard(draft.concepts[input.concept],state.assets,draft.structure);
  const parts=productionPlan(board);
  if(!parts[0]?.parts||parts.length!==6)throw invalid('当前方案没有 30 秒挂抽混剪。');
  const find=(id,kind)=>[...(state.libtvMedia||[]),...state.assets].find(a=>a.id===id&&a.kind===kind&&!a.conflict);
  const pack=find(input.pack,'image'),hero=find(input.hero,'image');
  if(pack?.category!=='单包正面'||!hero||hero.category==='营销海报'||hero.category==='场景末帧')throw invalid('请先裁出单包并选择同款商品图。');
  if(!Array.isArray(input.clips)||input.clips.length!==3||!input.clips[0]||!input.clips[1])throw invalid('请选择开场和抽纸视频。');
  const clips=input.clips.map(id=>{
    if(!id)return null;
    const a=find(id,'video');
    if(!a?.project||a.duration<4.9||a.duration>5.3||!(a.height>a.width))throw invalid('请使用本任务已回收的 5 秒竖屏视频。');
    return a;
  });
  if(new Set(clips.filter(Boolean)).size!==clips.filter(Boolean).length)throw invalid('不同镜头请使用不同片段。');
  const still=state.libtvMedia.find(a=>a.parent===clips[1].id&&a.category==='场景末帧'&&!a.conflict);
  if(!clips[2]&&!still)throw invalid('缺少抽纸片段末帧，请重新回收。');
  const media=[clips[0],clips[1],clips[2]||still,pack,pack,hero];
  if(input.lines!==undefined&&(!Array.isArray(input.lines)||input.lines.length!==6))throw invalid('需要六段口播。');
  const shots={},order=[];
  parts.forEach((part,i)=>{
    const key=i?'part'+i:'hookA';
    if(i)order.push(key);
    const line=input.lines?.[i]??part.voice;
    if(typeof line!=='string'||!line.trim()||line.length>30||/[\r\n]/.test(line))throw invalid('每段口播请填写 1–30 字。');
    shots[key]={pictureId:media[i].id,duration:5,narration:line.trim(),caption:line.trim(),
      label:i===2&&!clips[2]?'抽纸末帧 · 本地挂位示意':part.label};
  });
  return {plan:{title:board.product+' · 台面留白',productLabel:board.product,previewOnly:true,order,shots},
    pictures:Object.fromEntries(media.map(a=>[a.id,a]))};
}

// Draw transparent caption overlays and large stills once. FFmpeg animates the stills.
async function paint({i,src,line,name,video}){
  const canvas=document.createElement('canvas');
  const c=canvas.getContext('2d');
  const setup=scale=>{
    canvas.width=1080*scale;canvas.height=1920*scale;c.scale(scale,scale);
    c.imageSmoothingQuality='high';
  };
  function box(x,y,w,h,r,color){
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  }
  function text(t,x,y,size,fill,weight=650,align='left',width=930){
    c.font=weight+' '+size+'px "PingFang SC", sans-serif';
    c.fillStyle=fill;c.textAlign=align;c.fillText(t,x,y,width);
  }
  function gradient(y,h,a,b){
    const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);
    c.fillStyle=g;c.fillRect(0,y,1080,h);
  }
  const blue='#143964',mint='#a0f2d3',white='#fff';
  let base;
  if(!video){
    const img=new Image();img.src=src;await img.decode();
    setup(2);
    if(i===2){
      const k=Math.max(1080/img.width,1920/img.height);
      c.drawImage(img,(1080-k*img.width)/2,(1920-k*img.height)/2,k*img.width,k*img.height);
    }else{
      gradient(0,1920,i===4?'#103365':'#ecf6ff',i===4?'#2853af':'#bedfff');
      c.fillStyle='#ffffff35';c.beginPath();c.arc(530,993,506,0,Math.PI*2);c.fill();
      const w=i===3?540:i===4?868:952,h=i===5?900:1010;
      const scale=Math.min(w/img.width,h/img.height);
      const dw=img.width*scale,dh=img.height*scale;
      const x=540-dw/2,y=945-dh/2;
      if(i===4){
        c.save();c.beginPath();c.roundRect(118,518,844,866,60);c.clip();
        c.drawImage(img,118,518,844,844*img.height/img.width);c.restore();
      }else{
        c.shadowColor='#07346838';c.shadowBlur=65;c.shadowOffsetY=25;
        box(x-10,y-10,dw+20,dh+20,32,white);c.shadowColor='transparent';
        c.save();c.beginPath();c.roundRect(x,y,dw,dh,24);c.clip();c.drawImage(img,x,y,dw,dh);c.restore();
      }
    }
    base=canvas.toDataURL('image/jpeg',.96).split(',')[1];
  }
  setup(1);
  const dark=i<3||i===4;
  if(i<3){
    gradient(0,430,'#08182c88','#08182c00');
    gradient(1250,670,'#08182c00','#061326bf');
  }
  box(68,102,308,64,32,dark?'#0d263dcc':blue);
  text(i<3?'AI 生成示意':'商品图展示',222,147,34,white,600,'center');
  text('审片稿',987,147,32,dark?white:blue,500,'right');
  const titles=['台面太小，纸放哪？','单手往下抽','先试试伸手的距离','看看这一包','选规格，先看两处','挂在哪儿最顺手？'];
  if(i===1){
    box(653,329,368,111,32,'#0d263dca');
    text(titles[i],837,404,56,white,700,'center',330);
    box(685,425,68,6,3,mint);
  }else if(i<3){
    text(titles[i],72,1420,73,white,750);
    box(74,1450,115,10,5,mint);
  }else{
    text(titles[i],540,311,76,dark?white:blue,750,'center');
    text(i===4?'每包抽数   /   每箱包数':i===3?name:'按家里的空间选规格',540,388,42,dark?mint:blue,550,'center');
  }
  const lines=line.length<=16?[line]:[line.slice(0,Math.ceil(line.length/2)),line.slice(Math.ceil(line.length/2))];
  const split=line.search(/[，。？]/);
  if(lines.length===2&&split>=5&&split<=15&&line.length-split<=17){lines[0]=line.slice(0,split+1);lines[1]=line.slice(split+1);}
  lines.forEach((s,j)=>text(s,540,(i===1?1650:1574)+j*76,55,i<3||i===4?white:blue,650,'center',915));
  for(let j=0;j<6;j++)box(75+156*j,1750,141,7,4,j===i?(dark?mint:blue):(dark?'#ffffff65':'#1439643c'));
  return {base,overlay:canvas.toDataURL().split(',')[1]};
}

export async function renderHybrid({version,selection,directory,path,speech}){
  await mkdir(directory,{recursive:true,mode:0o700});
  const {plan,assets}=await prepareDraftMedia({...selection,original:path,variants:['A'],directory,speech});
  const ffmpeg=await ffmpegPath();
  const run=(...args)=>exec(ffmpeg,['-nostdin','-y','-v','error',...args],{cwd:directory,timeout:120000});
  const browser=await chromium.launch({channel:process.env.REFERENCE_BROWSER_CHANNEL||'msedge',headless:true});
  const list=[];
  try{
    const page=await browser.newPage();
    for(const [i,key] of ['hookA',...plan.order].entries()){
      const shot=plan.shots[key],a=assets[shot.pictureId],voice=assets[shot.voiceId];
      const file=a.id+a.ext,video=a.kind==='video';
      let src='';
      if(!video){
        const jpg='still'+i+'.jpg';
        const {x=0,y=0,w=1,h=1}=a.crop||{};
        await run('-i',file,'-vf','crop=iw*'+w+':ih*'+h+':iw*'+x+':ih*'+y,'-frames:v','1','-q:v','2',jpg);
        src='data:image/jpeg;base64,'+await readFile(join(directory,jpg),'base64');
      }
      const {base,overlay}=await page.evaluate(paint,{i,video,src,line:shot.caption,name:plan.productLabel});
      if(base)await writeFile(join(directory,'base.jpg'),Buffer.from(base,'base64'));
      await writeFile(join(directory,'overlay.png'),Buffer.from(overlay,'base64'));
      const zoom=i%2?'1+0.075*on/150':'1.08-0.08*on/150';
      const filter=video?'fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,tpad=stop_mode=clone:stop_duration=1':
        "zoompan=z='"+zoom+"':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=150:s=1080x1920:fps=30";
      await run('-i',video?file:'base.jpg','-i','overlay.png','-filter_complex',
        '[0:v]'+filter+',setsar=1[v];[v][1:v]overlay=0:0:format=rgb,scale=out_range=tv:out_color_matrix=bt709,format=yuv420p[out]',
        '-map','[out]','-an','-frames:v','150','-colorspace','bt709','-color_range','tv','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-preset','veryfast','-threads','4','-crf','17','part'+i+'.mp4');
      list.push({voice:voice.id+voice.ext});
    }
  }finally{await browser.close();}
  await writeFile(join(directory,'parts.txt'),list.map((_,i)=>"file 'part"+i+".mp4'").join('\n'));
  const audio=list.map((_,i)=>'['+(i+1)+':a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=duration=5,asetpts=PTS-STARTPTS[a'+i+']').join(';')+
    ';'+list.map((_,i)=>'[a'+i+']').join('')+'concat=n=6:v=0:a=1[voice]';
  await run('-f','concat','-safe','1','-i','parts.txt',...list.flatMap(s=>['-i',s.voice]),'-filter_complex',audio,
    '-map','0:v','-map','[voice]','-c:v','copy','-c:a','aac','-b:a','160k','-t','30','-movflags','+faststart','final.mp4');
  const info=await inspectClip(join(directory,'final.mp4'));
  if(!info.audio||info.width!==1080||info.height!==1920||Math.abs(info.duration-30)>.1)throw new Error('成片未通过时长、音轨或尺寸检查。');
  await writeFile(join(directory,'captions.srt'),renderSubtitles(plan,'A'));
  await writeFile(join(directory,'manifest.json'),JSON.stringify({...version,status:'ready',plan,assets,audioSource:'macOS 本地普通话',info},null,2));
}
