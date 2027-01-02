import {resolveSample,samplePreview,sampleFile} from './creative-samples.js';
import {createPresenterLibrary} from './presenters.js';
import { buyinTarget } from '../dist/product-source.js';
import { productSource,cardGallery } from './product-material.js';
import {directReplica,directorHistory} from './replica-director.js';
import {createCreativeArchive} from './creative-vision.js';
import {creativeSignal} from './creative-director.js';
import { routeGuide,referenceCues } from './video-director.js';
import { createBreakdowns } from './reference-breakdown.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { DiscoveryError } from './request-error.js';
import { createBuyinService } from './buyin.js';
import { planBuyinSearch } from './buyin-ranking.js';
import { readSheet } from 'read-excel-file/node';
import { parseCandidateRows } from '../dist/reference-intake.js';
import {visionFrames} from './deepseek-vision.js';
import { createVideoProduction, maxVideoUpload, streamVideoFile } from './video-production.js';
import { createReferenceMedia } from './video-reference-media.js';

import { creatorHub } from './reference-search.js';
const hub=creatorHub();
const staticFiles = new Map([
  ['/creative-library', ['creative-library.html','text/html; charset=utf-8']],
  ['/creative-library.js', ['creative-library.js','text/javascript; charset=utf-8']],
  ['/creative-library.css', ['creative-library.css','text/css; charset=utf-8']],
  ['/replica', ['replica.html','text/html; charset=utf-8']],
  ['/replica.js', ['replica.js','text/javascript; charset=utf-8']],
  ['/replica-skills.js', ['replica-skills.js','text/javascript; charset=utf-8']],
  ['/replica-plan.js', ['replica-plan.js','text/javascript; charset=utf-8']],
  ['/replica.css', ['replica.css','text/css; charset=utf-8']],
  ['/creative-analysis', ['creative-analysis.html','text/html; charset=utf-8']],
  ['/creative-finish.js', ['creative-finish.js','text/javascript; charset=utf-8']],
  ['/creative-analysis.js', ['creative-analysis.js','text/javascript; charset=utf-8']],
  ['/creative-analysis.css', ['creative-analysis.css','text/css; charset=utf-8']],
  ['/product-source.js', ['product-source.js', 'text/javascript; charset=utf-8']],
  ['/shoot-plan.js', ['shoot-plan.js','text/javascript; charset=utf-8']],
  ['/casting.js', ['casting.js','text/javascript; charset=utf-8']],
  ['/presenters.js', ['presenters.js','text/javascript; charset=utf-8']],
  ['/voice-studio.js', ['voice-studio.js', 'text/javascript; charset=utf-8']],
  ['/production-cut.js', ['production-cut.js', 'text/javascript; charset=utf-8']],
  ['/product-story.js', ['product-story.js', 'text/javascript; charset=utf-8']],
  ['/creative-potential.js', ['creative-potential.js', 'text/javascript; charset=utf-8']],
  ['/creative-picker.js', ['creative-picker.js', 'text/javascript; charset=utf-8']],
  ['/story-cards.js', ['story-cards.js', 'text/javascript; charset=utf-8']],
  ['/creative-scenes.js', ['creative-scenes.js', 'text/javascript; charset=utf-8']],
  ['/creative-templates.js', ['creative-templates.js', 'text/javascript; charset=utf-8']],
  ['/creative-route.js', ['creative-route.js', 'text/javascript; charset=utf-8']],
  ['/video-style.js', ['video-style.js', 'text/javascript; charset=utf-8']],
  ['/material-choice.js', ['material-choice.js', 'text/javascript; charset=utf-8']],
  ['/material-review.js', ['material-review.js', 'text/javascript; charset=utf-8']],
  ['/ai-board.js', ['ai-board.js', 'text/javascript; charset=utf-8']],
  ['/detail-crop.js', ['detail-crop.js', 'text/javascript; charset=utf-8']],
  ['/libtv.js', ['libtv.js', 'text/javascript; charset=utf-8']],
  ['/script-editor.js', ['script-editor.js', 'text/javascript; charset=utf-8']],
  ['/breakdown.js', ['breakdown.js', 'text/javascript; charset=utf-8']],
  ['/product-profile.js', ['product-profile.js', 'text/javascript; charset=utf-8']],
  ['/studio.js', ['studio.js', 'text/javascript; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/model.js', ['model.js', 'text/javascript; charset=utf-8']],
  ['/traffic.js', ['traffic.js', 'text/javascript; charset=utf-8']],
  ['/traffic-page.js', ['traffic-page.js', 'text/javascript; charset=utf-8']],
  ['/traffic-strategy.js', ['traffic-strategy.js', 'text/javascript; charset=utf-8']],
  ['/traffic-pool.js', ['traffic-pool.js', 'text/javascript; charset=utf-8']],
  ['/echarts.js', ['../node_modules/echarts/dist/echarts.esm.min.js', 'text/javascript; charset=utf-8']],
  ['/traffic-charts.js', ['traffic-charts.js', 'text/javascript; charset=utf-8']],
  ['/pilot.js', ['pilot.js', 'text/javascript; charset=utf-8']],
  ['/pilot-page.js', ['pilot-page.js', 'text/javascript; charset=utf-8']],
  ['/reference-intake.js', ['reference-intake.js', 'text/javascript; charset=utf-8']],
  ['/video-plan.js', ['video-plan.js', 'text/javascript; charset=utf-8']],
  ['/production-review.js', ['production-review.js', 'text/javascript; charset=utf-8']],
  ['/video-production-page.js', ['video-production-page.js', 'text/javascript; charset=utf-8']],
  ['/source-options.js', ['../browser-extension/source-options.js', 'text/javascript; charset=utf-8']],
  ['/products-template.csv', ['products-template.csv', 'text/csv; charset=utf-8']],
  ['/assets/demo-products.jpg', ['assets/demo-products.jpg', 'image/jpeg']]
]);

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      throw new DiscoveryError(413, '请求超出长度限制。');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(request, limit = 24_576) {
  if (request.headers['content-type']?.split(';', 1)[0].trim() !== 'application/json') {
    throw new DiscoveryError(415, '请求需要使用 JSON。');
  }
  const body = await readBody(request, limit);
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new DiscoveryError(400, '无法读取搜索条件。');
  }
}

