import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { DiscoveryError } from './request-error.js';
import { createBuyinService } from './buyin.js';
import { planBuyinSearch } from './buyin-ranking.js';

const staticFiles = new Map([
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
  ['/source-options.js', ['../browser-extension/source-options.js', 'text/javascript; charset=utf-8']],
  ['/products-template.csv', ['products-template.csv', 'text/csv; charset=utf-8']],
  ['/assets/demo-products.jpg', ['assets/demo-products.jpg', 'image/jpeg']]
]);

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJson(request, limit = 24_576) {
  if (request.headers['content-type']?.split(';', 1)[0].trim() !== 'application/json') {
    throw new DiscoveryError(415, '请求需要使用 JSON。');
  }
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
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new DiscoveryError(400, '无法读取搜索条件。');
  }
}

export function createWorkbenchServer({ buyin = createBuyinService() } = {}) {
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
