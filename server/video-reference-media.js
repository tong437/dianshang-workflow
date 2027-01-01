import {volumePeaks} from './voice-direction.js';
import { infer } from './reference-inference.js';
import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { ffmpegPath, inspectClip } from './video-render.js';

const exec = promisify(execFile);
const ocrScript = fileURLToPath(new URL('./reference-ocr.swift', import.meta.url));
const maxBytes = 80 * 1024 * 1024;
export const normalizeDouyinWork = value => {
  try {
    const u = new URL(value);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.port ||
        !['www.douyin.com', 'douyin.com', 'm.douyin.com', 'v.douyin.com', 'www.iesdouyin.com'].includes(u.hostname)) return null;
    const path = u.pathname.replace(/\/+$/, '');
    const id = path.match(/^\/(?:share\/)?video\/(\d{10,25})$/)?.[1] || (path === '/jingxuan' ? u.searchParams.get('modal_id') : '');
    if (/^\d{10,25}$/.test(id)) return { id, key: u.hostname + path, url:'https://www.douyin.com/video/' + id };
    if (u.hostname === 'v.douyin.com' && /^\/[A-Za-z0-9_-]{3,40}$/.test(path)) return { id:'', key:u.hostname+path, url:'https://v.douyin.com'+path+'/' };
    return null;
  } catch { return null; }
};
const tidy = text => String(text).normalize('NFKC').replace(/[<>\p{Cc}]/gu, '').replace(/\s+/g, ' ').trim();
const keyOf = text => text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

export function buildFrameEvidence({ duration, cuts, frames, step = 1.25 }) {
  const end = Math.round(duration * 10) / 10;
  const boundaries = [0];
  for (const t of [...cuts].sort((a,b) => a-b)) {
    if (Number.isFinite(t) && t - boundaries.at(-1) >= 0.8 && end - t >= 0.6) boundaries.push(Math.round(t * 10) / 10);
  }
  const counts = new Map();
  const observed = frames.map(({ frame, lines }) => {
    const unique = new Map();
    for (const line of lines) {
      const text = tidy(line).slice(0, 100), key = keyOf(text);
      if ([...key].length >= 3 && /\p{Script=Han}/u.test(key) && !/非真人发声|(?:ai|a)配音/i.test(text)) unique.set(key, text);
    }
    for (const key of unique.keys()) counts.set(key, (counts.get(key) || 0) + 1);
    return { time: frame * step, unique };
  });
  boundaries.push(end);
  return boundaries.slice(0, -1).map((start, i) => {
    const stop = boundaries[i + 1];
    const candidates = new Map();
    for (const { time, unique } of observed) {
      if (time < start || time >= stop) continue;
      for (const [key, text] of unique) {
        if (observed.length >= 6 && counts.get(key) / observed.length >= 0.65) continue;
        const item = candidates.get(key) || { text, count: 0, time };
        item.count++;
        candidates.set(key, item);
      }
    }
    return { start, end: stop, lines: [...candidates.values()]
      .sort((a,b) => b.count - a.count || a.time - b.time || b.text.length - a.text.length).slice(0, 8)
      .sort((a,b) => a.time - b.time).map(x => x.text) };
  });
}

// Use samples strictly inside the shot. A short shot can have fewer than three.
export function windowFrames(start,end,count,step=1.25){
  const first=Math.ceil(start/step),last=Math.min(count,Math.ceil(end/step))-1;
  return first>last?[]:[...new Set([first,Math.floor((first+last)/2),last])];
}

