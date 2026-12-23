// Temporarily registered at document start for rank so the initial list is observable.
{
  function startImageObservation(token, mode = 'images') {
    const key = '__affiliateBuyinImageObserver';
    globalThis[key]?.stop?.();

    const endpoint = mode === 'rank' ? '/pc/leaderboard_26/board_pmt' : '/pc/selection/common/material_list';
    const originalFetch = window.fetch;
    const xhr = window.XMLHttpRequest.prototype;
    const originalOpen = xhr.open;
    const originalSend = xhr.send;
    const watched = new WeakSet();
    const batches = [];
    const pending = new Set();
    let stopped = false;
    let sequence = 0;

    function isProductList(value) {
      try {
        const url = new URL(value, location.href);
        return url.origin === location.origin && url.pathname === endpoint;
      } catch {
        return false;
      }
    }

    function collect(payload, request) {
      const result = payload?.data;
      if (stopped || payload?.code !== 0 || (mode === 'images' && result?.extra?.recall_type !== 'Search') ||
          !Array.isArray(result.summary_promotions)) return;
      const rows = [];
      for (const [index, item] of result.summary_promotions.slice(0, 100).entries()) {
        const productId = item?.product_id;
        const product = item?.base_model?.product_info;
        if (typeof productId !== 'string' || !/^\d{1,30}$/.test(productId) ||
            typeof product?.name !== 'string') continue;
        const urls = product.main_img?.url_list;
        const safe = value => {
          if (typeof value !== 'string' || value.length > 4096 || !URL.canParse(value)) return false;
          const url = new URL(value);
          return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
            /(?:^|\.)(?:ecombdimg\.com|douyinpic\.com)$/.test(url.hostname);
        };
        const imageUrl = Array.isArray(urls) && urls.find(safe);
        const imageUrls = ['main_imgs','images','img_list','image_list','detail_images','sku_images','spec_images','detail_imgs']
          .flatMap(k=>Array.isArray(product[k])?product[k].slice(0,12):[])
          .map(img=>Array.isArray(img?.url_list)?img.url_list.find(safe):img?.url||img).filter(safe).slice(0,12);
        const shop = item.base_model.shop_info?.shop_name;
        const identifier=value=>typeof value==='string'&&/^\d{8,24}$/.test(value)?value:'';
        const row = { productId, commodityId:identifier(item.commodity_id),promotionId:identifier(item.promotion_id), title: product.name.trim().slice(0, 300),
          shop: typeof shop === 'string' ? shop.trim().slice(0, 120) : '',
          imageUrls, imageUrl: imageUrl || '' };
        if (mode !== 'images') {
          const base = item.base_model;
          const price = base.marketing_info?.price_desc?.price?.origin;
          const cos = base.promotion_info?.cos_info?.cos;
          const fee = cos?.cos_fee?.origin;
          const monthly = product.month_sale?.origin;
          const url = product.detail_url;
          Object.assign(row, {
            price: Number.isFinite(price) ? price / 100 : null,
            pageCommission: cos?.cos_ratio?.suffix === '%' ? cos.cos_ratio.origin : null,
            estimatedCommission: Number.isFinite(fee) ? fee / 100 : null,
            monthly: Number.isFinite(monthly) ? String(monthly) : '',
            shopScore: base.shop_info?.shop_score_info?.shop_score?.score,
            favorableRate: product.good_ratio?.origin,
            url: typeof url === 'string' && url.length < 4096 ? url : '',
            rank: mode === 'rank' ? index + 1 : null,
            imageSource: 'response'
          });
        }
        rows.push(row);
      }
      if (rows.length || mode !== 'images') {
        batches.push(mode === 'images' ? rows : { cards: rows, hasMore: result.has_more === true || Number(result.count) > rows.length, total: result.count, sequence: request });
        if (batches.length > 4) batches.shift();
      }
    }

    function observeFetch(...args) {
      const url = args[0]?.url ?? args[0];
      const request = isProductList(url) ? ++sequence : 0;
      const response = Reflect.apply(originalFetch, this, args);
      response.then(value => {
        if (!request || stopped || !value.ok || !isProductList(value.url)) return;
        const copy = value.clone();
        if (Number(copy.headers.get('content-length')) > 5_000_000) return;
        const read = copy.json().then(payload => collect(payload, request)).catch(() => {});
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
        const request = ++sequence;
        this.addEventListener('loadend', () => {
          if (stopped || this.status !== 200 || !isProductList(this.responseURL)) return;
          try {
            if (this.responseType === 'json') collect(this.response, request);
            else if (!this.responseType || this.responseType === 'text') {
              const content = this.responseText;
              if (content.length <= 5_000_000) collect(JSON.parse(content), request);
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
    globalThis[key] = { token, batches, pending, stop, get sequence() { return sequence; } };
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

  if (typeof window === 'undefined') globalThis.affiliateStartObservation = startImageObservation;
  else if (location.pathname === '/dashboard/merch-picking-hall/rank') startImageObservation('rank-startup', 'rank');
}
