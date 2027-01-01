import {mountLibrary} from './presenters.js';
import { buyinTarget,detailLink,fetchBuyinDetail,collectBuyinGallery,plaza } from './product-source.js';
import { analyzeButton, openBreakdown } from './breakdown.js';
import {creativePotential} from './creative-potential.js';
import { creativeQueries } from './creative-templates.js';
import { ideas, rank, recommendWorks, mainWork } from './studio.js';
import { allocateTraffic, renderPoolRows, renderDistribution, dailyLimits, trafficDay, readOrganic, poolCandidates, demoCandidates, renderPool, candidateForm, organicForm, quickPlan } from './traffic-pool.js';
import {creativeHome} from './creative-picker.js';
import { assessProduct, profileEntry } from './product-profile.js';
import { mountCreativeHome, mountVideoProduction, studioVersions, uploadFields, uploadMaterial } from './video-production-page.js';
import { syncWechatProducts, findPoolProduct, addSelected, categories, platforms, loadState, saveState, safeUrl, parseCsv, mergeProducts, mergeBuyinResult, sameWork, findLocalReferences } from './model.js';
import { wechatCategories, sourceCategories, sourceBoards, sourcePeriods, sourceGenres } from './source-options.js';
import { trafficPlans, buildTrafficPlan, buildTrafficActual, suggestedTrafficCommission } from './traffic.js';
import { renderTraffic, renderTrafficSimulation } from './traffic-page.js';
import { mountTrends, renderReview, recordTrafficObservation } from './traffic-charts.js';
import { isPaperPilot, paperReferences, paperDraft, referenceRelations, parseReferenceCounts, isSameProductVideoSample, referenceSnapshot } from './pilot.js';
import { renderPilotEditor, runPilot } from './pilot-page.js';
import { filterCandidates, mergeCandidates, referencePurposes, purposeName, makeEditorialDraft, noteMarkdown, suggestReference } from './reference-intake.js';
const candidateFilters = new Map();
const searchPurposes = new Map();
const projects = new Map();
const profileFields = [
  ['feature','商品特色','款式、规格和区别于同类的细节'],
  ['audience','用户群体','哪些人最需要它'],
  ['persona','顾客画像','购买动机、使用习惯和具体困扰'],
  ['scene','使用场景','在什么地方、什么时候使用'],
  ['question','购买顾虑','下单前需要确认什么']
];

let openLibraryFor,openSetupFor;
const mainFor = task => mainWork(task,state.references,projects.get(task.id));

const glyphs = {
  rocket: '<path d="M7 14c-2 0-4 2-4 5 3 0 5-2 5-4M8 13l3 3c5-1 9-5 10-12-7 1-11 5-13 9Z"/><path d="m10 8-4 1-3 3 5 1m8 1-1 4-3 3-1-5"/><circle cx="16" cy="9" r="1.5"/>',
  people: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2M16 4a4 4 0 0 1 0 7M18 14a5 5 0 0 1 4 5v2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  box: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M9 15h6M6 7V4h12v3"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 8 6 4-6 4z"/>',
  file: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  chart: '<path d="M4 4v16h17M8 16v-3m5 3V8m5 8V5"/>',
  plug: '<path d="M8 3v5m8-5v5M6 8h12v3a6 6 0 0 1-12 0zm6 9v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  sparkle: '<path d="M12 2c0 7-3 10-10 10 7 0 10 3 10 10 0-7 3-10 10-10-7 0-10-3-10-10Z"/>',
  trend: '<path d="m3 17 6-6 4 4 7-8m-6 0h6v6"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".7"/>',
  link: '<path d="m9 15 6-6m-6 8-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 2a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-2 2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 2.8c-1 .4-1 .9-1 2m0 3h.01"/>',
  inbox: '<path d="M4 11l3-6h10l3 6v8H4zM4 12h5l1 3h4l1-3h5"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>'
};

const pages = {
  buyin: { label: '选品', icon: 'target' },
  products: { label: '选品池', icon: 'box' },
  catalog: { label: '商品库', icon: 'inbox' },
  profile: { label:'商品资料', icon:'box' },
  tasks: { label: '创作项目', icon: 'grid' },
  presenters: { label:'人物库', icon:'people' },
  references: { label: '找爆款', icon: 'film' },
  briefs: { label: '内容创作', icon: 'file' },
  budget: { label: '投流测算', icon: 'chart' },
  sources: { label: '数据源', icon: 'plug' }
};

const sources = [
  { name: '微信小店选品广场', platform: '视频号', purpose: '关键词与类目采集、商品 ID 和佣金', status: 'Edge 扩展', url: 'https://store.weixin.qq.com/talent/pool/home' },
  { name: '抖音精选联盟', platform: '抖音', purpose: '达人选品、推广资格与佣金', status: '待授权接入', url: 'https://op.jinritemai.com/docs/api-docs/61/1725' },
  { name: '小红书选品中心', platform: '小红书', purpose: '买手选品和推广资格，支持手动核验后导入', status: '官方端核验', url: 'https://school.xiaohongshu.com/lesson/normal/b19973a777764a729a69008e2744f1eb' },
  { name: '蝉妈妈', platform: '抖音', purpose: '找起量商品和同款带货内容，待验证商品与作品的查询覆盖', status: '待验证', url: 'https://www.chanmama.com/open-platform/' },
  { name: '巨量千川', platform: '抖音', purpose: '素材报表与投放数据待授权，当前支持手工回填', status: '待授权接入', url: 'https://open.oceanengine.com/mui/doc/v2/1776463843653639' }
];

const root = document.querySelector('#layout');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const state = loadState();
const filters = { platform: '全部平台', query: '', sort: 'default', view: 'all', category: '' };
const currency = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const linkedTask=['#briefs','#references'].includes(location.hash)&&new URLSearchParams(location.search).get('task');
if(linkedTask&&location.hash==='#references'&&new URLSearchParams(location.search).has('inspiration')){
  searchPurposes.set(linkedTask,'creative');
  candidateFilters.set(linkedTask,{purpose:'creative'});
}
let selectedTaskId = linkedTask||sessionStorage.getItem('studio-task')||'';
let mobileNav = false;
let noticeTimer;
let buyinState = null;
let buyinBrowserProgress = '';
let buyinActiveRunId = '';
let buyinTimer;
let buyinRefreshing = false;
let buyinRequestError = '';
let buyinSelectionError = '';
let buyinSelecting = false;
let buyinImageNote = '';
let buyinResultVersion = 0;
let workspaceRevision = null;
let workspaceWrite = Promise.resolve();
let catalogState = {};
let catalogOffset = 0;
let catalogView = '';
let catalogPlatform = '';
let catalogFilters = {};
let selectionPlatform = '抖音';
const wechatDefaults = { priceMin: 5, priceMax: 100, minMonthly: 100, minCommission: 5, minShopScore: 4.25 };
const wechatPlan = { mode: 'keyword', category: '全部', keyword: '', ...wechatDefaults };
try { Object.assign(wechatPlan, JSON.parse(localStorage.getItem('wechat-selection-plan'))); } catch {}
for (const [key, value] of Object.entries(wechatDefaults)) {
  if (wechatPlan[key] === '') wechatPlan[key] = value;
}
let wechatBatch;
try { wechatBatch = JSON.parse(sessionStorage.getItem('wechat-last-ranking')); } catch {}
let wechatProgress = '等待启动任务';
let wechatLog = [];
try {
  const history = JSON.parse(localStorage.getItem('wechat-selection-history'));
  if (Array.isArray(history)) wechatLog = history.map(item => item.status === '等待结果' ? { ...item, status: '未记录完成' } : item);
} catch {}
let wechatBusy = false;
let wechatError = '';
let catalogError = '';
let catalogHistory = null;
let sourceForm = { kind: 'rank' };
let pickerConditions = {};
const isWechat = () => selectionPlatform === '视频号';
const pickerBusy = () => isWechat() ? wechatBusy : buyinActive();
const buyinLocalLogKey = 'affiliate-workbench.buyin-unsynced';
const discoveryByTask = new Map();
const trafficSelection = new Map();
let poolDemo = false;
let releaseTrends;
let reviewId;
let trafficItems = [];
const reviewPanel = () => renderReview(trafficItems.filter(item => item.plan.actual && item.demo === poolDemo),
  reviewId, { html,money,options });
let demoLimits = dailyLimits({ budget: 80, loss: 65 });
const trafficTasks = () => state.tasks.filter(task => productOf(task)?.platform === '抖音');
function renderAdvanced() {
  render();
  const panel = document.querySelector('[data-pool-advanced]');
  if (panel) panel.open = true;
}
const number = new Intl.NumberFormat('zh-CN');
const shortDate = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });
const runDate = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' });

function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]}</svg>`;
}

function html(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function money(value) {
  return Number.isFinite(value) ? currency.format(value) : '待补';
}

function href(url, label) {
  const safe = safeUrl(url);
  return safe ? `<a class="text-link" href="${html(url)}" target="_blank" rel="noopener noreferrer">${html(label)}</a>` : '';
}

function productLink(row){
  const target=buyinTarget(row);
  if(!target)return href(row.url,row.platform==='视频号'?'微信小店详情':'查看原商品');
  try{target.commodityId||=localStorage.getItem('buyin-detail/'+target.productId)||'';}catch{}
  const url=detailLink(target);
  if(url)return href(url,'百应商品详情');
  return `<button type="button" class="text-link" data-buyin-detail="${html(JSON.stringify(target))}">查找百应详情</button><span data-detail-status></span>`;
}

document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-buyin-detail]');
  if(!button||button.disabled)return;
  button.disabled=true;
  const info=button.nextElementSibling;
  const target=JSON.parse(button.dataset.buyinDetail);
  info.textContent=' 正按商品 ID 匹配百应记录…';
  try{
    const result=await fetchBuyinDetail(buyinBrowserRequest,target,true);
    try{localStorage.setItem('buyin-detail/'+target.productId,result.commodityId);}catch{}
    button.outerHTML=href(detailLink(result),'百应商品详情');
    info.textContent='';
  }catch(e){
    info.innerHTML=' '+html(e.message)+' '+href(plaza,'打开百应选品广场');
    button.disabled=false;
  }
});

function options(values, selected) {
  return values.map(value => {
    const [key, label] = Array.isArray(value) ? value : [value, value];
    return `<option value="${html(key)}"${key === selected ? ' selected' : ''}>${html(label)}</option>`;
  }).join('');
}

function badge(label, type = '') {
  return `<span class="badge ${type}">${html(label)}</span>`;
}

function platformBadge(platform) {
  return badge(platform, platform === '抖音' ? 'douyin' : platform === '小红书' ? 'redbook' : 'green');
}

function productPhoto(product, extra = '') {
  const imageUrl = safeUrl(product.market?.imageUrl || product.buyinEvidence?.imageUrl);
  if (imageUrl) return `<img class="product-photo ${extra}" src="${html(imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  const photo = Number.isInteger(product.photo) ? ` photo-${product.photo}` : '';
  return `<span class="product-photo${photo} ${extra}" aria-hidden="true">${photo ? '' : icon('box', 22)}</span>`;
}

function productOf(task) {
  return state.products.find(product => product.id === task?.productId);
}

function taskFor(productId) {
  return state.tasks.find(task => task.productId === productId);
}

function activeTask() {
  return state.tasks.find(task => task.id === selectedTaskId) || state.tasks[0];
}

function taskStage(task) {
  if(projects.get(task.id)?.ready) return ['已有视频草稿','briefs'];
  if(mainFor(task)) return ['已选主对标','briefs'];
  const plans = trafficPlans(task);
  if (plans.some(plan => plan.actual?.source === 'manual')) return ['试投实绩已回填', 'budget'];
  if (plans.some(plan => plan.actual?.source === 'demo')) return ['试投演示已回填', 'budget'];
  if (plans.length) return ['试投卡已保存', 'budget'];
  if (task.brief) return ['内容简报已保存', 'briefs'];
  if (state.references.some(reference => reference.taskId === task.id && reference.selected)) return ['已有采用对标', 'briefs'];
  return ['待选对标', 'references'];
}

function notify(message) {
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3000);
}

function persist(message) {
  const saved = persistWorkspace();
  notify(saved ? message : `${message}。浏览器无法保存，刷新后本次会话数据会丢失。`);
}

function persistWorkspace() {
  const saved = saveState(state);
  const snapshot = structuredClone(state);
  workspaceWrite = workspaceWrite.then(async () => {
    if (workspaceRevision === null) {
      try {
        if (localStorage.getItem('affiliate-workbench/workspace-migrated')) {
          localStorage.setItem('affiliate-workbench/workspace-pending', '1');
        }
      } catch {}
      return;
    }
    try {
      const response = await localPost('/api/workspace', { revision: workspaceRevision, state: snapshot });
      workspaceRevision = response.revision;
    } catch (error) {
      workspaceRevision = null;
      try { localStorage.setItem('affiliate-workbench/workspace-pending', '1'); } catch {}
      notify(error.message + '。本次修改保存在当前浏览器。');
    }
  });
  return saved;
}

async function loadWorkspace() {
  try {
    const response = await fetch('/api/workspace', { cache: 'no-store' });
    if (!response.ok) return;
    const workspace = await response.json();
    workspaceRevision = workspace.revision;
    if (localStorage.getItem('affiliate-workbench/workspace-pending')) {
      workspaceRevision = null;
      notify('当前浏览器保留了未同步的工作区修改。');
      return;
    }
    const migrated = localStorage.getItem('affiliate-workbench/workspace-migrated');
    if (workspace.state) {
      if (!migrated) {
        let changed = false;
        for (const key of ['products', 'tasks', 'references']) {
          const existing = new Set(workspace.state[key].map(item => item.id));
          const additions = state[key].filter(item => !existing.has(item.id) && !item.id?.startsWith('demo-'));
          workspace.state[key].push(...additions);
          changed ||= Boolean(additions.length);
        }
        Object.assign(state, workspace.state);
        if (changed) persistWorkspace();
      } else Object.assign(state, workspace.state);
    } else if (state.tasks.length || state.references.length || state.products.some(item => !item.id?.startsWith('demo-'))) {
      persistWorkspace();
    }
    await workspaceWrite;
    if (workspaceRevision !== null) localStorage.setItem('affiliate-workbench/workspace-migrated', '1');
    saveState(state);
  } catch { /* The existing browser copy is still available offline. */ }
}

function currentPage() {
  const key = location.hash.slice(1);
  return Object.hasOwn(pages, key) ? key : 'buyin';
}

function go(page, task) {
  if (task) selectedTaskId = task.id;
  if (currentPage() === page) {
    render();
    return;
  }
  location.hash = page;
}

function render() {
  if(selectedTaskId) sessionStorage.setItem('studio-task',selectedTaskId);
  const page = currentPage();
  if(page!=='briefs'&&location.search&&new URLSearchParams(location.search).has('task'))history.replaceState(null,'',location.pathname+location.hash);
  const { label } = pages[page];
  releaseTrends?.();
  releaseTrends = null;
  root.innerHTML = `
    <aside class="sidebar ${mobileNav ? 'open' : ''}" aria-label="主导航">
      <a class="brand" href="#buyin"><span class="brand-icon">${icon('rocket', 23)}</span><span>带货工作台</span></a>
      <div class="nav-caption">工作区</div>
      <nav>${Object.entries(pages).filter(([key]) => key !== 'sources' && key !== 'catalog').map(([key, item]) => navLink(key, item, page === 'catalog' ? 'buyin' : page)).join('')}</nav>
      <div class="nav-caption tools-caption">设置</div>
      <nav>${navLink('sources', pages.sources, page)}</nav>
      <div class="sidebar-bottom"><span class="workspace-mark">工</span><div><strong>本地工作区</strong><small>第一阶段</small></div></div>
    </aside>
    ${mobileNav ? '<button class="nav-backdrop" data-action="menu" aria-label="关闭菜单"></button>' : ''}
    <div class="workspace">
      <header class="topbar">
        <div class="crumb"><button class="icon-button mobile-menu" data-action="menu" aria-label="切换导航">${icon('menu')}</button><span>工作区</span>${icon('chevron', 14)}<strong>${label}</strong></div>
        <div class="top-actions"><span class="mode"><span></span>本地预览</span><button class="icon-button" data-action="help" aria-label="使用帮助">${icon('help', 20)}</button></div>
      </header>
      <main id="main" tabindex="-1" class="main-content">${page === 'products' ? renderProducts() : renderPage(page)}</main>
    </div>`;
  if(page==='briefs'){
    const taskId=root.querySelector('[data-video-production]')?.dataset.videoProduction;
    if(taskId&&!root.querySelector('[data-creative-home]')){
      root.querySelector('.nav-link.active').href='/?task='+encodeURIComponent(taskId)+'#briefs';
    }
  }
  if(page==='presenters')void mountLibrary(root.querySelector('[data-presenters]'));
  if(page==='references') void connectHub(root.querySelector('[data-form=online]'));
  if (page === 'budget') releaseTrends = mountTrends(root);
  document.title = `${label} · 带货工作台`;
  const production = root.querySelector('[data-video-production]');
  if (production) void workspaceWrite.then(() => {
    if (!production.isConnected) return;
    const owner=state.tasks.find(item=>item.id===production.dataset.videoProduction);
    if(production.hasAttribute('data-creative-home'))return mountCreativeHome(production,owner);
    const mode=production.dataset.mode;
    return mountVideoProduction(production,owner,{
      openSetup:mode==='setup',productName:productOf(owner).name,openLibrary:mode==='library',
      reviewStage:production.dataset.stage,reviewVersion:production.dataset.version,readPreview:productId=>buyinBrowserRequest('trade-preview','',30000,{productId}),hasDetailSources:async()=>{
        const {version}=await buyinBrowserRequest('ping','',4000);
        const [major,minor,patch]=String(version).split('.').map(Number);
        return major>0||minor>2||minor===2&&patch>=5;
      },readBuyin:(target,onStatus,foreground)=>collectBuyinGallery(buyinBrowserRequest,target,onStatus,foreground),sourceLink:productLink(productOf(owner)),
      productLabel:ideas(productOf(owner),owner.profile).label.replace(/超韧plus/i,''),
      referenceTools:id=>{
        const ref=state.references.find(r=>r.taskId===owner.id&&r.id===id);
        return ref ? href(ref.url,'查看原作')+analyzeButton(ref,html) : '';
      }
    });
  });
}

function navLink(key, item, current) {
  return `<a href="#${key}" class="nav-link ${key === current ? 'active' : ''}"${key === current ? ' aria-current="page"' : ''}>${icon(item.icon, 19)}<span>${item.label}</span></a>`;
}

