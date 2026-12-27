import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mismatch } from './asset-review.js';

const exec=promisify(execFile);
const ocr=fileURLToPath(new URL('./reference-ocr.swift',import.meta.url));
const cdns=['ecombdimg.com','douyinpic.com'];
export function trustedUrl(value,hosts=cdns){
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096) return '';
    if(!hosts.some(host=>u.hostname===host||u.hostname.endsWith('.'+host))) return '';
    if(/qr[-_]?code|avatar|sprite|placeholder|\/logo\//i.test(u.pathname)) return '';
    return u.href;
  }catch{return '';}
}

export async function readMedia(url,hosts,limit,timeout,transport=fetch){
  const safe=trustedUrl(url,hosts);
  if(!safe) throw Error('素材链接不在受支持的来源中。');
  const response=await transport(safe,{redirect:'error',signal:AbortSignal.timeout(timeout)});
  if(!response.ok || +response.headers.get('content-length')>limit) throw Error('素材失效或文件过大。');
  let size=0;
  const chunks=[];
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>limit) throw Error('素材超过大小限制。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function productSource(product){
  if(product?.platform&&product.platform!=='抖音')return null;
  const evidence=product?.buyinEvidence;
  const id=String(product?.sourceProductId||evidence?.productId||'');
  if(!/^\d{8,24}$/.test(id)||evidence?.productId&&String(evidence.productId)!==id) return null;
  if(product.url){
    try{
      const u=new URL(product.url);
      const params=u.searchParams;
      if(u.origin+u.pathname==='https://buyin.jinritemai.com/dashboard/merch-picking-library/merch-promoting'){
        if(params.get('product_id')!==id||params.has('id')&&params.get('id')!==params.get('commodity_id'))return null;
        params.delete('id');
      }
      if(['product_id','id','productId'].some(k=>params.has(k)&&params.get(k)!==id)) return null;
    }catch{return null;}
  }
  const market=product.market?.productId&&String(product.market.productId)!==id?null:product.market;
  const urls=[evidence?.imageUrl,market?.imageUrl,...[evidence,market].flatMap(row=>Array.isArray(row?.imageUrls)?row.imageUrls.slice(0,12):[])].map(u=>trustedUrl(u)).filter(Boolean);
  const unique=[...new Set(urls)].slice(0,12);
  const revision=createHash('sha256').update(JSON.stringify([id,evidence?.commodityId||evidence?.promotionId||'',...unique])).digest('hex').slice(0,16);
  return {id,urls:unique,revision,detail:'https://haohuo.jinritemai.com/ecommerce/trade/detail/index.html?id='+id};
}

