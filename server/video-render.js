import { captionCues,renderVertical,subtitleFile } from './vertical-video.js';
import { renderMotion } from './video-motion.js';
import { chromium } from 'playwright-core';
import { access, copyFile, writeFile, rename } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, delimiter } from 'node:path';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import bundledFfmpeg from 'ffmpeg-static';
import { videoTimeline } from '../dist/video-plan.js';

const execute = promisify(execFile);
const html = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const snippet = value => html(value).replace(/\r?\n/g, '<br>');

export async function ffmpegPath() {
  const candidates = [process.env.WORKBENCH_FFMPEG, bundledFfmpeg,
    ...String(process.env.PATH || '').split(delimiter).filter(Boolean).map(dir => join(dir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'))];
  for (const path of candidates.filter(Boolean)) {
    try { await access(path, constants.X_OK); return path; } catch {}
  }
  throw new Error('本机没有可运行的 FFmpeg，视频工具暂不可用。');
}

export async function inspectClip(file) {
  const ffmpeg = await ffmpegPath();
  let stderr = '';
  try {
    await execute(ffmpeg, ['-hide_banner', '-i', file], { timeout: 12_000, maxBuffer: 1_000_000 });
  } catch (error) { stderr = String(error.stderr || ''); }
  const streams = stderr.split('\n').filter(line => /^\s*Stream #/.test(line));
  const video = streams.find(line => / Video: /.test(line));
  const frame = video?.match(/(?:, |\s)(\d{2,5})x(\d{2,5})(?:[, \[])/);
  const match = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  return { video: Boolean(video), audio: streams.some(line => / Audio: /.test(line)),
    codec: video?.match(/Video:\s*([^ ,]+)/)?.[1] || '', width: frame ? Number(frame[1]) : 0, height: frame ? Number(frame[2]) : 0,
    duration: match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : 0 };
}

export function compositionHtml(scenes, length = 15, draft = false) {
  const tracks = scenes.map(({ key, start, duration, kind, picture, caption, offset = 0, spokenDuration, layout, productLabel, label:purpose }) => {
    const timing = `data-start="${start}" data-duration="${duration}"`;
    const captionTiming = `data-start="${start}" data-duration="${Math.min(duration, spokenDuration || duration)}"`;
    if(kind==='text') return `<section class="clip rehearsal" id="text-${key}" ${timing} data-track-index="0"><small>${html(productLabel)} · ${html(purpose)}</small><strong>${html(caption)}</strong><div></div><aside>文字预演 · 待补商品画面</aside></section>`;
    const frame = layout||'';
    const style = draft && !frame && key === 'hookB' && kind === 'image' ? 'style="transform:scale(1.10)"' : '';
    const tag = kind === 'image'
      ? `<img class="clip visual ${frame}" id="picture-${key}" ${timing} data-track-index="0" ${style} src="${html(picture)}">`
      : `<video class="clip visual ${frame}" id="picture-${key}" ${timing} data-track-index="0" data-media-start="${offset}" muted playsinline src="${html(picture)}"></video>`;
    return tag + `<div class="clip caption" id="caption-${key}" ${captionTiming} data-track-index="1"><span>${snippet(caption)}</span></div>`;
  }).join('\n');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${draft?'介绍草稿':'成片预览'}</title><style>
    html,body { margin:0; width:1080px; height:1920px; background:#161716; }
    #main { position:relative; width:1080px; height:1920px; overflow:hidden; }
    .rehearsal { position:absolute; inset:0; background:linear-gradient(150deg,#183e4a,#10233b 69%); padding:490px 160px 250px 84px; font-family:"PingFang SC",sans-serif; color:white; }
    .rehearsal small,.rehearsal aside { color:#a6e6d5; font-size:36px; line-height:1.5; }
    .rehearsal strong { display:block; font-size:76px; line-height:1.42; text-wrap:balance; margin:58px 0; overflow-wrap:anywhere; }
    .rehearsal div { width:160px;height:9px;background:#a6e6d5;margin-bottom:42px }
    .visual { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
    .caption { position:absolute; left:64px; right:86px; bottom:355px; text-align:center; z-index:2;
      font:600 54px/1.34 "PingFang SC","Noto Sans CJK SC",sans-serif; color:white; text-wrap:balance;
      -webkit-text-stroke:7px #111d; paint-order:stroke fill; text-shadow:0 3px 8px #0009; }
  </style></head><body><main id="main" data-composition-id="main" data-width="1080" data-height="1920" data-start="0" data-duration="${length}">
  ${tracks}</main></body></html>`;
}

export function renderSubtitles(plan, variant) {
  if(plan.item)return subtitleFile(captionCues(videoTimeline(variant,plan).map(s=>({...plan.shots[s.key],...s}))));
  const stamp = sec => {
    const ms = Math.round(sec * 1000);
    const seconds = Math.floor(ms / 1000);
    return '00:' + String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2, '0') + ',' + String(ms % 1000).padStart(3, '0');
  };
  return videoTimeline(variant, plan).map(({ key, start, duration }, i) => {
    const { caption, spokenDuration } = plan.shots[key];
    return `${i + 1}\n${stamp(start)} --> ${stamp(start + Math.min(duration, spokenDuration || duration))}\n${caption}\n`;
  }).join('\n');
}

// A text rehearsal has no motion source. Encode a single layout per cue.
async function renderRehearsal(cwd,output,parts,ffmpeg){
  const browser=await chromium.launch({channel:process.env.REFERENCE_BROWSER_CHANNEL||'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1080,height:1920}});
    const args=[],filters=[];
    for(const [i,part] of parts.entries()){
      const src='rehearsal-'+part.key+'.png';
      const frame=compositionHtml([part],part.duration,true);
      await page.setContent(frame);
      await page.screenshot({path:join(cwd,src)});
      args.push('-loop','1','-framerate','30','-t',String(part.duration),'-i',src);
      filters.push(`[${i}:v]setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v${i}]`);
    }
    filters.push(parts.map((_,i)=>'[v'+i+']').join('')+'concat=n='+parts.length+':v=1:a=0[video]');
    await execute(ffmpeg,['-hide_banner','-loglevel','error','-y',...args,'-filter_complex',filters.join(';'),
      '-map','[video]','-c:v','libx264','-preset','veryfast','-threads','3','-crf','19',output],{cwd,timeout:120000});
  }finally{await browser.close();}
}

export async function renderVideoVersion({ version, directory, assetPath, draftCache }) {
  const ffmpeg = await ffmpegPath();
  const timeline = videoTimeline(version.variant, version.plan);
  const scenes = [];
  for (const slot of timeline) {
    const shot = version.plan.shots[slot.key];
    const picture = version.plan.textOnly ? '' : shot.pictureId + version.assets[shot.pictureId].ext;
    const voice = shot.voiceId + version.assets[shot.voiceId].ext;
    if(picture) await copyFile(assetPath(version.assets[shot.pictureId]), join(directory, picture));
    await copyFile(assetPath(version.assets[shot.voiceId]), join(directory, voice));
    scenes.push({ ...slot, index:scenes.length, count:timeline.length,
      motion:version.plan.motion, previewOnly:version.plan.previewOnly, crop:version.assets[shot.pictureId]?.crop,
      direction:shot.direction, sceneFile:shot.sceneFile, picture, voice, kind: picture?version.assets[shot.pictureId].kind:'text', caption: shot.caption,
      spokenDuration: shot.spokenDuration, layout: shot.layout, productLabel: version.plan.productLabel });
  }
  async function renderPicture(cwd, output, parts, length, isDraft) {
    await writeFile(join(cwd,'index.html'),compositionHtml(parts,length,isDraft));
    if(parts.every(s=>s.kind==='text'))return renderRehearsal(cwd,output,parts,ffmpeg);
    if(version.plan.motion==='illustration')return renderMotion(cwd,output,parts,ffmpeg);
    return renderVertical(cwd,output,parts,ffmpeg);
  }
  const total = Math.round(scenes.reduce((seconds,s)=>seconds+s.duration,0)*1000)/1000;
  if (draftCache) {
    // Cache the unchanged tail and each hook independently; a revision only redraws its hook.
    const opening = scenes[0].duration;
    const jobs = [[scenes.slice(0, 1), opening, 'opening'], [scenes.slice(1).map(part => ({ ...part, start: Math.round((part.start - opening) * 1000) / 1000 })), Math.round((total-opening)*1000)/1000, 'shared']];
    for (const [parts, length, dst] of jobs) {
      const hash = createHash('sha256').update(JSON.stringify(['vertical-picture-v5', parts, length])).digest('hex').slice(0, 32);
      const name = hash + '.mp4';
      const cached = join(draftCache, name);
      try { await access(cached); }
      catch {
        const staging = hash + '-rendering.mp4';
        await renderPicture(draftCache, staging, parts, length, true);
        await rename(join(draftCache, staging), cached);
      }
      await copyFile(cached, join(directory, dst + '.mp4'));
    }
    await writeFile(join(directory, 'parts.txt'), "file 'opening.mp4'\nfile 'shared.mp4'\n");
    await execute(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '1', '-i',
      'parts.txt', '-map', '0:v:0', '-an', '-c:v', 'copy', 'picture.mp4'], { cwd: directory, timeout: 60_000 });
    await writeFile(join(directory, 'index.html'), compositionHtml(scenes, total, true));
  } else {
    await renderPicture(directory, 'picture.mp4', scenes, total, false);
  }
  const audioArgs = scenes.flatMap(scene => ['-i', scene.voice]);
  const filters = scenes.map((scene, i) =>
    `[${i + 1}:a]aformat=sample_rates=48000:channel_layouts=stereo,apad,atrim=duration=${scene.duration},asetpts=PTS-STARTPTS[a${i}]`)
    .concat(scenes.map((_,i)=>'[a'+i+']').join('')+'concat=n='+scenes.length+':v=0:a=1[voice]').join(';');
  try {
    await execute(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', 'picture.mp4', ...audioArgs,
      '-filter_complex', filters, '-map', '0:v:0', '-map', '[voice]', '-c:v', 'copy', '-c:a', 'aac',
      '-b:a', '160k', '-t', String(total), '-movflags', '+faststart', 'final.mp4'],
    { cwd: directory, timeout: 90_000, maxBuffer: 1_000_000 });
  } catch (error) {
    console.error('video audio merge:', String(error.stderr || '').slice(-1200));
    throw new Error('口播合成失败，请检查录音是否可正常播放。');
  }
  const output = await inspectClip(join(directory, 'final.mp4'));
  if (!output.audio || output.width !== 1080 || output.height !== 1920 || Math.abs(output.duration - total) > 0.12) {
    throw new Error('输出未通过时长、分辨率和音轨检查。');
  }
  await writeFile(join(directory, 'captions.srt'), version.plan.textOnly?renderSubtitles(version.plan, version.variant):subtitleFile(captionCues(scenes)));
}