function renderProducts() {
  const pending = state.products.filter(product => !product.outOfPool && !taskFor(product.id)).length;
  const rising = state.products.filter(product => !product.outOfPool && product.signal === '近期起量').length;
  return `
    <section class="hero" aria-labelledby="page-title">
      <div class="hero-content"><div class="hero-label">${icon('target', 15)}商品发现</div>
        <h1 id="page-title">选品工作台</h1>
        <p>筛选候选商品，核对推广条件，确认后开始找对标内容。</p>
        <div class="hero-actions"><a class="button hero-button" href="#buyin">${icon('target', 18)}多平台选品</a><button class="button hero-button" data-action="product">${icon('plus', 18)}导入商品</button></div>
      </div>
      <div class="hero-art" aria-hidden="true"><div class="orbit orbit-outer"></div><div class="orbit orbit-middle"></div><div class="orbit orbit-inner"></div><div class="art-center">${icon('box', 48)}</div><div class="art-satellite art-spark">${icon('sparkle', 22)}</div><div class="art-satellite art-trend">${icon('trend', 29)}</div><span class="art-dot"></span></div>
    </section>
    <section class="stats" aria-label="选品概况">
      ${stat('box', 'blue', '候选商品', state.products.filter(item => !item.outOfPool).length, '查看全部', 'all')}
      ${stat('trend', 'amber', '近期起量', rising, '筛选起量商品', 'rising')}
      ${stat('check', 'mint', '已确认选品', state.tasks.length, pending ? `${pending} 件待选择` : '查看商品任务', 'tasks')}
    </section>
    <div class="products-layout">
      <section class="panel product-panel" aria-labelledby="pool-title">
        <div class="panel-head"><div><h2 id="pool-title">候选商品池</h2><p>按商品名、平台与类目定位候选</p></div><div class="panel-actions"><button class="button secondary small" data-action="csv">${icon('upload', 16)}导入 CSV</button></div></div>
        <div class="toolbar">
          <div class="tabs" aria-label="筛选平台">${['全部平台', ...platforms].map(platform => `<button class="tab ${filters.platform === platform ? 'active' : ''}" data-action="platform" data-value="${platform}" aria-pressed="${filters.platform === platform}">${platform}</button>`).join('')}</div>
          <label class="search-field">${icon('search', 17)}<input name="search" placeholder="搜索商品" aria-label="搜索商品" value="${html(filters.query)}"></label>
        </div>
        <div class="table-tools">
          <label class="select-wrap">${icon('filter', 17)}<select data-filter="category" aria-label="筛选类目">${options([['', '全部类目'], ...new Set([...categories, ...state.products.map(product => product.category)])], filters.category)}</select>${icon('down', 14)}</label>
          <label class="select-wrap"><select data-filter="status" aria-label="跟进状态">${options([['','全部状态'],'待核验','待确认','已确认','已搁置'],filters.status)}</select>${icon('down',14)}</label>
          <label class="select-wrap"><select data-filter="sort" aria-label="商品排序">${options([['default','默认排序'], ['creative','创意潜力从高到低'], ['price','价格从低到高'], ['commission','佣金率从高到低']], filters.sort)}</select>${icon('down', 14)}</label>
          ${filters.view === 'rising' ? '<button class="button subtle small" data-action="filter" data-value="all">清除起量筛选</button>' : ''}
        </div>
        <div id="table-results">${productTable()}</div>
      </section>
      <div class="aside-panels">
        ${renderCurrentTask()}
        <section class="panel source-panel"><div class="panel-head"><div><h2>数据接入</h2><p>管理候选与对标的来源</p></div></div>
          <div class="source-mini"><span class="source-icon dy">${icon('box', 17)}</span><div><strong>抖音精选联盟</strong><small>等待应用与账号授权</small></div>${badge('待接入', 'muted')}</div>
          <div class="source-mini"><span class="source-icon xhs">${icon('target', 17)}</span><div><strong>小红书选品中心</strong><small>官方端核验后导入</small></div>${badge('手动', 'muted')}</div>
          <div class="source-mini"><span class="source-icon">${icon('box',17)}</span><div><strong>视频号 · 微信小店</strong><small>Edge 选品广场</small></div></div>
          <a class="panel-link" href="#sources">查看数据源 ${icon('chevron', 15)}</a>
        </section>
      </div>
    </div>`;
}

function stat(symbol, color, label, count, detail, action) {
  return `<button class="stat panel" data-action="filter" data-value="${action}"><span class="stat-icon ${color}">${icon(symbol, 22)}</span><span class="stat-text"><span>${label}</span><strong>${count}</strong><small>${detail}</small></span>${icon('chevron', 15)}</button>`;
}

function productTable() {
  const query = filters.query.trim().toLowerCase();
  const rows = state.products.filter(product => !product.outOfPool &&
    (filters.platform === '全部平台' || product.platform === filters.platform) &&
    (!filters.category || product.category === filters.category) &&
    (!filters.status || poolStatus(product) === filters.status) &&
    (filters.view === 'all' || product.signal === '近期起量') &&
    (!query || `${product.name} ${product.category} ${product.reason}`.toLowerCase().includes(query))
  );
  if (filters.sort === 'price') rows.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  if (filters.sort === 'creative') rows.sort((a,b)=>creativePotential(b).score-creativePotential(a).score);
  if (filters.sort === 'commission') rows.sort((a, b) => (b.commission ?? -1) - (a.commission ?? -1));
  if (!rows.length) return empty('没有符合条件的商品', '调整筛选条件，或导入新的商品。');
  return `
    <div class="table-scroll"><table>
      <thead><tr><th scope="col">商品</th><th scope="col">平台</th><th scope="col">价格</th><th scope="col">佣金率</th><th scope="col">选品信号</th><th scope="col">操作</th></tr></thead>
      <tbody>${rows.map(product => {
        const task = taskFor(product.id);
        const signalClass = product.signal === '近期起量' ? 'amber' : product.signal === '持续热卖' ? 'green' : 'muted';
        return `<tr>
          <td><div class="table-product">${productPhoto(product)}<div><button class="name-button" data-action="detail" data-id="${html(product.id)}">${html(product.name)}</button><small>${html(product.category)} · ${html(product.source)} · ${poolStatus(product)}</small>${product.market ? `<small>${marketFacts(product.market)}</small>` : ''}</div></div></td>
          <td>${platformBadge(product.platform)}</td>
          <td class="numeric">${money(product.price)}</td>
          <td class="numeric">${product.commission != null ? `${product.commission}%` : product.buyinEvidence?.pageCommission != null ? `${product.buyinEvidence.pageCommission}% · 页面` : '待补'}</td>
          <td>${badge(product.signal,signalClass)}${creativeBadge(product)}</td>
          <td><button class="button row-button" data-action="${task ? 'open-task' : 'detail'}" data-id="${html(task?.id || product.id)}">${task ? '查看任务' : '查看'}</button>
            <button class="button secondary small" data-action="pool-remove" data-id="${html(product.id)}">移出选品池</button></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>
    <div class="table-foot">显示 ${rows.length} 件商品 <span>共 ${state.products.filter(item => !item.outOfPool).length} 件</span></div>`;
}

function renderCurrentTask() {
  const task = activeTask();
  const product = productOf(task);
  return `<section class="panel current-panel">
      <div class="panel-head"><div><h2>当前商品任务</h2><p>从确认的商品继续工作</p></div><span class="heading-icon">${icon('grid', 18)}</span></div>
      ${!task || !product ? `<div class="current-empty"><div class="empty-icon">${icon('inbox', 29)}</div><strong>还没有商品任务</strong><p>打开候选商品查看推荐理由，确认选品后即可创建任务。</p></div>` : `
        <div class="current-product">${productPhoto(product)}<div><strong>${html(product.name)}</strong><small>${html(product.platform)} · ${taskStage(task)[0]}</small></div></div>
        <div class="task-progress"><div class="done"></div><div class="${mainFor(task) ? 'done' : ''}"></div><div class="${task.brief || projects.get(task.id)?.ready ? 'done' : ''}"></div><div class="${trafficPlans(task).length ? 'done' : ''}"></div></div>
        <button class="button primary full" data-action="next-task" data-id="${html(task.id)}">继续任务</button>`}
    </section>`;
}

function sectionTitle(title, description, action = '') {
  return `<div class="section-title"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function empty(title, description, action = '') {
  return `<div class="empty"><div class="empty-icon">${icon('inbox', 28)}</div><h3>${title}</h3><p>${description}</p>${action}</div>`;
}

function renderPage(page) {
  if(page==='presenters')return '<section data-presenters>正在读取人物库…</section>';
  if (page === 'sources') return renderSources();
  if (page === 'buyin') return renderBuyin();
  if (page === 'catalog') return renderCatalog();
  if (page === 'tasks') return renderTasks();
  const captions = {
    profile:'查看商品特色与顾客画像，补充素材和已核实的卖点。',
    references: '同款视频看商品动作，跨品类视频找创意拍法。高互动不代表高成交。',
    briefs: '选一件商品，用成片模板制作带货视频。',
    budget: '先看今天值得投哪条、投多少，再决定是否执行。'
  };
  const eligible = state.tasks.filter(task => page !== 'budget' || productOf(task)?.platform === '抖音');
  const task = eligible.find(item => item.id === selectedTaskId) || eligible[0];
  const addReference = page === 'references' && task ? `<a class="button secondary" target="_blank" rel="noopener" href="/creative-library?task=${encodeURIComponent(task.id)}">成片模板库</a><a class="button secondary" target="_blank" rel="noopener" href="/creative-analysis?task=${encodeURIComponent(task.id)}">导入参考广告</a><button class="button primary" data-action="reference" data-id="${html(task.id)}">${icon('plus', 17)}添加对标</button>` : '';
  const title = sectionTitle(pages[page].label, captions[page], addReference);
  if (page === 'budget') {
    trafficItems = poolDemo ? demoCandidates() : poolCandidates(eligible, productOf);
    return title + renderPool(trafficItems, poolDemo ? demoLimits : state.trafficDaily, poolDemo,
      { html, money, numberField, badge }, !!task) + reviewPanel() +
      (task && !poolDemo ? `<details class="pool-advanced" data-pool-advanced>
        <summary>高级设置 · 单卡测算、素材诊断与实绩回填</summary>
        ${taskPicker(eligible, task)}${renderBudget(task)}</details>` :
        `<details class="pool-advanced"><summary>查看七种模拟投放结果</summary>${renderTrafficSimulation({ html, money })}</details>`);
  }
  if (!task) return title + `<section class="panel">${empty('还没有商品任务', '先在选品池确认一件商品。', '<a class="button primary" href="#products">前往选品池</a>')}</section>`;
  if(page==='briefs') return briefWorkspace(eligible,task);
  return title + taskPicker(eligible,task) + (page==='profile'?profilePage(task):renderReferences(task));
}

function renderTasks() {
  const add = '<a class="button primary" href="#products">从选品池创建任务</a>';
  const title = sectionTitle('创作项目', '从商品资料开始，选择主对标，继续上次的草稿。', add);
  if (!state.tasks.length) return title + `<section class="panel">${empty('还没有商品任务', '从选品池打开商品详情，通过「确认选品」创建第一张任务卡。')}</section>`;
  return title + `<div class="task-grid">${state.tasks.map(task => {
    const product = productOf(task);
    if (!product) return '';
    const [stage] = taskStage(task);
    return `<article class="panel task-card">
      <div class="task-card-top">${productPhoto(product)}<div><h2>${html(product.name)}</h2>${platformBadge(product.platform)}</div></div>
      <div class="task-meta">${badge(stage,'blue')}<span>${task.profile?'资料已整理':'待整理资料'} · ${task.brief?'简报已保存':'未保存简报'}</span></div>
      ${projectPanel(task)}
    </article>`;
  }).join('')}</div>`;
}

function taskPicker(tasks, task) {
  const product = productOf(task);
  return `<section class="panel task-picker">
    ${productPhoto(product)}
    <div><label for="task-select">当前商品任务</label><div class="select-wrap"><select id="task-select" data-task-picker>${options(tasks.map(item => [item.id, productOf(item)?.name]), task.id)}</select>${icon('down', 14)}</div></div>
    ${platformBadge(product.platform)}
    <button class="button secondary small task-detail" data-action="detail" data-id="${html(product.id)}">查看商品详情</button>
  </section>`;
}

function findCandidate(task, workId, platform) {
  return task?.referenceCandidates?.find(item => item.workId === workId && item.platform === platform);
}

async function importCandidateFile(file, task) {
  if (!file?.size || !/\.xlsx$/i.test(file.name)) throw new Error('请选择含「作品」表的 .xlsx 文件。');
  if (file.size > 2 * 1024 * 1024) throw new Error('作品表最大 2 MB，请拆分后导入。');
  const response = await fetch('/api/references/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    body: file
  });
  const input = await response.json();
  if (!response.ok) throw new Error(input.error || '无法读取作品表。');
  if (!input.items.length) throw new Error(`没有可导入的抖音视频或小红书笔记（${input.invalid} 行不符合要求）。`);
  const batch = mergeCandidates(task.referenceCandidates || [], input.items);
  task.referenceCandidates = batch.items;
  candidateFilters.delete(task.id);
  task.referenceIntakeSummary = `新增 ${batch.added} 条，合并重复 ${batch.merged} 条，跳过无效 ${input.invalid} 行${batch.overflow ? `，${batch.overflow} 行超出容量` : ''}。`;
  persist(task.referenceIntakeSummary);
  render();
}

function renderCandidateIntake(task) {
  const all = task.referenceCandidates || [];
  const filter = candidateFilters.get(task.id) || {};
  const info=ideas(productOf(task),task.profile);
  const purpose=filter.purpose||'all';
  const filtered = filterCandidates(all, filter).filter(item=>purpose==='all'||(item.searchPurposes||['product']).includes(purpose));
  const rating=item=>rank(item,info,Date.now(),purpose==='creative'?'creative':'product');
  const items=!filter.sort||filter.sort==='recommended'?recommendWorks(filtered,info,purpose):filtered;
  return `<section class="panel candidate-intake">
    <div class="panel-head"><div><h2>待核对候选</h2><p>同款看品类和完整型号。创意优先看转场、布光、反转等具体拍法，重复手法适当后排。发布时间和互动只作辅助。</p></div></div>
    <div class="candidate-body">
      <form class="candidate-upload" data-form="reference-intake" data-id="${html(task.id)}">
        <label class="field">作品表 (.xlsx)<input name="file" type="file" accept=".xlsx" required></label>
        <button class="button secondary" type="submit">导入候选</button>
        <p class="form-error" role="alert" hidden></p>
      </form>
      ${task.referenceIntakeSummary ? `<p class="muted-text" role="status">${html(task.referenceIntakeSummary)}</p>` : ''}
      ${all.length ? `<form class="candidate-filters" data-form="candidate-filters" data-id="${html(task.id)}">
        <label class="field">搜索候选<input name="keyword" value="${html(filter.keyword)}" placeholder="文案、作者、关键词"></label>
        ${discoverySelect('purpose','搜索用途',[['all','全部用途'],['product','同款对标'],['creative','创意参考']],purpose)}
        ${discoverySelect('platform', '候选平台', [['all', '全部平台'], ...platforms.map(name => [name, name])], filter.platform || 'all')}
        ${discoverySelect('type', '作品类型', [['all', '不限类型'], ['video', '视频'], ['image', '图文']], filter.type || 'all')}
        ${discoverySelect('period', '发布范围', [['all', '全部时间'], ['month', '近 30 天'], ['quarter', '近 90 天']], filter.period || 'all')}
        ${discoverySelect('sort', '候选排序', [['recommended','综合推荐'],['recent', '最新发布'], ['likes', '采集点赞最多'], ['comments', '采集评论最多']], filter.sort || 'recommended')}
        <button type="submit" class="button secondary small">筛选</button>
      </form>
      <p class="muted-text" role="status">显示 ${items.length} / ${all.length} 条。互动为采集快照，不能证明同款或成交。</p>
      ${items.map(item => {
        const saved = isSaved(task, item);
        return `<article class="search-result">${safeUrl(item.cover)?`<img class="studio-thumb" loading="lazy" referrerpolicy="no-referrer" src="${html(item.cover)}" alt="">`:''}<div class="result-work"><h3>${html(item.title)}</h3>
          <p class="studio-reason">${item.searchPurposes?.includes('creative')?badge('创意搜索','blue'):''} ${html(rating(item).reason)}</p><div class="work-details">${platformBadge(item.platform)}${workMetadata(item)}</div>
          ${item.keywords?.length ? `<div class="muted-text">来源关键词 · ${html(item.keywords.join(' / '))}</div>` : ''}
          <div class="result-metrics">${metrics(item)}</div></div><div class="result-actions">
          ${href(item.url, '打开原作品')}${analyzeButton(item,html)}
          <button type="button" class="button secondary small" data-action="review-candidate" data-creative="${purpose==='creative'||item.searchPurposes?.length===1&&item.searchPurposes[0]==='creative'}" data-id="${html(task.id)}" data-value="${html(item.workId)}" data-platform="${html(item.platform)}" ${saved ? 'disabled' : ''}>${saved ? '已加入对标' : '核对并加入'}</button>
          <button type="button" class="button subtle small" data-action="remove-candidate" data-id="${html(task.id)}" data-value="${html(item.workId)}" data-platform="${html(item.platform)}">移出候选</button>
          </div></article>`;
      }).join('') || '<p class="muted-text">没有符合筛选条件的候选。</p>'}` : ''}
    </div></section>`;
}

const paperSceneDefaults = {
  scene1Asset: '自拍洗手台或伸手取纸', scene1Basis: '自家台面和动线 · 待拍',
  scene2Asset: '自拍包装、挂位和一次抽取', scene2Basis: '实际包装和抽取动作 · 待拍',
  scene3Asset: '自拍挂位与包装标注', scene3Basis: '自家挂点和包装标签 · 待核对'
};

function fillDraft(form, draft) {
  for (const [key, value] of Object.entries(draft)) {
    const field = form.elements.namedItem(key);
    if (field && !field.value.trim()) field.value = value;
  }
}

function renderNoteEditor(brief) {
  return `<section class="pilot-editor"><h3>五页图文计划</h3>
    ${['封面', '使用场景', '演示或对比', '商品细节', '购买前提醒'].map((label, i) =>
      `<details ${i === 0 ? 'open' : ''}><summary>第 ${i + 1} 页 · ${label}</summary><div class="fields note-fields">${[
        ['Text', '页面文案'], ['Asset', '配图计划'], ['Basis', '依据或待核对项']
      ].map(([key, name]) => `<label class="field">${name}<textarea name="page${i + 1}${key}" rows="2" maxlength="300">${html(brief[`page${i + 1}${key}`])}</textarea></label>`).join('')}</div></details>`).join('')}
    <button type="button" class="button secondary small" data-action="note-markdown">导出图文草稿</button>
  </section>`;
}

