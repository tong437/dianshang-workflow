import { pilotScenes, pilotMarkdown } from './pilot.js';

export function renderPilotEditor(brief, html, paper = false) {
  return `<section class="pilot-editor">
    <h3>手动分镜 · 15 秒静音预览</h3>
    <p class="muted-text">固定三段时间，可编辑字幕。先做静音分镜样片，再换成自拍或已授权素材。</p>
    ${paper ? '<button type="button" class="button secondary small" data-action="pilot-template">填入试点草稿</button>' : ''}
    ${[['hookA', '0–3 秒 · 开头 A'], ['hookB', '0–3 秒 · 开头 B'], ['middle', '3–9 秒 · 演示'], ['close', '9–15 秒 · 收尾']].map(([key, label]) =>
      `<label class="field">${label}<input name="${key}" maxlength="54" value="${html(brief[key])}"></label>`).join('')}
    <label class="field">预览开头<select name="opening"><option value="A">A · 开头 A</option><option value="B" ${brief.opening === 'B' ? 'selected' : ''}>B · 开头 B</option></select></label>
    <details><summary>各镜头的素材和依据</summary><div class="fields note-fields">
      ${['开头', '演示', '收尾'].map((label, i) => [['Asset', '素材计划'], ['Basis', '依据或待核对项']].map(([key, desc]) => `<label class="field">${label} · ${desc}<input name="scene${i + 1}${key}" maxlength="120" value="${html(brief[`scene${i + 1}${key}`])}"></label>`).join('')).join('')}
    </div></details>
    <details><summary>替换分镜素材（可选）</summary>
      <p class="muted-text">仅选择自拍或本次商用获授权的文件。文件只在本机当前页面预览，保存简报不保存媒体。</p>
      ${['开头', '演示', '收尾'].map((label, i) => `<label class="field">${label}素材<input data-pilot-media="${i}" type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"></label>`).join('')}
    </details>
    <div class="form-actions pilot-actions">
      <button type="button" class="button secondary" data-action="pilot-preview">播放预览</button>
      <button type="button" class="button secondary" data-action="pilot-video">导出预览视频</button>
      <button type="button" class="button secondary" data-action="pilot-markdown">导出可编辑简报</button>
    </div>
    <p data-pilot-status class="muted-text" role="status"></p>
    <canvas data-pilot-canvas width="540" height="960" hidden aria-label="15 秒竖屏分镜预览"></canvas>
  </section>`;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function loaded(element, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(false), 7000);
    function done(ok) {
      clearTimeout(timer);
      element.removeEventListener(event, onload);
      element.removeEventListener('error', onerror);
      ok ? resolve() : reject(new Error('无法读取该素材，请尝试 JPG、PNG 或 MP4 文件。'));
    }
    const onload = () => done(true);
    const onerror = () => done(false);
    element.addEventListener(event, onload);
    element.addEventListener('error', onerror);
  });
}

async function openAsset(file, cleanup) {
  if (!file) return null;
  const video = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
  const media = document.createElement(video ? 'video' : 'img');
  const url = URL.createObjectURL(file);
  cleanup.push(() => { if (video) media.pause(); URL.revokeObjectURL(url); });
  if (video) Object.assign(media, { muted: true, playsInline: true, preload: 'auto' });
  const ready = loaded(media, video ? 'loadeddata' : 'load');
  media.src = url;
  await ready;
  return media;
}

function wrap(ctx, s, maxWidth) {
  const lines = [];
  for (const paragraph of String(s || '').split('\n')) {
    let line = '';
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > maxWidth) {
        lines.push(line);
        line = char;
      } else line += char;
    }
    lines.push(line);
  }
  return lines;
}

function paint(ctx, scenes, assets, elapsed, opening) {
  const index = scenes.findIndex(scene => elapsed < scene.end);
  const i = index < 0 ? 2 : index;
  const scene = scenes[i];
  const asset = assets[i];
  ctx.fillStyle = '#102527'; ctx.fillRect(0, 0, 540, 960);
  ctx.fillStyle = '#9ce5c5'; ctx.font = '600 22px sans-serif';
  ctx.fillText('15 秒分镜预览  /  开头 ' + opening, 36, 63);
  ctx.fillStyle = '#d7eee8'; ctx.font = '400 19px sans-serif';
  ctx.fillText('镜头 0' + (i + 1) + '     ' + scene.start + '–' + scene.end + ' 秒', 36, 109);
  ctx.fillStyle = '#1b393c'; ctx.fillRect(36, 150, 468, 444);
  if (asset) {
    const w = asset.videoWidth || asset.naturalWidth;
    const h = asset.videoHeight || asset.naturalHeight;
    const scale = Math.min(468 / w, 444 / h);
    ctx.drawImage(asset, 270 - w * scale / 2, 372 - h * scale / 2, w * scale, h * scale);
  } else {
    ctx.strokeStyle = '#668b85'; ctx.setLineDash([9, 8]); ctx.strokeRect(54, 168, 432, 408); ctx.setLineDash([]);
    ctx.fillStyle = '#b5dfd2'; ctx.font = '500 22px sans-serif'; ctx.fillText('待补实拍 · 分镜占位', 76, 309);
    ctx.fillStyle = '#f3fffa'; ctx.font = '600 25px sans-serif';
    wrap(ctx, scene.shot, 366).forEach((line, j) => ctx.fillText(line, 76, 365 + j * 34));
  }
  ctx.fillStyle = '#a9e8cb'; ctx.font = '500 20px sans-serif'; ctx.fillText('字幕草案', 36, 647);
  ctx.fillStyle = '#fff'; ctx.font = '600 32px sans-serif';
  wrap(ctx, scene.text, 468).forEach((line, j) => ctx.fillText(line, 36, 701 + j * 46));
  ctx.fillStyle = '#b5dfd2'; ctx.font = '400 19px sans-serif';
  ctx.fillText('未发布 · ' + (asset ? '本地素材预览' : '不代表商品实测结果'), 36, 885);
  ctx.fillStyle = '#365453'; ctx.fillRect(36, 909, 468, 5);
  ctx.fillStyle = '#9ce5c5'; ctx.fillRect(36, 909, 468 * Math.min(1, elapsed / 15), 5);
  return i;
}

export async function runPilot(form, mode, references) {
  const draft = Object.fromEntries(new FormData(form));
  const opening = draft.opening === 'B' ? 'B' : 'A';
  if (['title', 'hookA', 'hookB', 'middle', 'close'].some(key => !draft[key]?.trim())) {
    throw new Error('请先填写标题、两个开头、演示和收尾，或点击按钮填入草稿。');
  }
  if (mode === 'markdown') {
    download(new Blob([pilotMarkdown(draft, opening, references)], { type: 'text/markdown;charset=utf-8' }), 'video-brief.md');
    return;
  }
  if (form.dataset.previewRunning) return;
  form.dataset.previewRunning = 'true';
  const status = form.querySelector('[data-pilot-status]');
  const canvas = form.querySelector('[data-pilot-canvas]');
  const cleanup = [];
  let stream, recorder;
  try {
    status.textContent = '正在准备分镜…';
    const assets = [];
    for (const input of form.querySelectorAll('[data-pilot-media]')) assets.push(await openAsset(input.files[0], cleanup));
    const scenes = pilotScenes(draft, opening);
    canvas.hidden = false;
    const ctx = canvas.getContext('2d');
    paint(ctx, scenes, assets, 0, opening);
    let result, ext;
    if (mode === 'video') {
      const mime = ['video/mp4;codecs=avc1.420034', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
        .find(type => globalThis.MediaRecorder?.isTypeSupported(type));
      if (!mime || !canvas.captureStream) throw new Error('当前浏览器不能导出视频，请尝试新版 Edge。');
      ext = mime.includes('mp4') ? 'mp4' : 'webm';
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_800_000 });
      result = new Promise((resolve, reject) => {
        const chunks = [];
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
        recorder.onerror = () => reject(new Error('浏览器未能录制预览。'));
      });
      result.catch(() => {});
      recorder.start();
    }
    status.textContent = mode === 'video' ? '正在录制 15 秒预览，请保持页面在前台…' : '正在播放分镜预览…';
    let active = -1;
    const start = performance.now();
    await new Promise((resolve, reject) => {
      let raf;
      function finish(error) {
        cancelAnimationFrame(raf);
        document.removeEventListener('visibilitychange', visibility);
        clearTimeout(watchdog);
        error ? reject(error) : resolve();
      }
      function visibility() {
        if (document.hidden) finish(new Error('预览已停止，请在前台重新播放。'));
      }
      const watchdog = setTimeout(() => finish(new Error('录制超时，请保持浏览器在前台后重试。')), 20_000);
      document.addEventListener('visibilitychange', visibility);
      function frame() {
        try {
          if (!form.isConnected || document.hidden) return finish(new Error('预览已停止，请在前台重新播放。'));
          const elapsed = (performance.now() - start) / 1000;
          const i = paint(ctx, scenes, assets, elapsed, opening);
          if (i !== active) {
            if (assets[active]?.tagName === 'VIDEO') assets[active].pause();
            active = i;
            if (assets[i]?.tagName === 'VIDEO') void assets[i].play().catch(() => {});
          }
          if (elapsed >= 15) finish(); else raf = requestAnimationFrame(frame);
        } catch (error) { finish(error); }
      }
      raf = requestAnimationFrame(frame);
    });
    if (recorder) {
      recorder.stop();
      const blob = await result;
      if (!blob.size) throw new Error('未生成视频文件，请重试。');
      download(blob, 'video-preview-' + opening + '.' + ext);
    }
    status.textContent = recorder ? '已导出预览视频。' : '预览已结束。';
  } finally {
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    cleanup.forEach(close => close());
    delete form.dataset.previewRunning;
  }
}
