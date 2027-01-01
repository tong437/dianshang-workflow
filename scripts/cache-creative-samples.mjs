// Usage: node scripts/cache-creative-samples.mjs <completed CreatorHub job IDs ...>
// Read existing local videos only. No platform requests, retries, or downloads.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {templates} from '../dist/creative-templates.js';
import {sampleDirectory} from '../server/creative-samples.js';
import {ffmpegPath} from '../server/video-render.js';

const ids=process.argv.slice(2);
if(!ids.length||ids.some(id=>!/^\d+$/.test(id)))throw Error('请指定已完成采集的 CreatorHub 任务编号。');
const hub='http://127.0.0.1:4188';
const run=promisify(execFile),ff=await ffmpegPath();
const found=new Set();
await mkdir(sampleDirectory,{recursive:true});
for(const id of ids){
  const url=hub+'/api/collections/'+id+'/contents';
  const response=await fetch(url+'?page=1&page_size=50',{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('本机 CreatorHub 任务不可用。');
  const data=await response.json();
  for(const item of data.items??data){
    const t=templates.find(t=>t.work===item.aweme_id);
    if(!t||found.has(t.id)||item.platform!=='tiktok'||!item.local_exists||!Number.isSafeInteger(item.id))continue;
    for(const [i,b] of t.beats.entries()){
      const file=join(sampleDirectory,t.version+'-'+i);
      await run(ff,['-nostdin','-v','error','-y','-ss',String(b.time),'-i',url+'/'+item.id+'/local-media/0',
        '-map','0:v:0','-an','-frames:v','1','-vf','scale=432:-2','-q:v','2',file+'.tmp.jpg'],{timeout:30000});
      await rename(file+'.tmp.jpg',file+'.jpg');
    }
    // Only the labelled ranges, without the source soundtrack or any tutorial between them.
    const output=join(sampleDirectory,t.version);
    const segments=t.clips.map(([a,b],i)=>'[0:v]trim=start='+a+':end='+b+',setpts=PTS-STARTPTS[v'+i+']');
    const concat=t.clips.map((_,i)=>'[v'+i+']').join('')+'concat=n='+t.clips.length+':v=1:a=0,scale=540:-2[preview]';
    await run(ff,['-nostdin','-v','error','-y','-i',url+'/'+item.id+'/local-media/0','-an','-map_metadata','-1',
      '-filter_complex',[...segments,concat].join(';'),'-map','[preview]','-c:v','libx264','-pix_fmt','yuv420p',
      '-movflags','+faststart',output+'.tmp.mp4'],{timeout:45000});
    await rename(output+'.tmp.mp4',output+'.mp4');
    console.log(t.name,t.beats.length+' 帧');
    found.add(t.id);
  }
}
for(const t of templates)if(!found.has(t.id))console.warn(t.name+' · 任务前 50 条中未找到本地视频，已有预览保留。');
