// These functions are serialized by Edge and run in the page's main world.
export function startImageObservation(token) {
  const key = '__affiliateBuyinImageObserver';
  globalThis[key]?.stop?.();

  const endpoint = '/pc/selection/common/material_list';
  const originalFetch = window.fetch;
  const xhr = window.XMLHttpRequest.prototype;
  const originalOpen = xhr.open;
  const originalSend = xhr.send;
  const watched = new WeakSet();
  const batches = [];
  const pending = new Set();
  let stopped = false;

  function isProductList(value) {
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && url.pathname === endpoint;
    } catch {
      return false;
    }
  }

  function collect(payload) {
    const result = payload?.data;
    if (stopped || payload?.code !== 0 || result?.extra?.recall_type !== 'Search' ||
        !Array.isArray(result.summary_promotions)) return;
    const rows = [];
    for (const item of result.summary_promotions.slice(0, 100)) {
      const productId = item?.product_id;
      const product = item?.base_model?.product_info;
      if (typeof productId !== 'string' || !/^\d{1,30}$/.test(productId) ||
          typeof product?.name !== 'string') continue;
      const urls = product.main_img?.url_list;
      const imageUrl = Array.isArray(urls) && urls.find(value => {
        if (typeof value !== 'string' || value.length > 4096 || !URL.canParse(value)) return false;
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password &&
          /(?:^|\.)(?:ecombdimg\.com|douyinpic\.com)$/.test(url.hostname);
      });
      const shop = item.base_model.shop_info?.shop_name;
      rows.push({ productId, title: product.name.trim().slice(0, 300),
        shop: typeof shop === 'string' ? shop.trim().slice(0, 120) : '',
        imageUrl: imageUrl || '' });
    }
    if (rows.length) {
      batches.push(rows);
      if (batches.length > 4) batches.shift();
    }
  }

  function observeFetch(...args) {
    const response = Reflect.apply(originalFetch, this, args);
    response.then(value => {
      if (stopped || !value.ok || !isProductList(value.url)) return;
      const copy = value.clone();
      if (Number(copy.headers.get('content-length')) > 5_000_000) return;
      const read = copy.json().then(collect).catch(() => {});
      pending.add(read);
      void read.then(() => pending.delete(read));
    }).catch(() => {});
    return response;
  }

  function observeOpen(method, url, ...args) {
    const returned = Reflect.apply(originalOpen, this, [method, url, ...args]);
    if (isProductList(url)) watched.add(this);
    else watched.delete(this);
    return returned;
  }

  function observeSend(...args) {
    if (watched.has(this)) {
      this.addEventListener('loadend', () => {
        if (stopped || this.status !== 200 || !isProductList(this.responseURL)) return;
        try {
          if (this.responseType === 'json') collect(this.response);
          else if (!this.responseType || this.responseType === 'text') {
            const content = this.responseText;
            if (content.length <= 5_000_000) collect(JSON.parse(content));
          }
        } catch { /* Leave the page's own handling of its response intact. */ }
      }, { once: true });
    }
    return Reflect.apply(originalSend, this, args);
  }

  function stop() {
    stopped = true;
    clearTimeout(expiry);
    if (window.fetch === observeFetch) window.fetch = originalFetch;
    if (xhr.open === observeOpen) xhr.open = originalOpen;
    if (xhr.send === observeSend) xhr.send = originalSend;
    if (globalThis[key]?.token === token) delete globalThis[key];
  }

  const expiry = setTimeout(stop, 45000);
  globalThis[key] = { token, batches, pending, stop };
  try {
    window.fetch = observeFetch;
    xhr.open = observeOpen;
    xhr.send = observeSend;
    return true;
  } catch {
    stop();
    return false;
  }
}

export async function finishImageObservation(token) {
  const observer = globalThis.__affiliateBuyinImageObserver;
  if (observer?.token !== token) return [];
  try {
    if (observer.pending.size) {
      await Promise.race([
        Promise.allSettled([...observer.pending]),
        new Promise(resolve => setTimeout(resolve, 500))
      ]);
    }
    return observer.batches;
  } finally {
    observer.stop();
  }
}

export function mergeObservedImages(cards, batches) {
  const key = value => (value || '').trim().replace(/\s+/g, ' ');
  const identifiable = cards.map(card => ({ card, title: key(card.title), shop: key(card.shop) }));
  let best = [];
  for (const batch of batches) {
    const matches = identifiable.map(({ card, title, shop }) => {
      const matching = batch.filter(row => card.productId ? row.productId === card.productId :
        key(row.title) === title && (!shop || !row.shop || key(row.shop) === shop));
      if (matching.length !== 1) return null;
      if (!card.productId && identifiable.filter(other => other.title === title &&
          (!shop || !other.shop || other.shop === shop)).length !== 1) return null;
      return matching[0];
    });
    const count = matches.filter(Boolean).length;
    if (count >= Math.ceil(cards.length / 2) && count >= best.filter(Boolean).length) best = matches;
  }
  return cards.map((card, index) => best[index]?.imageUrl
    ? { ...card, imageUrl: best[index].imageUrl, imageSource: 'response' } : card);
}