export async function readVideo(file, detailed=false) {
  let info = await inspectClip(file);
  if (!info.video || !info.duration) info = await inspectClip(file);
  if (!info.video || !info.duration) throw new Error('不是可读取的视频');
  const ffmpeg = await ffmpegPath();
  const duration = Math.min(info.duration, detailed?180:90);
  const step = 1.25;
  const dir = dirname(file);
  const args = ['-nostdin', '-hide_banner'];
  const [detected, caption, frameResult] = await Promise.allSettled([
    exec(ffmpeg, [...args, '-i', file, '-t', String(duration), '-an', '-vf', "scale=320:-2,select='gt(scene,0.30)',showinfo", '-f', 'null', '-'], { timeout: 28_000, maxBuffer: 2_000_000 }),
    exec(ffmpeg, [...args, '-loglevel', 'error', '-i', file, '-t', String(duration), '-map', '0:s:0', '-f', 'srt', 'pipe:1'], { timeout: 12_000, maxBuffer: 40_000 }),
    process.platform === 'darwin'||detailed ? (async () => {
      await exec(ffmpeg, [...args, '-loglevel', 'error', '-i', file, '-t', String(duration), '-an',
        '-vf', 'fps=4/5:start_time=0,scale=720:-2', '-q:v', '4', join(dir, 'frame-%03d.jpg')], { timeout: 28_000 });
      const frames = (await readdir(dir)).filter(n => /^frame-\d+\.jpg$/.test(n)).sort().map(n => join(dir, n));
      if(process.platform!=='darwin')return [];
      return JSON.parse((await exec('/usr/bin/swift', [ocrScript, ...frames], { timeout: detailed?140_000:65_000, maxBuffer: 1000000 })).stdout);
    })() : []
  ]);
  const cuts = detected.status === 'fulfilled' ? [...detected.value.stderr.matchAll(/pts_time:(\d+(?:\.\d+)?)/g)].map(x => Number(x[1])).filter(x=>x<duration) : [];
  const frames = frameResult.status === 'fulfilled' ? frameResult.value : [];
  if (!detailed && detected.status !== 'fulfilled' && !frames.length && caption.status !== 'fulfilled') throw new Error('未能检测切点或识别字幕');
  const scenes = buildFrameEvidence({ duration, cuts, frames, step });
  let extra = {};
  if (detailed) {
    // Group very short cuts for review, but keep the original cut times.
    const starts = [0];
    for (const scene of scenes) {
      while (scene.start - starts.at(-1) > 5) starts.push(starts.at(-1)+4);
      if (scene.start - starts.at(-1) >= 2 && duration-scene.start > 1) starts.push(scene.start);
    }
    while (duration - starts.at(-1) > 5) starts.push(starts.at(-1)+4);
    const names = (await readdir(dir)).filter(n=>/^frame-\d+\.jpg$/.test(n)).sort();
    const windows = starts.map((start,i)=>{
      const end=starts[i+1]??duration;
      const indices=windowFrames(start,end,names.length,step);
      return {start,end,indices,lines:[...new Set(scenes.filter(s=>s.start<end&&s.end>start)
        .flatMap(s=>s.end-s.start>5 ? frames.filter(f=>f.frame*step>=start&&f.frame*step<end).flatMap(f=>f.lines) : s.lines))].slice(0,8)};
    });
    const indices=windows.flatMap(w=>w.indices);
    const result=await infer(dir,ffmpeg,file,duration,info.audio,indices.map(i=>names[i])).catch(()=>({}));
    const samples=new Map(indices.map((frame,i)=>[frame,{frame,time:frame*step,...result.vision?.[i],thumb:result.thumbs?.[i]||''}]));
    const peaks=info.audio?await exec(ffmpeg,[...args,'-loglevel','error','-i',file,'-t',String(duration),
      '-vn','-ar','16000','-ac','1','-f','s16le','pipe:1'],{encoding:'buffer',timeout:15000,maxBuffer:6500000})
      .then(({stdout})=>volumePeaks(stdout)).catch(()=>[]):[];
    extra={peaks,speech:result.speech||[],speechAvailable:Array.isArray(result.speech),visionAvailable:!!result.vision?.length,
      windows:windows.map(({indices,...w})=>{
        const frames=indices.map(i=>samples.get(i));
        const middle=frames[Math.floor(frames.length/2)];
        const visual=frames.find(f=>f.visual&&f.visual!=='未确定')?.visual;
        return {...w,...middle,visual:visual||middle?.visual||'',frames};
      })};
  }
  return {
    ...extra, duration, fullDuration: info.duration, hasAudio: info.audio, sampledFrames: frames.length,
    cutScan: detected.status === 'fulfilled',
    scenes,
    transcript: caption.status === 'fulfilled' ? caption.value.stdout.trim().slice(0, 8000) : ''
  };
}

