import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
// Run from the project root. Use a temporary profile and only local response fixtures.
const path=resolve(process.argv[2]||'browser-extension');
const browser=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,args:['--disable-extensions-except='+path,'--load-extension='+path]});
try{
 const id='8888888888888888888',cid='1234567890123456789';
 const link='https://buyin.jinritemai.com/dashboard/merch-picking-library/merch-promoting?commodity_id='+cid;
 const decision=link+'&commodity_location=1&id='+cid+'&product_id='+id;
 const library=link.split('/merch-promoting?')[0];
 const mockCard={product_id:id,promotion_id:cid,base_model:{product_info:{name:'测试商品'},shop_info:{shop_name:'test'}}};
 await browser.route('**/*',r=>r.request().url()===library?r.fulfill({contentType:'text/html; charset=utf-8',body:'<input><button>搜索</button><span></span><div>暂无商品</div><script>document.querySelector("button").onclick=()=>{document.querySelector("span").innerText="搜索:"+document.querySelector("input").value;fetch("/pc/selection/common/material_list")}</script>'}):r.request().url().endsWith('/pc/selection/common/material_list')?r.fulfill({json:{code:0,data:{extra:{recall_type:'Search'},summary_promotions:[{...mockCard,product_id:'99999999999',promotion_id:'66666666666666'},mockCard]}}}):r.request().url()===decision?r.fulfill({contentType:'text/html; charset=utf-8',body:'<section><div class="slick-track"><div class="slick-slide"><img src="https://p3.ecombdimg.com/main"></div><div class="slick-slide" hidden><img data-src="https://p3.ecombdimg.com/alt"></div><div class="slick-slide slick-cloned"><img src="https://p3.ecombdimg.com/main"></div></div><span>到手价</span><div data-product-id="'+id+'"><div class="sku-list"><img data-src="https://p3.ecombdimg.com/sku"></div><div class="detail-image"><img data-original="https://p3.ecombdimg.com/long"></div></div><div data-product-id="99999999999" class="sku-list"><img src="https://p3.ecombdimg.com/unrelated"></div></section><section>店铺热销商品<div class="slick-track"><img src="https://p3.ecombdimg.com/wrong"></div></section>'}):r.request().url()===link?r.fulfill({contentType:'text/html; charset=utf-8',body:'<section><div data-product-id="'+id+'">到手价<img width="290" height="290" src="https://p3.ecombdimg.com/main"><img width="42" height="42" src="https://p3.ecombdimg.com/alt"><button>加选品车</button></div></section><aside>店铺热销商品<img width="70" height="70" src="https://p3.ecombdimg.com/other"></aside>'}):r.request().url()==='http://127.0.0.1:4173/'?r.fulfill({contentType:'text/html',body:'<h2>test</h2>'}):r.abort());
 if(process.env.DEBUG_EDGE){
   browser.on('console',m=>console.log(m.text().slice(0,200)));
   browser.on('page',p=>p.on('load',()=>console.log('loaded',p.url().split('?')[0])));
 }
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:4173/');
 await page.waitForTimeout(750);
 const send=(action,query)=>page.evaluate(({action,query})=>new Promise(resolve=>{
   const id=crypto.randomUUID();const timer=setTimeout(()=>resolve({error:'timeout'}),29500);
   window.addEventListener('message',e=>{if(e.data?.type==='affiliate-buyin-response'&&e.data.id===id){clearTimeout(timer);resolve(e.data)}});
   window.postMessage({type:'affiliate-buyin-request',id,action,query},location.origin);
 }),{action,query});
 const ping=await send('ping');
 console.log('extension',path,ping.version,ping.ready,ping.detailGallery);
 if(!ping.detailGallery)throw Error('extension not loaded');
 await browser.route(/haohuo[.]jinritemai[.]com/,r=>r.fulfill({contentType:'text/html; charset=utf-8',body:r.request().url().includes(id)?`<meta charset=utf-8>
   <p>当前页面仅用于商品预览</p><div class="swiper"><img src="https://p3.ecombdimg.com/hero"><video></video></div>
   <div class="sku"><img data-src="https://p3.ecombdimg.com/sample"></div>
   <h2>图文详情</h2><img data-original="https://p3.ecombdimg.com/long"><div data-product-id="123456789"><img src="https://p3.ecombdimg.com/wrong"></div>
   <h2>猜你喜欢</h2><img src="https://p3.ecombdimg.com/unrelated">`:'请使用抖音APP扫码'}));
 const preview=await send('trade-preview',{productId:id});
 assert.deepEqual(preview.gallery,['https://p3.ecombdimg.com/hero']);
 assert.deepEqual(preview.sku,['https://p3.ecombdimg.com/sample']);
 assert.deepEqual(preview.description,['https://p3.ecombdimg.com/long']);
 assert.ok(!('video' in preview));
 assert.match((await send('trade-preview',{productId:'1234567890'})).error,/登录/);
 const response=await send('buyin-detail',{productId:id,commodityId:'',keyword:'测试商品',shop:'test'});
 console.log(response.error||response.imageUrls);
 assert.equal(response.commodityId,cid);
 assert.deepEqual(response.imageUrls,['https://p3.ecombdimg.com/main','https://p3.ecombdimg.com/alt']);
 assert.equal(browser.pages().filter(t=>t.url().startsWith(library)).length,0);
 const tab=await browser.newPage();
 await tab.goto(decision);
 const existing=await send('buyin-detail',{productId:id,commodityId:'',keyword:'测试商品',shop:'test'});
 assert.deepEqual(existing.skuImages,['https://p3.ecombdimg.com/sku']);
 assert.deepEqual(existing.detailImages,['https://p3.ecombdimg.com/long']);
 assert.equal(existing.source,'轮播区');
 assert.deepEqual(existing.imageUrls,response.imageUrls);
 const wrong=await send('buyin-detail',{productId:'1111111111111111111',commodityId:cid,shop:'test'});
 assert.match(wrong.error,/不同商品/);
 await tab.goto(link);
 const again=await send('buyin-detail',{productId:id,commodityId:cid,shop:'test'});
 assert.deepEqual(again.imageUrls,response.imageUrls);
 const mismatch=await send('buyin-detail',{productId:'1111111111111111111',commodityId:cid,shop:'test'});
 assert.match(mismatch.error,/不一致/);
 assert.equal(tab.isClosed(),false);
 console.log('Edge 扩展模拟验收通过');
}finally{await browser.close()}
