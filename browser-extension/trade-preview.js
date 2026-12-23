const page='https://haohuo.jinritemai.com/ecommerce/trade/detail/index.html';
export const previewUrl=id=>/^\d{8,24}$/.test(id)?page+'?id='+id+'&origin_type=pc_buyin_selection_decision':'';

// Serialized by Edge. Read only rendered product content; do not touch checkout or login.
export async function readPreview(productId,own){
  const valid=()=>{
    const u=new URL(location.href);
    return u.origin+u.pathname==='https://haohuo.jinritemai.com/ecommerce/trade/detail/index.html'&&
      u.searchParams.getAll('id').length===1&&u.searchParams.get('id')===productId&&
      u.searchParams.get('origin_type')==='pc_buyin_selection_decision';
  };
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const groups={gallery:new Set(),sku:new Set(),description:new Set()};
  const detail=/^(商品详情|图文详情|商品介绍|商品描述|详情介绍)$/;
  const unrelated=/^(猜你喜欢|店铺热销商品|为你推荐|相关推荐|看了又看|相似商品|商品评价|用户评价|店铺推荐|更多好物)/;
  const excluded='aside,nav,footer,[class*="recommend" i],[class*="similar" i],[class*="comment" i],[class*="avatar" i],[class*="review-list" i],[class*="shop-card" i]';
  let verified=false;
  const until=Date.now()+12000;
  for(let pass=0;pass<16&&Date.now()<until;){
    if(!valid())return {error:'商品预览地址或 ID 不一致'};
    const text=document.body?.innerText||'';
    if(/登录已过期|重新登录平台|请完成安全验证|当前环境存在安全风险|滑动验证|请使用抖音APP扫码/.test(text))
      return {error:'商品预览需登录或验证，请从百应商品标题进入并确认页面'};
    if(!/仅用于商品预览|仅供商品预览/.test(text)){await pause(400);continue;}
    verified=true;
    let zone='gallery';
    for(const el of document.querySelectorAll('body *')){
      if(el.closest(excluded))continue;
      const owner=el.closest('[data-product-id]')?.dataset.productId;
      if(owner&&owner!==productId)continue;
      if(!el.childElementCount&&el.matches('span,div,p,h1,h2,h3,h4,strong')){
        const label=el.textContent.trim();
        if(detail.test(label))zone='description';
        if(unrelated.test(label))zone='skip';
      }
      if(zone==='skip'&& !el.closest('[class*="detail-content" i],[class*="description" i]'))continue;
      if(el.closest('video,audio'))continue;
      if(!el.matches('img,source,[data-src],[data-original],[style*="background"]'))continue;
      const bucket=el.closest('[data-sku-id],[class*="sku" i],[class*="spec-list" i]')?'sku':
        el.closest('[class*="detail-content" i],[class*="description" i],[class*="detail-img" i],[class*="detailImage"]')?'description':zone;
      const size=el.getBoundingClientRect();
      if(bucket==='gallery'&&!el.closest('[class*="swiper" i],[class*="carousel" i],[class*="banner" i],[class*="gallery" i]')&&size.width<220)continue;
      if(el.naturalWidth&&el.naturalWidth<320)continue;
      for(const src of [el.dataset.original,el.dataset.src,el.dataset.lazySrc,el.currentSrc,el.src,el.style.backgroundImage?.match(/url\(["']?([^"')]+)/)?.[1]]){
        if(!src)continue;
        try{
          const u=new URL(src,location.href);
          if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)(douyinpic|ecombdimg)\.com$/.test(u.hostname)||
            /qr[-_]?code|avatar|sprite|placeholder|\/logo\/|\/icon\//i.test(u.pathname)||u.href.length>3000)continue;
          if(groups[bucket].size<10)groups[bucket].add(u.href);
          break;
        }catch{}
      }
    }
    pass++;
    if(!own&&pass>=3)break;
    const root=document.scrollingElement;
    if(own&&root&&document.hidden)root.scrollBy(0,Math.max(550,innerHeight*.85));
    if(pass>=4&&root&&root.scrollTop+innerHeight>=root.scrollHeight-2)break;
    await pause(450);
  }
  if(!verified||!valid())return {error:'未确认同款商品预览页，未导入'};
  return {productId,existing:!own,...Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,[...v]]))};
}

export async function tradePreview(productId){
  const url=previewUrl(productId);
  if(!url)return {error:'商品 ID 无效'};
  const matches=link=>{
    try{
      const u=new URL(link);
      return u.origin+u.pathname===page&&u.searchParams.get('id')===productId&&u.searchParams.get('origin_type')==='pc_buyin_selection_decision';
    }catch{return false;}
  };
  const tabs=await chrome.tabs.query({url:page+'*'});
  const found=tabs.find(t=>matches(t.url)&&!t.discarded);
  const tab=found||await chrome.tabs.create({url:'about:blank',active:false});
  try{
    if(!found)await chrome.tabs.update(tab.id,{url});
    for(let i=0;i<32;i++){
      const now=await chrome.tabs.get(tab.id);
      if(now.status==='complete'&&matches(now.url)){
        const [entry]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readPreview,args:[productId,!found]});
        return entry?.result||{error:'预览未返回结果'};
      }
      await new Promise(r=>setTimeout(r,300));
    }
    return {error:'预览跳转或加载超时'};
  }finally{
    if(!found){
      const now=await chrome.tabs.get(tab.id).catch(()=>null);
      if(now&&!now.active&&(matches(now.url)||now.url==='about:blank'))await chrome.tabs.remove(tab.id).catch(()=>{});
    }
  }
}