function renderReferences(task) {
  const items = state.references.filter(reference => reference.taskId === task.id);
  const main=mainFor(task);
  const content = items.length ? `<div class="references-grid">${items.map(reference => `<article class="panel reference-card">
      <div class="reference-top"><span class="stat-icon blue">${icon('film', 20)}</span>${platformBadge(reference.platform)}${reference===main ? badge('主对标', 'green') : ''}${reference.purpose ? badge(purposeName(reference.purpose), 'blue') : ''}${reference.relation ? badge(referenceRelations.find(([key]) => key === reference.relation)?.[1] || '未确认', 'muted') : ''}</div>
      <h2>${html(reference.title)}</h2><div class="work-details">${workMetadata(reference)}</div>${reference.counts ? `<div class="result-metrics">${metrics(reference)}</div>` : ''}<p>${html(reference.notes || '暂无拆解说明')}</p>
      ${reference.metricsSource ? `<p class="muted-text">数据来源 · ${html(reference.metricsSource)}</p>` : ''}
      <div class="reference-bottom">${href(reference.url, '打开原作品')}${analyzeButton(reference,html)}<button class="button secondary small" data-action="edit-reference" data-id="${html(reference.id)}">编辑拆解</button><button class="button primary small" data-action="create-reference" data-id="${html(reference.id)}">用作主对标创作</button><button class="button secondary small" data-action="toggle-reference" data-id="${html(reference.id)}">${reference===main ? '取消主对标' : '设为主对标'}</button></div>
    </article>`).join('')}</div>` : `<section class="panel">${empty('还没有对标素材', '粘贴一条作品链接，记录钩子、演示、节奏或购买理由。', `<button class="button primary" data-action="reference" data-id="${html(task.id)}">添加第一条对标</button>`)}</section>`;
  return onlinePanel(task) + `<section class="panel inspiration-pair"><div><b>同款对标</b>${main?href(main.url,main.title):'可选 · 提供商品展示动作'}</div><div><b>成片模板</b>在抖音视频下点「拆解为广告模板」，核对后入库。</div><button type="button" class="button primary small" data-action="creative-setup" data-id="${html(task.id)}">AI 创意带货 →</button></section><div class="section-line"><span>${items.length} 条已入库 · ${main?'已选主对标':'主对标可选'}</span><button class="button subtle small" data-action="task-page" data-value="briefs" data-id="${html(task.id)}">打开内容创作</button></div>${content}` + renderCandidateIntake(task) + renderDiscovery(task);
}

function briefWorkspace(tasks,task){
  const product=productOf(task), studio=['抖音','视频号'].includes(product.platform);
  const params=new URLSearchParams(location.search);
  const linked=params.get('task')===task.id;
  const mode=openLibraryFor===task.id||linked&&params.has('library')?'library':
    openSetupFor===task.id||linked&&params.has('setup')?'setup':linked&&params.has('stage')?'review':'';
  openSetupFor=undefined;
  openLibraryFor=undefined;
  if(studio&&!mode){
    const choices=tasks.map(t=>{
      const p=productOf(t);
      const label=ideas(p,t.profile||{}).label.replace(/针织帽和手套$/,'针织帽');
      return {id:t.id,label:label==='商品'?p.name:label,name:p.name,platform:p.platform};
    });
    return creativeHome(task,choices,icon);
  }
  return `<div class="brief-workspace${mode==='library'?' media-only':''}">
    <header class="brief-heading">
      ${studio?`<a class="text-link" href="/?task=${encodeURIComponent(task.id)}#briefs">← AI 创意带货</a>`:'<h1>内容创作</h1>'}
      <div class="brief-picker">${platformBadge(product.platform)}
        <div class="select-wrap"><select id="task-select" data-task-picker aria-label="切换商品任务">${options(tasks.map(t=>[t.id,productOf(t).name]),task.id)}</select>${icon('down',14)}</div>
      </div>
      <div class="brief-links">${routeButton(task,'profile','商品资料')}${routeButton(task,'references','找爆款')}
        ${studio?'<button class="button secondary small" data-brief-go="library" aria-pressed="false">'+icon('box',16)+'素材库</button>':''}
      </div>
    </header>
    ${studio?`<nav class="brief-nav" aria-label="视频创作步骤">
      <button data-brief-go="setup" aria-pressed="true"><i>1</i>创作设置</button>
      <button data-brief-go="script" disabled><i>2</i>脚本与分镜</button>
      <button data-brief-go="produce" disabled><i>3</i>视频制作</button>
      <button data-brief-go="versions"><i>4</i>成片 <small data-version-count></small></button>
    </nav>
    <div class="production-panel" data-video-production="${html(task.id)}" data-mode="${mode}" data-stage="${html(params.get('stage')||'')}" data-version="${html(params.get('version')||'')}"><p class="panel-note">正在载入创作资料…</p></div>`:''}
    ${studio?'':renderBrief(task)}
  </div>`;
}

function renderBrief(task) {
  const product = productOf(task);
  const selected = [mainFor(task)].filter(Boolean);
  const brief = task.brief || {};
  const isVideo = product.platform !== '小红书';
  return `<div class="editor-layout">
    <form class="panel editor-panel" data-form="brief" data-id="${html(task.id)}">
      <div class="panel-head"><div><h2>${isVideo ? '短视频简报' : '图文简报'}</h2><p>${isVideo ? '编辑标题、开头钩子和镜头计划' : '编辑笔记标题、封面与逐页计划'}</p></div><span data-brief-saved>${task.brief ? badge('草稿已保存', 'green') : ''}</span></div>
      <div class="fields">
        <div class="brief-fill"><button type="button" class="button secondary small" data-action="prepare-editorial">用商品资料和对标填空</button>
          <span data-editorial-status class="muted-text" role="status">保留已填写的内容</span></div>
        <label class="field">标题<input name="title" required maxlength="120" placeholder="${isVideo ? '例如：如何整理窄柜空间' : '例如：小户型换季收纳步骤'}" value="${html(brief.title)}"></label>
        <label class="field">目标人群与使用场景<input name="audience" maxlength="180" value="${html(brief.audience)}" placeholder="什么人，在哪个场景需要它"></label>
        <label class="field">可核对的卖点<textarea name="facts" rows="3" placeholder="从详情页或实测记录规格、使用条件与卖点">${html(brief.facts)}</textarea></label>
        <label class="field">${isVideo ? '前三秒钩子与分镜' : '封面文案与逐页安排'}<textarea name="outline" rows="5" placeholder="${isVideo ? '前 3 秒、产品演示、购买理由、结尾' : '封面、痛点、步骤、对比、购买前提醒'}">${html(brief.outline)}</textarea></label>
        <details class="brief-expand"><summary>${isVideo?'手写分镜与静音预览':'逐页编辑与导出'}</summary>
          ${isVideo ? renderPilotEditor(brief,html) : renderNoteEditor(brief)}
        </details>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="form-actions editor-actions"><button class="button primary" type="submit">保存简报</button></div>
    </form>
    <section class="panel brief-evidence"><div class="panel-head"><div><h2>已采用对标</h2><p>核对创作简报使用的参考依据</p></div></div>
      <div data-main-evidence>${selected.length ? `<ul class="evidence-list">${selected.map(reference => `<li>${href(reference.url, reference.title)} ${analyzeButton(reference,html)}${reference.purpose ? badge(purposeName(reference.purpose), 'blue') : ''}<p>${html(reference.notes || '暂无拆解说明')}</p></li>`).join('')}</ul>` : '<p class="panel-note">暂无已采用的对标素材。</p>'}</div>
      <p class="panel-note" data-brief-snapshot>${Array.isArray(brief.referenceSnapshot) ? '保存时的参考 · '+(brief.referenceSnapshot.map(r=>href(r.url,r.title)).join(' · ')||'无'):''}</p>
      <button class="button subtle small" data-action="task-page" data-value="references" data-id="${html(task.id)}">管理对标</button>
    </section>
  </div>`;
}

function renderBudget(task) {
  const plans = trafficPlans(task);
  const plan = trafficSelection.has(task.id)
    ? plans.find(item => item.id === trafficSelection.get(task.id)) : plans[0];
  return renderTraffic({
    task, product: productOf(task), plans, plan,
    references: state.references.filter(item => item.taskId === task.id && item.selected)
  }, { html, money, href, options, badge, numberField, icon });
}

function saveTraffic(task, form, input) {
  if (productOf(task)?.platform !== '抖音') throw new Error('仅支持抖音商品的试投测算。');
  const plans = trafficPlans(task);
  const planId = form.dataset.planId;
  const existing = plans.find(item => item.id === planId);
  if (planId && !existing) throw new Error('试投卡不存在。');
  const isActual = form.dataset.form === 'traffic-actual';
  const actual = isActual ? buildTrafficActual(input, existing) : null;
  const next = isActual
    ? { ...existing, actual, observations: recordTrafficObservation(existing, actual) }
    : buildTrafficPlan(input, { existing, suggestion: suggestedTrafficCommission(productOf(task)) });
  task.trafficPlans = existing ? plans.map(item => item.id === planId ? next : item) : [next, ...plans];
  delete task.budget;
  trafficSelection.set(task.id, next.id);
  if (isActual) reviewId = next.id;
  const resetLimits = isActual && !poolCandidates([task], productOf).find(row => row.plan.id === next.id)?.demo;
  if (resetLimits) delete state.trafficDaily;
  persist(resetLimits ? '已回填，请重新确认今天的剩余额度' : isActual ? '试投回填已保存' : '试投卡已保存');
  renderAdvanced();
  const summary = document.querySelector(isActual ? '[data-traffic-review]' : '[data-traffic-result]');
  summary?.scrollIntoView({ block: 'nearest' });
}

function renderSources() {
  return sectionTitle('数据源', '查看选品、内容搜索与投流的数据来源和接入状态。') +
    `<div class="task-grid">${sources.map(source => `<article class="panel task-card">
      <div class="task-card-top"><span class="stat-icon blue">${icon('plug', 21)}</span><div><h2>${source.name}</h2><small>${source.platform}</small></div></div>
      <p>${source.purpose}</p><div class="task-meta">${badge(source.status, 'muted')}${href(source.url, '查看来源文档')}</div>
    </article>`).join('')}</div>`;
}

function numberField(name, label, value, { min, max, step, required } = {}) {
  return `<label class="field">${label}<input type="number" name="${name}" value="${html(value)}" min="${min ?? 0}"${max !== undefined ? ` max="${max}"` : ''} step="${step || 'any'}"${required ? ' required' : ''}></label>`;
}

function showDialog(title, content) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close" aria-label="关闭">${icon('close')}</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('input, textarea, select, button')?.focus();
}

function productForm(product = {}) {
  const editing = Boolean(product.id);
  const trackedCategories = [...new Set([...categories, ...state.products.map(item => item.category)])];
  showDialog(editing ? '编辑商品资料' : '导入商品', `
  <form data-form="product" data-id="${html(product.id)}">
    <div class="dialog-body fields">
      <label class="field">商品名称<input name="name" required maxlength="160" value="${html(product.name)}" placeholder="输入商品名" autofocus></label>
      <div class="field-grid">
        <label class="field">平台<span class="select-wrap"><select name="platform" aria-label="平台" ${editing ? 'disabled' : ''}>${options(platforms, product.platform || (platforms.includes(filters.platform) ? filters.platform : platforms[0]))}</select>${icon('down', 14)}</span></label>
        <label class="field">类目<span class="select-wrap"><select name="category" aria-label="类目">${options(trackedCategories, product.category)}</select>${icon('down', 14)}</span></label>
        ${numberField('price', '参考售价（元）', product.price, { min: 0.01, step: '0.01' })}
        ${numberField('commission', '佣金率（%）', product.commission, { min: 0, max: 100, step: '0.01' })}
        <label class="field">选品信号<span class="select-wrap"><select name="signal" aria-label="选品信号">${options(['待补数据','基础筛选通过','近期起量','持续热卖'], product.signal)}</select>${icon('down', 14)}</span></label>
        <label class="field">推广资格<span class="select-wrap"><select name="verification" aria-label="推广资格">${options(['待核验', '可推广', '不可推广'], product.verification)}</select>${icon('down', 14)}</span></label>
      </div>
      <label class="field">商品链接<input type="url" name="url" value="${html(product.url)}" placeholder="https://…"></label>
      <label class="field">推荐理由<textarea name="reason" rows="3" maxlength="600" placeholder="例如：可演示性、受众匹配、价格带">${html(product.reason)}</textarea></label>
      <p class="form-error" role="alert" hidden></p>
    </div>
    <div class="dialog-actions"><button type="button" class="button secondary" data-action="close">取消</button><button class="button primary" type="submit">${editing ? '保存商品资料' : '保存到选品池'}</button></div>
  </form>`);
}

function productDetail(product) {
  const task = taskFor(product.id);
  const disabled = product.verification === '不可推广' && !task;
  showDialog('商品详情', `
    <div class="dialog-body">
      <div class="detail-header">${productPhoto(product)}<div><h3>${html(product.name)}</h3><div class="badges">${platformBadge(product.platform)}${badge(product.source, 'muted')}</div></div></div>
      <dl class="details-grid">
        <div><dt>类目</dt><dd>${html(product.category)}</dd></div><div><dt>价格</dt><dd>${money(product.price)}</dd></div>
        <div><dt>佣金率</dt><dd>${product.commission == null ? '待补' : `${product.commission}%`}</dd></div>
        <div><dt>推广资格</dt><dd>${html(product.verification)}</dd></div>
      </dl>
      <div class="detail-reason"><strong>推荐理由</strong><p>${html(product.reason || '暂无推荐理由')}</p></div>
      ${product.market ? `<p class="muted-text">${marketFacts(product.market)}</p>` : ''}
      ${product.buyinEvidence ? buyinCardEvidence(product.buyinEvidence) : ''}
      ${renderBuyinStrategy(product,product.buyinEvidence?.strategy||product.market?.strategy)}
      ${productLink(product)}
      ${product.sourceProductId ? `<p class="muted-text">商城 ${product.platform === '小红书' ? 'SKU ID' : '商品 ID'} ${html(product.sourceProductId)}${product.shop ? ` · ${html(product.shop)}` : ''}${product.salesText ? ` · ${html(product.salesText)}` : ''}</p>` : ''}
      <p class="muted-text">${disabled ? '当前标记为不可推广。更正资格后可创建任务。' : product.verification === '待核验' ? '可先确认选品并做内容准备。推广资格请到官方端核对后回填。' : '推广资格为当前记录的人工核验结果。'}</p>
    </div>
    <div class="dialog-actions"><button class="button secondary" data-action="edit-product" data-id="${html(product.id)}">编辑资料</button>
      ${!task && product.verification !== '不可推广' ? `<button class="button secondary" data-action="shelve" data-id="${html(product.id)}">${product.shelved ? '恢复跟进' : '搁置'}</button>` : ''}
      ${!task && product.verification !== '不可推广' ? '<small class="muted-text">搁置后仍留在池内，可恢复跟进。</small>' : ''}
      ${!disabled&&['抖音','视频号'].includes(product.platform)?`<button class="button secondary small" data-action="start-creative" data-id="${html(product.id)}">${task?'打开 AI 创意带货':'建项目选模板'}</button>`:''}
      <button class="button primary" data-action="${task ? 'open-task' : 'confirm'}" data-id="${html(task?.id || product.id)}" ${disabled ? 'disabled' : ''}>${task ? '打开商品任务' : '确认选品并创建任务'}</button></div>`);
}

function csvDialog() {
  showDialog('导入商品清单', `
    <form data-form="csv">
      <div class="dialog-body fields">
        <p>上传 UTF-8 CSV。商品名称、平台为必填，平台填写「抖音」「视频号」或「小红书」。重复商品会自动跳过。</p>
        <a class="text-link" href="./products-template.csv" download>下载 CSV 模板</a>
        <label class="field">选择文件<input name="csv" type="file" accept=".csv,text/csv" required></label>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="dialog-actions"><button type="button" class="button secondary" data-action="close">取消</button><button class="button primary" type="submit">导入商品</button></div>
    </form>`);
}

function referenceForm(task, reference, candidate, creative=false) {
  const editing = Boolean(reference);
  const values = reference || candidate;
  const locked = editing || Boolean(candidate);
  const suggestion = values && suggestReference(values);
  showDialog(editing ? '编辑对标拆解' : candidate ? '确认并加入对标' : '添加对标素材', `
    <form data-form="reference" data-id="${html(task.id)}" data-reference-id="${html(reference?.id)}" data-candidate-id="${html(candidate?.workId)}" data-candidate-platform="${html(candidate?.platform)}">
      <div class="dialog-body fields">
        <label class="field">作品标题<input name="title" required maxlength="160" value="${html(values?.title)}" ${locked ? 'readonly' : 'autofocus'}></label>
        <label class="field">来源平台<span class="select-wrap"><select name="platform" aria-label="来源平台" ${locked ? 'disabled' : ''}>${options(platforms, values?.platform || productOf(task)?.platform)}</select>${icon('down', 14)}</span></label>
        <label class="field">分享链接或分享文案<textarea name="url" rows="2" required ${locked ? 'readonly' : ''} placeholder="粘贴含 http 或 https 链接的分享内容">${html(values?.url)}</textarea></label>
        <label class="field">与当前商品的关系<select name="relation" ${candidate ? 'required' : ''}>${options(referenceRelations, reference?.relation || (creative?'structure':''))}</select></label>
        <label class="field">参考用途<select name="purpose">${options(referencePurposes, reference?.purpose || (creative?'hook':''))}</select></label>
        ${candidate ? `<p class="panel-note">${href(candidate.url, '先打开原作品核对')} · 无法核对商品卡时请选择同类或仅借鉴结构。</p><label class="reference-reviewed"><input name="reviewed" type="checkbox" required> 我已核对原作品，确认可以作为参考</label>` : ''}
        ${editing?'':`<label class="field">入库后用途<select name="assignRole">${options([['library','仅加入素材库'],['main','设为主对标 · 提供商品动作']],creative||mainFor(task)?'library':'main')}</select></label>`}
        <label class="field">拆解说明（可选）<textarea name="notes" rows="4" maxlength="1200" placeholder="记录开头、演示、节奏、购买理由或指标来源" ${editing ? 'autofocus' : ''}>${html(reference?.notes)}</textarea></label>
        ${suggestion ? `<p class="panel-note">${html(suggestion.status)} · ${html(suggestion.hook)}</p>` : ''}
        <details><summary>已有参考逐字稿（可选）</summary><label class="field">粘贴已有逐字稿<textarea name="transcript" rows="4" maxlength="5000">${html(values?.transcript)}</textarea></label></details>
        <details ${Object.keys(values?.counts || {}).length ? 'open' : ''}><summary>互动数据（未知请留空）</summary>
          <div class="fields pilot-metrics">${[['views', '播放'], ['likes', '点赞'], ['collects', '收藏'], ['comments', '评论'], ['shares', '分享']].map(([key, label]) =>
            `<label class="field">${label}<input name="${key}" type="number" min="0" step="1" value="${html(values?.counts?.[key])}"></label>`).join('')}
            <label class="field">数据来源和日期<input name="metricsSource" maxlength="180" value="${html(values?.metricsSource)}" placeholder="例如：作品页公开数据，2026-12-08"></label>
          </div>
        </details>
        <p class="form-error" role="alert" hidden></p>
      </div>
      <div class="dialog-actions"><button type="button" class="button secondary" data-action="close">取消</button><button class="button primary" type="submit">保存对标</button></div>
    </form>`);
}

