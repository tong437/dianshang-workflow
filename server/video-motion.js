import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function shotDesign(scene){
  const t=scene.caption+' '+(scene.direction||'');
  const hanging=/挂抽|悬挂.*纸|挂式抽/.test(scene.productLabel);
  const frames=[
    [/抽屉|放弃悬挂/,'drawer','换个位置'],
    [/碰倒|太低|碰到|手背|水龙头/,'low','留出抽取空间'],
    [/高于|抬手|踮脚|伸手|够得到/,'high','试试顺手的高度'],
    [/挂钩|贴墙|墙面/,'hook','先看挂点'],
    [/挂哪|位置|台面|挂位/,'place','先找日常站位']
  ];
  const match=hanging&&(frames.find(([pattern])=>pattern.test(scene.caption))||frames.find(([pattern])=>pattern.test(t)));
  const title=scene.key.startsWith('hook')?scene.caption.replace(/[。！]$/,''):
    match?.[2]||scene.caption.split(/[，。！？、；]/).filter(Boolean).sort((a,b)=>Math.min(b.length,10)-Math.min(a.length,10))[0]?.slice(0,14)||scene.label;
  return {title,room:match?.[1]||'',mode:scene.motion};
}

// Runs on an isolated, offline canvas. A product photograph stays a photograph.
// The illustrated environment, moving props and callouts are drawn for each frame.
async function initCanvas(data){
  const canvas=document.createElement('canvas');
  canvas.width=1080;canvas.height=1920;
  const c=canvas.getContext('2d',{alpha:false});
  const image=new Image();
  image.src=data;
  await image.decode();
  const navy='#092853',blue='#1351d3',aqua='#7cebd9',white='#ffffff';
  const text=(s,x,y,size,color=navy,weight=650,max=960,align='left')=>{
    c.fillStyle=color;c.textAlign=align;c.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText(s,x,y,max);
  };
  const rounded=(x,y,w,h,r,color)=>{
    c.beginPath();c.roundRect(x,y,w,h,r);if(color){c.fillStyle=color;c.fill();}
  };
  const path=(points,fill,stroke,width=4)=>{
    c.beginPath();for(const [i,p] of points.entries()) i?c.lineTo(...p):c.moveTo(...p);
    if(fill){c.closePath();c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  };
  const oval=(x,y,w,h,color)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,2*Math.PI);c.fill();
  };
  const grad=(x,y,w,h,a,b)=>{
    const g=c.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g;
  };
  const ease=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
  const picture=(crop,x,y,w,h,z=1,u=.5,v=.5,r=28)=>{
    const sx=(crop?.x||0)*image.width,sy=(crop?.y||0)*image.height;
    const sw=(crop?.w||1)*image.width,sh=(crop?.h||1)*image.height;
    const scale=Math.min(w/sw,h/sh),dw=sw*scale,dh=sh*scale;
    const left=x+(w-dw)/2,top=y+(h-dh)/2;
    c.save();rounded(left,top,dw,dh,r);c.clip();
    c.drawImage(image,sx,sy,sw,sh,left-(z-1)*dw*u,top-(z-1)*dh*v,dw*z,dh*z);
    c.restore();
  };
  function room(mode,t){
    const wrong=mode==='low',drawer=mode==='drawer';
    const pull=ease((t-.12)*2.1),shift=ease((t-.18)*1.8);
    const packY=wrong?258:mode==='high'?236-185*shift:78;
    c.save();
    rounded(66,445,948,885,52);c.clip();
    c.translate(66,445);c.translate(-20*t,-25*t);c.scale(1+.045*t,1+.045*t);
    rounded(0,0,975,930,0,grad(0,0,700,800,'#c5dfed','#f4f8ee'));
    for(let i=0;i<7;i++){
      rounded(i*164-46,0,3,880,0,'#ffffff98');rounded(0,i*164-45,1060,3,0,'#ffffff98');
    }
    path([[0,10],[520,0],[0,640]],'#ffffed51');
    path([[60,750],[680,0],[790,0],[90,860]],'#ffffed5e');
    // The worktop, cabinet and drawer share one perspective.
    path([[0,613],[974,613],[974,754],[0,754]],grad(0,608,0,150,'#e8c7a2','#fff0d5'));
    rounded(0,754,1000,140,0,'#9e6346');
    rounded(0,760,1000,155,0,'#e9aa77');
    for(let i=0;i<44;i++)path([[i*25,614],[i*25-110,751]],null,'#95543213',1.7);
    const d=drawer?shift:0;
    path([[157,767],[794,767],[800+70*d,780+50*d],[155-70*d,780+50*d]],'#754331');
    if(drawer)rounded(258-50*d,767,333,53*d,10,'#f7fff9');
    rounded(150-70*d,774+50*d,650+140*d,140,8,'#fac891');
    rounded(398,798+50*d,145,15,6,'#985535');
    // A cylindrical cup with a moving contact shadow and a hinged tilt.
    const tip=wrong?ease((t-.55)*4)*.24:0;
    oval(549,690,143,23,'#6c55452a');
    c.save();c.translate(483,681);c.rotate(tip);
    rounded(45,-123,100,96,39,'#dc762e');rounded(65,-104,59,56,22,'#f8debd');
    rounded(-87,-160,180,164,27,grad(-88,0,180,0,'#ffcc87','#df712e'));
    oval(3,-148,90,21,'#fff0ba');oval(3,-148,79,15,'#b74b19');
    c.restore();
    // A simple ceramic planter and stems.
    oval(825,650,93,18,'#62482629');
    for(let i=0;i<7;i++){
      c.save();c.translate(816,562);c.rotate((i-3)*.37+.024*Math.sin(i+6*t));
      rounded(-3,-134,6,154,2,'#3b7661');oval(0,-137,23,60,i%2?'#629f74':'#276c61');c.restore();
    }
    rounded(749,529,140,124,26,grad(740,0,135,0,white,'#93c2ca'));oval(819,535,69,13,'#578187');
    if(!drawer){
      c.save();c.translate(346,packY);
      const paper=44+(wrong?105:181)*pull;
      rounded(-81,176,205,paper,10,'#123d5219');
      path([[-81,173],[80,173],[78,182+paper],[-12,194+paper],[-91,184+paper]],grad(0,177,0,paper,'#b4d5df',white));
      path([[0,185],[0,paper+188]],null,'#dceaf5',2);
      oval(0,0,21,21,'#7399aa');oval(-4,-5,16,16,white);
      path([[-100,60],[0,0],[100,60]],null,navy,7);
      rounded(-133,57,278,151,20,'#27487027');
      rounded(-145,46,278,149,18,grad(-114,40,220,155,'#277beb','#123eac'));
      rounded(-145,153,278,42,12,'#143994');rounded(-95,177,182,9,4,navy);
      path([[-117,77],[-103,91],[-78,65]],null,aqua,7);
      text('挂抽',-52,123,38,white,650);
      const marker=wrong?'#df572d':'#008776';
      const y=180+paper;
      path([[182,200],[182,y],[169,y-15],[182,y],[195,y-15]],null,marker,7);
      if(wrong&&pull>.7){
        c.lineWidth=7;c.strokeStyle='#fc632b';
        c.beginPath();c.arc(79,280,47+10*Math.sin(13*t),0,Math.PI*2);c.stroke();
      }
      c.restore();
    }
    const note=drawer?'抽屉备选':wrong?'避开杯口':mode==='high'?'抬高挂点':mode==='hook'?'墙面能挂吗？':'模拟取纸';
    rounded(628,65,252,72,36,wrong?'#ffdaae':'#f8fffe');
    text(note,754,114,33,navy,650,225,'center');
    c.restore();
  }
  function words(s,max){
    const rows=[];
    while(s.length>max){
      let cut=Math.min(max,Math.ceil(s.length/Math.ceil(s.length/max)));
      const idx=s.slice(0,max).search(/[，。？！、]/);
      if(idx>=cut-4&&s.length-idx<=max+1)cut=idx+1;
      if(/[，。？！、]/.test(s[cut]))cut++;
      rows.push(s.slice(0,cut));s=s.slice(cut);
    }
    if(s)rows.push(s);
    return rows;
  }
  window.draw=(s,i,n)=>{
    const t=i/n,travel=ease(t),intro=ease(i/11);
    const illustrated=s.motion==='illustration'&&s.design.room&&s.key!=='middle';
    const dark=s.key==='hookB'||s.key==='close';
    const fg=dark?white:navy;
    c.fillStyle=dark?grad(0,0,940,1680,'#071c47','#1141a0'):grad(0,0,960,1600,'#edf8ff','#c8e6ff');
    c.fillRect(0,0,1080,1920);
    oval(962-180*travel,883,650,704,dark?'#2068ca60':'#dbf8ed');
    oval(38+157*t,1020,430,458,dark?'#647bf133':'#80bbff3a');
    rounded(72,121,14,45,7,dark?aqua:blue);
    text(s.productLabel,106,158,36,fg,650,600);
    text(String(s.index+1).padStart(2,'0')+'  /  '+String(s.count).padStart(2,'0'),978,158,34,fg,550,168,'right');
    const title=words(s.design.title,11);
    c.save();c.globalAlpha=.4+.6*intro;c.translate(0,23*(1-intro));
    title.slice(0,2).forEach((line,j)=>text(line,66,(title.length>1?281:338)+96*j,title.length>1?81:90,fg,780,922));
    c.restore();
    if(s.sceneFile){
      rounded(66,406,948,958,34,'#09192d');
      picture(s.crop,695,567,300,355,1,0,0,20);
      text('商品主图',845,966,31,white,500,260,'center');
      text('AI 场景',845,1100,35,aqua,600,270,'center');
    }else if(illustrated)room(s.design.room,t);
    else if(s.motion==='photo'&&s.index===2&&s.index<s.count-1){
      // A moving inspection window relates the close-up to the full product.
      c.save();rounded(64,414,944,924,48,navy);
      rounded(92,452,888,855,30);c.clip();
      const x=(s.crop?.x||0)*image.width,y=(s.crop?.y||0)*image.height;
      const w=(s.crop?.w||1)*image.width,h=(s.crop?.h||1)*image.height;
      const source=Math.min(w,h)*.64;
      const sx=x+(w-source)*(.16+.66*travel),sy=y+(h-source)*(.08+.34*travel);
      c.drawImage(image,sx,sy,source,source,92,452,888,888);c.restore();
      rounded(135,494,217,63,31,navy);text('包装局部',243,537,30,white,650,188,'center');
      rounded(718,1012,216,252,18,white);
      picture(s.crop,726,1020,200,236,1,.5,.5,12);
      const scale=Math.min(200/w,236/h);
      c.lineWidth=5;c.strokeStyle=aqua;
      c.strokeRect(826+(sx-x-w/2)*scale,1138+(sy-y-h/2)*scale,source*scale,source*scale);
    }else if(s.motion==='photo'&&s.index===3&&s.index<s.count-1&&s.design.room==='high'){
      const up=195*ease((t-.16)*1.7);
      rounded(63,411,948,933,48,navy);
      for(let j=0;j<28;j++){
        const yy=499+27*j;
        rounded(116,yy,j%5?22:57,3,1,'#a6dbff');
      }
      rounded(229,692-up,531,593,24,white);
      picture(s.crop,238,701-up,513,575,1,.5,.5,19);
      const end=945-up;
      path([[854,1088],[854,end],[826,end+30],[854,end],[882,end+30]],null,aqua,10);
      text('向上',851,692-up,37,aqua,650,140,'center');
      text('示意',851,739-up,37,white,650,140,'center');
    }else{
      c.save();
      c.shadowColor='#0b408c27';c.shadowBlur=46;c.shadowOffsetY=26;
      rounded(88,405,902,968,52,'#ffffffee');c.restore();
      const z=s.key==='hookB'?1.36-.33*travel:s.key==='close'?1.13-.13*travel:s.layout==='detail'?1.08+.17*travel:1+.08*travel;
      picture(s.crop,103,420,872,938,z,s.index%2?.7-.4*t:.28+.41*t,.38,42);
      {
        const x=79,y=1240-14*Math.sin(t*4);
        oval(x,y,31,31,aqua);oval(x-9,y-11,8,8,'#ffffffaa');
      }
    }
    const spoken=words(s.caption,16);
    const pos=Math.min(spoken.length-1,Math.floor((i/30)/Math.max(1,s.spokenDuration||s.duration)*spoken.length));
    spoken.forEach((line,j)=>{
      const active=pos===j;
      text(line,70,spoken.length>2?1460+j*74:1482+j*81,spoken.length>2?52:57,
        active?(dark?aqua:blue):fg,active?720:550,923);
    });
    const name=s.sceneFile?'AI 生成场景':illustrated?'挂位动画示意':'商品图展示';
    text(name+'   ·   '+(s.previewOnly?'审片草稿，授权待核实':'审片草稿'),73,1735,30,dark?'#cfddfb':'#45637b',500,910);
    rounded(72,1782,911,8,4,dark?'#ffffff44':'#9dbada');
    rounded(72,1782,911*(s.index+t)/s.count,8,4,dark?aqua:blue);
    return canvas.toDataURL('image/jpeg',.93).split(',')[1];
  };
}

