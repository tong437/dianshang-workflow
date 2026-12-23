// Runs in the isolated extension world. Do not depend on the position of the purchase buttons.
export async function readDetailGallery(productId,commodityId,shop,timeout=16000){
  const deadline=Date.now()+timeout;
  const pause=()=>new Promise(resolve=>setTimeout(resolve,350));
  const excluded='[class*="recommend" i],[class*="hot-sale" i],[class*="similar" i],aside,footer,nav';
  const other=/店铺热销商品|猜你喜欢|相关推荐|相似商品|商家推荐|看了又看/;
  const normalize=s=>String(s||'').replace(/\s+/g,'');
  const selector='.slick-track,.swiper-wrapper,[class*="carousel" i],[class*="gallery" i],[class*="imageList"],[class*="image-list"],[class*="previewList"],[class*="picList"],[class*="thumb" i]';
  const badHosts=new Set();
  function imageLink(node){
    const srcset=(node.getAttribute('srcset')||'').split(',').map(x=>x.trim().split(/\s+/)[0]).reverse();
    const background=getComputedStyle(node).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    for(const value of [node.dataset.original,node.dataset.src,node.dataset.lazySrc,...srcset,node.currentSrc,node.src,background]){
      if(!value)continue;
      try{
        const u=new URL(value,location.origin);
        if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||
          /avatar|\/logo\/|qr[-_]?code|sprite|\/icon\/|placeholder/i.test(u.pathname))continue;
        if(!/(^|\.)(douyinpic|ecombdimg)\.com$/.test(u.hostname)){badHosts.add(u.hostname);continue;}
        return u.href;
      }catch{}
    }
  }
  function scoped(root){
    if(root.closest(excluded)||other.test(root.innerText||''))return false;
    for(let node=root.parentElement;node&&node!==document.body;node=node.parentElement){
      if(other.test(node.innerText||''))return /到手价|好评率|带货人数|双佣金|加选品车/.test((node.innerText||'').split(other)[0])&&
        ![...node.querySelectorAll('h1,h2,h3,h4,span,div')].some(el=>el.childElementCount===0&&other.test(el.textContent)&&
          (el.compareDocumentPosition(root)&Node.DOCUMENT_POSITION_FOLLOWING));
    }
    return true;
  }
  let last='',stableSince=0,reason='决策页加载中。';
  do{
    const url=new URL(location.href);
    if(url.origin!=='https://buyin.jinritemai.com'||url.pathname!=='/dashboard/merch-picking-library/merch-promoting'||
      url.searchParams.get('commodity_id')!==commodityId)return {error:'百应详情地址已变更。'};
    const linked=url.searchParams.get('product_id');
    if(linked&&linked!==productId)return {error:'商品决策页与任务的商品 ID 不一致，未取图。'};
    const text=document.body?.innerText||'';
    if(/请完成安全验证|请登录|滑动验证|访问过于频繁|商品已下架/.test(text))return {error:'请在百应确认登录、验证或商品状态。'};
    const store=!!shop&&normalize(text).includes(normalize(shop));
    const groups=[];
    let unverified=false,found=0,conflict=false;
    badHosts.clear();
    function collect(root,isSlider){
      if(!root||!scoped(root))return;
      const ids=[root.closest('[data-product-id]'),...root.querySelectorAll('[data-product-id],a[href]')].filter(Boolean).map(el=>{
        if(el.dataset.productId)return el.dataset.productId;
        try{const u=new URL(el.href);return u.searchParams.get('product_id')||
          (u.hostname==='haohuo.jinritemai.com'?u.searchParams.get('id'):null);}catch{return null;}
      }).filter(Boolean);
      if(ids.some(id=>id!==productId)){conflict=true;return;}
      const nodes=[...root.querySelectorAll('img,source,[data-src],[data-original],[style*="background"],.slick-slide,.swiper-slide')];
      const urls=new Set();
      for(const el of nodes){
        if(el.closest(excluded))continue;
        const box=el.getBoundingClientRect();
        if(!isSlider&&(box.width<32||box.height<32||box.width/box.height<.5||box.width/box.height>2))continue;
        if(isSlider&&el.naturalWidth&&el.naturalHeight&&Math.max(el.naturalWidth,el.naturalHeight)<25)continue;
        found++;
        const value=imageLink(el);
        if(value)urls.add(value);
      }
      if(!urls.size)return;
      if(!ids.includes(productId)&&!store&&linked!==productId){unverified=true;return;}
      groups.push({urls:[...urls],isSlider});
    }
    for(const slider of document.querySelectorAll(selector)){
      if(slider.closest('.slick-slide,.swiper-slide'))continue;
      if(!slider.matches('.slick-track,.swiper-wrapper')&&slider.querySelector('.slick-track,.swiper-wrapper'))continue;
      collect(slider,true);
    }
    if(!groups.length){
      const roots=new Set();
      for(const anchor of document.querySelectorAll('button,[role=button],span,div,em,strong')){
        if(anchor.childElementCount>3||! /^(加选品车|加入选品车|已加选品车|申请样品|加橱窗|联系商家|到手价|双佣金|带货人数|好评率)$/.test(normalize(anchor.innerText)))continue;
        for(let root=anchor.parentElement;root&&root!==document.body;root=root.parentElement){
          if(other.test(root.innerText))break;
          if(!/到手价|好评率|带货人数|双佣金/.test(root.innerText)||!root.querySelector('img,[style*="background"]'))continue;
          roots.add(root);break;
        }
      }
      for(const root of roots)collect(root,false);
    }
    const best=groups.sort((a,b)=>b.urls.length-a.urls.length)[0];
    const imageUrls=best?.urls.slice(0,12)||[];
    // Only read explicit SKU/detail blocks bearing the current product ID.
    const skuImages=new Set(),detailImages=new Set();
    const sku='[class*="sku" i],[class*="spec-list" i],[data-sku-id]';
    const detail='[class*="detail-image" i],[class*="detailImage"],[class*="product-desc" i],[data-product-description]';
    for(const block of document.querySelectorAll(sku+','+detail)){
      if(!scoped(block)||block.closest('[data-product-id]')?.dataset.productId!==productId)continue;
      const bucket=block.matches(sku)?skuImages:detailImages;
      for(const el of [block,...block.querySelectorAll('img,source,[data-src],[data-original],[style*="background"]')]){
        if(el.closest(excluded)||el.closest('[data-product-id]')?.dataset.productId!==productId)continue;
        const url=imageLink(el);
        if(url&&!imageUrls.includes(url)&&bucket.size<8)bucket.add(url);
      }
    }
    const signature=[...imageUrls,...skuImages,...detailImages].join('|');
    if(last!==signature){last=signature;stableSince=Date.now();}
    if(signature&&(Date.now()-stableSince>=(imageUrls.length===1?3500:950)||Date.now()+400>=deadline))
      return {productId,commodityId,imageUrls,skuImages:[...skuImages],detailImages:[...detailImages],source:best?.isSlider?'轮播区':'商品卡'};
    reason=unverified?'已找到图片，但未核对到同款商品或店铺。':
      conflict?'决策页商品 ID 不一致，未使用其他商品图。':
      badHosts.size?'发现图片，来源暂不支持（'+[...badHosts].slice(0,2).join('、')+'）。':
      found?'已找到图片位置，尚未读到可下载的原图地址。':
      !text.trim()?'百应决策页未加载出内容。':
      '决策页有内容，未定位到商品轮播区。请打开同款决策页并保持加载完成后重试。';
    await pause();
  }while(Date.now()<deadline);
  return {error:reason};
}