const playable = value => {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      (/(^|\.)douyinvod\.com$/.test(u.hostname) || (u.hostname === 'www.douyin.com' && /^\/aweme\/v1\/(web\/)?play\//.test(u.pathname)));
  } catch { return false; }
};

export function getDouyinVideoCandidates(payload, expectedId) {
  const item = payload?.aweme_detail;
  if (!expectedId || payload?.status_code !== 0 || String(item?.aweme_id) !== expectedId) return [];
  const video = item?.video;
  if (!video) return [];
  const rates = (Array.isArray(video.bit_rate) ? video.bit_rate : [])
    .map(rate=>rate?.play_addr).filter(addr=>addr && (!addr.data_size || addr.data_size<=maxBytes))
    .sort((a,b)=>Math.abs((a.height||a.width||720)-720)-Math.abs((b.height||b.width||720)-720));
  const urls = [...rates,video.play_addr,video.play_addr_h264,video.play_addr_265]
    .flatMap(a=>Array.isArray(a?.url_list) ? a.url_list : []).filter(playable);
  return [...new Set(urls)].slice(0,8);
}

async function followMedia(url, transport) {
  for (let i=0;i<=4;i++) {
    if (!playable(url)) return null;
    const result = await transport(url,{headers:{referer:'https://www.douyin.com/'}, redirect:'manual',signal:AbortSignal.timeout(25_000)});
    if (![301,302,303,307,308].includes(result.status)) return result;
    const location = result.headers.get('location');
    await result.body?.cancel();
    if (!location) return null;
    url = new URL(location,url).href;
  }
  return null;
}

const launchBrowser = () => chromium.launch({
  channel:process.env.REFERENCE_BROWSER_CHANNEL || process.env.BUYIN_BROWSER_CHANNEL || 'msedge',
  headless:true, timeout:12_000
});

async function readWorkFromBrowser(target, launch) {
  const browser = await launch();
  try {
    const page = await browser.newPage({locale:'zh-CN',viewport:{width:1280,height:900}, acceptDownloads:false});
    let wake, denied = false;
    const details = new Promise(resolve=>{wake=resolve;});
    page.on('response', async response=>{
      try {
        const u = new URL(response.url());
        if (u.origin!=='https://www.douyin.com' || u.pathname.replace(/\/$/,'')!=='/aweme/v1/web/aweme/detail' ||
            u.searchParams.get('aweme_id')!==target.id) return;
        if ([401,403,429].includes(response.status())) denied = true;
        if (!response.ok()) return;
        const payload = await response.json();
        const urls = getDouyinVideoCandidates(payload,target.id);
        if (urls.length) wake(urls);
      } catch {}
    });
    await page.goto(target.url,{waitUntil:'commit', timeout:20_000});
    let timer;
    try {
      const urls = await Promise.race([details,new Promise(resolve=>{timer=setTimeout(()=>resolve([]),18_000);})]);
      if (urls.length) return {urls,userAgent:await page.evaluate(()=>navigator.userAgent).catch(()=>undefined)};
    } finally {clearTimeout(timer);}
    let text = '';
    try { text = await page.locator('body').innerText({timeout:1500}); } catch {}
    if (denied || /请先登录|登录后观看|人机验证|安全验证|验证码/.test(text))
      throw new Error('抖音要求登录或验证，工作台未自动绕过。可改用当前浏览器能公开播放的作品，或提供字幕稿。');
    if (/作品不存在|作品已删除|暂时无法观看|该作品不见了/.test(text))
      throw new Error('抖音页面显示该作品无法观看。');
    throw new Error('抖音页面没有返回这条作品的可用视频，请确认链接可正常播放。');
  } finally { await browser.close().catch(()=>{}); }
}

export async function resolveDouyinWork(target,transport=fetch) {
  for (let i=0;i<3&&!target.id;i++) {
    const response = await transport(target.url,{redirect:'manual',signal:AbortSignal.timeout(8000)});
    const location = response.headers.get('location');
    await response.body?.cancel();
    target = location && normalizeDouyinWork(new URL(location,target.url).href);
    if (!target) break;
  }
  if (!target?.id) throw new Error('这条抖音短链未解析到视频，请检查分享链接。');
  return target;
}

export function createReferenceMedia({ transport=fetch, analyze=readVideo,
  launch=launchBrowser, readWork=readWorkFromBrowser }={}) {
  const cache = new Map();
  const pending = new Map();
  async function acquire(target) {
    const resolved=await resolveDouyinWork(target,transport);
    if (cache.has(resolved.id)) return cache.get(resolved.id);
    const {urls,userAgent}=await readWork(resolved,launch);
    let directory;
    let oversized = false;
    try {
      directory = await mkdtemp(join(tmpdir(),'workbench-ref-'));
      const file=join(directory,'reference.mp4');
      for (const url of urls.slice(0,4)) {
        try {
          const media=await followMedia(url,(address,options)=>transport(address,{...options,
            headers:{...options.headers,...(userAgent?{'User-Agent':userAgent}:{})}}));
          const contentType = media?.headers?.get('content-type') || '';
          if (!media?.ok || !media.body || !/^(?:video\/|application\/octet-stream)/i.test(contentType) ||
              Number(media.headers.get('content-length'))>maxBytes) {
            oversized ||= Number(media?.headers?.get('content-length'))>maxBytes;
            await media?.body?.cancel();
            continue;
          }
          let length=0;
          const cap = new Transform({transform(chunk,_,done) {
            length+=chunk.length; oversized ||= length>maxBytes;
            done(length>maxBytes?new Error('size limit'):null,chunk);
          }});
          await pipeline(media.body,cap,createWriteStream(file,{mode:0o600}));
          const result={...await analyze(file),itemId:resolved.id};
          cache.set(resolved.id,result);
          if(cache.size>3) cache.delete(cache.keys().next().value);
          return result;
        } catch {
          await rm(file,{force:true}).catch(()=>{});
        }
      }
      throw new Error(oversized?'原片超过 80 MB，未自动拆解。':'已识别作品，但未能获取或分析可播放的视频。可重试或补充字幕。');
    } finally {if(directory) await rm(directory,{recursive:true,force:true}).catch(()=>{});}
  }
  return async function referenceMedia(ref, refresh=false) {
    const target = normalizeDouyinWork(ref?.url);
    if (!target) return {message:'当前只支持自动识别抖音视频作品链接。'};
    if (refresh) cache.clear();
    if (target.id && cache.has(target.id)) return cache.get(target.id);
    if (pending.has(target.url)) return pending.get(target.url);
    if (pending.size>=2) return {message:'其他对标正在读取原片，请稍后重试。'};
    const job=acquire(target).catch(error=>({message:/^[\u4e00-\u9fff]/.test(error.message)
      ? error.message : '工作台未能打开抖音页面。请检查网络和本机 Edge 浏览器后重试。'}))
      .finally(()=>pending.delete(target.url));
    pending.set(target.url,job);
    return job;
  };
}