async function encode(cwd,output,parts,ffmpeg,page){
  const args=['-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate','30','-i','pipe:0'];
  const layers=[];
  let final='0:v',i=0;
  for(const part of parts.filter(p=>p.sceneFile)){
    args.push('-i',part.sceneFile);
    i++;
    layers.push('['+i+':v]scale=522:928:force_original_aspect_ratio=decrease,pad=522:928:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,tpad=stop_mode=clone:stop_duration=20,trim=duration='+part.duration+',setpts=PTS-STARTPTS+'+part.start+'/TB[l'+i+']');
    layers.push('['+final+'][l'+i+']overlay=92:420:eof_action=pass:enable=between(t\\,'+part.start+'\\,'+(part.start+part.duration)+')[o'+i+']');
    final='o'+i;
  }
  if(layers.length)args.push('-filter_complex',layers.join(';'),'-map','['+final+']');
  args.push('-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-preset','veryfast','-threads','3',output);
  const child=spawn(ffmpeg,args,{cwd,stdio:['pipe','ignore','pipe'],timeout:360000});
  let log='';
  child.stderr.on('data',b=>{log=(log+b).slice(-700);});
  const exit=new Promise(resolve=>{
    child.on('error',()=>resolve(-1));child.on('close',resolve);
  });
  child.stdin.on('error',()=>{});
  try{
    for(const part of parts){
      const bytes=await readFile(join(cwd,part.picture));
      const mime=part.picture.endsWith('.png')?'png':part.picture.endsWith('.webp')?'webp':'jpeg';
      await page.evaluate(initCanvas,'data:image/'+mime+';base64,'+bytes.toString('base64'));
      const n=Math.round(part.duration*30);
      const scene={...part,design:shotDesign(part)};
      for(let i=0;i<n;i+=4){
        const frames=await page.evaluate(({scene,i,n})=>
          Array.from({length:Math.min(4,n-i)},(_,k)=>window.draw(scene,i+k,n)),{scene,i,n});
        const buffer=Buffer.concat(frames.map(f=>Buffer.from(f,'base64')));
        await new Promise((resolve,reject)=>child.stdin.write(buffer,e=>e?reject(e):resolve()));
      }
    }
    child.stdin.end();
    if(await exit!==0)throw Error(log||'编码未完成');
  }finally{
    if(child.exitCode===null)child.kill();
  }
}

export async function renderMotion(cwd,output,parts,ffmpeg){
  const browser=await chromium.launch({channel:process.env.REFERENCE_BROWSER_CHANNEL||'msedge',headless:true});
  try{
    const page=await browser.newPage({offline:true});
    await encode(cwd,output,parts,ffmpeg,page);
  }finally{await browser.close();}
}