const digits=value=>typeof value==='string'&&/^\d{8,24}$/.test(value);
const library='https://buyin.jinritemai.com/dashboard/merch-picking-library';
export function detailUrl(id,productId){
  if(!digits(id)||!digits(productId))return '';
  const params=new URLSearchParams({commodity_id:id,commodity_location:'1',id,product_id:productId});
  return library+'/merch-promoting?'+params;
}

export async function handleDetail(query,search){
  const {productId,keyword,shop,open}=query||{};
  if(!digits(productId))return {error:'缺少百应商品 ID。'};
  let commodityId=query.commodityId;
  let tab;
  const matching=await chrome.tabs.query({url:library+'/merch-promoting*'});
  const byProduct=matching.filter(t=>{
    const q=new URL(t.url).searchParams;
    return q.get('product_id')===productId&&digits(q.get('commodity_id'));
  });
  if(!digits(commodityId)&&byProduct.length===1)commodityId=new URL(byProduct[0].url).searchParams.get('commodity_id');
  try{
    if(!digits(commodityId)){
      if(typeof keyword!=='string'||!keyword.trim()||keyword.length>120)return {error:'缺少商品关键词。'};
      // Resolve old cards via an ordinary search in a separate tab. Do not replace a user's search.
      tab=await chrome.tabs.create({url:'about:blank',active:false});
      await chrome.tabs.update(tab.id,{url:library});
      const start=Date.now();
      while(Date.now()-start<12000){
        const current=await chrome.tabs.get(tab.id);
        if(current.status==='complete'&&current.url?.split('?')[0]===library)break;
        await new Promise(resolve=>setTimeout(resolve,300));
      }
      if((await chrome.tabs.get(tab.id)).url?.split('?')[0]!==library)return {error:'请先登录百应选品广场。'};
      for(const term of new Set([productId,keyword])){
        const result=await search(term,false,{tabId:tab.id});
        if(result.stop||/登录|验证|频繁/.test(result.error||''))return {error:result.error||'请检查百应登录状态。'};
        const exact=(result.cards||[]).filter(r=>r.productId===productId);
        const ids=new Set(exact.map(r=>r.commodityId||r.promotionId).filter(digits));
        if(ids.size>1)return {error:'此商品有多条推广记录，请在百应重新选择。'};
        if(ids.size===1){commodityId=[...ids][0];break;}
      }
      if(!digits(commodityId))return {error:'未找到同一商品 ID 的百应推广记录，未使用相似款。'};
    }
    const url=detailUrl(commodityId,productId);
    const same=t=>new URL(t.url).searchParams.get('commodity_id')===commodityId;
    let existing=byProduct.find(same)||matching.find(t=>same(t)&&!new URL(t.url).searchParams.has('product_id'));
    if(!existing&&matching.some(same))return {error:'同一推广标识对应不同商品 ID，未取图。'};
    if(open===true){
      if(existing)await chrome.tabs.update(existing.id,{active:true});
      else await chrome.tabs.create({url,active:true});
      return {productId,commodityId};
    }
    if(!existing){
      if(tab){
        const current=await chrome.tabs.get(tab.id);
        if(!current.active&&current.url?.split('?')[0]===library)await chrome.tabs.remove(tab.id);
        tab=null;
      }
      tab=await chrome.tabs.create({url:'about:blank',active:false});
      await chrome.tabs.update(tab.id,{url});
      existing=tab;
    }
    const start=Date.now();
    while(Date.now()-start<12000){
      const current=await chrome.tabs.get(existing.id);
      if(current.status==='complete'&&current.url?.startsWith(library+'/merch-promoting?'))break;
      await new Promise(resolve=>setTimeout(resolve,300));
    }
    const [entry]=await chrome.scripting.executeScript({target:{tabId:existing.id},func:readDetailGallery,
      args:[productId,commodityId,typeof shop==='string'?shop.slice(0,120):'']});
    return entry?.result||{error:'百应轮播图未就绪。'};
  }finally{
    if(tab){
      const current=await chrome.tabs.get(tab.id).catch(()=>null);
      if(current&&!current.active&&[library,library+'/merch-promoting'].includes(current.url?.split('?')[0]))
        await chrome.tabs.remove(tab.id).catch(()=>{});
    }
  }
}