function helpDialog() {
  showDialog('使用帮助', `<div class="dialog-body">
    <ol class="help-list">
      <li>手动录入或导入商品。标注推荐理由，在官方端核验推广资格。</li>
      <li>在「内容创作」选择商品，预览成片模板，点「用此模板制作」。</li>
      <li>换上商品图，核对人物和口播，保存后再制作。在「我的作品」查看成片和制作记录。</li>
      <li>主对标跟拍和原创编导从「其他创作方式」进入。</li>
      <li>抖音任务可以保存试投卡、测算预算并回填结果。</li>
    </ol>
  </div><div class="dialog-actions"><button class="button primary" data-action="close">完成</button></div>`);
}

function confirmProduct(product,creative=false) {
  if (product.verification === '不可推广'&&!taskFor(product.id)) return;
  let task = taskFor(product.id);
  if (!task) {
    task = { id: crypto.randomUUID(), productId: product.id, brief: null, trafficPlans: [] };
    state.tasks.unshift(task);
    persist('已创建创作项目');
  }
  dialog.close();
  go(creative?'briefs':'profile',task);
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id, value } = button.dataset;
  const product = state.products.find(item => item.id === id);
  const task = state.tasks.find(item => item.id === id);
  switch (action) {
    case 'profile-files': {
      const box=button.closest('.product-profile').querySelector('[data-upload-box]');
      box.hidden=!box.hidden;
      if(!box.hidden) box.querySelector('select').focus();
      break;
    }
    case 'restore-profile': {
      const field=button.closest('[data-profile-entry]').querySelector('textarea');
      field.value=field.dataset.suggestion;
      markProfileField(field,false);
      field.focus();
      break;
    }
    case 'analyze-work': {
      const owner=activeTask();
      const candidate=owner?.referenceCandidates?.find(x=>x.url===value);
      const saved=state.references.find(x=>x.taskId===owner?.id && (x.url===value || (candidate&&sameWork(x,candidate))));
      if(!candidate&&!saved) break;
      const after=saved ? {label:currentPage()==='briefs'?'返回创作':saved===mainFor(owner)?'继续制作':'设为主对标并继续',
        run:()=>{
          if(currentPage()==='briefs') return;
          setMain(owner,saved.id);
          persist('已选定主对标');
          openSetupFor=owner.id;go('briefs',owner);
        }} : {label:'核对并加入',run:()=>referenceForm(owner,null,candidate,candidate?.searchPurposes?.includes('creative')===true)};
      openBreakdown(saved||candidate,{html,href,showDialog,localPost,dialog,after,onReport:guide=>{
        if(saved)root.querySelector('[data-quick-draft]')?.dispatchEvent(new CustomEvent('report-ready',{detail:{id:saved.id,guide}}));
      }});
      break;
    }
    case 'hub-refresh': void connectHub(button.form); break;
    case 'query': button.form.elements.keyword.value=value; break;
    case 'review-card': {
      const select = root.querySelector('[data-review-select]');
      if (select) {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles:true }));
        root.querySelector('.review-switch').scrollIntoView({ block:'start' });
      }
      break;
    }
    case 'pool-toggle':
      poolDemo = !poolDemo;
      render();
      break;
    case 'pool-open':
      selectedTaskId = task.id;
      trafficSelection.set(task.id, value);
      renderAdvanced();
      document.querySelector('[data-pool-advanced]').scrollIntoView();
      break;
    case 'pool-organic':
      showDialog('记录自然表现', organicForm(task, trafficPlans(task).find(plan => plan.id === value), { html, numberField }));
      break;
    case 'pool-add':
      if (state.trafficDaily?.day !== trafficDay()) {
        notify('请先确认今天的剩余额度');
        document.querySelector('[data-form="pool-limits"] input').focus();
      } else showDialog('添加候选视频', candidateForm(trafficTasks(), productOf, state.trafficDaily, { html, numberField, options }));
      break;
    case 'new-traffic':
      if (task) {
        trafficSelection.set(task.id, '');
        renderAdvanced();
        document.querySelector('[data-form="traffic-plan"] input[name="name"]')?.focus();
      }
      break;
    case 'traffic-commission': {
      const suggestion = suggestedTrafficCommission(productOf(task));
      const form = button.closest('form');
      if (suggestion && form) {
        form.elements.commission.value = suggestion.amount;
        form.elements.commissionSource.value = 'buyin-ad';
      }
      break;
    }
    case 'jump-traffic':
      event.preventDefault();
      document.querySelector('#traffic-actual')?.focus();
      break;
    case 'catalog-next': catalogOffset += 60; void refreshCatalog(); break;
    case 'catalog-prev': catalogOffset = Math.max(0, catalogOffset - 60); void refreshCatalog(); break;
    case 'catalog-history': void showCatalogHistory(id); break;
    case 'selection-platform': selectionPlatform = value; render(); break;
    case 'redbook-product': productForm({ platform: '小红书' }); break;
    case 'pool-remove':
    case 'pool-restore':
      if (product) {
        product.outOfPool = action === 'pool-remove';
        if (!product.outOfPool) product.shelved = false;
        persist(product.outOfPool ? '已移出选品池，商品库和已有任务保留' : '已重新入池');
        render();
      }
      break;
    case 'shelve':
      if (product && !taskFor(product.id)) {
        product.shelved = !product.shelved;
        persist(product.shelved ? '已搁置' : '已恢复跟进');
        dialog.close();
        render();
      }
      break;
    case 'catalog-add': {
      const item = catalogState.items.find(row => row.product === id);
      if (item) manualAdd([item.card]);
      render();
      break;
    }
    case 'catalog-refresh': {
      if (!catalogView || buyinActive()) break;
      const query = JSON.parse(catalogView);
      if (query.kind === 'wechat') void collectWechat(query, { ...wechatPlan }, true);
      else void executeSource(query, {}, { force: true, preview: true });
      break;
    }
    case 'picker-source':
      savePickerDraft(button.form);
      if (isWechat()) wechatPlan.mode = value;
      else sourceForm.kind = value;
      render();
      break;
    case 'picker-reset':
      document.querySelector('#picker-conditions').innerHTML = selectionFields({}, isWechat());
      savePickerDraft(document.querySelector('[data-form="picker"]'));
      break;
    case 'catalog-saved': {
      const saved = availableStrategies().find(item => item.name === id);
      if (!saved) break;
      const { query, conditions } = saved.input;
      if (isWechat()) {
        Object.assign(wechatPlan, conditions, query, { mode: query.category ? 'category' : 'keyword' });
      } else {
        sourceForm = { ...query };
        pickerConditions = conditions;
      }
      render();
      notify('已填入策略，确认条件后点击开始选品');
      break;
    }
    case 'picker-log':
      showDialog('任务日志', '<div class="picker-log">'+(isWechat() ? renderWechatLog() : renderBuyinLog())+'</div>');
      break;
    case 'picker-manage': manageStrategies(); break;
    case 'picker-rename': strategyDialog(id); break;
    case 'picker-delete':
      showDialog('删除策略', `<form data-form="strategy-change" data-id="${html(id)}"><p class="dialog-body">确认删除「${html(id)}」？商品和任务将保留。</p>
        <div class="dialog-actions"><button class="button secondary" type="button" data-action="picker-manage">取消</button><button class="button primary" value="delete">确认删除</button></div><p class="form-error" hidden></p></form>`);
      break;
    case 'picker-import':
      button.closest('details').open = false;
      showDialog('导入百应商品', `<form class="dialog-body fields" data-form="picker-json">
        <label class="field">百应商品响应 JSON<input type="file" name="snapshot" accept=".json,application/json" required></label>
        <p>使用当前筛选条件，前三名自动入池。</p><p class="form-error" hidden></p><button class="button primary">导入并筛选</button></form>`);
      break;
    case 'pick-detail': {
      const item = currentRanking()?.candidates[Number(value)];
      if (item) showDialog('商品与评分明细', `<div class="dialog-body fields"><strong>${html(item.title)} · ${item.score} 分</strong>
        ${buyinCardEvidence(item)}<p>${html(item.base.join(' · '))}</p>
        ${item.breakdown ? `<p>${html(Object.entries(item.breakdown).map(([k,v]) => k+' '+Number(v.toFixed(2))).join(' · '))}</p>` : ''}
        ${renderBuyinStrategy(item,item.strategy)}${href(item.url,'查看原商品')}</div>`);
      break;
    }
    case 'picker-single': {
      const item = currentRanking()?.candidates[Number(value)];
      if (item) {
        manualAdd([item]);
        const cell = button.closest('td');
        cell.parentElement.querySelector('input')?.remove();
        cell.innerHTML = badge('已入池','green');
        const results = document.querySelector('#buyin-recommendations');
        const count = results.querySelector('.pick-stats span:last-child b');
        count.textContent = Number(count.textContent) + 1;
        if (!results.querySelector('[name=selected]')) results.querySelector('button[type=submit]')?.remove();
      }
      break;
    }
    case 'buyin-images': {
      if (!buyinActive() && buyinState?.lastResult) void replenishBuyinImages(buyinState.lastResult);
      break;
    }
    case 'close': dialog.close(); break;
    case 'menu': mobileNav = !mobileNav; render(); break;
    case 'help': helpDialog(); break;
    case 'product': productForm(); break;
    case 'csv': csvDialog(); break;
    case 'detail': if (product) productDetail(product); break;
    case 'edit-product': if (product) productForm(product); break;
    case 'start-creative': if(product)confirmProduct(product,true); break;
    case 'confirm': if (product) confirmProduct(product); break;
    case 'platform': filters.platform = value; render(); break;
    case 'filter':
      if (value === 'tasks') go('tasks');
      else {
        Object.assign(filters, { platform: '全部平台', query: '', category: '', status: '', view: value });
        render();
      }
      break;
    case 'open-task':
      if (dialog.open) dialog.close();
      if (task) go('tasks', task);
      break;
    case 'next-task': if (task) go(taskStage(task)[1], task); break;
    case 'task-page':
      if(task){
        openLibraryFor=button.hasAttribute('data-open-library')?task.id:undefined;
        go(value,task);
      }
      break;
    case 'reference': if (task) referenceForm(task,null,null,searchPurposes.get(id)==='creative'); break;
    case 'pilot-references': {
      if (!task || !isPaperPilot(productOf(task))) break;
      const works = paperReferences.filter(work => !isSaved(task, work)).map(work => ({ ...work, keywords: [] }));
      if (!works.length) { notify('试点候选已在当前任务中。'); break; }
      const batch = mergeCandidates(task.referenceCandidates || [], works);
      task.referenceCandidates = batch.items;
      persist(batch.added ? `已载入 ${batch.added} 条待复核的候选参考` : '公开试点样本已在候选列表中，或列表已满。');
      render();
      break;
    }
    case 'review-candidate': {
      const candidate = findCandidate(task, value, button.dataset.platform);
      if (candidate && !isSaved(task, candidate)) referenceForm(task, null, candidate,button.dataset.creative==='true');
      break;
    }
    case 'remove-candidate': {
      const candidate = findCandidate(task, value, button.dataset.platform);
      if (!candidate) break;
      task.referenceCandidates = task.referenceCandidates.filter(item => item !== candidate);
      persist('已移出候选，正式对标不受影响');
      render();
      break;
    }
    case 'prepare-editorial': {
      const form = button.closest('form');
      const owner = state.tasks.find(item => item.id === form.dataset.id);
      const references = snapshotFor(form.dataset.id);
      const product = productOf(owner);
      const draft = makeEditorialDraft(product, references);
      const profile=owner.profile;
      if(profile?.facts?.length) draft.facts=profile.facts.map(f=>f.text+'（'+f.source+'）').join('\n');
      if(profile?.audience || profile?.persona || profile?.scene)
        draft.audience=[profile.audience,profile.scene,profile.persona].filter(Boolean).join(' · ').slice(0,180);
      fillDraft(form, draft);
      form.querySelector('[data-brief-saved]').textContent='待保存';
      form.querySelector('.brief-expand').open=true;
      form.querySelector('[data-editorial-status]').textContent = `已填入空白栏位，采用 ${references.length} 条结构参考。原有输入未改动。`;
      break;
    }
    case 'note-markdown': {
      const form = button.closest('form');
      const draft = Object.fromEntries(new FormData(form));
      if (!draft.title?.trim()) { form.reportValidity(); break; }
      const references = snapshotFor(form.dataset.id);
      const url = URL.createObjectURL(new Blob([noteMarkdown(draft, references)], { type: 'text/markdown;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'xiaohongshu-brief.md';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      break;
    }
    case 'pilot-template': {
      const form = button.closest('form');
      fillDraft(form, { ...paperDraft, ...paperSceneDefaults });
      form.querySelector('[data-pilot-status]').textContent = '已填入空白栏位，现有输入未改动。';
      break;
    }
    case 'pilot-preview':
    case 'pilot-video':
    case 'pilot-markdown': {
      const form = button.closest('form');
      const references = snapshotFor(form.dataset.id);
      void runPilot(form, action.slice(6), references).catch(error => {
        form.querySelector('[data-pilot-status]').textContent = error.message;
      });
      break;
    }
    case 'edit-reference': {
      const reference = state.references.find(item => item.id === id);
      const owner = state.tasks.find(item => item.id === reference?.taskId);
      if (owner) referenceForm(owner, reference);
      break;
    }
    case 'save-result': if (task) saveDiscoveryResult(task, Number(value)); break;
    case 'creative-setup':
      if(task)go('briefs',task);
      break;
    case 'create-reference':
    case 'toggle-reference': {
      const reference = state.references.find(item => item.id === id);
      if (!reference) break;
      const owner=state.tasks.find(t=>t.id===reference.taskId);
      if(button.dataset.action==='create-reference'){
        setMain(owner,reference.id);
        persist('已选定主对标');
        openSetupFor=owner.id;
        go('briefs',owner);
        break;
      }
      setMain(owner,mainFor(owner)===reference?'':reference.id);
      persist(reference.selected ? '已采用该对标' : '已取消采用');
      render();
      break;
    }
  }
});

document.addEventListener('change', event => {
  const sourceFormElement = event.target.form;
  if(sourceFormElement?.dataset.form==='online'&&event.target.name==='searchPurpose'){
    const form=sourceFormElement, id=form.dataset.id, purpose=event.target.value;
    const task=state.tasks.find(t=>t.id===id);
    searchPurposes.set(id,purpose);
    for(const row of form.querySelectorAll('[data-query-set]'))row.hidden=row.dataset.querySet!==purpose;
    form.elements.keyword.value=(purpose==='creative'?task.lastCreativeSearch:task.lastSearch)||form.querySelector('[data-query-set="'+purpose+'"] button').dataset.value;
  }
  if (event.target.name === 'assetStage' && sourceFormElement?.dataset.form === 'traffic-plan') {
    const stage = event.target.value;
    for (const field of sourceFormElement.querySelectorAll('[data-traffic-stage]')) {
      field.disabled = field.hidden = !field.dataset.trafficStage.split(' ').includes(stage);
    }
    sourceFormElement.querySelector('[data-traffic-pending]').hidden = stage !== 'pending';
    if (stage !== 'pending') sourceFormElement.querySelector('[data-traffic-pending]').closest('details').open = true;
  }
  if (event.target.matches('[data-review-select]')) {
    reviewId = event.target.value;
    releaseTrends?.();
    event.target.closest('.review-switch').outerHTML = reviewPanel();
    releaseTrends = mountTrends(root);
    root.querySelector('[data-review-select]').focus({ preventScroll:true });
    return;
  }
  const { filter, taskPicker, trafficPicker, id } = event.target.dataset;
  if (trafficPicker !== undefined) {
    trafficSelection.set(id, event.target.value);
    renderAdvanced();
    document.querySelector('[data-traffic-picker]')?.focus();
  }
  if (filter) {
    filters[filter] = event.target.value;
    document.querySelector('#table-results').innerHTML = productTable();
  }
  if (taskPicker !== undefined) {
    selectedTaskId = event.target.value;
    if(currentPage()==='briefs'){
      const params=new URLSearchParams({task:selectedTaskId});
      const panel=root.querySelector('[data-video-production]');
      if(panel?.dataset.mode)params.set(panel.dataset.mode==='library'||panel.closest('.brief-workspace')?.dataset.stage==='library'?'library':'setup','1');
      if(root.querySelector('[data-works]:not([hidden])'))params.set('works','1');
      history.replaceState(null,'','/?'+params+'#briefs');
    }
    renderAdvanced();
    document.querySelector('#task-select')?.focus();
  }
});

document.addEventListener('input', event => {
  const form = event.target.form;
  if (form?.dataset.form === 'profile' && event.target.hasAttribute('data-suggestion')) {
    markProfileField(event.target,event.target.value!==event.target.dataset.suggestion);
  }
  if (form?.dataset.form === 'pool-limits') {
    const key = event.target.dataset.range || event.target.name;
    const slider = form.querySelector(`[data-range="${key}"]`);
    const field = form.elements.namedItem(key);
    if (slider === event.target) field.value = slider.value;
    else {
      if (field.valueAsNumber > Number(slider.max)) slider.max = Math.min(10000000,Math.ceil(field.valueAsNumber*1.5));
      slider.value = field.value || '0';
    }
    const limits = form.checkValidity() ? dailyLimits(Object.fromEntries(new FormData(form))) : null;
    const pool = allocateTraffic(trafficItems,limits,poolDemo);
    root.querySelector('[data-distribution]').innerHTML = renderDistribution(pool,money,html);
    root.querySelector('[data-pool-rows]').innerHTML = renderPoolRows(pool,poolDemo,{html,money,badge});
    form.querySelector('button').textContent = poolDemo?'应用模拟额度':'预览中 · 确认今日额度';
    const add = root.querySelector('[data-action="pool-add"]');
    if (add) add.disabled = true;
    return;
  }
  if (event.target.form?.dataset.form === 'picker') {
    savePickerDraft(event.target.form);
    return;
  }
  if (event.target.name !== 'search') return;
  filters.query = event.target.value;
  document.querySelector('#table-results').innerHTML = productTable();
});

function formError(form, error) {
  const node = form.querySelector('.form-error');
  if (node) {
    node.textContent = error;
    node.hidden = false;
  } else notify(error);
}

function readOptionalNumber(data, name) {
  return data.get(name) === '' ? null : Number(data.get(name));
}

function submitProduct(data, id) {
  const existing = state.products.find(product => product.id === id);
  const name = data.get('name').trim();
  const enteredUrl = data.get('url').trim();
  const url = safeUrl(enteredUrl);
  if (!name) throw new Error('请输入商品名称。');
  if (enteredUrl && !url) throw new Error('请输入有效的 HTTP 或 HTTPS 链接。');
  const fields = {
    name, url, platform: existing?.platform || data.get('platform'), category: data.get('category'),
    price: readOptionalNumber(data, 'price'), commission: readOptionalNumber(data, 'commission'),
    signal: data.get('signal'), verification: data.get('verification'), reason: data.get('reason').trim()
  };
  const product = { id: crypto.randomUUID(), source: url ? '链接录入' : '手动录入', ...existing, ...fields };
  const candidates = state.products.filter(item => item.id !== id);
  const merged = mergeProducts(candidates, [product]);
  if (merged.length === candidates.length) throw new Error('已有相同的商品链接。未填写链接时，同平台同名商品只保留一条。');
  if (existing) Object.assign(existing, product);
  else {
    state.products = merged;
    Object.assign(filters, { platform: '全部平台', query: '', category: '', status: '', view: 'all', sort: 'default' });
  }
  persist(existing ? '商品资料已保存' : '已加入选品池');
  dialog.close();
  render();
}

