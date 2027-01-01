import {filmStory,reusablePost} from './film-stories.js';
import {resolveSample} from './creative-samples.js';
import {archiveFilm} from './film-review.js';
import {seedStudio} from './seed-voice.js';
import {inspectProfiles} from './material-profile.js';
import {checkMaterials,compatible,planningAssets} from '../dist/material-choice.js';
import {rhythm,directVoice} from './voice-direction.js';
import {voiceStudio,cloudReady,trackContext,readTrack} from './voice-track.js';
import {assembleHybrid,assembleTimeline,renderHybrid,editedBoard} from './libtv-mix.js';
import {replicaPlan,replicaBoard} from '../dist/replica-plan.js';
import {collectLibTV} from './libtv-media.js';
import { createLibTV } from './libtv.js';
import { scan, previewGroups } from './material-scan.js';
import { productSource,obtainProductImage,reviewProductImage } from './product-material.js';
import { sceneConfigured,prepareScenes } from './scene-generation.js';
import { imageReview } from './asset-review.js';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DiscoveryError } from './request-error.js';
import { createVideoPlan, normalizeVideoPlan, videoBlockers, videoTimeline } from '../dist/video-plan.js';
import { inspectClip, renderVideoVersion } from './video-render.js';
import {productFrames} from './deepseek-vision.js';
import { createScripts } from './video-director.js';
import { deepseekConfigured } from './video-deepseek.js';
import { prepareDraftMedia, reviseQuickOpening } from './video-quick-draft.js';

