// Passed to Edge to run in the existing tab's isolated content-script world.
export async function searchLibrary(keyword, imagesOnly = false) {
  const visible = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible';
  const text = node => (node?.innerText || '').trim();
  const compact = value => value.replace(/\s+/g, '').replace(/：/g, ':');
  const wait = () => new Promise(resolve => setTimeout(resolve, 300));
  const root = () => document.body;
  const action = /^(?:加|加入|已加|已加入)选品车$|^暂不可推广$/;
  const activeSearch = () => [...root().querySelectorAll('span,div,label')].some(node => {
    if (node.childElementCount > 4 || node.textContent.length > 150) return false;
    const label = compact(text(node));
    return (label === '搜索:' + compact(keyword) || label === '搜索:' + compact(keyword) + '×') && visible(node);
  });

  function stateError() {
    if (!location.pathname.startsWith('/dashboard/merch-picking-library')) return '百应已退出选品广场，请检查登录状态。';
    const dialogs = [...document.querySelectorAll('[role="dialog"],.modal,iframe')].filter(visible);
    if (dialogs.some(node => /安全验证|完成验证后继续|拖动滑块|captcha|verify-slider/i.test(
      [text(node), node.getAttribute('title'), node.getAttribute('src')].join(' ')
    )) || /^(请完成安全验证|请求过于频繁)/.test(text(root()))) {
      return '百应要求安全验证，请在原标签页完成验证后重试。';
    }
    return '';
  }

  function readProductImage(card) {
    for (const image of card.querySelectorAll('img')) {
      const rect = image.getBoundingClientRect();
      const large = Math.min(rect.width, rect.height) >= 70 ||
        Math.min(image.naturalWidth, image.naturalHeight) >= 70 ||
        Math.min(Number(image.getAttribute('width')), Number(image.getAttribute('height'))) >= 70;
      const candidates = [image.currentSrc, image.getAttribute('src'),
        image.getAttribute('data-src'), image.getAttribute('data-original'), image.getAttribute('data-lazy-src')];
      for (const srcset of [image.getAttribute('srcset'), image.getAttribute('data-srcset')]) {
        if (srcset && !srcset.trim().startsWith('data:')) {
          candidates.push(...srcset.split(',').map(entry => entry.trim().split(/\s+/, 1)[0]));
        }
      }
      for (const src of candidates) {
        if (!src || !URL.canParse(src, document.baseURI)) continue;
        const url = new URL(src, document.baseURI);
        if (url.protocol !== 'https:' || url.username || url.password ||
            !/(?:^|\.)(?:ecombdimg\.com|douyinpic\.com)$/.test(url.hostname)) continue;
        // A 1×1 placeholder can have the actual product URL in a lazy-load attribute.
        if (large || /\/(?:jpeg|png|webp)_m_[\da-f]{16,}/i.test(url.pathname)) return url.href;
      }
    }
    return '';
  }

  async function collectProductImages(entries) {
    const scrollPositions = new Map();
    const deadline = Date.now() + 17000;
    let scrolled = false;
    const refreshImages = () => {
      for (const { imageRoot, data } of entries) data.imageUrl ||= readProductImage(imageRoot);
    };
    try {
      for (const { imageRoot: node, data } of entries) {
        if (Date.now() > deadline || stateError() || !activeSearch()) break;
        if (data.imageUrl || !node.isConnected) continue;
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          if (parent.scrollHeight > parent.clientHeight && !scrollPositions.has(parent)) {
            scrollPositions.set(parent, [parent.scrollLeft, parent.scrollTop]);
          }
        }
        const viewport = document.scrollingElement;
        if (viewport && !scrollPositions.has(viewport)) scrollPositions.set(viewport, [viewport.scrollLeft, viewport.scrollTop]);
        const { top, bottom } = node.getBoundingClientRect();
        // Scrolling to one card can load several neighboring cards at once.
        if (top < 0 || bottom > innerHeight || !scrolled) {
          const anchor = [...node.querySelectorAll('img')].find(image => {
            const rect = image.getBoundingClientRect();
            return Math.min(rect.width, rect.height) >= 70;
          }) || node;
          anchor.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          scrolled = true;
          for (let checks = 0; checks < 4 && !data.imageUrl && Date.now() < deadline; checks++) {
            await wait();
            refreshImages();
          }
        }
      }
      if (scrolled && !stateError() && activeSearch()) {
        await wait();
        refreshImages();
      }
    } finally {
      for (const [node, [left, top]] of scrollPositions) node.scrollTo({ left, top, behavior: 'instant' });
    }
    return entries.map(entry => entry.data);
  }

  function readCards() {
    const controls = [...root().querySelectorAll('button,[role="button"],span,a,div')].filter(node =>
      node.childElementCount <= 3 && node.textContent.length <= 12 && action.test(compact(text(node))) &&
      ![...node.children].some(child => action.test(compact(text(child)))) && visible(node)
    );
    const cards = [];
    for (const control of controls) {
      let candidate;
      let card;
      let imageRoot;
      let imageCount = 0;
      for (let node = control.parentElement, depth = 0; node && depth < 12; node = node.parentElement, depth++) {
        const details = text(node);
        if (details.length > 1400 || controls.some(other => other !== control && node.contains(other))) break;
        if (/到手价/.test(details) && /月销|佣金/.test(details)) {
          candidate = node;
          const images = node.querySelectorAll('img').length;
          if (images > imageCount) {
            imageRoot = node;
            imageCount = images;
          }
          if (!card && images && /\d+(?:\.\d+)?\s*分/.test(details)) card = node;
        }
      }
      card ||= candidate;
      if (!card) continue;
      imageRoot ||= card;
      const lines = text(card).split('\n').map(line => line.trim()).filter(Boolean);
      const details = lines.join(' ');
      const pricingIndex = lines.findIndex(line => line.includes('到手价'));
      const title = [...card.querySelectorAll('[title]')].map(node => node.getAttribute('title')?.trim())
        .find(label => label?.length >= 6 && lines.slice(0, pricingIndex).some(line => label.startsWith(line.replace(/[.…]+$/, '')))) ||
        lines.slice(0, pricingIndex).find(line => line.length >= 4 && !/^(抖音旗舰|官方正品|运费险|包邮|现货|高结算率|惊喜补贴|品牌|新品|流量扶持)$/.test(line));
      if (!title) continue;

      const numeric = regex => {
        const match = details.match(regex);
        return match ? Number(match[1]) : null;
      };
      const buttonText = text(control);
      const actionIndex = details.lastIndexOf(buttonText);
      const footer = actionIndex < 0 ? [] : details.slice(actionIndex + buttonText.length).trim().split('\n');
      const score = footer.join(' ').match(/^(.*?)\s*(\d{1,3}(?:\.\d+)?)\s*分(?:[\s>›＞]|$)/);
      const shop = score?.[1]?.trim() || footer.find(line => /店|专柜|专营/.test(line)) || '';
      const link = [...card.querySelectorAll('a[href]')].map(node => {
        try { return new URL(node.href); } catch { return null; }
      }).find(url => url?.protocol === 'https:' && /^(?:haohuo|shop|buyin)\.jinritemai\.com$/.test(url.hostname) &&
        /\/(?:detail|product-detail)(?:\/|$)/.test(url.pathname) &&
        /^\d{6,}$/.test(url.searchParams.get('product_id') || url.searchParams.get('id') || ''));
      const productId = link?.searchParams.get('product_id') || link?.searchParams.get('id') ||
        card.querySelector('[data-product-id]')?.dataset.productId || card.dataset.productId || '';
      const promoting=[...card.querySelectorAll('a[href]')].map(a=>new URL(a.href)).find(u=>
        u.origin===location.origin&&u.pathname==='/dashboard/merch-picking-library/merch-promoting');
      const commodityId=promoting?.searchParams.get('commodity_id')||card.dataset.commodityId||'';
      if (link) {
        const key = link.searchParams.has('product_id') ? 'product_id' : 'id';
        link.search = new URLSearchParams({ [key]: productId });
        link.hash = '';
      }
      cards.push({ imageRoot, data: {
        productId, commodityId, title, shop, shopScore: score ? Number(score[2]) : null,
        price: numeric(/到手价\s*[¥￥]?\s*(\d+(?:\.\d+)?)/),
        monthly: details.match(/月销\s*([\d,，]+(?:\s*\.\s*\d+)?\s*[万千亿]?\+?)/)?.[1]?.replace(/\s+/g, '') || '',
        pageCommission: numeric(/(?:^|\s)(?:双)?佣金\s*(\d+(?:\.\d+)?)\s*%/),
        leaderCommission: numeric(/团长(?:佣金)?\s*(\d+(?:\.\d+)?)\s*%/),
        adCommission: numeric(/投放期(?:佣金)?\s*(\d+(?:\.\d+)?)\s*%/),
        estimatedCommission: numeric(/赚\s*[¥￥]?\s*(\d+(?:\.\d+)?)/),
        favorableRate: numeric(/好评(?:率)?\s*(\d+(?:\.\d+)?)\s*%/),
        canAdd: !/暂不可推广/.test(text(control)) && !control.closest('button:disabled,[aria-disabled="true"]'),
        imageUrl: readProductImage(imageRoot),
        url: link?.href || ''
      } });
      if (cards.length >= 48) break;
    }
    return cards;
  }

  const submit = [...root().querySelectorAll('button,[role="button"]')]
    .find(node => /^搜索$/.test(compact(text(node) || node.getAttribute('aria-label') || '')) && visible(node));
  let input;
  for (let node = submit?.parentElement, depth = 0; node && depth < 5; node = node.parentElement, depth++) {
    const inputs = [...node.querySelectorAll('input:not([type]),input[type="text"],input[type="search"]')].filter(visible);
    if (inputs.length === 1) {
      input = inputs[0];
      break;
    }
    if (inputs.length > 1) break;
  }
  const blocked = stateError();
  if (blocked) return { stop: true, error: blocked };
  if (imagesOnly && activeSearch()) {
    const cards = readCards();
    if (cards.length) return { cards: await collectProductImages(cards), visibility: document.visibilityState };
  }
  if (!submit) return { stop: true, error: '没有找到百应的商品搜索按钮。' };
  if (!input) return { stop: true, error: '没有找到百应的商品搜索输入框。' };

  const previous = JSON.stringify(readCards().map(entry => entry.data));
  const sameQuery = activeSearch();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, keyword);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await wait();
  submit.click();

  let stable;
  let sawLoading = false;
  const start = Date.now();
  const until = start + 15000;
  while (Date.now() < until) {
    await wait();
    const error = stateError();
    if (error) return { stop: true, error };
    if (!activeSearch()) continue;

    const page = text(root());
    const loading = /正在加载|加载中/.test(page);
    sawLoading ||= loading;
    if (/加载失败\s*点击重试|当前网络不稳定/.test(page)) return { error: '百应网页显示商品列表加载失败。' };
    const cards = readCards();
    const fingerprint = JSON.stringify(cards.map(entry => entry.data));
    if (!loading && cards.length && (fingerprint !== previous || (sameQuery && (sawLoading || Date.now() - start >= 3000)))) {
      if (stable === fingerprint) {
        return { cards: imagesOnly ? await collectProductImages(cards) : cards.map(entry => entry.data),
          visibility: document.visibilityState };
      }
      stable = fingerprint;
    } else {
      stable = undefined;
      if (!cards.length && /暂无[相关]*商品|没有找到[相关]*商品|未找到[相关]*商品|没有符合条件的商品/.test(page)) {
        return { cards: [] };
      }
    }
  }
  return { error: '没有确认搜索后的新列表。页面可能仍在加载，或商品列表结构已变动。' };
}
