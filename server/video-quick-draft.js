import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { copyFile, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { suggestReference } from '../dist/reference-intake.js';
import { extractReferenceStructure, scheduleReference, roleName } from './video-reference-structure.js';
import { videoSlots, videoTimeline } from '../dist/video-plan.js';
import { inspectClip } from './video-render.js';

const execute = promisify(execFile);
const clean = value => typeof value === 'string'
  ? value.replace(/[\[\]<>\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
const length = value => [...value].length;

export function chooseDraftPicture(assets, id) {
  const usable = assets.filter(asset => asset.kind === 'image' || (asset.kind === 'video' && asset.duration >= 6));
  const asset = id ? usable.find(item => item.id === id) : usable.find(item => item.kind === 'image') || usable[0];
  if (!asset) throw new Error('请提供一张可用的商品图，或选择至少 6 秒的自有或获授权视频。');
  return asset;
}

export function planQuickDraft({ product, picture, input = {}, references = [] }) {
  const supplied = Array.isArray(input?.facts) ? input.facts.slice(0, 2) : [];
  const facts = supplied.map(value => ({ text: clean(value?.text), source: clean(value?.source) }))
    .filter(fact => fact.text || fact.source);
  for (const { text, source } of facts) {
    if (!text || !source) throw new Error('商品事实和对应来源需要一起填写，未知则都留空。');
    if (length(text) > 30 || length(source) > 280) throw new Error('每条商品事实最多 30 字，来源最多 280 字。');
  }
  const isPaper = /维达.*线条小狗.*(?:挂|抽纸)/.test(product?.name || '');
  const productLabel = clean(input.productLabel) || (isPaper ? '维达线条小狗悬挂抽纸' : clean(product?.name).split(/\s+|\d|无香|加厚|防水|保暖/)[0].slice(0, 20));
  if (!productLabel || length(productLabel) > 22) throw new Error('请填写不超过 22 字的商品短名。');
  const subject = isPaper && productLabel === '维达线条小狗悬挂抽纸' ? '维达挂抽' : productLabel.slice(0, 9);
  const roles = ['hook', 'hook', 'demo', 'question'];
  const layouts = ['scenario', 'detail', 'reason', 'check'];
  const mainReference = references.length === 1 ? references[0] : null;
  const analyzed = mainReference && clean(input.referenceTranscript)
    ? { ...mainReference, transcript: String(input.referenceTranscript).slice(0, 8000) } : mainReference;
  const structure = extractReferenceStructure(analyzed || {});
  const timing = scheduleReference(structure);
  const fromFrames = ['ocr','cuts','analysis'].includes(structure.source);
  const beats = structure.beats;
  const lead = beats.find(beat => beat.role !== 'other') || beats[0];
  const alternate = beats.find(beat => beat !== lead && ['demo','product','reason','problem'].includes(beat.role) && beat.role !== lead?.role) || beats[1] || lead;
  const core = beats.find(beat=>beat!==lead && beat!==alternate && beat.role==='demo') || beats.find(beat => beat !== lead && beat.role === 'demo') || beats.find(beat => beat !== lead && ['product','reason'].includes(beat.role)) || alternate;
  const tail = [...beats].reverse().find(beat => beat.role === 'check') || beats.at(-1);
  const refBeats = [lead, alternate, core, tail];
  const suggestion = analyzed && suggestReference(analyzed);
  const hookNote = (mainReference || references.find(r => r.purpose === 'hook'))?.notes || '';
  const scene = /^(?:洗手台|厨房|书桌|宿舍)$/.test(input.scene) ? input.scene :
    hookNote.match(/洗手台|厨房|书桌|宿舍|浴室|车内/)?.[0] || suggestion?.scene || (isPaper ? '洗手台' : '');
  const spoken = [scene ? `${scene}怎么放${subject}？` : `${subject}，怎么选？`,
    `${subject}，先看包装。`,
    facts[0]?.text || `${subject}，先看清外观，再核对商品页。`,
    facts[1]?.text || '买前对一下规格和适用位置。'];
  if (timing?.mode === 'demo') {
    spoken[0] = `${subject}怎么用？`;
    spoken[1] = `先看${subject}的用法。`;
    layouts[2] = 'scenario';
  } else if (timing?.mode === 'product') {
    spoken[0] = `先看${subject}的包装。`;
    spoken[1] = `${subject}，买前看哪？`;
    [layouts[0], layouts[1]] = ['detail', 'scenario'];
  }
  if (fromFrames && timing?.mode === 'product') {
    spoken[0] = `认准这款${subject}，先看外包装。`;
    if (alternate?.role === 'demo') {
      spoken[1] = `${subject}怎么用？`;
      layouts[1] = 'scenario';
    }
  }
  const frameTechniques = {
    product: '商品先露出 · 用自己的包装或商品细节还原展示顺序',
    demo: '动作型切入 · 有自有实拍才用动作，缺素材保留为拍摄建议',
    reason: '先给购买理由 · 只用本商品有依据的内容',
    check: '买前核对 · 用本商品的规格或适用条件',
    problem: '问题型切入 · 用自己的使用场景提问',
    other: '借用这段切换节奏 · 不推断原画面或卖点'
  };
  const plan = { timing, title: productLabel + ' · 介绍草稿', productLabel, subject,
    shots: Object.fromEntries(videoSlots.map(({ key }, i) => {
      const ref = i === 3 && mainReference?.purpose !== 'question' && !fromFrames
        ? references.find(r => r.purpose === roles[i])
        : mainReference || references.find(r => r.purpose === roles[i]);
      const beat = fromFrames ? refBeats[i] : null;
      const notes = ref?.notes || '';
      const pickedTechnique = i === 2 && /包装|标签|细节|特写/.test(notes) ? '包装或标签细节＋事实卡' :
        i === 2 && (/演示|过程|动作/.test(notes) || suggestion?.action) ? '用自有视频演示；没有视频只做事实卡' :
        i === 3 && /用途|适合|适用/.test(notes) ? '先回答适用场景，再提醒核对规格' : '';
      const focused = timing?.mode === 'demo' && i === 2 ? '使用演示 · 有实拍才展示动作，无实拍用事实卡'
        : timing?.mode === 'product' && i === 0 ? '先亮商品包装与外观' : '';
      const technique = (beat && frameTechniques[beat.role]) || focused || pickedTechnique || (i === 0 ? (scene ? '场景提问 · ' + scene : '买前提问，先交代需求') : i === 1 ? '商品先出场，再给包装特写' :
        i === 2 ? '单一购买理由，用事实卡表达' : '回答购买前要核对的问题');
      return [key, {
        visual: i < 2
          ? layouts[i] === 'detail' ? '商品画面居中＋局部放大'
            : beat?.role === 'demo' ? '商品画面＋用法提问卡（没有自有实拍不展示动作）' : '场景问题卡＋商品全貌'
          : i === 2 ? '商品画面＋购买理由信息卡' : '商品缩图＋下单前核对卡',
        narration: spoken[i], caption: spoken[i], confirmed: false, pictureId: picture.id, voiceId: '',
        layout: layouts[i], technique, reference: ref ? { title: ref.title, url: ref.url,
          notes: beat ? `原片 ${beat.start}–${beat.end} 秒 · ${beat.role === 'other' ? '未识别用途' : roleName[beat.role]}${beat.evidenceLines.length ? (structure.source==='analysis'?' · ':' · 画面文字：') + beat.evidenceLines.slice(0, 3).join(' / ') : ''}`
            : ref.notes || (i < 2 ? suggestion?.hook : suggestion?.demo) || '',
          sourceStatus: structure.source==='analysis'?'原片拆解 · 待核对':beat ? (beat.lines.length ? '原片画面文字（待核对）' : structure.cutScan ? '原片切镜（用途未知）' : '原片时长（用途未知）')
            : ref.notes ? '手动拆解' : suggestion?.status } : null,
        evidence: i >= 2 && facts[i - 2] ? facts[i - 2].source : '未引用规格或实测'
      }];
    })) };
  return { plan, facts, structure };
}

export function prepareQuickStoryboard(assets, product, input = {}, references = []) {
  const picture = chooseDraftPicture(assets, input.assetId);
  const { plan, facts, structure } = planQuickDraft({ product, picture, input, references });
  const pictures = {};
  for (const { key, duration, label } of [...videoTimeline('A', plan), videoTimeline('B', plan)[0]]) {
    const shot = plan.shots[key], edit = input.shots?.[key];
    if (!input.assetId && !edit?.pictureId) {
      const images = assets.filter(a => a.kind === 'image' && a.id !== picture.id);
      const demo = assets.find(a => a.kind === 'video' && a.duration >= duration);
      let varied;
      if (key === 'hookB') varied = images[0];
      else if (key === 'middle') varied = demo || images[1] || images[0];
      if (varied) shot.pictureId = varied.id;
    }
    if (edit) {
      const original = shot.narration;
      const caption = clean(edit.narration);
      if (!caption || length(caption) > (duration === 3 ? 18 : 36)) throw new Error(label + '口播为空或太长。');
      shot.narration = shot.caption = caption;
      const evidence = clean(edit.evidence);
      if (caption !== original) {
        if (!evidence) throw new Error(label + '改过口播，请补一句依据或注明「仅创意，无商品宣称」。');
        shot.evidence = evidence.slice(0, 280);
      }
      if (edit.pictureId) shot.pictureId = chooseDraftPicture(assets, edit.pictureId).id;
    }
    const asset = assets.find(a => a.id === shot.pictureId);
    pictures[asset.id] = asset;
    shot.pictureName = asset.name;
    if (key === 'middle' && asset.kind === 'video') shot.visual = '任务库视频＋事实卡（请核对视频是否展示所述内容）';
  }
  return { plan, facts, structure, picture, pictures, warnings: [
    !references.length && '没有选择主对标，本次用默认拍法，不会声称拆解了原视频。',
    structure.message,
    structure.source==='analysis' && structure.hasAudio && !structure.beats.some(b=>b.voice) && '未识别到有效口播，请查看拆解报告。',
    structure.duration < structure.fullDuration && '只分析了原片前 '+structure.duration+' 秒，未覆盖全片。',
    ['ocr','cuts'].includes(structure.source) && structure.hasAudio && '本次未转写原声；画面文字和切点仅供借鉴，不是商品事实。',
    !facts.length && '缺一条有依据的购买理由，目前只能做介绍样片。',
    Object.keys(pictures).length === 1 && '只有一份画面素材。全貌、特写和信息卡来自同一素材，不是真实多机位或实测。'
  ].filter(Boolean) };
}

export function reviseQuickOpening(plan, variant, value) {
  const text = clean(value);
  if (!['A', 'B'].includes(variant) || !text || length(text) > 18) {
    throw new Error('请选择 A 或 B，填写不超过 18 字的开头。');
  }
  const next = structuredClone(plan);
  const shot = next.shots['hook' + variant];
  shot.caption = shot.narration = text;
  shot.evidence = '用户编辑的草稿开头，待核对';
  shot.confirmed = false;
  return next;
}

export async function speakLocally(text, filename, rate) {
  if (process.platform !== 'darwin') throw new Error('当前一键草稿使用 macOS 的本地普通话配音，此主机暂不支持。');
  try {
    const source = filename + '.txt';
    try {
      await writeFile(source, clean(text), { mode: 0o600 });
      await execute('/usr/bin/say', ['-v', 'Tingting', '-r', String(rate), '-o', filename, '-f', source], {
        timeout: 16_000, maxBuffer: 200_000
      });
    } finally { await rm(source, { force: true }); }
  } catch {
    throw new Error('本机普通话配音不可用。请在 macOS 的「朗读内容」中确认婷婷语音可用。');
  }
}

export async function prepareDraftMedia({ directory, plan, picture, pictures = { [picture.id]: picture }, original, variants, speech = speakLocally, skipVoice=()=>false }) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  for (const asset of Object.values(pictures)) {
    const file = join(directory, asset.id + asset.ext);
    try { await stat(file); } catch { await copyFile(original(asset), file); }
  }
  const slots = [...new Map(variants.flatMap(v => videoTimeline(v, plan)).map(slot => [slot.key, slot])).values()];
  const next = structuredClone(plan);
  const voices = {};
  for (const { key, duration } of slots) {
    const shot = next.shots[key];
    if(skipVoice(shot)){shot.voiceId='';continue;}
    const initialRate=shot.voiceSource?.line===shot.narration?162:188;
    const id = 'voice-' + createHash('sha256').update(JSON.stringify(['tts-v1', shot.narration, duration,initialRate])).digest('hex').slice(0, 32);
    const voiceFile = join(directory, id + '.aiff');
    let info;
    try { await stat(voiceFile); info = await inspectClip(voiceFile); } catch {}
    if (!info?.audio || info.duration > duration || info.duration <= 0) {
      try {
        let rate = initialRate;
        for (let i = 0; i < 3; i++) {
          await rm(voiceFile, { force: true });
          await speech(shot.narration, voiceFile, rate);
          info = await inspectClip(voiceFile);
          if (!info.audio || info.duration <= 0) throw new Error('配音没有生成有效音轨。');
          if (info.duration <= duration) break;
          if (rate >= 315) break;
          rate = Math.min(315, Math.ceil(rate * Math.max(1.13, 1.05 * info.duration / duration)));
        }
        if (info.duration > duration) throw new Error('这句口播放不下，请缩短开头或商品事实。');
      } catch (error) {
        await rm(voiceFile, { force: true });
        throw error;
      }
    }
    shot.voiceId = id;
    shot.spokenDuration = info.duration;
    voices[id] = { id, kind: 'voice', ext: '.aiff', name: '自动普通话口播', duration: info.duration, source: '本机合成配音' };
  }
  return { plan: next, assets: { ...pictures, ...voices } };
}