async function submitCsv(data) {
  const file = data.get('csv');
  if (!file?.size) throw new Error('请选择有内容的 CSV 文件。');
  const incoming = parseCsv(await file.text());
  const merged = mergeProducts(state.products, incoming);
  const count = merged.length - state.products.length;
  state.products = merged;
  Object.assign(filters, { platform: '全部平台', query: '', category: '', status: '', view: 'all', sort: 'default' });
  persist(`已导入 ${count} 件商品，跳过 ${incoming.length - count} 件重复商品`);
  dialog.close();
  render();
}

function submitReference(data, task, form) {
  const candidate = findCandidate(task, form.dataset.candidateId, form.dataset.candidatePlatform);
  if (form.dataset.candidateId && (!candidate || !data.get('reviewed') ||
      !data.get('relation'))) {
    throw new Error('请核对原作并选择与当前商品的关系。');
  }
  const referenceId = form.dataset.referenceId;
  const relation = data.get('relation');
  const metricsSource = String(data.get('metricsSource') || '').trim();
  const counts = parseReferenceCounts(data);
  const details = { relation, purpose: data.get('purpose') || '', transcript: String(data.get('transcript') || '').trim().slice(0, 5000), metricsSource, counts: Object.keys(counts).length ? counts : undefined };
  if (referenceId) {
    const reference = state.references.find(item => item.id === referenceId && item.taskId === task.id);
    if (!reference) throw new Error('这条对标素材已不存在。');
    Object.assign(reference, details, { notes: data.get('notes').trim() });
    persist('对标拆解已保存');
    dialog.close();
    render();
    return;
  }
  const title = data.get('title').trim();
  const url = shareUrl(data.get('url'));
  if (!title || !url) throw new Error('请输入作品标题和有效的分享链接。');
  const platform = data.get('platform');
  const work = candidate || { title, url, platform, origin: '手动录入' };
  const notes = data.get('notes').trim();
  if (isSaved(task, work)) throw new Error('这条作品已在当前任务中。');
  state.references.unshift({ ...work, ...details, id: crypto.randomUUID(), taskId: task.id, notes, selected: false });
  if(data.get('assignRole')==='main')setMain(task,state.references[0].id);
  persist('对标素材已添加');
  dialog.close();
  render();
}

document.addEventListener('submit', async event => {
  const form = event.target;
  const { form: kind, id } = form.dataset;
  if (!kind) return;
  event.preventDefault();
  const data = new FormData(form);
  const task = state.tasks.find(item => item.id === id);
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  try {
    if(kind==='profile-upload' && task){
      form.querySelector('.form-error').hidden=true;
      notify('正在检查并保存素材…');
      await workspaceWrite;
      await uploadMaterial('/api/video-production/'+encodeURIComponent(task.id),form);
      await readProject(task);
      if(!form.isConnected) return;
      form.reset();
      const panel=form.closest('.product-profile');
      const project=projects.get(task.id);
      const assessment=assessProduct(productOf(task),project?.files);
      panel.querySelector('[data-profile-overview]').innerHTML=profileOverview(task,assessment);
      if(!project?.error){
        for(const field of panel.querySelectorAll('textarea[data-suggestion]')){
          field.dataset.suggestion=assessment[field.name].slice(0,field.maxLength);
          const manual=field.dataset.manual==='true';
          if(!manual) field.value=field.dataset.suggestion;
          markProfileField(field,manual);
        }
      }
      panel.querySelector('.profile-materials details').open=true;
      panel.querySelector('[data-upload-box]').hidden=true;
      notify(projects.get(task.id)?.error?'已上传，请刷新查看素材':'素材已保存到当前商品');
      return;
    }
    if(kind==='profile' && task){
      const {label,type,feature,persona,scene,audience,question,pending}=Object.fromEntries(data);
      const facts=[0,1].map(i=>({text:data.get('fact'+i).trim(),source:data.get('source'+i).trim()})).filter(f=>f.text||f.source);
      if(facts.some(f=>!f.source||!f.text)) throw new Error('商品事实与核对来源需成对填写。');
      const manualFields=[...form.querySelectorAll('[data-manual="true"]')].map(field=>field.name);
      task.profile={...task.profile,manualFields,label:label.trim(),type:type.trim(),feature,persona,scene,audience,question,pending,facts};
      delete task.lastSearch;
      delete task.lastCreativeSearch;
      persist('创作资料已保存');
      go(submit?.value==='search'?'references':'profile',task);
    }
    if(kind==='online' && task){
      const status=form.querySelector('[data-online-status]');
      form.querySelector('.form-error').hidden=true;
      const importing=submit?.value==='import';
      const request=input=>localPost('/api/references/search',input);
      const keyword=data.get('keyword').trim();
      const purpose=data.get('searchPurpose')==='creative'?'creative':'product';
      let result;
      if(importing){
        result=await request({action:'read',job:data.get('job'),importNow:true});
      }else{
        status.textContent='正在提交 CreatorHub…';
        try{
          result=await request(Object.fromEntries(data));
          // CreatorHub keeps collecting after navigation. Keep intent for
          // reopening the job in this browser, scoped to this project only.
          sessionStorage.setItem('search-purpose:'+id+':'+result.id,purpose);
          for(let i=0;i<60;i++){
            status.textContent='CreatorHub #'+result.id+' · '+result.status+' · 已采集 '+result.count+' 条。离开后可从历史任务导入。';
            await new Promise(resolve=>setTimeout(resolve,3000));
            if(!form.isConnected){notify('采集任务仍由 CreatorHub 管理，完成后可从历史任务导入。');return;}
            result=await request({action:'read',job:result.id});
            if(result.items) break;
          }
        }finally{status.textContent='';}
      }
      if(!result.items?.length) throw new Error('CreatorHub #'+result.id+' · '+result.status+'，暂无可导入视频。请刷新连接查看任务。');
      const batch=mergeCandidates(task.referenceCandidates||[],result.items.map(item=>({...item,searchPurposes:[purpose]})));
      task.referenceCandidates=batch.items;
      if(!importing)task[purpose==='creative'?'lastCreativeSearch':'lastSearch']=keyword;
      candidateFilters.set(id,{purpose});
      task.referenceIntakeSummary=`CreatorHub #${result.id} · ${result.status} · 新增 ${batch.added} 条 · 更新 ${batch.merged} 条 · 超出容量 ${batch.overflow} 条`;
      persist(task.referenceIntakeSummary);
      await workspaceWrite;
      if(workspaceRevision===null){
        task.referenceIntakeSummary+=' · 未同步到本机数据库，请保留此浏览器页面。';
        notify(task.referenceIntakeSummary);
      }
      if(form.isConnected){render();root.querySelector('.candidate-intake').scrollIntoView();}
    }
    if (kind === 'product') submitProduct(data, id);
    if (kind === 'csv') await submitCsv(data);
    if (kind === 'picker') await runPicker(form, submit?.value);
    if (kind === 'picker-json') {
      const target = document.querySelector('[data-form="picker"]');
      if (!target.reportValidity()) { dialog.close(); return; }
      for (const [key, val] of new FormData(target)) data.set(key, val);
      if (!data.has('direction')) data.set('direction', '');
      await startBuyin(data, true);
      dialog.close();
    }
    if (kind === 'strategy-change') {
      const name = data.get('name')?.trim();
      if (submit?.value !== 'delete' && !name) throw new Error('请填写策略名称');
      if (sourcePresets.some(item => item.name === name)) throw new Error('请使用其他名称，内置策略已占用此名称。');
      const input = id ? { operation: submit?.value, previous: id, name } :
        { ...savePickerDraft(document.querySelector('[data-form="picker"]')), name };
      await localPost('/api/catalog/strategy', input);
      await refreshCatalog();
      if (id) manageStrategies();
      else dialog.close();
      notify('策略已更新');
    }
    if (kind === 'selection-add') {
      const batch = currentRanking();
      const indexes = new Set(data.getAll('selected'));
      if (!indexes.size) throw new Error('请勾选需要入池的商品。');
      manualAdd(batch.candidates.filter((_, i) => indexes.has(String(i))));
      render();
    }
    if (kind === 'catalog-view') {
      const platform = data.get('platform') || '';
      catalogView = data.get('query') || '';
      if (catalogView && platform && platform !== (JSON.parse(catalogView).kind === 'wechat' ? '视频号' : '抖音')) catalogView = '';
      catalogFilters = { search: data.get('term'), day: data.get('day'), category: data.get('category') };
      catalogError = '';
      catalogPlatform = platform;
      catalogOffset = 0;
      catalogHistory = null;
      await refreshCatalog();
      if (catalogView && JSON.parse(catalogView).kind !== 'wechat' && !buyinActive()) {
        const query = JSON.parse(catalogView);
        const checked = await localPost('/api/catalog/plan', { query });
        if (!checked.fresh) await executeSource(query, {}, { force: true, preview: true });
      }
    }
    if (kind === 'reference') submitReference(data, task, form);
    if (kind === 'reference-intake' && task) await importCandidateFile(data.get('file'), task);
    if (kind === 'candidate-filters' && task) { candidateFilters.set(id, Object.fromEntries(data)); render(); }
    if (kind === 'discovery' && task) {
      const query = Object.fromEntries(data);
      query.keyword = query.keyword.trim();
      if (!query.keyword) throw new Error('请输入关键词。');
      runDiscovery(task, query);
    }
    if (kind === 'brief' && task) {
      const brief = Object.fromEntries([...data].map(([key, value]) => [key, value.trim()]));
      if (!brief.title) throw new Error('请输入简报标题。');
      brief.referenceSnapshot = snapshotFor(task.id);
      task.brief = brief;
      persist('内容简报已保存');
      form.querySelector('[data-brief-saved]').innerHTML=badge('草稿已保存','green');
      form.querySelector('.form-error').hidden=true;
      const snapshot=root.querySelector('[data-brief-snapshot]');
      snapshot.innerHTML='保存时的参考 · '+(brief.referenceSnapshot.map(r=>href(r.url,r.title)).join(' · ')||'无');
    }
    if (kind === 'pool-limits') {
      const limits = dailyLimits(Object.fromEntries(data));
      if (poolDemo) demoLimits = limits;
      else {
        state.trafficDaily = limits;
        persist('已按今天剩余额度测算');
      }
      render();
    }
    if (kind === 'pool-add') {
      const target = trafficTasks().find(item => item.id === data.get('task'));
      const next = quickPlan(Object.fromEntries(data), state.trafficDaily);
      target.trafficPlans = [next, ...trafficPlans(target)];
      delete target.budget;
      selectedTaskId = target.id;
      trafficSelection.set(target.id, next.id);
      persist('已加入候选');
      dialog.close();
      render();
    }
    if (kind === 'pool-organic') {
      const plan = task.trafficPlans.find(item => item.id === form.dataset.planId);
      plan.organic = readOrganic(Object.fromEntries(data));
      persist('已更新自然表现');
      dialog.close();
      render();
    }
    if (kind === 'traffic-plan' || kind === 'traffic-actual') saveTraffic(task, form, Object.fromEntries(data));
  } catch (error) {
    formError(form, error.message);
  } finally {
    if (submit) submit.disabled = false;
  }
});

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#main').focus();
});

