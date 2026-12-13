// Serialized by Edge and executed in the existing selection tab.
export async function readWeChatPool(keyword, openItem, category = '') {
  const path = '/talent/pool/home';
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const text = node => node?.textContent?.trim() || '';
  const number = value => {
    const match = value.replace(/[,，]/g, '').match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  };

  function pageRoots() {
    const roots = [document];
    for (const root of roots) {
      for (const element of root.querySelectorAll('*')) {
        if (element.shadowRoot) roots.push(element.shadowRoot);
      }
    }
    return roots;
  }

  function readCard(card) {
    const title = text(card.querySelector('.title'));
    if (!title) return null;
    const metrics = new Map([...card.querySelectorAll('.metric-col')].map(column =>
      [text(column.querySelector('.metric-label')).replace(/\s+/g, ''), column]));
    const metric = label => text(metrics.get(label)?.querySelector('.metric-price, .metric-value'));
    const commissionNote = text(metrics.get('佣金')?.querySelector('.metric-sub'));
    const estimatedCommission = commissionNote.match(/赚\s*[¥￥]\s*([\d,.，]+)/);
    const adCommission = commissionNote.match(/投流\s*(\d+(?:\.\d+)?)\s*[%％]/);
    const showcaseButton = card.querySelector('.card-btn--primary button');
    const showcaseLabel = text(showcaseButton);
    const showcaseStatus = /^(?:已加(?:橱窗)?|已添加(?:到橱窗)?|已在橱窗)$/.test(showcaseLabel) ? '已加橱窗'
      : showcaseButton?.disabled || showcaseButton?.getAttribute('aria-disabled') === 'true' ||
        /^(?:不可加橱窗|无法加橱窗|暂不可加橱窗)$/.test(showcaseLabel) ? '不可加橱窗'
        : showcaseLabel === '加橱窗' ? '页面显示可加' : '未知';
    const image = card.querySelector('img.cover-image');
    const detail = [...card.querySelectorAll('a[href]')].map(link => new URL(link.href))
      .find(url => url.origin === location.origin && url.pathname === path + '/detail' &&
        /^\d+$/.test(url.searchParams.get('spuId') || ''));
    return {
      platform: '视频号', title, shop: text(card.querySelector('.shop-row .truncate')),
      imageUrl: image?.currentSrc || image?.src || '',
      price: number(metric('到手价')), pageCommission: number(metric('佣金')),
      estimatedCommission: number(estimatedCommission?.[1] || ''),
      adCommission: number(adCommission?.[1] || ''),
      showcaseLabel, showcaseStatus,
      monthly: metric('月销'), shopScore: number(text(card.querySelector('.shop-score'))),
      favorableRate: number(metric('好评率')), returnRate: number(metric('品退率')),
      promoterCount: metric('带货人数'), productId: detail?.searchParams.get('spuId') || '',
      url: detail?.href || ''
    };
  }

  function readClickedCardId(card) {
    const ids = new Set();
    const methods = ['log', 'info', 'debug'];
    const originals = methods.map(method => console[method]);
    const open = window.open;
    try {
      for (const [index, method] of methods.entries()) {
        console[method] = function (...args) {
          for (const entry of args) {
            if (entry?.ActionType !== 'element_click' || entry.EleId !== 'product_card') continue;
            let data = entry.ExtraInfo;
            if (typeof data === 'string') {
              try { data = JSON.parse(data); } catch { continue; }
            }
            const id = data?.spuId;
            if ((!keyword || data?.keyword === keyword) && typeof id === 'string' && /^\d+$/.test(id)) ids.add(id);
          }
          return originals[index].apply(this, args);
        };
      }
      // Only suppress windows opened synchronously by this product-card click.
      window.open = () => null;
      card.click();
    } finally {
      window.open = open;
      for (const [index, method] of methods.entries()) console[method] = originals[index];
    }
    if (ids.size !== 1) return { error: ids.size ? '这次点击报告了多个商品 ID。' : '这次点击日志中未读到商品 ID。' };
    const [productId] = ids;
    const url = new URL(path + '/detail', location.origin);
    url.searchParams.set('spuId', productId);
    return { productId, url: url.href };
  }

  let categoryClicked = false;
  let originalList = '';
  let expanded = false;
  let previous = '';
  let unchanged = 0;
  let readCount = 0;
  let cardCount = 0;
  const deadline = Date.now() + 14000;
  while (Date.now() < deadline) {
    if (location.origin !== 'https://store.weixin.qq.com' || location.pathname !== path ||
        (new URL(location.href).searchParams.get('keyword') || '') !== keyword) {
      return { error: '当前页面未进入对应的微信小店搜索结果。' };
    }
    const roots = pageRoots();
    const find = selector => roots.flatMap(root => [...root.querySelectorAll(selector)]);
    const visible = node => node.getClientRects().length > 0;
    const lists = find('.list-container').filter(visible);
    const pageText = roots.map(root => root === document ? document.body?.innerText || '' : root.textContent).join(' ');
    if (/扫码登录|请先登录|安全验证/.test(pageText) && !lists.length) {
      return { error: '微信小店要求登录或验证，请查看原标签页。' };
    }
    const inputs = find('input.t-input__inner, input[type="search"]').filter(visible);
    const matchesInput = inputs.some(input => input.value.trim() === keyword);
    const visibleCards = (lists.length ? lists.flatMap(list => [...list.querySelectorAll('.card')]) : find('.card'))
      .filter(visible);
    if (category && category !== '全部' && !openItem) {
      const titles = visibleCards.map(card => text(card.querySelector('.title'))).join('|');
      if (!categoryClicked) {
        const controls = find('button, [role="tab"], span, div, a, li')
          .filter(node => visible(node) && !node.closest('.card') && node.children.length <= 3);
        const target = controls.reverse().find(node => text(node) === category);
        if (target && titles) {
          originalList = titles;
          target.click();
          categoryClicked = true;
        } else if (!target && !expanded) {
          const expand = controls.find(node => text(node) === '展开');
          if (expand) {
            expand.click();
            expanded = true;
          }
        }
        await delay(350);
        continue;
      }
      if (titles === originalList) {
        await delay(350);
        continue;
      }
    }
    if (openItem) {
      const matches = [...new Set(visibleCards)].filter(card =>
        text(card.querySelector('.title')) === openItem.title &&
        text(card.querySelector('.shop-row .truncate')) === openItem.shop);
      if (matches.length > 1) return { error: '列表里有多件同名同店商品，无法定位唯一商品卡。' };
      return matches.length ? readClickedCardId(matches[0]) : { error: '当前列表未找到这件商品。' };
    }
    const cards = [...new Set(visibleCards)].slice(0, 48).map(readCard)
      .filter(card => card && (card.price !== null || card.pageCommission !== null || card.monthly));
    cardCount = visibleCards.length;
    readCount = cards.length;
    const fields = cards.map(({ title, shop, price, monthly, pageCommission }) => [title, shop, price, monthly, pageCommission]);
    const conflictingInput = inputs.some(input => input.value.trim()) && !matchesInput;
    const fingerprint = cards.length && !conflictingInput && (matchesInput || lists.length) ? JSON.stringify(fields) : '';
    unchanged = fingerprint && fingerprint === previous ? unchanged + 1 : 0;
    if (unchanged >= 2) return { cards };
    previous = fingerprint;
    if (!cardCount && !conflictingInput && (matchesInput || lists.length) &&
        /暂无商品|没有找到相关商品|未搜索到相关商品/.test(pageText)) return { cards: [] };
    await delay(400);
  }
  if (category) return { error: '未能确认类目列表已更新，请检查选品广场的类目按钮。' };
  return { error: `未能确认搜索结果。找到 ${cardCount} 张可见商品卡，识别 ${readCount} 张商品数据。` };
}

export async function openSearch(tab, url) {
  return new Promise((resolve, reject) => {
    function finish(error) {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      if (error) reject(error);
      else resolve();
    }
    function onUpdated(id, change, current) {
      if (id !== tab.id || change.status !== 'complete') return;
      const loaded = current.url && new URL(current.url);
      if (loaded?.origin === url.origin && loaded.pathname === url.pathname &&
          loaded.searchParams.get('keyword') === url.searchParams.get('keyword')) finish();
      else finish(new Error('微信小店未打开搜索结果，请查看原标签页。'));
    }
    const timer = setTimeout(() => finish(new Error('微信小店标签页加载超时。')), 15000);
    chrome.tabs.onUpdated.addListener(onUpdated);
    const navigation = tab.url === url.href ? chrome.tabs.reload(tab.id) : chrome.tabs.update(tab.id, { url: url.href });
    navigation.catch(finish);
  });
}