export const maxVideoUpload = 80 * 1024 * 1024;
const validId = value => /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const date = () => new Date().toISOString();
const allowed = {
  image: { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' },
  video: { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' },
  voice: { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.webm': 'audio/webm' }
};
const initial = () => ({ assets: [], plan: null, versions: [] });
const invalid = message => new DiscoveryError(400, message);

export function createVideoProduction({
  directory = join(homedir(), '.config', 'affiliate-workbench', 'video-production'),
  libtv = createLibTV(), render = renderVideoVersion, speech, generate, pictures, vision, fetchPicture=obtainProductImage, reviewPicture=reviewProductImage
} = {}) {
  const studio=voiceStudio({speech});
  const seed=seedStudio();
  const voices=id=>join(directory,id,'voices');
  const active = new Set();
  const locks = new Map();
  const planning = new Set();
  const review = imageReview();
  async function load(taskId) {
    try {
      return JSON.parse(await readFile(join(directory, taskId, 'production.json'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return initial();
      throw error;
    }
  }
  function modify(taskId, change) {
    const next = (locks.get(taskId) || Promise.resolve()).then(async () => {
      const p = await load(taskId);
      const result = await change(p);
      const folder = join(directory, taskId);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const staging = join(folder, randomUUID() + '.tmp');
      try {
        await writeFile(staging, JSON.stringify(p, null, 2), { mode: 0o600 });
        await rename(staging, join(folder, 'production.json'));
      } finally { await rm(staging, { force: true }); }
      return result;
    });
    locks.set(taskId, next.catch(() => {}));
    return next;
  }
  function assetPath(taskId, asset) {
    return join(directory, taskId, 'assets', asset.id + asset.ext);
  }
  const profiling=new Map();
  async function enrich(taskId){
    if(vision||process.platform!=='darwin')return;
    if(profiling.has(taskId))return profiling.get(taskId);
    const job=(async()=>{
      const assets=(await load(taskId)).assets;
      const preview=assets.filter(a=>a.name?.startsWith('百应预览主图')&&a.rights==='preview');
      const revision=assets.filter(a=>a.kind==='image'&&a.rights==='preview').map(a=>a.id).sort().join(',');
      const regroup=preview.some(a=>a.groupRevision!==revision||!a.profile?.version);
      const pending=assets.filter(a=>a.kind==='image'&&a.profile?.version!==1);
      if(!pending.length&&!regroup)return;
      const groups=regroup?await previewGroups(assets,a=>assetPath(taskId,a)):new Map();
      const results=!pending.length?[]:await inspectProfiles(pending.map(a=>assetPath(taskId,a))).catch(()=>[]);
      await modify(taskId,p=>{
        for(const a of p.assets){
          const i=pending.findIndex(row=>row.id===a.id);
          const group=groups.get(a.id);
          if(group){
            a.groupRevision=revision;
            a.previewDetail=group.detail;
            a.alternate=group.alternate;
            if(i<0&&a.originalProfile)a.profile=a.originalProfile;
          }
          if(i<0&&!group)continue;
          if(i>=0)
          a.profile=results[i]||{version:0,category:'待识别',flags:['识别失败'],words:[],usable:false,model:false};
          if(a.height>a.width*2.2||a.name?.startsWith('百应图文详情'))Object.assign(a.profile,{usable:false,model:false});
          if(group){
            a.originalProfile={...a.profile};
            if(a.alternate||a.previewDetail)a.profile={...a.profile,usable:false,model:false};
          }
          a.category=a.profile.category;
        }
      });
    })().finally(()=>profiling.delete(taskId));
    profiling.set(taskId,job);
    return job;
  }
  // Read-only migration for old crops. Never write inferred labels back
  // to historic projects. Cache work in memory for the current process.
  const cropChecks=new Map();
  async function reviewedMedia(taskId,p,product){
    const id=String(product?.sourceProductId||product?.buyinEvidence?.productId||'');
    return Promise.all((p.libtvMedia||[]).map(async a=>{
      if(a.productId&&a.productId!==id)return {...a,conflict:'关联商品已更换'};
      if(a.profile||a.category!=='单包正面'||!a.region||!id||a.productId!==id||
        a.ext!=='.jpg'||!validId(a.id)||process.platform!=='darwin')return a;
      const key=taskId+'/'+a.id;
      if(!cropChecks.has(key)){
        const check=inspectProfiles([assetPath(taskId,a)],{crop:true}).then(([profile])=>profile)
          .catch(()=>{cropChecks.delete(key);return null;});
        cropChecks.set(key,check);
      }
      const profile=await cropChecks.get(key);
      return profile?{...a,profile}:{...a,conflict:'单品裁图待复检'};
    }));
  }
  async function summary(taskId, brief, product) {
    await enrich(taskId);
    const p = await load(taskId);
    p.assets=await review(product,p.assets,a=>assetPath(taskId,a));
    p.libtvMedia=await reviewedMedia(taskId,p,product);
    const quick = p.quickDraft;
    // Only completed versions with a prepared, version-local record can be presented.
    let featured;
    for(const v of p.versions){
      if(v.status!=='ready'||v.kind!=='libtv'||!validId(v.id))continue;
      if((await stat(join(directory,taskId,'versions',v.id,'review','review.json')).catch(()=>null))?.isFile()){
        featured=v.id;
        break;
      }
    }
    return { ...p, featured, cloudVoice:cloudReady(), galleryRevision:productSource(product)?.revision, canSource:!!productSource(product), sceneConfigured:sceneConfigured(), plan: p.plan || createVideoPlan(brief), saved: Boolean(p.plan), busy: active.size > 0, deepseekConfigured: deepseekConfigured(),
      quickDraft: quick ? { id: quick.id, referenceId:quick.references?.[0]?.id, facts: quick.facts,
        motion:quick.plan.motion, openingA: quick.plan.shots.hookA.narration, openingB: quick.plan.shots.hookB.narration } : null,
      versions: p.versions.map(({ plan, assets, references, ...version }) => ({
        ...version, status: version.status === 'running' && !active.has(taskId) ? 'interrupted' : version.status
      })) };
  }
  const importing=new Map();
  function sourcePicture(taskId,product){
    if(!importing.has(taskId)) importing.set(taskId,importPicture(taskId,product).finally(()=>importing.delete(taskId)));
    return importing.get(taskId);
  }
  const scanning=new Map();
  function collectPictures(taskId,product){
    const source=productSource(product);
    if(!source)throw invalid('没有匹配的商品 ID。');
    const key=taskId+'/'+source.id;
    if(!scanning.has(key))scanning.set(key,(async()=>{
      const {report,categories}=await scan({product,assets:(await load(taskId)).assets,
        path:a=>assetPath(taskId,a),upload:(...args)=>upload(taskId,...args),read:readFile,pictures,vision:vision||(process.platform==='darwin'?async()=>[]:undefined)});
      await modify(taskId,p=>{
        for(const asset of p.assets)if(categories.has(asset.id))asset.category=categories.get(asset.id);
        report.revision=source.revision;
        p.materialScan=report;
      });
      return report;
    })().finally(()=>scanning.delete(key)));
    return scanning.get(key);
  }
  async function importPicture(taskId,product){
    try{
      const source=productSource(product);
      if(!source)throw Error('未找到匹配的商品 ID。');
      const existing=(await load(taskId)).assets.find(a=>a.productId===source.id && a.rights==='preview');
      if(existing)return existing;
      const {bytes,ext,origin,host,productId}=await fetchPicture(product);
      const query=new URLSearchParams({kind:'image',name:origin+'-'+productId+ext,source:origin+' · '+productId+' · '+host});
      return await upload(taskId,query,bytes,{product,productId});
    }catch(e){throw invalid(e.message);}
  }
  async function upload(taskId, query, bytes, imported) {
    const kind = query.get('kind');
    const name = (query.get('name') || '').trim().slice(0, 180);
    const rights = imported?'preview':query.get('rights');
    const source = (query.get('source') || '').trim().slice(0, 280);
    const ext = extname(name).toLowerCase();
    const mime = Object.hasOwn(allowed, kind) && Object.hasOwn(allowed[kind], ext) && allowed[kind][ext];
    if (!name || !mime || !bytes.length) throw invalid('请选择该素材类型支持的本地文件。');
    if (!imported && (!['owned','licensed'].includes(rights) || (rights==='licensed'&&!source))) {
      throw invalid('请标记素材是自拍视频/照片/录音，或填写可核对的商用授权来源。');
    }
    const id = randomUUID();
    const asset = { id, kind, name, ext, mime, rights, source, bytes: bytes.length, addedAt: date() };
    const file = assetPath(taskId, asset);
    await mkdir(join(directory, taskId, 'assets'), { recursive: true, mode: 0o700 });
    try {
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
      const info = await inspectClip(file);
      if (kind === 'image' && (!info.video || !['mjpeg', 'png', 'webp'].includes(info.codec)) ||
          kind === 'video' && (!info.video || !info.duration || ['mjpeg', 'png', 'webp'].includes(info.codec)) ||
          kind === 'voice' && (!info.audio || !info.duration)) {
        throw invalid('文件不含可读取的目标画面或音轨，请检查文件类型。');
      }
      if (info.width > 4096 || info.height > 4096 || info.duration > 180) {
        throw invalid('请上传最长 3 分钟、画面长边不超过 4096 像素的素材。');
      }
      if(imported){
        if(Math.min(info.width,info.height)<320||info.duration>0.05)throw invalid('商品主图过小或不是静态图。');
        if(await imported.duplicate?.(file)){
          await rm(file,{force:true});
          return null;
        }
        Object.assign(asset,{width:info.width,height:info.height,productId:imported.productId},await reviewPicture(imported.product,file));
      }
      asset.duration = info.duration || null;
      return await modify(taskId, p => {
        if (p.assets.length >= 30) throw invalid('此任务的素材库已满，请移除不再使用的素材。');
        p.assets.unshift(asset);
        return asset;
      });
    } catch (error) {
      await rm(file, { force: true });
      throw error;
    }
  }
  async function removeAsset(taskId, id) {
    const asset = await modify(taskId, p => {
      const file = p.assets.find(item => item.id === id);
      if (!file) throw new DiscoveryError(404, '素材不存在。');
      if (active.has(taskId) || Object.values(p.plan?.shots || {}).some(shot => shot.pictureId === id || shot.voiceId === id)) {
        throw new DiscoveryError(409, '该素材正在渲染或仍绑定在分镜，请先解除绑定并保存。');
      }
      // Completed versions keep independent media copies in their project folder.
      p.assets = p.assets.filter(item => item.id !== id);
      return file;
    });
    await rm(assetPath(taskId, asset), { force: true });
  }
  async function save(taskId, input) {
    return modify(taskId, p => {
      try { p.plan = normalizeVideoPlan(input, p.assets.filter(a=>a.rights!=='preview')); }
      catch (error) { throw invalid(error.message); }
      return p.plan;
    });
  }
  async function start(taskId, selection, brief, referenceSnapshot = []) {
    const variants = selection === 'both' ? ['A', 'B'] : ['A', 'B'].includes(selection) ? [selection] : [];
    if (!variants.length) throw invalid('请选择 A、B 或 A/B。');
    if (active.size) throw new DiscoveryError(409, '已有视频在渲染，请等当前任务结束。');
    active.add(taskId);
    let versions;
    try {
      versions = await modify(taskId, p => {
        if (!p.plan) throw invalid('请先保存制作准备。');
        const blockers = videoBlockers(p.plan, p.assets.filter(a=>a.rights!=='preview'), variants);
        if (blockers.length) throw invalid(blockers.join(' '));
        const entries = variants.map(variant => {
          const ids = videoTimeline(variant).flatMap(({ key }) => [p.plan.shots[key].pictureId, p.plan.shots[key].voiceId]);
          return { id: randomUUID(), variant, status: 'running', createdAt: date(), title: p.plan.title,
            plan: structuredClone(p.plan), assets: Object.fromEntries(p.assets.filter(asset => ids.includes(asset.id)).map(a => [a.id, a])),
            briefTitle: brief?.title || '', references: referenceSnapshot };
        });
        p.versions.unshift(...entries);
        return entries;
      });
    } catch (error) { active.delete(taskId); throw error; }
    void (async () => {
      for (const version of versions) {
        const path = join(directory, taskId, 'versions', version.id);
        let status, error = '';
        try {
          await mkdir(path, { recursive: true, mode: 0o700 });
          await render({ version, directory: path, assetPath: asset => assetPath(taskId, asset) });
          await writeFile(join(path, 'manifest.json'), JSON.stringify(version, null, 2));
          status = 'ready';
        } catch (e) {
          error = e?.message || '渲染未完成。';
          status = 'failed';
        }
        await modify(taskId, p => {
          const entry = p.versions.find(x => x.id === version.id);
          Object.assign(entry, { status, error, finishedAt: date() });
        });
      }
    })().catch(error => console.error('video production:', error.message)).finally(() => active.delete(taskId));
    return versions.map(({ id, variant }) => ({ id, variant }));
  }
  async function previewQuick(taskId,input,product,references,profile,vision) {
    if(planning.has(taskId)) throw new DiscoveryError(409,'该项目正在生成脚本，请稍候。');
    planning.add(taskId);
    try {
      await enrich(taskId);
      const saved=await load(taskId);
      const assets=planningAssets(await review(product,saved.assets,a=>assetPath(taskId,a)),await reviewedMedia(taskId,saved,product),product);
      const products=input.useVision===true&&input.useDeepSeek===true&&input.visionReferenceId===references[0]?.id?
        await productFrames(input.visionProductIds,assets,a=>assetPath(taskId,a)):[];
      const scripts=await createScripts(product,assets,input,references,profile,generate,{...vision,products});
      const creative=scripts.director?.creative;
      const voiceGuides=scripts.concepts.map(c=>rhythm(creative?null:references[0]?.mediaAnalysis,c.plan.sourceSpan));
      const draft={...scripts,voiceGuides,previewToken:randomUUID(),createdAt:date(),
        input:{...(creative?{templateId:creative.templateId,storyId:creative.storyId||'',archive:creative.archive,creativeReferenceId:creative.inspiration?.id||''}:{}),
          casting:input.casting,borrowSide:input.borrowSide===true,materials:scripts.concepts[0].plan.item?.materials,route:scripts.route,videoStyle:scripts.concepts[0].plan.videoStyle,referenceId:references[0]?.id||'',productLabel:scripts.concepts[0].plan.productLabel,
          sameProduct:input.sameProduct!==false,useNarration:!!scripts.director?.narration?.whole,narrationDifferences:input.useNarration===true?String(input.narrationDifferences||'').slice(0,200):'',
          useVision:!!scripts.director?.vision,useDeepSeek:scripts.route!=='quick'&&!!input.useDeepSeek,seconds:Number(input.seconds)||(input.route?35:0),assetId:input.assetId||'',
          focus:String(input.focus||'').slice(0,160),referenceTranscript:String(input.referenceTranscript||'').slice(0,8000)},
        references:references.map(({id,title,url})=>({id,title,url}))};
      await modify(taskId,p=>{p.storyboard=draft;});
      return draft;
    } catch(error){throw invalid(error.message);}
    finally{planning.delete(taskId);}
  }
  async function startQuick(taskId, input, product, references = []) {
    if (active.size) throw new DiscoveryError(409, '已有视频在渲染，请等当前任务结束。');
    active.add(taskId);
    let queued;
    try {
      queued = await modify(taskId, async p => {
        let draft, variants;
        try {
          if (input?.draftId) {
            if (p.quickDraft?.id !== input.draftId) throw new Error('此草稿已更换，请刷新后再改开头。');
            if(p.quickDraft.plan.motion==='seedance')throw Error('请在脚本与分镜中修改 AI 场景版本。');
            variants = [input.variant];
            draft = { ...p.quickDraft, plan: reviseQuickOpening(p.quickDraft.plan, input.variant, input.opening) };
          } else {
            const saved=p.storyboard;
            if(!saved||saved.previewToken!==input.previewToken) throw new Error('方案已更新，请刷新后选择当前方案。');
            if(saved.input.referenceId!==(input.referenceId||'')) throw new Error('对标已更换，请重新生成脚本。');
            const concept=saved.concepts.find((_,i)=>i===input.concept);
            if(!concept||!input.shots) throw new Error('请选择方案并核对分镜。');
            const generated=structuredClone({...concept,structure:saved.structure,director:saved.director,facts:saved.facts});
            const {plan}=generated;
            if(!Array.isArray(input.order)||input.order.length!==plan.order.length||
              new Set(input.order).size!==plan.order.length||!input.order.every(k=>plan.order.includes(k))) throw new Error('镜头顺序不完整。');
            plan.order=input.order;
            if(typeof input.continuity==='string')plan.continuity=input.continuity.trim().slice(0,120);
            // Keep the stored two-slot format readable by older renderers.
            // A single-opening preview only needs evidence and media from its visible timeline.
            const single=input.singleOpening===true;
            for(const [key,shot] of Object.entries(plan.shots)){
              if(single&&key==='hookB')continue;
              const duration=Number(input.shots[key]?.duration);
              if(!Number.isFinite(duration)||duration<1.5||duration>20) throw new Error('每镜时长应为 1.5 到 20 秒。');
              shot.duration=Math.round(duration*10)/10;
            }
            if(!single&&plan.shots.hookA.duration!==plan.shots.hookB.duration) throw new Error('两个开头需保持相同时长。');
            plan.total=Math.round(videoTimeline('A',plan).reduce((n,s)=>n+s.duration,0)*10)/10;
            if(plan.total>90) throw new Error('草稿最长 90 秒，请缩短镜头。');
            const assets=planningAssets(await review(product,p.assets,a=>assetPath(taskId,a)),await reviewedMedia(taskId,p,product),product);
            const pictures = {};
            if(input.textOnly!==true && input.motion){
              const names={photo:'商品图动效',illustration:'原创场景动画',seedance:'AI 场景'};
              if(!Object.hasOwn(names,input.motion))throw Error('未知画面模式。');
              if(input.motion==='seedance'&&(!sceneConfigured()||input.confirmScenes!==plan.order.length-1))
                throw Error('请先配置 Seedance 并确认本次生成的镜头数。');
              plan.motion=input.motion;
              plan.title+=' · '+names[input.motion];
            }
            if(plan.item?.supplement&&input.textOnly!==true)plan.title+=' · 另一面用基准图占位';
            if(input.textOnly===true) {
              plan.textOnly=true;
              plan.title+=' · 文字预演';
            }
            const slots=videoTimeline('A',plan);
            if(!single)slots.push(videoTimeline('B',plan)[0]);
            for (const slot of slots) {
              const edit = input.shots[slot.key];
              const shot = generated.plan.shots[slot.key];
              if(typeof edit.acting==='string')shot.acting=edit.acting.trim().slice(0,100);
              if(['direct','voice',''].includes(edit.delivery))shot.delivery=edit.delivery;
              if(['ai','still',''].includes(edit.sourceMode))shot.sourceMode=edit.sourceMode;
              const voice = typeof edit.narration === 'string' ? edit.narration.trim() : '';
              if (!voice || [...voice].length > (slot.key.startsWith('hook') ? 18 : 36)) throw new Error(slot.label + '口播为空或过长。');
              const evidence = typeof edit.evidence === 'string' ? edit.evidence.trim() : '';
              if (voice !== shot.narration && (!evidence || shot.fact && evidence===shot.evidence)) throw new Error(slot.label + '改过商品事实，请更新依据。');
              if (voice !== shot.narration) shot.fact=false;
              const file = plan.textOnly ? {id:'',name:'文字预演'} : assets.find(a => !a.conflict && a.id === edit.pictureId && (a.kind === 'image' || a.kind === 'video' && a.duration >= slot.duration));
              if(file?.profile&&!file.profile.usable)throw Error('请替换仅供理解或款式未核对的素材。');
              if(file?.profile&&Object.values(pictures).some(a=>!compatible(a,file)))throw Error('分镜中的颜色或规格不一致，请使用同款图。');
              if(plan.motion&&file?.kind==='video')throw Error('动效模式需要静态图，请切换为原素材合成。');
              if(file?.rights==='preview'){
                if(!plan.motion||file.productId!==productSource(product)?.id)throw Error('自动获取的主图仅供同商品的动效审片。');
                plan.previewOnly=true;
              }
              if (!file) throw new Error(slot.label + '素材不可用，视频时长需覆盖当前镜头。');
              Object.assign(shot,{ narration:voice, caption:voice, evidence:evidence.slice(0,280) || shot.evidence, pictureId:file.id, pictureName:file.name });
              if(typeof edit.direction==='string') shot.direction=edit.direction.trim().slice(0,100);
              shot.visual=plan.textOnly?'文字预演':file.kind==='video'?'任务视频 · 需核对画面':'商品图 · '+shot.label;
              if(!plan.textOnly) pictures[file.id]=file;
            }
            if(single)plan.shots.hookB={...plan.shots.hookA,label:plan.shots.hookB.label};
            if(!plan.textOnly)checkMaterials(plan,assets);
            draft = { id: randomUUID(), references:saved.references, ...generated, pictures };
            saved.renderedIndex=input.concept;
            variants = single?['A']:['A', 'B'];
          }
        } catch (error) { throw invalid(error.message); }
        if(input?.draftId && !draft.plan.textOnly) {
          const visuals=await review(product,Object.values(draft.pictures||{}),a=>assetPath(taskId,a));
          if(visuals.some(a=>a.conflict)) throw invalid('旧草稿含疑似不同品类图片，请重新生成分镜。');
        }
        p.quickDraft = draft;
        const versions = variants.map(variant => ({ id: randomUUID(), variant, status: 'running', createdAt: date(),
          title: draft.plan.title, kind: 'quick-draft', draftId: draft.id, singleOpening:input.singleOpening===true&&variants.length===1 }));
        p.versions.unshift(...versions);
        return { draft, variants, versions };
      });
    } catch (error) { active.delete(taskId); throw error; }
    void (async () => {
      const { draft, variants, versions } = queued;
      const cache = join(directory, taskId, 'drafts', draft.id);
      const mark = (id, status, error = '') => modify(taskId, p => {
        const entry = p.versions.find(x => x.id === id);
        Object.assign(entry, { status, error, finishedAt: date() });
      });
      let media;
      try {
        media = await prepareDraftMedia({ directory: cache, plan: draft.plan, picture: draft.picture,
          pictures: draft.pictures, original: asset => assetPath(taskId, asset), variants, speech });
        if(media.plan.motion==='seedance') await prepareScenes(cache,media.plan,inspectClip);
      } catch (error) {
        for (const version of versions) await mark(version.id, 'failed', error.message || '草稿配音未完成。');
        return;
      }
      for (const version of versions) {
        const path = join(directory, taskId, 'versions', version.id);
        try {
          await mkdir(path, { recursive: true, mode: 0o700 });
          const keys = videoTimeline(version.variant, media.plan).flatMap(({ key }) =>
            [media.plan.shots[key].pictureId, media.plan.shots[key].voiceId]).filter(Boolean);
          const snapshot = { ...version, plan: media.plan, facts: draft.facts, references: draft.references, structure: draft.structure, director: draft.director,
            audioSource: 'macOS 本地合成配音', assets: Object.fromEntries(keys.map(id => [id, media.assets[id]])) };
          await render({ version: snapshot, directory: path, draftCache: cache,
            assetPath: asset => join(cache, asset.id + asset.ext) });
          await writeFile(join(path, 'manifest.json'), JSON.stringify(snapshot, null, 2));
          await mark(version.id, 'ready');
        } catch (error) { await mark(version.id, 'failed', error.message || '草稿渲染未完成。'); }
      }
    })().catch(error => console.error('quick video draft:', error.message)).finally(() => active.delete(taskId));
    return { draftId: queued.draft.id, versions: queued.versions };
  }
  async function getFile(taskId, section, id, name) {
    if (!validId(id)) throw new DiscoveryError(404, '文件不存在。');
    const p = await load(taskId);
    if(section==='voices'&&!name&&/^[a-f0-9]{64}$/.test(id)){
      const path=join(voices(taskId),id,'voice.wav');
      if(await stat(path).catch(()=>null))return {path,mime:'audio/wav'};
    }
    if (section === 'assets') {
      const asset = [...p.assets,...(p.libtvMedia||[])].find(file => file.id === id);
      if (asset) return { path: assetPath(taskId, asset), mime: asset.mime };
    }
    if (section === 'versions' && p.versions.some(item => item.id === id && item.status === 'ready')) {
      const reviewMime=name==='review.json'?'application/json; charset=utf-8':
        name==='voice.m4a'?'audio/mp4':/^(?:product|(?:ref|cut|clip)\d{1,3})\.jpg$/.test(name)?'image/jpeg':
        /^(?:clip|motion)\d{1,3}\.mp4$/.test(name)?'video/mp4':null;
      if(reviewMime){
        const path=join(directory,taskId,section,id,'review',name);
        if((await stat(path).catch(()=>null))?.isFile())return {path,mime:reviewMime};
      }
      const mime = { 'final.mp4': 'video/mp4', 'captions.srt': 'text/plain; charset=utf-8',
        'manifest.json': 'application/json; charset=utf-8' };
      if (Object.hasOwn(mime, name)) return { path: join(directory, taskId, section, id, name), mime: mime[name] };
    }
    throw new DiscoveryError(404, '文件不存在或尚未完成。');
  }
  // A film is opt-in. Only the reusable blocking and timings leave its review,
  // never the old product, portraits, prompts or uploaded asset identifiers.
  async function filmTemplate({id,version}){
    const stale=()=>new DiscoveryError(409,'成片模板已变更或不可用，请刷新后重新选择。');
    if(typeof id!=='string'||typeof version!=='string'||!validId(id)||!validId(version))throw stale();
    const v=(await load(id)).versions.find(v=>v.id===version&&v.status==='ready'&&v.kind==='libtv'&&v.reusable);
    if(!v)throw stale();
    const dir=join(directory,id,'versions',version,'review');
    const data=JSON.parse(await readFile(join(dir,'review.json'),'utf8').catch(()=>{throw stale();}));
    const {recipe,shots,seconds}=data;
    if(data.id!==version||data.kind!=='creative'||!recipe?.scene||!recipe.title||
      !Array.isArray(shots)||!shots.length||shots.length>40||shots.at(-1).end!==seconds||seconds>40)throw stale();
    const {clean,storyCard,story}=filmStory(data);
    const rows=shots.map((s,i)=>{
      if(!s.adapt||s.from!==(shots[i-1]?.end??0)||!(s.end>s.from)||![s.from,s.end].every(t=>Number.isInteger(t*10))||
        !Number.isInteger(s.generate)||s.generate<4||s.generate>15||!recipe.grouped&&s.generate+.001<s.end-s.from||
        !(s.sample>=s.from&&s.sample<s.end))throw stale();
      return {start:s.from,end:s.end,first:i,last:i,time:s.sample,action:clean(s.adapt),camera:clean(s.camera),
        dialogue:'',delivery:s.delivery||'',purpose:clean(s.method),adapt:clean(s.adapt),seconds:s.generate,reset:!!s.reset};
    });
    return {id,version,caseId:'film',...(recipe.productOnly||data.mode==='商品展示'?{productOnly:true}:{}),seven:!!recipe.seven,
      archiveOnly:!!recipe.archiveOnly||!!(recipe.seven&&shots.some(s=>s.method?.startsWith('实拍'))),title:clean(recipe.title),ranges:[[0,seconds]],scene:clean(recipe.scene),
      ...(storyCard?{storyCard,story}:{}),grouped:!!recipe.grouped,replay:recipe.replay||0,split:recipe.split||0,post:reusablePost(recipe.post),shots:rows};
  }
  async function listFilms(tasks){
    const films=[];
    for(const {id} of tasks){
      if(!validId(id))continue;
      const p=await load(id).catch(()=>null);
      for(const v of p?.versions||[]){
        if(!v.reusable)continue;
        const film=await filmTemplate({id,version:v.id}).catch(()=>null);
        if(film)films.push(film);
      }
    }
    return films;
  }
  const retrieving=new Set(),accepting=new Set();
  async function acceptFilm(taskId,input){
    if(!validId(taskId)||typeof input.version!=='string'||!validId(input.version)||input.approved!==true)throw invalid('请先验收当前成片。');
    if(accepting.has(taskId))throw new DiscoveryError(409,'正在归档，请稍候。');
    accepting.add(taskId);
    try{
      const version=(await load(taskId)).versions.find(v=>v.id===input.version&&v.kind==='libtv'&&v.status==='ready'&&v.replicaToken&&v.replicaToken===input.previewToken);
      if(!version)throw invalid('请选择本次复刻稿已合成的成片。');
      if(!version.reusable){
        await archiveFilm(join(directory,taskId,'versions',version.id),taskId,version);
        await modify(taskId,p=>{
          const target=p.versions.find(v=>v.id===version.id&&v.status==='ready'&&v.replicaToken===input.previewToken);
          if(!target)throw invalid('版本已变更。');
          target.reusable=true;target.approvedAt=date();
        });
      }
      return filmTemplate({id:taskId,version:version.id});
    }finally{accepting.delete(taskId);}
  }
  async function prepareReplica(taskId,product,input,archive,casting){
    const state=await summary(taskId,null,product);
    const assets=planningAssets(state.assets,state.libtvMedia,product);
    let plan;
    try{
      plan=replicaPlan(archive,casting,assets.find(a=>a.id===input.assetId),input);
      replicaBoard(plan,assets);
    }catch(e){throw invalid(e.message);}
    return modify(taskId,p=>{
      if((p.replica?.previewToken||'')!==(input.previous||''))throw new DiscoveryError(409,'复刻稿已更新，请刷新后再保存。');
      if(JSON.stringify(p.replica?.concepts[0].plan)===JSON.stringify(plan))return p.replica;
      const draft={previewToken:randomUUID(),input:{casting},concepts:[{title:plan.title,plan}]};
      p.replica=draft;
      return draft;
    });
  }
  async function libtvAction(taskId,product,input,presenters,readFrames,archive){
    if(input?.action==='accept-film')return acceptFilm(taskId,input);
    const current=async()=>{
      const state=await summary(taskId,null,product);
      if(input?.previewToken&&state.replica?.previewToken===input.previewToken){
        if(!['assemble','preflight','draft','voice','voice-plan','seed-list','seed-import','seed-start','seed-poll'].includes(input.action))throw invalid('请按复刻制作单操作。');
        const ref=state.replica.concepts[0].plan.replica.archive;
        if(ref.caseId==='sample')resolveSample(ref,product.name);
        else if(ref.caseId==='film')await filmTemplate(ref);
        else if(archive)await archive.template(ref);
        return {...state,storyboard:state.replica};
      }
      return state;
    };
    if(['voice','voice-plan','seed-list','seed-import','seed-start','seed-poll'].includes(input?.action)){
      const state=await current();
      const {board,plan}=editedBoard(state,input);
      if(board.rows.some(r=>r.direct))throw invalid('连续配音需要所有镜头使用画外音。');
      if(input.action==='voice-plan')return directVoice(board,plan,state.storyboard.voiceGuides?.[input.concept]);
      const context=trackContext(board,input.previewToken,input.concept);
      if(input.action==='seed-start'||input.action==='seed-poll'){
        const paragraphs=input.settings?.paragraphs;
        if(!Array.isArray(paragraphs)||paragraphs.some(p=>typeof p?.text!=='string'))throw invalid('请填写口播稿。');
        const text=paragraphs.map(p=>p.text).join('');
        if(!text||typeof text!=='string'||(input.action==='seed-start'&&input.approved!==true))throw invalid('请确认使用 LibTV 生成口播。');
        const job=input.action==='seed-start'?await seed.start({text,rate:Math.round(input.settings.rate*100),
          reference:await seed.preset(),mood:'natural',approved:true}):await seed.get(input.seedId);
        if(job.text!==text.trim())throw invalid('口播稿已改变，请重新选择录音。');
        return {id:job.id,state:job.state,phase:job.phase,error:job.error};
      }
      if(input.action==='seed-list'){
        const jobs=await seed.list();
        return {takes:jobs.filter(j=>j.state==='ready').map(({id,text,seconds,match})=>({id,text,seconds,match}))};
      }
      if(input.action==='seed-import'){
        const job=await seed.get(input.seedId);
        const {path}=await seed.file(job.id,'voice.wav');
        return studio.importSeed(voices(taskId),context,board,job,path);
      }
      try{return await studio.preview(voices(taskId),context,board.total,input.settings);}
      catch(e){throw e instanceof DiscoveryError?e:invalid('本地配音失败，请检查婷婷语音和 FFmpeg。');}
    }
    if(input?.action==='mix'||input?.action==='assemble'){
      if(active.size)throw new DiscoveryError(409,'已有视频在制作中。');
      active.add(taskId);
      try{
        const assemble=input.action==='assemble'?assembleTimeline:assembleHybrid;
        const state=await current();
        const selection=assemble(state,input);
        if(input.narrator==='track'){
          const {board}=editedBoard(state,input);
          if(input.action!=='assemble'||board.rows.some(r=>r.direct))throw invalid('连续配音仅适用于全画外音分镜。');
          selection.track=await readTrack(voices(taskId),input.trackId,trackContext(board,input.previewToken,input.concept));
        }
        const version={id:randomUUID(),variant:selection.variant||'A',kind:'libtv',...(selection.plan.replica||selection.plan.finish?{replicaToken:input.previewToken,canArchive:!!(selection.plan.replica?.post||selection.plan.finish)}:{}),seconds:selection.plan.total||30,previewOnly:true,status:'running',createdAt:date(),title:selection.plan.title};
        await modify(taskId,p=>{p.versions.unshift(version);});
        const mark=(status,error='')=>modify(taskId,p=>{
          Object.assign(p.versions.find(v=>v.id===version.id),{status,error,finishedAt:date()});
        });
        void renderHybrid({selection,version,speech,directory:join(directory,taskId,'versions',version.id),path:a=>assetPath(taskId,a)})
          .then(()=>mark('ready'),error=>{
            console.error('LibTV hybrid render:',error.message?.slice(-650));
            return mark('failed',error.message?.startsWith('Command failed')?'混剪编码失败，请检查素材格式。':error.message?.slice(0,180));
          }).catch(e=>console.error('版本记录未更新',e.message)).finally(()=>active.delete(taskId));
        return {version};
      }catch(error){active.delete(taskId);throw error;}
    }
    if(['sync','crop'].includes(input?.action)){
      if(retrieving.has(taskId))throw new DiscoveryError(409,'请等待当前素材处理完成。');
      retrieving.add(taskId);
      try{
        await mkdir(join(directory,taskId,'assets'),{recursive:true,mode:0o700});
        return await collectLibTV({state:await summary(taskId,null,product),input,
          productId:String(product.sourceProductId||product.buyinEvidence?.productId||''),
          path:a=>assetPath(taskId,a),commit:entries=>modify(taskId,p=>{
            p.libtvMedia=[...entries,...(p.libtvMedia||[])];
          })});
      }finally{retrieving.delete(taskId);}
    }
    return libtv(taskId,input,{presenters,readFrames,
      load:current,
      path:asset=>assetPath(taskId,asset),
      remember:project=>modify(taskId,p=>{
        p.libtvDrafts=[project,...(p.libtvDrafts||[]).filter(d=>d.uuid!==project.uuid)].slice(0,30);
      })
    });
  }
  return { listFilms,filmTemplate,prepareReplica,libtvAction, summary, upload, sourcePicture, collectPictures, save, start, previewQuick, startQuick, getFile, removeAsset };
}

export async function streamVideoFile(request, response, file) {
  const { size } = await stat(file.path).catch(error=>{
    if(error.code==='ENOENT')throw new DiscoveryError(404,'媒体文件不存在，请检查本机素材。');
    throw error;
  });
  const headers = { 'Content-Type': file.mime, 'Cache-Control': 'private, no-cache', 'Accept-Ranges': 'bytes' };
  let start = 0, end = size - 1;
  const range = request.headers.range;
  if (range) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    if (match?.[1]) { start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), end) : end; }
    else if (match?.[2]) start = Math.max(0, size - Number(match[2]));
    else start = size;
    if (start >= size || end < start) {
      response.writeHead(416, { 'Content-Range': 'bytes */' + size });
      response.end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = end + 1 - start;
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD') response.end();
  else await pipeline(createReadStream(file.path, { start, end }), response).catch(() => response.destroy());
}