// A side trip to the library keeps the live brief, unsaved form state and project intact.
function switchPresenterView(page){
  const main=root.querySelector('#main');
  const brief=main?.querySelector('[data-video-production]');
  if(!brief?.querySelector('[data-quick-draft]'))return false;
  const library=main.querySelector('[data-presenter-visit]');
  if(page==='presenters'&&!library){
    const saved=document.createElement('div');
    saved.hidden=true;
    saved.dataset.savedBrief=String(window.scrollY);
    saved.dataset.task=selectedTaskId;
    saved.append(...main.childNodes);
    const visit=document.createElement('section');
    visit.dataset.presenterVisit='';
    visit.innerHTML='<a href="#briefs" class="text-link">← 返回内容创作</a><section data-presenters>正在读取人物库…</section>';
    main.append(saved,visit);
    void mountLibrary(visit.querySelector('[data-presenters]'));
  }else if(page==='briefs'&&library&&main.querySelector('[data-saved-brief]')?.dataset.task===selectedTaskId){
    const saved=main.querySelector('[data-saved-brief]');
    main.replaceChildren(...saved.childNodes);
    brief.dispatchEvent(new Event('presenters-return'));
    window.scrollTo(0,Number(saved.dataset.savedBrief));
    main.querySelector('[data-manage-person]')?.focus({preventScroll:true});
  }else return false;
  root.querySelector('.sidebar').classList.remove('open');
  root.querySelector('.nav-backdrop')?.remove();
  for(const link of root.querySelectorAll('.sidebar .nav-link')){
    link.classList.toggle('active',link.hash==='#'+page);
    if(link.hash==='#'+page)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  root.querySelector('.crumb strong').textContent=pages[page].label;
  document.title=pages[page].label+' · 带货工作台';
  return true;
}

window.addEventListener('hashchange', async () => {
  if(['tasks','products','references','profile'].includes(currentPage())) {
    await workspaceWrite;
    await Promise.all(state.tasks.map(readProject));
  }
  mobileNav = false;
  if(!switchPresenterView(currentPage()))render();
  else if(currentPage()==='briefs')return;
  if (currentPage() === 'buyin') void refreshBuyin();
  if (currentPage() === 'catalog') void refreshCatalog();
  document.querySelector('#main').focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

function discoveryFor(task) {
  if (!discoveryByTask.has(task.id)) {
    const product = productOf(task);
    discoveryByTask.set(task.id, {
      form: { keyword: product.name, platform: product.platform, sort: 'general', period: 'all' },
      query: null, items: [], summary: ''
    });
  }
  return discoveryByTask.get(task.id);
}

function workMetadata(work) {
  const source = badge(work.origin || '手动录入', 'muted');
  const type = { video: '视频', image: '图文' }[work.contentType];
  const publishedDate = work.publishedAt ? new Date(work.publishedAt * 1000) : null;
  const retrievedDate = work.retrievedAt ? new Date(work.retrievedAt) : null;
  const published = publishedDate && Number.isFinite(+publishedDate) ? `发布 ${shortDate.format(publishedDate)}` : '';
  const retrieved = retrievedDate && Number.isFinite(+retrievedDate) ? `采集 ${shortDate.format(retrievedDate)}` : '';
  return [source, type, work.author, published, retrieved].filter(Boolean)
    .map((info, index) => index === 0 ? info : `<span>${html(info)}</span>`).join('');
}

function metrics(work) {
  const labels = { views: '播放', likes: '赞', collects: '收藏', comments: '评论', shares: '分享' };
  const known = Object.entries(labels).filter(([key]) => Number.isInteger(work.counts?.[key]));
  if (!known.length) return '<span class="muted-text">暂无互动数据</span>';
  return known.map(([key, label]) => `<span>${label} <strong>${number.format(work.counts[key])}</strong></span>`).join('');
}

function discoverySelect(name, label, values, selected) {
  return `<label class="field">${label}<span class="select-wrap"><select name="${name}" aria-label="${label}">${options(values, selected)}</select>${icon('down', 14)}</span></label>`;
}

function renderDiscovery(task) {
  const session = discoveryFor(task);
  const { form, query, items, summary } = session;
  return `<section class="panel discovery-panel" aria-labelledby="discovery-title">
    <div class="panel-head"><div><h2 id="discovery-title">搜索本地对标库</h2><p>用商品名、场景词或痛点找作品，选入任务后再拆解。</p></div></div>
    <form class="discovery-form" data-form="discovery" data-id="${html(task.id)}">
      <div class="discovery-fields">
        <label class="field keyword-field">搜索关键词<input name="keyword" maxlength="100" required value="${html(form.keyword)}" placeholder="输入商品名、场景词或痛点"></label>
        ${discoverySelect('platform', '搜索平台', platforms, form.platform)}
        ${discoverySelect('sort', '排序方式', [['general', '综合'], ['time_descending', '最新发布'], ['like_count_descending', '点赞最多']], form.sort)}
        ${discoverySelect('period', '发布时间', [['all', '不限时间'], ['day', '一天内'], ['week', '一周内'], ['half_year', '半年内']], form.period)}
      </div>
      <div class="discovery-action">
        <p>搜索所有任务中已保存的作品。</p>
        <button class="button primary" type="submit">${icon('search', 17)}搜索本地素材</button>
      </div>
    </form>
    ${query ? `<div class="discovery-results" tabindex="-1">
      <div class="discovery-results-heading"><strong>${html(query.platform)} · ${html(query.keyword)}</strong><span role="status">${html(summary)}</span></div>
      ${items.map((work, index) => {
        const saved = isSaved(task, work);
        return `<article class="search-result">
          <div class="result-work"><h3>${html(work.title)}</h3><div class="work-details">${workMetadata(work)}</div>
          <div class="result-metrics">${metrics(work)}</div></div>
          <div class="result-actions">${href(work.url, '打开原作品')}<button class="button ${saved ? 'secondary' : 'primary'} small" ${saved ? 'disabled' : ''} data-action="save-result" data-id="${html(task.id)}" data-value="${index}">${saved ? '已在当前任务' : '加入当前任务'}</button></div>
        </article>`;
      }).join('')}
    </div>` : ''}
  </section>`;
}

function isSaved(task, work) {
  return state.references.some(reference => reference.taskId === task.id && sameWork(reference, work));
}

function saveDiscoveryResult(task, index) {
  const result = discoveryFor(task).items[index];
  if (!result || isSaved(task, result)) return;
  state.references.unshift({ ...result, id: crypto.randomUUID(), taskId: task.id, relation: '', notes: '', selected: false });
  persist('已加入当前商品任务');
  render();
}

function runDiscovery(task, query) {
  const session = discoveryFor(task);
  const items = findLocalReferences(state.references, query);
  const summary = items.length ? `${items.length} 条本地作品` : '本地没有匹配的作品，可换词或手动添加。';
  Object.assign(session, { form: query, query, items, summary });
  render();
  document.querySelector('.discovery-results')?.focus({ preventScroll: true });
}

function shareUrl(text) {
  const match = text.replace(/(https?)\\:/gi, '$1:').match(/https?:\/\/[^\s<>"，。；、！？）】]+/i)?.[0];
  return safeUrl(match);
}

function poolStatus(product) {
  if (taskFor(product.id)) return '已确认';
  if (product.shelved || product.verification === '不可推广') return '已搁置';
  return product.verification === '可推广' ? '待确认' : '待核验';
}

function marketFacts(card) {
  const fields = [
    card.shop, card.monthly && '月销 ' + card.monthly, card.shopScore != null && '店铺分 ' + card.shopScore,
    card.estimatedCommission != null && '预计佣金 ' + money(card.estimatedCommission),
    card.adCommission != null && '投流 ' + card.adCommission + '%',
    card.favorableRate != null && '好评率 ' + card.favorableRate + '%',
    card.returnRate != null && '品退率 ' + card.returnRate + '%',
    card.promoterCount && '带货人数 ' + card.promoterCount, card.showcaseStatus,
    card.retrievedAt && runDate.format(new Date(card.retrievedAt))
  ];
  return html(fields.filter(Boolean).join(' · '));
}

function renderBuyin() {
  const tabs = '<div class="selection-nav"><div class="tabs" aria-label="选品平台">' + platforms.map(name =>
    `<button class="tab ${selectionPlatform === name ? 'active' : ''}" data-action="selection-platform"
      data-value="${name}" aria-pressed="${selectionPlatform === name}">${name}</button>`).join('') + '</div><a class="button secondary small" href="#catalog">查看商品库</a></div>';
  if (selectionPlatform === '小红书') return tabs + sectionTitle('小红书选品', '在小红书选品中心核验后录入候选商品。') +
    '<div class="form-actions"><button class="button primary" data-action="redbook-product">手动录入</button><button class="button secondary" data-action="csv">导入 CSV</button></div>';
  const wx = isWechat();
  const plan = wx ? wechatPlan : pickerConditions;
  const disabled = pickerBusy() ? 'disabled' : '';
  return tabs + `<div class="picker">
    <div class="pick-line"><h1>${selectionPlatform}选品</h1><div id="shortcuts">${shortcuts()}</div></div>
    <form class="fields" data-form="picker">
      <section class="panel pick-box"><h2>① 选择商品来源</h2>${pickerSources(wx)}</section>
      <section class="panel pick-box">
        <div class="pick-line"><h2>② 设置筛选条件</h2><button class="name-button" data-action="picker-reset" type="button">恢复默认条件</button></div>
        <div id="picker-conditions" class="fields">${selectionFields(plan, wx)}</div>
      </section>
      <div class="pick-line"><span class="muted-text">前三名自动入池，其余可手动选择</span>
        <div class="form-actions pick-actions">
          <button class="button primary" type="submit" value="run" ${disabled}>开始选品</button>
          ${wx ? '' : '<details class="pick-more"><summary class="button secondary">更多操作 ▾</summary><button type="button" class="button secondary" data-action="picker-import" '+disabled+'>导入百应 JSON</button></details>'}
          <button class="button secondary" type="submit" value="save" ${disabled}>保存策略</button>
          <button class="button secondary" type="submit" value="refresh" ${disabled}>仅刷新商品库</button>
        </div>
      </div><p class="form-error" role="alert" hidden></p>
    </form>
    <div id="buyin-progress">${renderBuyinProgress()}</div>
    <div id="buyin-recommendations">${renderBuyinResults()}</div></div>`;
}

function selectionFields(plan, wechat = false) {
  return `<div class="pick-grid">
            ${numberField('priceMin', '最低到手价（元）', plan.priceMin ?? 5, { min: 0, step: '0.01' })}
            ${numberField('priceMax', '最高到手价（元）', plan.priceMax ?? 100, { min: 0, step: '0.01' })}
            ${numberField('minMonthly', '最低月销', plan.minMonthly ?? 100, { min: 0, step: '1' })}
            ${numberField('minCommission', '最低页面佣金（%）', plan.minCommission ?? 5, { min: 0, max: 100, step: '0.01' })}
            ${numberField('minShopScore', wechat ? '最低店铺分（5 分制）' : '最低店铺分（100 分制）', plan.minShopScore ?? (wechat ? 4.25 : 85), { min: 0, max: wechat ? 5 : 100, step: wechat ? '0.01' : '1' })}
          </div><div class="field-grid">
          <label class="field">目标受众或场景（选填）<input name="audience" maxlength="100" value="${html(plan.audience)}" placeholder="例如 宿舍 通勤 租房"></label>
          <label class="field">AI 视频制作可行性<select name="productionFilter">
            <option value="ready_or_material" ${!plan.productionFilter || plan.productionFilter === 'ready_or_material' ? 'selected' : ''}>有图可试排或补素材后可做</option>
            <option value="ready" ${plan.productionFilter === 'ready' ? 'selected' : ''}>只要有图可试排</option>
            <option value="all" ${plan.productionFilter === 'all' ? 'selected' : ''}>全部，优先推荐有图可试排</option>
          </select></label></div>
          <div class="creative-filter">
            ${numberField('minCreative','最低创意潜力（0–100）',plan.minCreative??0,{min:0,max:100,step:'1'})}
            <div><strong>按拍法筛选</strong><p>75 分起优先试拍，50 分起可尝试。按标题、主图线索和拍摄难度估算，不能预测成交。填 0 不筛选。</p></div>
          </div>
          <details class="buyin-thresholds"><summary>高级设置 · 综合评分权重</summary><div class="field-grid">
            ${numberField('demonstrationWeight', 'AI 可制作性权重', plan.demonstrationWeight ?? 10, { min: 0, max: 20, step: '1' })}
            ${numberField('creativeWeight', '创意潜力权重', plan.creativeWeight ?? 0, { min: 0, max: 20, step: '1' })}
            ${numberField('appealWeight', '对标互动权重', plan.appealWeight ?? 10, { min: 0, max: 20, step: '1' })}
            ${numberField('replenishmentWeight', '复购潜力加分', plan.replenishmentWeight ?? 10, { min: 0, max: 20, step: '1' })}
            ${numberField('audienceWeight', '受众匹配加分', plan.audienceWeight ?? 10, { min: 0, max: 20, step: '1' })}
          </div><p class="muted-text">月销、佣金、店铺分分别最多 30、25、15 分。各附加项权重为 0–20。创意加分为潜力分乘以权重再除以 100，默认 0。对标互动单独计算，缺数据时不加分。</p></details>
`;
}

function manualAdd(cards) {
  const result = addSelected(state.products, cards);
  state.products = result.products;
  persist(`已加入选品池 ${result.added} 件`);
}

function renderWechatLog() {
  return `<div><section>${wechatLog.length ? '' : '<p class="panel-note">还没有任务记录。</p>'}
    <ol class="buyin-log">${wechatLog.map(item => `<li><div class="buyin-log-head"><strong>${html(item.name)}</strong>
      ${badge(item.status, item.status === '任务完成' ? 'green' : 'amber')}</div>
      <time>${runDate.format(new Date(item.date))}</time><p>${html(item.detail)}</p></li>`).join('')}</ol></section></div>`;
}

async function collectWechat(query, conditions, preview = false) {
  if (wechatBusy) return;
  wechatBusy = true;
  wechatError = catalogError = '';

  const entry = { name: (preview ? '刷新商品库 · ' : '选品 · ') + (query.keyword || query.category), date: Date.now(), status: '等待结果' };
  wechatLog = [entry, ...wechatLog].slice(0, 100);
  function progress(message) {
    entry.detail = wechatProgress = message;
    try { localStorage.setItem('wechat-selection-history', JSON.stringify(wechatLog)); } catch {}
    if (currentPage() === 'catalog' || currentPage() === 'buyin' && selectionPlatform === '视频号') render();
  }
  progress('正在读取微信小店选品广场…');
  try {
    const result = await buyinBrowserRequest('wechat-search', '', 60000, query);
    if (result.error || !result.cards) throw new Error(result.error || '请重载 Edge 扩展后刷新工作台。');
    progress(`已读取 ${result.cards.length} 件，正在入库和评分…`);
    const batch = await localPost('/api/catalog/wechat', { query, runId: crypto.randomUUID(), cards: result.cards,
      conditions: { ...conditions, videoEvidence: buyinVideoEvidence('视频号') } });
    const synced = syncWechatProducts(state.products, batch.observations);
    const selected = addSelected(synced.products, preview ? [] : batch.candidates, true);
    state.products = selected.products;
    if (selected.added || synced.updated) persistWorkspace();
    if (!preview) {
      wechatBatch = batch;
      try { sessionStorage.setItem('wechat-last-ranking', JSON.stringify(batch)); } catch {}
    }
    entry.status = '任务完成';
    const stats = batch.summary;
    entry.detail = `读取 ${batch.total} 件 · 入库 ${batch.observations.length} 件 · 缺 ID 或标题 ${batch.missing} 件` +
      (preview ? ' · 仅刷新' : ` · 基础淘汰 ${stats.rejected} 件 · 缺数据 ${stats.incomplete} 件 · 制作条件淘汰 ${stats.productionExcluded} 件 · 创意筛掉 ${stats.creativeExcluded||0} 件 · 推荐 ${stats.passed} 件 · 新入池 ${selected.added} 件`);
    if (currentPage() === 'catalog') await refreshCatalog();
  } catch (error) {
    entry.status = '任务失败';
    entry.detail = wechatError = error.message;
    if (currentPage() === 'catalog') catalogError = error.message;
  } finally {
    wechatBusy = false;
    progress(entry.detail);
  }
}

const sourceLabels = [['rank', '联盟榜单'], ['category', '选品广场类目'], ['hot', '热点趋势'], ['peer', '同行跟选']];
const sourcePresets = [
  { name: '爆款跟进', input: { query: { kind: 'rank', board: '爆款榜', category: '全部', subcategory: '', period: '近7日', genre: '短视频' },
    conditions: { productionFilter: 'ready_or_material', minCommission: 5 } } },
  { name: '类目挖掘', input: { query: { kind: 'category', category: '个护家清', subcategory: '' },
    conditions: { productionFilter: 'ready_or_material', minShopScore: 85, minMonthly: 100 } } }
];

function currentRanking() {
  return isWechat() ? wechatBatch : (buyinSelecting || buyinSelectionError) ? null : buyinState?.lastResult;
}

function customStrategies() {
  return (catalogState.strategies || []).filter(item => (item.input.query.kind === 'wechat') === isWechat());
}

function availableStrategies() {
  return [...new Map([...(isWechat() ? [] : sourcePresets), ...customStrategies()].map(item => [item.name, item])).values()];
}

function shortcuts() {
  return `<span>快捷策略</span>${availableStrategies().map(item =>
    `<button class="button secondary small" data-action="catalog-saved" data-id="${html(item.name)}">${html(item.name)}</button>`).join('')}
    <button class="name-button" data-action="picker-manage">管理策略</button>`;
}

function strategyDialog(previous = '') {
  showDialog(previous ? '重命名策略' : '保存策略', `<form data-form="strategy-change" data-id="${html(previous)}" class="dialog-body fields">
    <label class="field">策略名称<input name="name" value="${html(previous)}" required maxlength="45"></label>
    <p class="form-error" hidden></p><button class="button primary" value="${previous ? 'rename' : 'save'}">保存</button></form>`);
}

function manageStrategies() {
  showDialog('管理自定义策略', `<div class="dialog-body fields">${customStrategies().map(item =>
    `<div class="pick-line"><strong>${html(item.name)}</strong><div>
      <button class="button secondary small" data-action="picker-rename" data-id="${html(item.name)}">重命名</button>
      <button class="button secondary small" data-action="picker-delete" data-id="${html(item.name)}">删除</button></div></div>`).join('') || '暂无自定义策略。选择商品来源并设置条件后，可点击「保存策略」。'}</div>`);
}

function pickerSources(wx) {
  const draft = wx ? wechatPlan : sourceForm;
  const kind = wx ? draft.mode : draft.kind;
  const entries = wx ? [['category','选品广场类目'],['keyword','关键词搜索']] : [...sourceLabels,['keyword','关键词搜索']];
  function select(key, label, values, fallback) {
    return `<label class="field">${label}<select name="${key}">${options(values, draft[key] || fallback)}</select></label>`;
  }
  let fields = '';
  if (kind === 'keyword') {
    const key = wx ? 'keyword' : 'direction';
    fields = `<label class="field">搜索关键词<input name="${key}" maxlength="120" value="${html(draft[key])}" list="buyin-directions" placeholder="例如 收纳盒"></label>
      <datalist id="buyin-directions">${options(['家居日用','个护家清','食品饮料','宠物用品','户外用品'])}</datalist>`;
  } else if (kind === 'peer') fields = '<span class="muted-text">从百应已关注的同行中发现商品。</span>';
  else {
    fields = select('category', wx ? '微信小店类目' : '百应主类目', wx ? wechatCategories : kind === 'category' ? sourceCategories.filter(name => name !== '全部') : sourceCategories, '全部');
    if (kind === 'rank') fields += select('board','榜单类型',sourceBoards,'爆款榜') +
      select('period','榜单时间',sourcePeriods,'近7日') + select('genre','带货体裁',sourceGenres,'短视频');
    if (!wx && kind === 'category') fields += `<label class="field">类目内关键词（选填）<input name="keyword" maxlength="60" value="${html(draft.keyword)}" placeholder="例如 厨房油污清洁剂"></label>
      <details ${draft.subcategory ? 'open' : ''}><summary>限定百应下级类目（可选）</summary>
        <label class="field">下级类目<input name="subcategory" maxlength="24" value="${html(draft.subcategory)}" placeholder="填写百应菜单中的完整类目名"></label></details>`;
  }
  return `<div class="pick-tabs">${entries.map(([key,label]) => `<button type="button" class="tab" aria-pressed="${key === kind}" data-action="picker-source" data-value="${key}">${label}</button>`).join('')}</div>
    <div class="pick-grid" data-query>${fields}</div>`;
}

function savePickerDraft(form) {
  const wx = isWechat();
  const conditions = Object.fromEntries(new FormData(form));
  const query = { kind: wx ? 'wechat' : sourceForm.kind };
  for (const field of form.querySelectorAll('[data-query] [name]')) {
    query[field.name] = field.value.trim();
    delete conditions[field.name];
  }
  if (wx) Object.assign(wechatPlan, conditions, query);
  else {
    Object.assign(sourceForm, query);
    pickerConditions = conditions;
  }
  return { query, conditions };
}

async function runPicker(form, operation) {
  const { query, conditions } = savePickerDraft(form);
  if (pickerBusy()) throw new Error('请等待当前任务完成。');
  if (conditions.priceMax && Number(conditions.priceMin) > Number(conditions.priceMax)) throw new Error('最低价不能高于最高价。');
  if (query.direction === '' || (isWechat() && query.keyword === '')) throw new Error('请输入搜索关键词。');
  if (operation === 'save') return strategyDialog();
  const preview = operation === 'refresh';
  if (isWechat()) {
    try { localStorage.setItem('wechat-selection-plan', JSON.stringify(wechatPlan)); } catch {}
    await collectWechat(query, conditions, preview);
  } else if (query.kind === 'keyword') await startBuyin(new FormData(form), false, preview);
  else await executeSource(query, conditions, { force: preview, preview });
}

function renderCatalog() {
  const { items = [], sources = [], platforms: productPlatforms = [], capture, hasMore } = catalogState;
  const removed = state.products.filter(item => item.outOfPool && (!catalogPlatform || catalogPlatform === item.platform));
  const rows = items.map(({ product, card, captured_at, scope, score }) => {
    const existing = findPoolProduct(state.products, card);
    return `<tr>
    <td><div class="table-product">${productPhoto({ buyinEvidence: card })}<div><button class="name-button"
      data-action="catalog-history" data-id="${html(product)}">${html(card.title)}</button><small>${html(scope)}</small>${creativeBadge(card)}${productLink(card)}</div></div></td>
    <td>${platformBadge(card.platform || '抖音')}</td>
    <td>${card.platform === '视频号' ? html(card.showcaseStatus) : card.rank ?? '—'}${card.topic ? ` · ${html(card.topic)}${card.heat ? ' · 热度 ' + html(card.heat) : ''}` : ''}</td>
    <td>${money(card.price)}</td><td>${Number.isFinite(card.pageCommission) ? card.pageCommission + '%' : '待补'}</td>
    <td>${card.monthly ? '月销 ' + html(card.monthly) : card.recentSales ? '7 日销量 ' + html(card.recentSales) : '待补'}</td><td>${html(runDate.format(new Date(captured_at)))}
    </td><td class="numeric">${score ?? '—'}</td><td>
      ${existing && !existing.outOfPool ? badge('已入池','green') :
        `<button class="button secondary small" data-action="catalog-add" data-id="${html(product)}">${existing ? '重新入池' : '加入选品池'}</button>`}</td>
  </tr>`;
  }).join('');
  return sectionTitle('商品库', '按综合分从高到低排列，缺月销或佣金的商品排在末尾。可直接入池，无需通过自动筛选。', '<a class="button secondary small" href="#buyin">返回选品</a>') + `
    ${removed.length ? `<details class="panel removed-products"><summary>已移出选品池 · ${removed.length} 件</summary>
      ${removed.map(item => `<div class="selection-rank"><span>${html(item.platform)} · ${html(item.name)}</span>
        <button class="button secondary small" data-action="pool-restore" data-id="${html(item.id)}">重新入池</button></div>`).join('')}</details>` : ''}
    <section class="panel">
      <form data-form="catalog-view" class="buyin-form fields"><div class="form-actions">
        <label class="field">平台<select name="platform">${options([['', '全部平台'], ...productPlatforms], catalogPlatform)}</select></label>
        <label class="field">来源快照<select name="query">${options([['', '全部商品'], ...sources.map(item => [item.query, item.scope])], catalogView)}</select></label>
        <label class="field">商品、店铺或 ID<input name="term" value="${html(catalogFilters.search)}"></label>
        <label class="field">类目<input name="category" placeholder="例如 日用百货" value="${html(catalogFilters.category)}"></label>
        <label class="field">采集日期<input type="date" name="day" value="${html(catalogFilters.day)}"></label>
        <button class="button secondary" type="submit">查看</button>
        ${catalogView ? '<button class="button secondary" type="button" data-action="catalog-refresh">刷新来源</button>' : ''}
      </div><p class="form-error" role="alert" hidden></p></form>
      ${wechatBusy ? '<p class="panel-note" role="status">正在读取微信小店列表…</p>' : ''}
      ${buyinBrowserProgress ? `<p class="panel-note" role="status">${html(buyinBrowserProgress)}</p>` : ''}
      ${catalogError ? `<p class="panel-note" role="status">${html(catalogError)}</p>` : ''}
      ${capture ? `<p class="panel-note">最近成功采集 · ${html(runDate.format(new Date(capture.captured_at)))} · ${html(capture.coverage)}${capture.stale ? ' · 已过期' : ''} · 已观察 ${capture.searches.reduce((sum, item) => sum + item.count, 0)} 件</p>` : ''}
      ${catalogHistory ? `<details class="panel-note" open><summary>商品历史 · ${html(catalogHistory[0]?.card.title)}</summary>
        ${catalogHistory[0]?renderBuyinStrategy(catalogHistory[0].card):''}
        <ul>${catalogHistory.map(item => `<li>${html(runDate.format(new Date(item.captured_at)))} · ${html(item.scope)} ·
        ${money(item.card.price)} · ${Number.isFinite(item.card.pageCommission) ? item.card.pageCommission + '%' : '佣金待补'} ·
        ${item.card.platform === '视频号' ? marketFacts(item.card) : item.card.rank ? '第 ' + item.card.rank + ' 名' : '无榜单名次'}</li>`).join('')}</ul></details>` : ''}
      ${rows ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>商品</th><th>平台</th><th>名次、话题或橱窗</th><th>到手价</th><th>佣金</th><th>销量</th><th>采集时间</th><th>综合分 ↓</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>` :
        '<p class="panel-note">当前来源没有可展示的商品。</p>'}
      <div class="form-actions buyin-form">${catalogOffset ? '<button class="button secondary small" data-action="catalog-prev">上一页</button>' : ''}
        ${hasMore ? '<button class="button secondary small" data-action="catalog-next">下一页</button>' : ''}</div>
    </section>`;
}

async function refreshCatalog() {
  try {
    const response = await fetch('/api/catalog?' + new URLSearchParams({
      ...catalogFilters, query: catalogView, platform: catalogPlatform, offset: catalogOffset
    }), { cache: 'no-store' });
    if (!response.ok) throw new Error('商品库暂时无法读取。');
    catalogState = await response.json();
    if (currentPage() === 'catalog') render();
    if (currentPage() === 'buyin') {
      const list = document.querySelector('#shortcuts');
      if (list) list.innerHTML = shortcuts();
    }
  } catch (error) {
    catalogError = error.message;
    if (currentPage() === 'catalog') render();
  }
}

async function showCatalogHistory(product) {
  try {
    const response = await fetch('/api/catalog?' + new URLSearchParams({ product }));
    if (!response.ok) throw new Error('暂时无法查看商品历史。');
    catalogHistory = (await response.json()).history;
    if (currentPage() === 'catalog') render();
  } catch (error) { notify(error.message); }
}

async function executeSource(query, conditions, { force = false, preview = false } = {}) {
  if (buyinActive()) return;
  buyinBrowserProgress = '正在核对来源数据';
  catalogError = '';
  buyinRequestError = '';
  buyinSelectionError = '';
  buyinSelecting = !preview;
  buyinImageNote = '';
  updateBuyinPanels(true);
  const id = crypto.randomUUID();
  let label = '';
  try {
    const source = await localPost('/api/catalog/plan', { query });
    if (query.keyword && source.query.keyword !== query.keyword) throw new Error('请重启工作台服务以启用类目内搜索。');
    label = source.label;
    const direction = preview ? '刷新商品库 · ' + label : label;
    buyinActiveRunId = id;
    await recordBuyinAttempt({ id, direction, state: 'started', startedAt: new Date().toISOString() });
    let batch;
    if (force || !source.fresh) {
      buyinBrowserProgress = `正在读取 ${source.label}`;
      updateBuyinPanels(false);
      const connection = await buyinBrowserRequest('ping', '', 2500);
      if (!connection.ready) throw new Error(connection.error || '无法连接 Edge。');
      batch = await buyinBrowserRequest('discover', '', 50000, source.query);
      if (batch.error) throw new Error(batch.error);
    }
    const accepted = await localPost('/api/catalog/run', { query: source.query, preview, batch, reuse: !batch,
      runId: id, conditions: { ...conditions, videoEvidence: buyinVideoEvidence() } });
    if (!preview) {
      buyinResultVersion++;
      buyinState = accepted;
      const counts = applyBuyinResult(accepted.lastResult);
      notify(`筛选完成 · 推荐 ${accepted.lastResult.candidates.length} 件 · 新入池 ${counts?.added || 0} 件`);
    } else {
      buyinState = { ...buyinState, history: accepted.history };
      buyinImageNote = `商品库已刷新 · ${accepted.sourceResult.total} 件`;
      notify(buyinImageNote);
    }
  } catch (error) {
    if (label) await recordBuyinAttempt({
      id, direction: preview ? '刷新商品库 · ' + label : label, state: 'failed', error: error.message
    });
    catalogError = error.message;
    buyinSelectionError = error.message;
    notify(error.message);
  } finally {
    buyinBrowserProgress = '';
    buyinActiveRunId = '';
    buyinSelecting = false;
    updateBuyinPanels(true);
    await refreshCatalog();
  }
}

function buyinActive() {
  return Boolean(buyinBrowserProgress) || ['running', 'awaiting_login'].includes(buyinState?.job?.state);
}

function renderBuyinProgress() {
  const wx = isWechat();
  const busy = pickerBusy();
  const job = buyinState?.job;
  const message = wx ? wechatProgress : buyinBrowserProgress || buyinSelectionError || buyinRequestError || buyinImageNote ||
    job?.error || (job?.state === 'running' ? '后台搜索中' : currentRanking() ? '任务完成' : '等待启动任务');
  const failed = wx ? wechatError : buyinSelectionError || buyinRequestError || job?.state === 'failed';
  return `<section class="panel pick-line pick-progress">
    <strong>任务进度</strong><progress aria-label="任务进度" max="1" ${busy ? '' : 'value="'+(failed || !currentRanking() ? 0 : 1)+'"'}></progress>
    <span role="status">${html(message)}</span><button class="name-button" data-action="picker-log">任务日志</button>
    ${!wx && job?.state === 'awaiting_login' ? renderBuyinCurrentRun() : ''}</section>`;
}

function renderBuyinLog() {
  const log = new Map(readBuyinLocalLog().map(item => [item.id, item]));
  for (const item of buyinState?.history || []) {
    if (item.state !== 'started' || !log.has(item.id)) log.set(item.id, item);
  }
  const timestamp = item => item.startedAt || item.finishedAt || '';
  const items = [...log.values()].sort((a, b) => timestamp(b).localeCompare(timestamp(a)));
  return `<div><section>
      ${items.length ? `<ol class="buyin-log">${items.map(item => {
        const dateLabel = timestamp(item) ? runDate.format(new Date(timestamp(item))) : '';
        const status = item.state === 'started'
          ? (buyinActiveRunId === item.id || buyinState?.job?.id === item.id && buyinActive() ? '等待结果' : '未记录完成')
          : item.state === 'done' ? '任务完成' : '任务失败';
        return `<li><div class="buyin-log-head"><strong>${html(item.direction)}</strong>
          ${badge(status, item.state === 'done' ? 'green' : item.state === 'failed' ? 'amber' : 'muted')}</div>
          <time datetime="${html(timestamp(item))}">${html(dateLabel)}</time>
          ${item.state === 'done' ? `<p>商品卡 ${item.total} 张 · 主图 ${item.images} 张${item.catalogOnly ? '' : ` · 推荐 ${item.recommended} 件（${item.recommendedImages} 件有图）`}</p>` : ''}
          ${item.searches?.length ? `<ul class="buyin-log-queries">${item.searches.map(search => `<li>${html(search.keyword)} · ${search.state === 'failed' ? html(search.error || '读取未确认') : `${search.count} 张`}</li>`).join('')}</ul>` : ''}
          ${item.error ? `<p>${html(item.error)}</p>` : ''}
        </li>`;
      }).join('')}</ol>` : '<p class="panel-note">还没有任务记录。</p>'}
    </section></div>`;
}

function renderBuyinCurrentRun() {
  if (buyinBrowserProgress) {
    return `<section class="panel buyin-status"><div class="panel-head"><h2>任务进度</h2></div>
      <p class="buyin-progress-body" role="status">${html(buyinBrowserProgress)}</p></section>`;
  }
  const snapshot = buyinState;
  const job = snapshot?.job;
  const stateLabels = {
    running: '后台运行中', awaiting_login: '等待扫码', done: '任务完成', failed: '任务暂停'
  };
  return `<section class="panel buyin-status">
    <div class="panel-head"><div><h2>任务进度</h2><p>${job ? html(job.plan.direction) : '等待启动任务'}</p></div>
      ${job ? badge(stateLabels[job.state], job.state === 'done' ? 'green' : 'blue') : ''}</div>
    ${job?.state === 'awaiting_login' ? `<div class="buyin-auth">
      <img src="/api/buyin/qr?v=${snapshot.qrGeneration}" width="200" height="200" alt="抖音电商百应扫码登录二维码">
      <p>请用有选品广场权限的抖音账号扫码。登录成功后，任务自动继续。</p>
    </div>` : ''}
    ${job?.imported ? `<p class="buyin-progress-body" role="status">${job.viaBrowser ? '已读取百应商品卡并完成筛选。' : '商品响应已完成筛选。'}</p>` : job ? `<div class="buyin-progress-body" role="status">
      <p>已检查 ${job.completed} / ${job.plan.queries.length} 个搜索词</p>
      ${job.currentKeyword ? `<p>正在搜索 ${html(job.currentKeyword)}</p>` : ''}
      <p class="muted-text">搜索词 · ${html(job.plan.queries.join('、'))}</p>
      ${job.error ? `<p class="form-error" role="alert">${html(job.error)}</p>` : ''}
    </div>` : ''}
  </section>`;
}

function buyinCardEvidence(item) {
  const fields = [
    item.price != null ? ['到手价', money(item.price)] : null,
    item.regularPrice != null ? ['常规价', money(item.regularPrice)] : null,
    item.monthly ? ['月销', item.monthly] : null,
    item.promotionId ? ['推广 ID', item.promotionId] : null,
    item.shop ? ['店铺', item.shop] : null,
    item.shopScore != null ? ['店铺分', String(item.shopScore)] : null,
    item.pageCommission != null ? ['页面佣金', `${item.pageCommission}%`] : null,
    item.leaderCommission != null ? ['团长佣金', `${item.leaderCommission}%`] : null,
    item.showcaseStatus ? ['橱窗状态', item.showcaseStatus] : null,
    item.returnRate != null ? ['品退率', item.returnRate + '%'] : null,
    item.adCommission != null ? [item.platform === '视频号' ? '投流比例' : '投放期佣金', `${item.adCommission}%`] : null,
    item.favorableRate != null ? ['好评率', `${item.favorableRate}%`] : null,
    item.estimatedCommission != null ? ['页面预估单笔佣金', money(item.estimatedCommission)] : null,
    item.promoterCount ? ['带货达人数', item.promoterCount] : null
  ].filter(Boolean);
  return `<dl class="buyin-facts">${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${html(value)}</dd></div>`).join('')}</dl>`;
}

function renderBuyinResults() {
  const result = currentRanking();
  if (!result) return '';
  const { candidates, summary, searches = [] } = result;
  const canSupplement = !isWechat() && result.observations.some(item => item.keyword && !item.imageUrl);
  const inPool = candidates.map(item => findPoolProduct(state.products, item)).map(product => product && !product.outOfPool);
  const stats = [['采集',result.total ?? result.observations.length],['基础通过',summary.passed+(summary.productionExcluded||0)+(summary.creativeExcluded||0)],
    ['制作通过',candidates.length+(summary.creativeExcluded||0)],...(summary.creativeExcluded!=null?[['创意通过',candidates.length]]:[]),['当前在池',inPool.filter(Boolean).length]];
  return `<section class="panel pick-box">
    <div class="pick-line"><h2>③ 选品结果</h2><span class="muted-text">最近一次筛选 · ${html(result.scope || result.source)}</span>
      <a href="#products" class="name-button">查看选品池</a></div>
    <div class="pick-stats">${stats.map(([label,n]) => `<span>${label} <b>${n}</b> 件</span>`).join('')}</div>
    ${searches.filter(row => row.error).map(row => `<p>${html(row.keyword)} · ${html(row.error)}</p>`).join('')}
    <form data-form="selection-add">
      <div class="pick-line"><small>默认优先按制作可行性分档，同档按综合分排序。点击商品查看创意潜力依据和素材要求。</small>
      <div class="form-actions">${canSupplement ? '<button type="button" class="button secondary small" data-action="buyin-images">补主图</button>' : ''}
      ${inPool.some(value => !value) ? '<button class="button primary small" type="submit">批量加入选品池</button>' : ''}</div></div>
      <p class="form-error" hidden></p>
      ${candidates.length ? `<div class="table-scroll"><table class="pick-table">
        <thead><tr><th>排名</th><th>商品</th><th>到手价</th><th>月销</th><th>佣金率</th><th>预计佣金</th><th>创意潜力</th><th>综合分</th><th>操作</th></tr></thead>
        <tbody>${candidates.map((item,i) => {
          const rate = item.pageCommission ?? item.leaderCommission;
          return `<tr><td>${inPool[i] ? '' : `<input type="checkbox" aria-label="选择第${i+1}名" name="selected" value="${i}">`} ${i+1}</td>
            <td><button type="button" class="name-button table-product" data-action="pick-detail" data-value="${i}">
            ${productPhoto({buyinEvidence:item})}<span>${html(item.title)}<small>${html(item.shop)}</small></span></button></td>
            <td>${money(item.price)}</td><td>${html(item.monthly)}</td><td>${rate == null ? '—' : rate+'%'}</td>
            <td>${item.estimatedCommission == null ? '—' : money(item.estimatedCommission)}</td>
            <td><button type="button" class="name-button" data-action="pick-detail" data-value="${i}">${creativeBadge(item,false)}</button></td><td>${badge(item.score+' 分','blue')}</td>
            <td>${inPool[i] ? badge('已入池','green') : `<button type="button" class="button secondary small" data-action="picker-single" data-value="${i}">入池</button>`}</td></tr>`;
        }).join('')}</tbody></table></div>` : '<p>本轮没有通过全部筛选条件的商品。</p>'}
    </form></section>`;
}

function creativeBadge(card,prefix=true){
  const info=creativePotential(card);
  return `<span class="potential-tag" data-level="${info.level}" title="${html(info.label)}">${prefix?'创意 ':''}${info.score} · ${html(info.label)}</span>`;
}

function renderBuyinStrategy(card,strategy={}){
  const {production,appeal,replenishment,audience}=strategy||{};
  const p=creativePotential(card);
  const hints=[appeal,replenishment,audience].filter(Boolean);
  return `<div class="buyin-strategy">
    <div class="buyin-query-list">${production?badge(production.status==='ready'?'有图可试排':production.label,production.status==='ready'?'green':'amber'):''}
      ${hints.map(hint=>badge(hint.label,'muted')).join('')}</div>
    <section class="potential-card">
      <div class="brief-between"><strong>创意潜力　${p.score} / 100</strong>${badge(p.label,p.level==='high'?'green':'muted')}</div>
      <div class="potential-points">${p.points.map(point=>`<div><b>${html(point.name)}　${point.score}/${point.max}</b>
        <meter min="0" max="${point.max}" value="${point.score}" aria-label="${html(point.name)}"></meter><small>${html(point.reason)}</small></div>`).join('')}</div>
      <p class="muted-text">基于商品标题和主图记录的拍摄建议。与互动、成交和投放回报分别评估。</p>
    </section>
    <details class="potential-story"><summary>拍摄素材要求</summary>
      <p>素材提示 · ${html(p.proof)}</p>
      ${production?.materials?.length?`<p>需补素材 · ${html(production.materials.join('、'))}</p>`:''}
      ${production?.risk?`<p>${html(production.risk)}</p>`:''}
      ${hints.length?`<p class="muted-text">${html(hints.map(hint=>hint.detail).join(' '))}</p>`:''}
    </details></div>`;
}

function buyinVideoEvidence(platform = '抖音') {
  return state.tasks.flatMap(task => {
    const product = state.products.find(item => item.id === task.productId);
    if (product?.platform !== platform) return [];
    const samples = state.references.filter(item => isSameProductVideoSample(item, task))
      .map(item => ({ id: item.workId || item.url || item.id, views: item.counts.views,
        interactions: ['likes', 'comments', 'collects', 'shares'].reduce((sum, key) => sum + (Number(item.counts[key]) || 0), 0) }));
    return samples.length >= 2 ? [{ title: product.name, productId: product.sourceProductId, shop: product.buyinEvidence?.shop || product.shop, samples }] : [];
  });
}

async function localPost(path, input) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      signal: path === '/api/buyin/history' ? AbortSignal.timeout(3000) : undefined
    });
  } catch {
    throw new Error('无法连接本机工作台服务。');
  }
  const accepted = await response.json();
  if (!response.ok) throw new Error(accepted.error || '百应任务无法完成。');
  return accepted;
}

function buyinPost(path, input) {
  return localPost('/api/buyin/' + path, input);
}

function readBuyinLocalLog() {
  try { return JSON.parse(localStorage.getItem(buyinLocalLogKey)) || []; }
  catch { return []; }
}

function saveBuyinLocalLog(entry, recorded) {
  try {
    const items = readBuyinLocalLog().filter(item => item.id !== entry.id);
    if (!recorded) items.push(entry);
    localStorage.setItem(buyinLocalLogKey, JSON.stringify(items));
  } catch { /* Browser storage can be unavailable. */ }
}

async function recordBuyinAttempt(entry) {
  try {
    await buyinPost('history', entry);
    saveBuyinLocalLog(entry, true);
    void refreshBuyin();
  } catch {
    saveBuyinLocalLog(entry, false);
  }
}

function buyinBrowserRequest(action, keyword, timeout, query) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    function receive(event) {
      const message = event.data;
      if (event.source !== window || event.origin !== location.origin ||
          message?.type !== 'affiliate-buyin-response' || message.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      resolve(message);
    }
    const timer = setTimeout(() => {
      window.removeEventListener('message', receive);
      reject(new Error(action === 'wechat-search' ? '微信小店读取超时，请检查 Edge 扩展及选品广场。' : action === 'ping'
        ? '未连接百应。请在已加载「电商带货工作台 · 百应连接」的 Edge 中打开或刷新工作台。'
        : '百应标签页读取超时，请检查选品广场是否仍然打开。'));
    }, timeout);
    window.addEventListener('message', receive);
    window.postMessage({ type: 'affiliate-buyin-request', id, action, keyword, query }, location.origin);
  });
}