export function gallery(html,id){
  if(/安全风险|滑动验证|验证码登录/.test(html)) return [];
  const found=[];
  for(const tag of html.match(/<meta\s[^>]{1,4600}>/gi)||[]){
    if(!/(?:property|name)=["']og:image["']/i.test(tag))continue;
    const url=tag.match(/content=["']([^"']+)["']/i)?.[1];
    if(url)found.push(url.replaceAll('&amp;','&'));
  }
  for(const item of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{
      const data=JSON.parse(item[1]);
      for(const row of [data].flat()){
        if(row?.['@type']!=='Product')continue;
        const key=row.productID??row.productId??row.product_id;
        if(key!=null&&String(key)!==id)continue;
        for(const image of [row.image].flat())found.push(image?.url||image);
      }
    }catch{}
  }
  // Only explicit product galleries. Never crawl arbitrary img tags, shop or recommended items.
  for(const script of html.matchAll(/<script[^>]+(?:type=["']application\/json["']|id=["']RENDER_DATA["'])[^>]*>([\s\S]*?)<\/script>/gi)){
    try{
      const body=script[1].trim();
      const data=JSON.parse(/^%/.test(body)?decodeURIComponent(body):body);
      const visit=(row,depth)=>{
        if(!row||typeof row!=='object'||depth>12)return;
        const key=row.product_id??row.productId??row.productID;
        if(key!=null){
          if(String(key)!==id)return;
          for(const info of [row,row.product_info,row.base_model?.product_info]){
            if(info&&String(info.product_id??info.productId??id)===id)found.push(...cardGallery(info));
          }
          return;
        }
        for(const [k,v] of Object.entries(row))if(!/recommend|related|similar/i.test(k))visit(v,depth+1);
      };
      visit(data,0);
    }catch{}
  }
  return [...new Set(found.map(u=>trustedUrl(u)).filter(Boolean))].slice(0,12);
}

export function cardGallery(info){
  const variants=[info.skus,info.sku_list,info.specs].flatMap(list=>Array.isArray(list)?list.slice(0,12):[])
    .filter(row=>row&&!(row.product_id||row.productId)||row&&String(row.product_id||row.productId)===String(info.product_id||info.productId||''))
    .map(row=>row.image||row.img||row.sku_img);
  const images=[info.main_img,...variants,...['main_imgs','images','img_list','image_list','detail_images','imageUrls','sku_images','spec_images','detail_imgs']
    .flatMap(k=>Array.isArray(info[k])?info[k].slice(0,12):[])];
  return [...new Set(images.map(image=>{
    const variants=Array.isArray(image?.url_list)?image.url_list.slice(0,5):[image?.url||image];
    return variants.map(url=>trustedUrl(url)).find(Boolean);
  }).filter(Boolean))].slice(0,12);
}

export async function *productPictures(product,report,transport=fetch){
  const source=productSource(product);
  if(!source)throw Error('没有匹配商品 ID 的百应记录。');
  const seen=new Set();
  const carousel=cardGallery({imageUrls:product.detailImages});
  report.carousel=carousel.length;
  const sources={carousel,spec:cardGallery({imageUrls:product.specImages}),description:cardGallery({imageUrls:product.descriptionImages}),buyin:source.urls,detail:[]};
  const preview=product.previewGroups;
  if(product.previewReport)report.preview=product.previewReport;
  if(preview){
    delete sources.detail;
    Object.assign(sources,{previewSku:preview.sku,previewDetail:preview.description,previewGallery:preview.gallery});
  }
  report.extraChecked=!!product.extraChecked;
  report.spec=sources.spec.length;
  report.description=sources.description.length;
  for(const stage of Object.keys(sources)){
    let urls=sources[stage];
    if(stage==='detail'&&carousel.length){report.detail='百应详情轮播图 '+carousel.length+' 张';continue;}
    if(stage==='detail'){
      try{
        const page=(await readMedia(source.detail,['haohuo.jinritemai.com'],2*1024*1024,7000,transport)).toString();
        urls=gallery(page,source.id);
        report.detail=/安全风险|滑动验证|验证码登录/.test(page)?'详情页需验证':urls.length?'详情页找到 '+urls.length+' 张候选':'详情页未提供可用图集';
      }catch{report.detail='详情页暂不可用';continue;}
    }
    for(const url of urls.slice(0,12)){
      if(seen.has(url))continue;
      seen.add(url);
      report.candidates++;
      try{
        const bytes=await readMedia(url,cdns,8*1024*1024,6000,transport);
        const ext=bytes.subarray(0,3).toString('hex')==='ffd8ff'?'.jpg':
          bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'.png':
          bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'.webp':'';
        if(!ext)throw Error();
        const origin=stage==='previewDetail'?'百应图文详情预览':stage==='previewSku'?'百应预览规格':stage==='previewGallery'?'百应预览主图':stage==='spec'?'百应规格图':stage==='description'?'百应图文详情':stage==='carousel'?'百应详情轮播图':stage==='detail'?'商品详情图':url===source.urls[0]?'百应商品主图':'百应商品图集';
        yield {bytes,ext,productId:source.id,origin,host:new URL(url).hostname};
      }catch{report.unavailable++;}
    }
  }
}

export async function obtainProductImage(product,transport=fetch){
  for await(const image of productPictures(product,{candidates:0,unavailable:0},transport))return image;
  throw Error('未取得同款商品图。可以刷新百应选品记录后重试，或先听文字预演。');
}

// Normalized coordinates leave original pixels untouched in the source library.
export function safeFrame(regions){
  let x=0,y=0,right=1,bottom=1;
  for(const box of regions){
    if(!/[¥￥]|[0-9]元|活动价|到手价|券后|赠|领券|秒杀|买.+送|礼遇/.test(box.text)) continue;
    if(box.y>.69) bottom=Math.min(bottom,box.y-.045);
    else if(box.y+box.height<.22) y=Math.max(y,box.y+box.height+.03);
    else if(box.x+box.width<.33) x=Math.max(x,box.x+box.width+.023);
    else if(box.x>.67) right=Math.min(right,box.x-.03);
    else throw Error('商品图中央有价格或赠品信息，暂停自动使用。');
  }
  if(bottom-y<.52||right-x<.52) throw Error('促销信息遮挡商品，暂停自动使用。');
  return {x,y,w:right-x,h:bottom-y};
}

export async function reviewProductImage(product,file){
  if(process.platform!=='darwin') return {screened:false};
  let regions;
  try{
    const {stdout}=await exec('/usr/bin/swift',[ocr,file],{timeout:30000,env:{...process.env,PRODUCT_REGIONS:'1'}});
    regions=JSON.parse(stdout)[0].regions;
    if(!Array.isArray(regions))throw Error();
  }catch{throw Error('主图文字识别未完成，请重试。');}
  const conflict=mismatch(product.name,regions.map(r=>r.text));
  if(conflict) throw Error(conflict);
  return {screened:true,crop:safeFrame(regions)};
}
