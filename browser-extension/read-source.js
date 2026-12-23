// Runs on an existing, logged-in Buyin tab. Only filters and read-only views are used.
export async function readSource(query) {
  const visible = node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
  const text = node => (node?.innerText || '').trim();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const gate = () => /请完成安全验证|拖动滑块|扫码登录|请求过于频繁/.test(text(document.body).slice(0, 1000));
  const labelNode = (label, menuOnly) => {
    const candidates = [...document.querySelectorAll('button,label,li,[role="tab"],[role="radio"],[role="menuitem"],[role="option"],span,div')];
    const matches = candidates.filter(node => node.textContent?.trim() === label && visible(node) &&
      ![...node.children].some(child => child.textContent?.trim() === label && visible(child)));
    if (!menuOnly) return matches[0];
    const menuStart = candidates.findLast(node => node.childElementCount === 0 &&
      node.textContent?.trim() === '不限' && visible(node));
    for (let menu = menuStart?.parentElement, depth = 0; menu && depth < 5; menu = menu.parentElement, depth++) {
      const match = matches.findLast(node => menu.contains(node));
      if (match) return match;
      if (text(menu).length > 550) break;
    }
    return null;
  };
  const activate = async (label, menuOnly = false) => {
    let node;
    const until = Date.now() + 2800;
    do {
      node = labelNode(label, menuOnly);
      if (!node) await wait(200);
    } while (!node && Date.now() < until && !gate());
    if (!node && menuOnly && query.subcategory) {
      throw new Error(`百应「${query.category}」菜单未找到「${label}」。搜索商品请改填「类目内关键词」。`);
    }
    if (!node) throw new Error(`百应页面没有显示「${label}」筛选项。`);
    node.click();
    await wait(300);
  };
  const compact = value => value.replace(/\s+/g, '').replace(/：/g, ':');
  function hasFilter(name, value) {
    const expected = name + ':' + compact(value);
    return [...document.querySelectorAll('span,div,label,li,button')].some(node => {
      if (node.textContent.length > 180 || !visible(node)) return false;
      const label = compact(text(node)).replace(/×$/, '');
      return label === expected;
    });
  }

  function listMatches(result, pageText) {
    const sample = result.cards.slice(0, 4);
    if (!sample.length) return /暂无|未找到|没有符合/.test(pageText);
    if (query.kind === 'rank') {
      const titles = sample.slice(0, 2).map(card => compact(card.title).slice(0, 15));
      const positions = titles.map(title => pageText.indexOf(title));
      return positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1]));
    }
    return sample.filter(card => pageText.includes(compact(card.title).slice(0, 22))).length >= Math.min(sample.length, 2);
  }

  async function searchCategory(keyword) {
    const end = Date.now() + 4500;
    let input, submit;
    do {
      submit = [...document.querySelectorAll('button,[role="button"]')].find(node =>
        visible(node) && compact(text(node) || node.getAttribute('aria-label') || '') === '搜索');
      for (let node = submit?.parentElement, depth = 0; node && depth < 5; node = node.parentElement, depth++) {
        const inputs = [...node.querySelectorAll('input:not([type]),input[type="text"],input[type="search"]')].filter(visible);
        if (inputs.length === 1) input = inputs[0];
        if (inputs.length) break;
      }
      if (!input) await wait(200);
    } while (!input && Date.now() < end && !gate());
    if (!input) throw new Error('未找到百应选品广场搜索框，请检查页面是否加载完成。');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, keyword);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(300);
    const before = observer.sequence;
    submit.click();
    // The filter chip can update before the previous list has been replaced.
    const deadline = Date.now() + 7000;
    let stable;
    while (!gate() && Date.now() < deadline) {
      const batch = observer.batches.find(item => item.sequence > before && item.sequence === observer.sequence);
      if (batch && hasFilter('搜索', keyword) && listMatches(batch, compact(text(document.body)))) {
        if (stable === batch) return;
        stable = batch;
      } else stable = null;
      await wait(250);
    }
    throw new Error('未等到百应搜索后的新商品列表，请重新搜索。');
  }

  const until = Date.now() + 12000;
  const marker = { rank: '爆款榜', category: '商品类目', hot: '热点分类', peer: '带货商品' }[query.kind];
  while (!text(document.body).includes(marker) && !gate() && Date.now() < until) await wait(250);
  if (gate()) return { error: '百应要求登录或验证。' };
  if (!text(document.body).includes(marker)) return { error: '百应来源页面未加载。' };

  const observer = globalThis.__affiliateBuyinImageObserver;
  try {
    if (query.kind === 'rank' || query.kind === 'category') {
      if (!observer) return { error: '未连接百应商品列表响应。' };
      let requestStart = 0;
      if (query.kind === 'rank') {
        await activate(query.board);
        const breadcrumb = text(document.body).split('\n').map(line => line.trim())
          .find(line => /^总榜\s*\//.test(line) && line.length < 75);
        const currentCategory = breadcrumb?.split('/')[1]?.trim() || '全部';
        if (currentCategory !== query.category) {
          if (breadcrumb) {
            await activate(breadcrumb);
            await activate('总榜');
          }
          if (query.category !== '全部') await activate(query.category);
        }
        await activate(query.period);
        await activate(query.genre);
      } else {
        if (query.keyword) await searchCategory(query.keyword);
        if (!labelNode(query.category) && labelNode('展开')) await activate('展开');
        await activate(query.category);
        requestStart = observer.sequence;
        await activate(query.subcategory || '不限', true);
      }
      const deadline = Date.now() + 9500;
      let stable;
      const filtersApplied = () => !query.keyword || (hasFilter('搜索', query.keyword) &&
        (hasFilter('商品类目', query.category) || (query.subcategory && hasFilter('商品类目', query.subcategory))));
      while (Date.now() < deadline && !gate()) {
        if (!filtersApplied()) {
          await wait(250);
          continue;
        }
        const pageText = compact(text(document.body));
        const match = observer.batches.filter(result => result.sequence > requestStart &&
          (!query.keyword || result.sequence === observer.sequence)).sort((a, b) => b.sequence - a.sequence)
          .find(result => listMatches(result, pageText));
        if (match && query.keyword && stable !== match) {
          stable = match;
          await wait(300);
          continue;
        }
        if (match) return query.keyword ? { ...match, appliedKeyword: query.keyword } : match;
        await wait(300);
      }
      return { error: gate() ? '百应要求登录或验证。' :
        !filtersApplied() ? '百应未同时显示指定的搜索词和商品类目，已停止采集。' :
        observer.batches.length ? '百应返回了数据，但与页面列表无法核对。已保留历史数据。' :
          '百应未返回可读的商品列表。已保留历史数据。' };
    }

    if (query.kind === 'hot') {
      if (query.category !== '全部') await activate(query.category);
      const deadline = Date.now() + 6500;
      let cards = [];
      while (!cards.length && Date.now() < deadline && !gate()) {
        const markers = [...document.querySelectorAll('div,span')].filter(node =>
          node.textContent?.trim() === '曝光热度' && ![...node.children].some(child => child.textContent.trim() === '曝光热度'));
        cards = markers.slice(0, 48).flatMap((label, index) => {
          let topic = label.parentElement;
          while (topic && !/关联商品数/.test(text(topic))) topic = topic.parentElement;
          if (!topic) return [];
          let entry = topic;
          while (entry && !/到手价/.test(text(entry))) {
            entry = entry.parentElement;
            if (!entry || (text(entry).match(/曝光热度/g) || []).length !== 1) return [];
          }
          const details = text(entry);
          const lines = details.split('\n').map(value => value.trim()).filter(Boolean);
          const title = entry.querySelector('[title]')?.getAttribute('title') ||
            lines.find((line, i) => i > lines.findIndex(value => value.includes('关联视频数')) &&
              line.length >= 9 && !/^(?:到手价|7日曝光|7日销量|佣金|¥)/.test(line));
          const topicName = lines.slice(0, lines.findIndex(line => line.includes('曝光热度')))
            .find(line => !/^\d+$/.test(line));
          const image = [...entry.querySelectorAll('img')].flatMap(node =>
            [node.currentSrc, node.getAttribute('src'), node.getAttribute('data-src'), node.getAttribute('data-original')])
            .find(value => {
              if (!value || !URL.canParse(value, location.href)) return false;
              const url = new URL(value, location.href);
              return url.protocol === 'https:' && /(?:^|\.)(?:ecombdimg\.com|douyinpic\.com)$/.test(url.hostname);
            });
          const metric = name => details.match(new RegExp(
            name + String.raw`\s*[¥￥]?\s*([\d,，]+(?:\s*\.\s*\d+)?(?:\s*[万亿千])?\s*[+%]?)`
          ))?.[1]?.replace(/\s+/g, '');
          const link = [...entry.querySelectorAll('a[href]')].find(node => {
            const url = new URL(node.href);
            return url.protocol === 'https:' && /(?:^|\.)(?:jinritemai\.com|douyin\.com)$/.test(url.hostname) &&
              /\/(?:detail|product-detail)(?:\/|$)/.test(url.pathname) &&
              /^\d{6,}$/.test(url.searchParams.get('product_id') || url.searchParams.get('id') || '');
          });
          const product = link && new URL(link.href);
          const amount = metric('到手价')?.replace(/[,，]/g, '');
          const commission = metric('佣金');
          if (!title || !topicName) return [];
          return [{ title, topic: topicName, rank: index + 1, imageUrl: image ? new URL(image, location.href).href : '',
            productId: product?.searchParams.get('product_id') || product?.searchParams.get('id') || '',
            url: product?.href || '',
            heat: metric('曝光热度'), linkedProducts: metric('关联商品数'),
            linkedVideos: metric('关联视频数'), recentSales: metric('7日销量'),
            price: amount == null ? null : Number(amount),
            pageCommission: commission?.endsWith('%') ? Number(commission.slice(0, -1)) : null }];
        });
        if (!cards.length) await wait(350);
      }
      return cards.length ? { cards, hasMore: true } : { error: '当前热点页面未定位到可读的关联商品。' };
    }

    await activate('带货商品');
    const deadline = Date.now() + 6500;
    while (Date.now() < deadline && !gate()) {
      if (/暂无带货商品/.test(text(document.body))) return { cards: [], hasMore: false };
      const rows = [...document.querySelectorAll('tr,[role="row"]')];
      const cards = rows.flatMap(row => {
        const textRow = text(row);
        const link = row.querySelector('a[href*="product"],a[href*="detail"]');
        const title = text(link) || row.querySelector('[title]')?.getAttribute('title');
        const price = textRow.match(/(?:到手价|售价)\s*[¥￥]?\s*([\d.]+)/);
        if (!title || !price) return [];
        return [{ title, price: Number(price[1]), url: link?.href,
          shop: row.querySelector('[data-shop-name]')?.getAttribute('data-shop-name'),
          monthly: textRow.match(/月销\s*([\d,.万亿千+]+)/)?.[1],
          pageCommission: Number(textRow.match(/佣金\s*([\d.]+)\s*%/)?.[1]) }];
      }).slice(0, 48);
      if (cards.length) return { cards, hasMore: true };
      await wait(350);
    }
    return { error: '未找到可读的同行商品列表。' };
  } catch (error) {
    return { error: error.message };
  }
}