async function startBuyin(data, importing, preview = false) {
  if (buyinActive()) throw new Error('请等待当前选品任务完成。');
  buyinRequestError = '';
  buyinImageNote = '';
  const input = Object.fromEntries(data);
  delete input.snapshot;
  input.direction = input.direction.trim();
  if (!input.direction && !importing) throw new Error('请输入搜索关键词或选品方向。');
  input.videoEvidence = buyinVideoEvidence();
  input.runId = crypto.randomUUID();
  buyinActiveRunId = input.runId;
  const attempt = { id: input.runId, direction: preview ? '刷新商品库 · ' + input.direction : input.direction || '混合商品批次', startedAt: new Date().toISOString(), state: 'started' };
  buyinBrowserProgress = importing ? '正在导入商品' : '正在连接 Edge 的百应选品广场';
  buyinSelecting = !preview;
  buyinSelectionError = '';
  updateBuyinPanels(true);
  let resultsChanged = false;
  try {
    await recordBuyinAttempt(attempt);
    if (importing) {
      const file = data.get('snapshot');
      if (!file?.size) throw new Error('请先选择百应商品响应 JSON。');
      if (file.size > 5_000_000) throw new Error('单个 JSON 文件最多 5 MB。');
      try { input.snapshot = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
      catch { throw new Error('无法读取 JSON，请检查文件格式。'); }
    } else {
      const { videoEvidence, ...searchInput } = input;
      const plan = await buyinPost('plan', searchInput);
      const connection = await buyinBrowserRequest('ping', '', 2500);
      if (!connection.ready) throw new Error(connection.error || '无法连接 Edge 的百应选品广场。');
      input.browserBatches = [];
      let stopped;
      for (const [index, keyword] of plan.queries.entries()) {
        if (stopped) {
          input.browserBatches.push({ keyword, error: '百应连接已暂停，未搜索。' });
          continue;
        }
        buyinBrowserProgress = `正在搜索 ${keyword}（${index + 1}/${plan.queries.length}）`;
        updateBuyinPanels(false);
        const { error, cards, stop } = await buyinBrowserRequest('search', keyword, 35000);
        input.browserBatches.push({ keyword, cards, error });
        stopped = stop;
      }
    }
    const accepted = await buyinPost('import', { ...input, preview });
    if (preview) {
      saveBuyinLocalLog(attempt, true);
      buyinState = { ...buyinState, history: accepted.history };
      buyinImageNote = '商品库已刷新 · ' + accepted.sourceResult.total + ' 件';
      return;
    }
    buyinResultVersion++;
    buyinState = { ...buyinState, ...accepted };
    saveBuyinLocalLog(attempt, true);
    const counts = applyBuyinResult(accepted.lastResult);
    resultsChanged = true;
    if (counts) notify(`新增 ${counts.added} 件，更新 ${counts.updated} 件，跳过 ${counts.unchanged} 件`);
  } catch (error) {
    buyinSelectionError = error.message;
    await recordBuyinAttempt({ ...attempt, state: 'failed', finishedAt: new Date().toISOString(), error: error.message });
    throw error;
  } finally {
    buyinBrowserProgress = '';
    buyinActiveRunId = '';
    buyinSelecting = false;
    updateBuyinPanels(true);
  }
  if (resultsChanged && !importing) await replenishBuyinImages(buyinState.lastResult);
}

async function replenishBuyinImages(result) {
  const queries = [...new Set(result.observations.filter(item => !item.imageUrl && item.keyword).map(item => item.keyword))];
  if (!queries.length) return;
  buyinImageNote = '';
  let added = 0;
  let background = false;
  try {
    for (const keyword of queries) {
      buyinBrowserProgress = `商品已保存，正在补主图 · ${keyword}`;
      updateBuyinPanels(true);
      const { cards, error, visibility } = await buyinBrowserRequest('images', keyword, 45000);
      if (error) throw new Error(error);
      background ||= visibility === 'hidden';
      const accepted = await buyinPost('images', { runId: result.id, keyword, cards, visibility });
      buyinResultVersion++;
      buyinState = accepted;
      added += accepted.addedImages;
      const updated = applyBuyinResult(accepted.lastResult);
      if (updated && currentPage() === 'products' && !dialog.open) render();
    }
    const remaining = buyinState.lastResult.observations.filter(item => !item.imageUrl).length;
    buyinImageNote = `本次补回 ${added} 张主图${remaining ? `，还有 ${remaining} 张缺图` : ''}。`;
    if (remaining && background) buyinImageNote += '百应标签页在后台时，部分主图可能仍是占位图。';
  } catch (error) {
    buyinImageNote = `已补回 ${added} 张主图。补图中断：${error.message}`;
  } finally {
    buyinBrowserProgress = '';
    buyinActiveRunId = '';
    updateBuyinPanels(true);
  }
}

function applyBuyinResult(result) {
  if (!result || state.lastBuyinId === result.id && (state.lastBuyinImageRevision || 0) >= (result.imageRevision || 0)) return false;
  const { products, counts } = mergeBuyinResult(state.products, result);
  state.products = products;
  state.lastBuyinId = result.id;
  state.lastBuyinImageRevision = result.imageRevision || 0;
  persistWorkspace();
  return counts;
}

function updateBuyinPanels(resultsChanged) {
  if (currentPage() === 'catalog') { render(); return; }
  if (currentPage() !== 'buyin') return;
  if (selectionPlatform !== '抖音') return;
  const progress = document.querySelector('#buyin-progress');
  if (progress) progress.innerHTML = renderBuyinProgress();
  const results = document.querySelector('#buyin-recommendations');
  if (resultsChanged && results) results.innerHTML = renderBuyinResults();
  for (const button of document.querySelectorAll('[data-form="picker"] button[type="submit"], [data-action="picker-import"]')) {
    button.disabled = buyinActive();
  }
}

function snapshotFor(id){
  const ref=mainFor(state.tasks.find(t=>t.id===id));
  return referenceSnapshot(ref?[{...ref,selected:true}]:[]);
}
function setMain(task,id){
  if(id&&task.creativeId===id)task.creativeId='';
  task.mainId=id;
  for(const r of state.references) if(r.taskId===task.id) r.selected=r.id===id;
}
root.addEventListener('input',event=>{
  const saved=event.target.closest('[data-form="brief"]')?.querySelector('[data-brief-saved]');
  if(saved) saved.textContent='待保存';
});
root.addEventListener('main-reference',({detail:{task,id}})=>{
  setMain(task,id);
  const evidence=root.querySelector('[data-main-evidence]');
  if(evidence) evidence.innerHTML=id?href(mainFor(task).url,mainFor(task).title)+analyzeButton(mainFor(task),html):'尚未选择主对标';
  persist(id?'已更新主对标':'已取消主对标');
});
await loadWorkspace();
await Promise.all(state.tasks.map(readProject));
render();
void refreshBuyin();
if (currentPage() === 'catalog' || currentPage() === 'buyin') void refreshCatalog();

async function refreshBuyin() {
  if (buyinRefreshing) return;
  clearTimeout(buyinTimer);
  buyinRefreshing = true;
  try {
    const version = buyinResultVersion;
    const response = await fetch('/api/buyin/status', { cache: 'no-store' });
    if (!response.ok) throw new Error('无法读取百应后台任务。');
    const snapshot = await response.json();
    if (version !== buyinResultVersion) return;
    const previous = buyinState;
    const priorError = buyinRequestError;
    buyinRequestError = '';
    buyinState = snapshot;
    const updated = applyBuyinResult(snapshot.lastResult);
    if (updated && currentPage() === 'products' && !dialog.open) render();
    if (priorError || JSON.stringify(previous) !== JSON.stringify(snapshot)) {
      updateBuyinPanels(previous?.lastResult?.id !== snapshot.lastResult?.id ||
        previous?.lastResult?.imageRevision !== snapshot.lastResult?.imageRevision);
    }
  } catch (error) {
    buyinRequestError = '暂时无法更新任务状态，已保存的记录仍可查看。';
    updateBuyinPanels(false);
  } finally {
    buyinRefreshing = false;
    if (buyinActive() || currentPage() === 'buyin') buyinTimer = setTimeout(refreshBuyin, 1600);
  }
}


async function readProject(task) {
  const filesOnly=productOf(task)?.platform==='小红书';
  try {
    const res=await fetch('/api/video-production/'+encodeURIComponent(task.id)+(filesOnly?'/assets':''));
    if(!res.ok) throw new Error();
    const data=await res.json();
    const versions=studioVersions(data.versions||[]);
    projects.set(task.id,{files:data.assets,scan:data.materialScan?.revision===data.galleryRevision?data.materialScan:null,
      assets:data.assets.filter(a=>a.kind!=='voice'),versions,
      featured:data.featured,ready:versions.filter(v=>v.status==='ready').length});
  } catch {projects.set(task.id,{error:true});}
}
function routeButton(task,page,label,primary=false){
  return `<button class="button ${primary?'primary':'secondary'} small" data-action="task-page" data-value="${page}" data-id="${html(task.id)}">${label}</button>`;
}
function projectPanel(task){
  const product=productOf(task), data=projects.get(task.id), main=mainFor(task);
  const stats=[['候选',task.referenceCandidates?.length||0],['已入库',state.references.filter(r=>r.taskId===task.id).length],['画面素材',data?.assets?.length??'—'],data?.featured?['演示成片',1]:['可预览',data?.ready??'—']];
  return `<div class="studio-stats">${stats.map(([k,v])=>`<span><b>${v}</b>${k}</span>`).join('')}</div>
    <p>${main ? '主对标 · '+html(main.title) : '尚未指定主对标'} </p>
    ${data?.error?'<p>制作记录暂时不可用</p>':''}
    ${!data?.featured&&data?.versions?.length?`<details><summary>制作历史 · ${data.versions.length} 个版本</summary>${data.versions.map(v=>`<p>${html(new Date(v.createdAt).toLocaleString('zh-CN'))} · ${html(v.kind==='libtv'?'LibTV':'本地预演')}　${v.status==='ready'?href(location.origin+'/api/video-production/'+task.id+'/versions/'+v.id+'/final.mp4','预览视频'):html(v.status)}</p>`).join('')}</details>`:''}
    <div class="studio-row">${routeButton(task,'profile','商品资料')}${routeButton(task,'references','找对标')}${data?.featured?`<a class="button secondary small" href="/?task=${encodeURIComponent(task.id)}&stage=setup#briefs">查看制作过程</a>`:''}${routeButton(task,'briefs','AI 创意带货',true)}</div>`;
}
function markProfileField(field,manual){
  field.dataset.manual=String(manual);
  const row=field.closest('[data-profile-entry]');
  row.querySelector('button').hidden=!manual;
  row.querySelector('small').textContent=manual?'已手动编辑':field.value?'工作台评估':'待补充';
}

function profileInput(saved,assessment,[key,title,hint]){
  const {suggestion,manual,value}=profileEntry(saved,key,assessment);
  return `<div class="field" data-profile-entry>
    <div class="profile-label"><label for="profile-${key}">${title}</label>
      <small>${manual?'已手动编辑':value?'工作台评估':'待补充'}</small>
      <button type="button" class="profile-restore" data-action="restore-profile" aria-label="恢复${title}的工作台评估" ${manual?'':'hidden'}>恢复默认</button>
    </div>
    <textarea id="profile-${key}" name="${key}" rows="2" maxlength="280" data-manual="${manual}" data-suggestion="${html(suggestion)}" placeholder="${hint}">${html(value)}</textarea>
  </div>`;
}

function profileOverview(task,assessment) {
  const p=productOf(task), project=projects.get(task.id);
  const assets=project?.files || [];

  const url=id=>'/api/video-production/'+encodeURIComponent(task.id)+'/assets/'+encodeURIComponent(id);
  const evidenceLinks=rows=>rows.map(c=>`<a href="${url(c.id)}" title="${html(c.name)}" target="_blank" rel="noopener">${html(c.text)} ↗</a>`).join(' ');
  const collected=assets.filter(a=>a.rights==='preview').length;
  const scan=project?.scan;
  return `<div class="profile-head"><h2>商品特色与顾客画像</h2>${badge('待核实','blue')}</div>
    <p>默认采用工作台评估，可直接修改。保存后，手动编辑的字段不会随采集更新。</p>
    <details class="profile-method"><summary>工作台如何评估？</summary>
      <p>从商品标题提取特色，按品类规则推测用户群体、购买动机、场景和顾虑。画像未经真实买家数据验证。</p>
      <p>${assessment.imageCount?`本次参考 ${assessment.imageCount} 张候选图，排除款式冲突和近似图后，提取场景词补充使用场景。图片规格单独列出，需核对后再作为商品事实。`:'当前没有可参考的图片，仅根据商品标题评估。'}</p>
    </details>
    ${assessment.clues.length?`<p class="profile-clues">图片规格与特色 ${evidenceLinks(assessment.clues)}　可能涉及不同款式，请逐图核对。</p>`:''}
    ${assessment.contexts.length?`<p class="profile-clues">图片场景词 ${evidenceLinks(assessment.contexts)}</p>`:''}
    <div class="profile-head profile-materials">
      <details><summary>${project?.error?'素材读取失败，请刷新重试':`商品素材 · 采集 ${collected} · 手动上传 ${assets.length-collected}`}</summary>
        ${scan?`<p>上次采集检查 ${html(scan.candidates)} 张，新增 ${html(scan.added)} 张，重复 ${html(scan.duplicate)} 张。</p>`:''}
        ${assets.map(a=>`<a class="profile-file" href="${url(a.id)}" target="_blank" rel="noopener">
          ${a.kind==='image'?`<img loading="lazy" class="studio-thumb" src="${url(a.id)}" alt="">`:a.kind==='video'?'视频':'录音'}
          <span>${html(a.name)} ↗<small>${html([a.rights==='preview'?'采集 · 仅供参考':a.rights==='owned'?'手动上传 · 自有':'手动上传 · 已授权',a.category,a.conflict|| (a.alternate?'近似图':''),a.source].filter(Boolean).join(' · '))}</small></span></a>`).join('')|| (project?.error?'':'<p>暂无素材，可上传实拍图片、视频或录音。</p>')}
      </details>
      <div class="profile-actions">${p.platform==='抖音'?`<button type="button" class="button secondary small" data-action="task-page" data-value="briefs" data-open-library data-id="${html(task.id)}">管理制作素材</button>`:''}
      <button type="button" class="button secondary small" data-action="profile-files">${icon('upload',16)}上传素材</button></div>
    </div>`;
}

function profilePage(task){
  const p=productOf(task), saved=task.profile||{}, info=ideas(p,saved);
  const assessment=assessProduct(p,projects.get(task.id)?.files);
  const field=(key,label,value='',max=60)=>`<label class="field">${label}<input name="${key}" maxlength="${max}" value="${html(value)}"></label>`;
  return `<section class="panel studio product-profile">
    <div data-profile-overview>${profileOverview(task,assessment)}</div>
    <div data-upload-box hidden>${uploadFields(task.id,true)}</div>
    <details class="profile-record"><summary>选品记录 · ${html(p.category)} · ${p.price==null?'价格未知':money(p.price)}</summary>
    <p>${html(p.source)} · ${html(p.verification)}　${productLink(p)}</p>
    <p>${html(p.reason)}　价格与促销请在发布前重新核对。</p></details>
    <form data-form="profile" data-id="${html(task.id)}">
    <div class="profile-inputs">${profileFields.map(field=>profileInput(saved,assessment,field)).join('')}
      <label class="field">待核实卖点<textarea name="pending" rows="2" maxlength="280" placeholder="还需向商家确认或实拍验证的内容">${html(saved.pending)}</textarea></label></div>
    <div class="production-fields">${field('label','商品短名',info.label,22)}${field('type','品类关键词',info.type,24)}</div>
    <h2>已核实的商品事实</h2><p>只有手动填写并注明来源的事实会作为已核实卖点带入分镜。</p>
    <div class="production-fields">${[0,1].map(i=>field('fact'+i,'事实 '+(i+1),saved.facts?.[i]?.text,30)+field('source'+i,'核对来源',saved.facts?.[i]?.source,280)).join('')}</div>
    <p class="form-error" role="alert" hidden></p><div class="studio-row"><button class="button primary">保存资料</button><button class="button secondary" value="search">保存并找对标</button></div></form></section>`;
}
function onlinePanel(task){
  const info=ideas(productOf(task),task.profile);
  const purpose=searchPurposes.get(task.id)||'product';
  const creative=purpose==='creative',queries=creativeQueries(productOf(task).name,info.focus);
  return `<form class="panel studio" data-form="online" data-id="${html(task.id)}">
    <h2>CreatorHub · 抖音视频</h2>
    <div class="studio-row"><span data-hub-info>正在连接…</span><button type="button" data-action="hub-refresh" class="button secondary small">刷新连接</button></div>
    <p>使用账号矩阵里的采集账号。多个关键词用逗号分隔，最多 5 组。只采集作品信息，不下载视频或评论。</p>
    <div class="studio-row">
    ${discoverySelect('searchPurpose','搜索目标',[['product','同款对标 · 找商品动作'],['creative','创意参考 · 找完整广告']],purpose)}
    <label class="field">采集账号<select name="account"></select></label>
    ${discoverySelect('sort','排序',[['general','综合'],['most_liked','点赞最多'],['latest','最新发布']],'general')}
    ${discoverySelect('period','发布时间',[['all','不限'],['day','一天内'],['week','一周内'],['half_year','半年内']],'all')}
    ${discoverySelect('limit','每词条数',['5','10','20'],'10')}
    <label class="field">最低点赞<input type="number" min="0" max="2000000000" name="likes" value="0"></label></div>
    <div class="studio-row" data-query-set="creative" ${creative?'':'hidden'}>${queries.map(q=>`<button type="button" class="button secondary small" data-action="query" data-value="${html(q)}">${html(q)}</button>`).join('')}</div>
    <div class="studio-row" data-query-set="product" ${creative?'hidden':''}>${info.queries.map((q,i)=>`<button type="button" class="button secondary small" data-action="query" data-value="${html(q)}">${['商品','同类','场景','痛点','形式'][i]} · ${html(q)}</button>`).join('')}</div>
    <div class="studio-row"><label class="field"><input aria-label="抖音关键词" name="keyword" maxlength="404" required value="${html(creative?task.lastCreativeSearch||queries[0]:task.lastSearch||info.queries[0])}"></label><button class="button primary" name="start" disabled>用 CreatorHub 搜索</button>${routeButton(task,'profile','调整商品资料')}</div>
    <div class="studio-row"><label class="field">历史采集任务<select name="job"></select></label><button class="button secondary" value="import" formnovalidate disabled>导入已有结果</button></div><small class="muted-text" data-import-purpose></small>
    <p role="status" data-online-status></p><p class="form-error" role="alert" hidden></p></form>`;
}

async function connectHub(form){
  if(!form) return;
  const info=form.querySelector('[data-hub-info]');
  const {account,job,start}=form.elements;
  const reuse=form.querySelector('[value=import]');
  start.disabled=reuse.disabled=true;
  try{
    const result=await localPost('/api/references/search',{action:'status'});
    info.innerHTML=href(result.base,'打开 CreatorHub ↗')+(result.accounts.length?' · 已连接':' · 请在账号矩阵登录抖音主站后刷新');
    account.innerHTML=options(result.accounts.map(a=>[String(a.id),a.name]),account.value);
    job.innerHTML=options(result.jobs.map(j=>[String(j.id),'#'+j.id+' · '+j.keywords.join(' / ')+' · '+j.status+' · '+j.count+' 条']),job.value);
    const purposeNote=form.querySelector('[data-import-purpose]');
    const stored=()=>sessionStorage.getItem('search-purpose:'+form.dataset.id+':'+job.value);
    const renderPurpose=()=>{
      const creative=form.elements.searchPurpose.value==='creative';
      purposeNote.textContent=job.value?'导入时标记为「'+(creative?'创意参考':'同款对标')+'」，可用上方搜索目标切换。':'';
    };
    const resume=()=>{
      const value=stored();
      if(value){
        form.elements.searchPurpose.value=value;
        form.elements.searchPurpose.dispatchEvent(new Event('change',{bubbles:true}));
      }
      renderPurpose();
    };
    job.onchange=resume;
    form.elements.searchPurpose.onchange=renderPurpose;
    if(!searchPurposes.has(form.dataset.id))resume();
    else renderPurpose();
    start.disabled=!result.accounts.length;
    reuse.disabled=!result.jobs.length;
  }catch(error){info.textContent=error.message;}
}