export function createWorkbenchServer({ buyin = createBuyinService(), production = createVideoProduction(), presenters=createPresenterLibrary(),
  creativeArchive=createCreativeArchive(), breakdowns = createBreakdowns(), readReferenceMedia = createReferenceMedia() } = {}) {
  const history=directorHistory();
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    const host = request.headers.host || '';
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
      json(response, 403, { error: '此工作台仅供本机访问。' });
      return;
    }

    try {
      const url = new URL(request.url, 'http://' + host);
      const path = url.pathname;
      const clip=path.match(/^\/api\/creative-samples\/([a-z]+-v[0-9]+)\/clip\.mp4$/);
      if(clip&&['GET','HEAD'].includes(request.method)){
        response.setHeader('Cross-Origin-Resource-Policy','same-origin');
        return await streamVideoFile(request,response,sampleFile(clip[1]));
      }
      const sample=path.match(/^\/api\/creative-samples\/([a-z]+-v[0-9]+)\/([0-9]+)\.jpg$/);
      if(sample&&request.method==='GET'){
        const {mime,bytes}=await samplePreview(sample[1],Number(sample[2]));
        response.writeHead(200,{'Content-Type':mime,'Cache-Control':'private, no-cache','Cross-Origin-Resource-Policy':'same-origin'});
        return response.end(bytes);
      }
      if(path==='/api/creative-films'&&request.method==='GET'){
        return json(response,200,await production.listFilms(buyin.workspace().state?.tasks||[]));
      }
      if(path==='/api/presenters'){
        if(request.method==='GET')return json(response,200,await presenters.list());
        if(request.method==='POST'){
          if(request.headers.origin&&request.headers.origin!=='http://'+host)throw new DiscoveryError(403,'请从本地工作台管理人物。');
          return json(response,200,await presenters.update(await readJson(request,23*1024*1024)));
        }
      }
      const portrait=path.match(/^\/api\/presenters\/images\/([a-z0-9-]+)$/);
      if(portrait&&request.method==='GET'){
        const {bytes,mime}=await presenters.image(portrait[1]);
        response.writeHead(200,{'Content-Type':mime,'Cache-Control':'private, max-age=3600','Cross-Origin-Resource-Policy':'same-origin'});
        return response.end(bytes);
      }
      const video = path.match(/^\/api\/video-production\/([a-zA-Z0-9_-]{1,80})(?:\/(guide|libtv|replica|voices|assets|renders|versions|drafts|storyboard|materials|product-image)(?:\/([a-zA-Z0-9_-]{1,80})(?:\/([a-z.0-9]+))?)?)?$/);
      if (video) {
        const [, id, section, fileId, name] = video;
        const method = request.method;
        if (request.headers.origin && request.headers.origin !== `http://${host}` && !['GET', 'HEAD'].includes(method)) {
          throw new DiscoveryError(403, '请从本地工作台操作制作任务。');
        }
        const state = buyin.workspace().state;
        const task = state?.tasks.find(item => item.id === id);
        const record = task && state.products.find(item => item.id === task.productId &&
          (['抖音','视频号'].includes(item.platform) || (section === 'assets' && item.platform === '小红书')));
        const product=record&&{...record};
        if (!task || !product) {
          throw new DiscoveryError(404, '短视频商品任务不存在，请先保存商品任务。');
        }
        if(section==='replica'&&!fileId&&method==='POST'){
          const input=await readJson(request,65536);
          const archive=input?.archive?.caseId==='sample'?resolveSample(input.archive,product.name):
            input?.archive?.caseId==='film'?await production.filmTemplate(input.archive):await creativeArchive.template(input?.archive||{});
          if(archive.archiveOnly)throw new DiscoveryError(400,'这条记录需要单独核对实拍或换面素材，请查看原成片。');
          if(input.action==='direct'){
            const result=await directReplica(archive,product,input);
            history.record(id,archive,input,result);
            return json(response,200,result);
          }
          const adaptation=history.match(id,archive,input);
          const casting=await presenters.resolve(input.casting);
          return json(response,200,await production.prepareReplica(id,product,input,{...archive,adaptation},casting));
        }
        if(section==='libtv'&&!fileId&&method==='POST'){
          const readFrames=async reference=>{
            const ref=state.references?.find(r=>r.taskId===id&&r.id===reference.id&&r.url===reference.url);
            if(!ref)throw new DiscoveryError(409,'主对标已变化，请重新编排。');
            return breakdowns.frames(ref.url);
          };
          return json(response,200,await production.libtvAction(id,product,await readJson(request,65536),presenters,readFrames,creativeArchive));
        }
        const source=productSource(product);
        if(source&&buyin.productHistory&&(!section||section==='materials')){
          const history=buyin.productHistory(source.id).filter(card=>String(card.productId)===source.id&&card.platform==='抖音');
          const imageUrls=[...new Set([...source.urls,...history.flatMap(card=>[card.imageUrl,...cardGallery(card)])].filter(Boolean))];
          const latest=history.find(row=>row.commodityId||row.promotionId);
          const old=product.buyinEvidence||{};
          product.buyinEvidence={...old,imageUrls};
          if(latest&&!old.commodityId&&!old.promotionId)Object.assign(product.buyinEvidence,
            {commodityId:latest.commodityId,promotionId:latest.promotionId});
        }
        const savedRefs = (state.references || []).filter(ref => ref.taskId === id);
        if(section==='guide'&&method==='GET'&&fileId&&(!name||name==='frames'||name==='creative')){
          const ref=savedRefs.find(r=>r.id===fileId);
          if(!ref)throw new DiscoveryError(404,'对标不在当前任务中。');
          if(name==='frames')return json(response,200,await breakdowns.frames(ref.url));
          const mediaAnalysis=ref.transcript?.trim()?null:await breakdowns.forPlan(ref.url);
          if(name==='creative')return json(response,200,creativeSignal({...ref,mediaAnalysis}));
          return json(response,200,routeGuide({transcript:ref.transcript,mediaAnalysis},product));
        }
        if (!section && method === 'GET') {
          const summary=await production.summary(id, task.brief, product);
          const draft=summary.storyboard;
          if(draft?.structure?.source==='analysis'&&!draft.structure.beats&&draft.references?.[0]?.url){
            const media=await breakdowns.forPlan(draft.references[0].url).catch(()=>null);
            if(media)draft.structure.beats=referenceCues(media);
          }
          return json(response, 200, { ...summary, buyinTarget:buyinTarget(product),
            referenceChoices: savedRefs.map(({ id, title, selected }) => ({ id, title, selected })) });
        }
        if (!section && method === 'PUT') return json(response, 200, await production.save(id, await readJson(request)));
        if(section==='materials'&&!fileId&&method==='POST'){
          const input=request.headers['content-type']?await readJson(request,262144):{};
          if(typeof input?.extension==='string'&&/^(未连接|旧版|已连接|[0-9.]{1,20})$/.test(input.extension))
            product.detailExtension=input.extension;
          if(typeof input?.detailError==='string'&&!input.gallery)
            product.detailError=input.detailError.replace(/[\r\n]/g,' ').slice(0,160);
          if(input?.gallery){
            const g=input.gallery,target=buyinTarget(product);
            if(!target||target.productId!==g.productId||!/^\d{8,24}$/.test(g.commodityId)||
              target.commodityId&&target.commodityId!==g.commodityId)throw new DiscoveryError(400,'详情与任务商品不一致。');
            product.detailImages=cardGallery({imageUrls:g.imageUrls});
            product.extraChecked=Array.isArray(g.skuImages)&&Array.isArray(g.detailImages);
            product.specImages=cardGallery({imageUrls:g.skuImages}).slice(0,8);
            product.descriptionImages=cardGallery({imageUrls:g.detailImages}).slice(0,8);
          }
          if(input?.preview){
            const v=input.preview;
            if(v.error)product.previewReport={error:String(v.error).slice(0,150)};
            else{
              if(!source||v.productId!==source.id)throw new DiscoveryError(400,'预览商品 ID 与任务不一致。');
              product.previewReport={};
              product.previewGroups={};
              for(const key of ['gallery','sku','description']){
                const urls=cardGallery({imageUrls:v[key]}).slice(0,10);
                product.previewGroups[key]=urls;
                product.previewReport[key]=urls.length;
              }
            }
          }
          const materialScan=await production.collectPictures(id,product);
          const {assets}=await production.summary(id,task.brief,product);
          return json(response,200,{materialScan,assets});
        }
        if(section==='product-image'&&!fileId&&method==='POST'){
          return json(response,200,await production.sourcePicture(id,product));
        }
        if (section === 'assets' && !fileId && method === 'GET') {
          const {assets} = await production.summary(id, task.brief, product);
          return json(response, 200, {assets});
        }
        if (section === 'assets' && !fileId && method === 'POST') {
          if (request.headers['content-type'] !== 'application/octet-stream') throw new DiscoveryError(415, '请选择本地素材文件。');
          return json(response, 201, await production.upload(id, url.searchParams, await readBody(request, maxVideoUpload)));
        }
        if (section === 'assets' && fileId && !name && method === 'DELETE') {
          await production.removeAsset(id, fileId);
          return json(response, 200, { removed: true });
        }
        if (['drafts', 'storyboard'].includes(section) && !fileId && method === 'POST') {
          const input = await readJson(request);
          const preferred = savedRefs.filter(ref => ref.selected);
          if (input.referenceId && !savedRefs.some(r => r.id === input.referenceId)) {
            throw new DiscoveryError(400, '这条参考不在当前任务中。');
          }
          if (input.route !== 'creative' && input.referenceId === undefined && preferred.length > 1 && !input.draftId) {
            throw new DiscoveryError(400, '请只选择一条主对标。');
          }
          const ref = input.route !== 'creative' && input.referenceId === undefined ? (preferred[0] || (savedRefs.length === 1 ? savedRefs[0] : null))
            : savedRefs.find(r => r.id === input.referenceId);
          const refs = ref ? [{ id: ref.id, title: ref.title, url: ref.url, purpose: ref.purpose, notes: ref.notes, transcript: ref.transcript }] : [];
          if (section === 'storyboard') {
            if(input.useNarration===true&&(!ref||input.narrationReferenceId!==ref.id||input.useDeepSeek!==true||
              input.route!=='smart'||input.videoStyle!=='C'||![30,35,40].includes(Number(input.seconds))))
              throw new DiscoveryError(400,'请对当前主对标重新确认整条口播编排。');
            if(input.useVision===true&&(!ref||input.visionReferenceId!==ref.id||input.useDeepSeek!==true||
              input.route!=='smart'||input.videoStyle!=='C'||![30,35,40].includes(Number(input.seconds))))
              throw new DiscoveryError(400,'请对当前主对标重新确认 DeepSeek 视觉跟拍。');
            const selection=input.casting;
            input.casting=await presenters.resolve(selection);
            if(input.casting){
              if(selection.automatic===true)input.casting.automatic=true;
              input.casting.requestedId=selection.requestedId===input.casting.person?.id?selection.requestedId:'';
              if(input.casting.mode==='product'&&selection.automatic&&selection.requestedId){
                const chosen=(await presenters.list()).find(p=>!p.archived&&p.id===selection.requestedId);
                if(chosen)input.casting.requestedId=chosen.id;
              }
              if(!input.casting.automatic)input.casting.requestedMode=selection.requestedMode===input.casting.mode?selection.requestedMode:'';
              if(input.videoStyle==='A'&&input.casting.mode!=='product')throw new DiscoveryError(400,'商品展示只能使用仅商品模式。');
            }
            let creativeReference,archive;
            if(input.route==='creative'&&input.archive){
              if(input.creativeReferenceId||input.useDeepSeek!==true)throw new DiscoveryError(400,'使用视觉档案需开启 DeepSeek 并清空其他创意参考。');
              archive=input.archive.caseId==='film'?await production.filmTemplate(input.archive):await creativeArchive.template(input.archive);
              if(ref?.url?.includes('/video/'+archive.id))throw new DiscoveryError(400,'请选择不同于主对标的档案。');
            }
            if(input.route==='creative'&&input.creativeReferenceId){
              const idea=savedRefs.find(r=>r.id===input.creativeReferenceId);
              if(!idea||idea.id===ref?.id||idea.url&&idea.url===ref?.url)
                throw new DiscoveryError(400,'请为当前项目选择一条与主对标不同的创意参考。');
              creativeReference={...idea,mediaAnalysis:idea.transcript?.trim()?null:await breakdowns.forPlan(idea.url)};
            }
            if (refs.length && !String(input.referenceTranscript || '').trim() && !ref.transcript?.trim()) {
              refs[0].mediaAnalysis = await breakdowns.forPlan(ref.url) || (input.route==='creative'?null:await readReferenceMedia(ref));
            }
            return json(response, 200, await production.previewQuick(id, input, product, refs, task.profile,
              {creativeReference,archive,frames:(r,media)=>visionFrames(r,media,breakdowns.frames)}));
          }
          return json(response, 202, await production.startQuick(id, input, product, refs));
        }
        if (section === 'renders' && !fileId && method === 'POST') {
          const { selection } = await readJson(request);
          const refs = task.brief?.referenceSnapshot || [];
          return json(response, 202, await production.start(id, selection, task.brief, refs));
        }
        if (fileId && ['assets', 'versions','voices'].includes(section) && ['GET', 'HEAD'].includes(method)) {
          if (section === 'versions' && name === 'final.mp4' && url.searchParams.has('download')) {
            response.setHeader('Content-Disposition', 'attachment; filename="video-' + fileId + '.mp4"');
          }
          return await streamVideoFile(request, response, await production.getFile(id, section, fileId, name));
        }
        throw new DiscoveryError(404, '未找到制作功能。');
      }
      if(path==='/api/references/creative'&&request.method==='POST'){
        if(request.headers.origin!=='http://'+host)throw new DiscoveryError(403,'请从本机工作台打开创意档案。');
        return json(response,200,await creativeArchive.run(await readJson(request,131072)));
      }
      if (path === '/api/references/analysis' && request.method === 'POST') {
        if(request.headers.origin!=='http://'+host) throw new DiscoveryError(403,'请从本机工作台拆解。');
        return json(response,200,await breakdowns.analyze(await readJson(request)));
      }
      if (path === '/api/references/search' && request.method === 'POST') {
        if (request.headers.origin !== 'http://' + host) throw new DiscoveryError(403,'请从本机工作台搜索。');
        const input=await readJson(request);
        const result=input.action==='status'?await hub.status():
          input.action==='read'?await hub.read(input.job,input.importNow===true):await hub.start(input);
        return json(response,200,result);
      }
      if (path === '/api/references/import' && request.method === 'POST') {
        if (request.headers.origin && request.headers.origin !== `http://${host}`) {
          throw new DiscoveryError(403, '请从本地工作台导入作品表。');
        }
        if (request.headers['content-type'] !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
          throw new DiscoveryError(415, '请选择 .xlsx 作品表。');
        }
        const body = await readBody(request, 2 * 1024 * 1024);
        let rows;
        try {
          rows = await readSheet(body, '作品');
        } catch {
          throw new DiscoveryError(400, '无法读取文件，请确认 .xlsx 内含名为「作品」的工作表。');
        }
        let preview;
        try { preview = parseCandidateRows(rows); }
        catch (error) { throw new DiscoveryError(400, error.message); }
        json(response, 200, preview);
        return;
      }
      if (path === '/api/buyin/status' && request.method === 'GET') {
        json(response, 200, await buyin.status());
        return;
      }
      if (path === '/api/catalog' && request.method === 'GET') {
        json(response, 200, await buyin.catalog(Object.fromEntries(url.searchParams)));
        return;
      }
      if (path === '/api/workspace' && request.method === 'GET') {
        json(response, 200, buyin.workspace());
        return;
      }
      if (['/api/workspace', '/api/catalog/wechat', '/api/catalog/strategy', '/api/catalog/plan', '/api/catalog/run'].includes(path) &&
          request.method === 'POST') {
        if (request.headers.origin && request.headers.origin !== `http://${host}`) {
          throw new DiscoveryError(403, '请从本地工作台提交。');
        }
        const input = await readJson(request, 5_242_880);
        const result = path === '/api/workspace' ? buyin.saveWorkspace(input) :
          path === '/api/catalog/wechat' ? buyin.importWechat(input) :
          path === '/api/catalog/strategy' ? buyin.saveStrategy(input) :
          path === '/api/catalog/plan' ? buyin.sourcePlan(input) : await buyin.importDiscovery(input);
        json(response, 200, result);
        return;
      }
      if (path === '/api/buyin/qr' && request.method === 'GET') {
        const qr = await buyin.qr();
        response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' });
        response.end(qr);
        return;
      }
      if (['/api/buyin/start', '/api/buyin/import', '/api/buyin/plan', '/api/buyin/history', '/api/buyin/images'].includes(path) && request.method === 'POST') {
        if (request.headers.origin && request.headers.origin !== `http://${host}`) {
          throw new DiscoveryError(403, '请从本地工作台启动百应任务。');
        }
        if (path.endsWith('/import')) {
          json(response, 200, await buyin.importSnapshot(await readJson(request, 5_242_880)));
        } else if (path.endsWith('/plan')) {
          json(response, 200, planBuyinSearch(await readJson(request)));
        } else if (path.endsWith('/history')) {
          json(response, 200, await buyin.recordAttempt(await readJson(request)));
        } else if (path.endsWith('/images')) {
          json(response, 200, await buyin.supplementImages(await readJson(request, 524288)));
        } else {
          json(response, 202, buyin.start(await readJson(request)));
        }
        return;
      }
      const asset = staticFiles.get(path);
      if (asset && ['GET', 'HEAD'].includes(request.method)) {
        const [name, type] = asset;
        const body = await readFile(new URL(`../dist/${name}`, import.meta.url));
        response.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-cache' });
        response.end(request.method === 'HEAD' ? undefined : body);
        return;
      }
      json(response, 404, { error: '未找到页面或接口。' });
    } catch (error) {
      json(response, error.status || 500, { error: error.status ? error.message : '工作台服务暂时无法处理该请求。' });
    }
  });
  server.on('close', () => { void buyin.close().catch(() => {}); });
  return server;
}
