import test from 'node:test';
import assert from 'node:assert/strict';
import { buyinTarget, detailLink,fetchBuyinDetail } from '../dist/product-source.js';
import { mergeObservedImages } from '../browser-extension/observe-images.js';
import { readBuyinBrowserBatches } from '../server/buyin-snapshot.js';
import { productPictures } from '../server/product-material.js';
import { createScripts } from '../server/video-director.js';
import { buildBoard,boardText } from '../dist/ai-board.js';
import { editPlan,materialAdvice } from '../dist/video-style.js';

const productId='1234500000000000000',promotionId='1234500000000000001';
const title='维达悬挂抽纸';
const card={productId,title,shop:'测试店',keyword:'选品广场 · 个护家清'};
test('preserve exact string IDs from the same result and keep the mobile link separate',async()=>{
  const [merged]=mergeObservedImages([card],[[{productId,promotionId,title}]]);
  const result=readBuyinBrowserBatches([{keyword:'挂抽',cards:[merged]}],['挂抽'],'');
  const target=buyinTarget(result.observations[0]);
  assert.equal(target.commodityId,promotionId);
  const link=new URL(detailLink(target));
  assert.equal(link.searchParams.get('commodity_id'),promotionId);
  assert.equal(link.searchParams.get('id'),promotionId);
  assert.equal(link.searchParams.get('product_id'),productId);
  assert.equal(buyinTarget({...card,url:link.href}).commodityId,promotionId);
  assert.equal(buyinTarget({...card,url:link.href.replace(productId,'999999999')}),null);
  assert.equal(detailLink(buyinTarget(card)),'');
  assert.equal(buyinTarget(card).keyword,title);
  assert.equal(buyinTarget({...card,platform:'视频号'}),null);
  assert.equal(buyinTarget({...card,url:'https://haohuo.jinritemai.com/?id=123456789'}),null);
  assert.equal(buyinTarget({...card,commodityId:Number(promotionId)}).commodityId,'');
  await assert.rejects(fetchBuyinDetail(async action=>action==='ping'?{detailGallery:true}:{productId:'999999999',commodityId:promotionId},target),/不一致/);
});
test('prefer a verified carousel to the QR landing page, preserve fallback and filter foreign URLs',async()=>{
  const a='https://p3.ecombdimg.com/a',b='https://p3.ecombdimg.com/b';
  const product={sourceProductId:productId,buyinEvidence:{productId,imageUrl:a},detailImages:[a,b,b,'https://example.com/image']};
  const report={candidates:0,unavailable:0};
  const requested=[];
  for await(const item of productPictures(product,report,async url=>{
    requested.push(url);return new Response(Buffer.from([255,216,255]));
  }))assert.equal(item.origin,'百应详情轮播图');
  assert.deepEqual(requested,[a,b]);
  assert.equal(report.carousel,2);
});
test('30s x three creative types, cut points preserve spoken duration and shared body',async()=>{
  const ref={mediaAnalysis:{fullDuration:12,duration:12,scenes:[],windows:[
    {start:0,end:2.1,visual:'手持商品',lines:['一提两提']},{start:2.1,end:5.1,visual:'纸品演示',lines:[]},
    {start:5.1,end:8.3,visual:'纸品演示',lines:[]},{start:8.3,end:12,visual:'手持商品',lines:[]}]}};
  const product={name:title};
  await assert.rejects(createScripts(product,[],{videoStyle:'C'},[]),/主对标/);
  const counts=[];
  for(const videoStyle of ['A','B','C']){
    const draft=await createScripts(product,[],{videoStyle,productLabel:title,seconds:30},[ref]);
    const [a,b]=['A','B'].map(v=>buildBoard(draft.concepts[0],[],draft.structure,v));
    assert.equal(a.type,videoStyle);
    assert.equal(a.total,30);
    assert.deepEqual(a.edit.groups.map(g=>g.seconds),[10,10,10]);
    assert.deepEqual(a.rows.slice(1),b.rows.slice(1));
    assert.equal(a.edit.cuts[0].start,0);
    for(const [i,c] of a.edit.cuts.entries()){
      if(i)assert.equal(c.start,a.edit.cuts[i-1].end);
      assert.ok(c.end>c.start);
    }
    assert.equal(a.edit.cuts.at(-1).end,30);
    counts.push(a.edit.cuts.length);
    if(videoStyle==='A')assert.equal(a.edit.reference,'');
    if(videoStyle==='C')assert.match(boardText(a),/2.1–5.1 秒/);
  }
  assert.deepEqual(counts,[8,9,10]);
  assert.match(materialAdvice('B',[{kind:'image',category:'营销海报'}],false),/缺商品/);
});
test('fractional plans round only the proposed generation length, never the last edit',()=>{
  for(const duration of [2.3,4,15.1,19.8,30,45,89.9]){
    const edit=editPlan('C',[{start:0,end:duration,duration,action:'展示',role:'使用场景',line:'挂抽'}],[]);
    assert.equal(edit.cuts.at(-1).end,duration);
    assert.ok(edit.groups.every(g=>g.seconds>=4&&g.seconds<=15&&Number.isInteger(g.seconds)));
    assert.equal(edit.groups.at(-1).end,Math.max(4,Math.ceil(duration)));
  }
});

test('distinguish stale Edge worker, unavailable bridge and a verified extension scan',async()=>{
  const target=buyinTarget(card);
  const states=[];
  const note=s=>states.push(s);
  await assert.rejects(fetchBuyinDetail(async()=>({ready:true}),target,false,note),/0\.2\.1/);
  await assert.rejects(fetchBuyinDetail(async()=>({error:'连接已失效'}),target,false,note),/连接已失效/);
  const data=await fetchBuyinDetail(async action=>action==='ping'?
    {ready:true,detailGallery:true,version:'0.2.1'}:{productId,commodityId:promotionId,imageUrls:[]},target,false,note);
  assert.equal(data.productId,productId);
  assert.deepEqual(states,['未连接','旧版','未连接','未连接','未连接','0.2.1']);
});

test('decision URL never treats the promotion id as the mobile product id',async()=>{
  const {productSource}=await import('../server/product-material.js');
  const {detailUrl}=await import('../browser-extension/product-detail.js');
  const url=detailUrl(promotionId,productId);
  assert.equal(url,detailLink({productId,commodityId:promotionId}));
  assert.equal(new URL(url).searchParams.get('commodity_location'),'1');
  const row={url,sourceProductId:productId,buyinEvidence:card};
  assert.equal(productSource(row).id,productId);
  assert.equal(productSource({...row,url:url.replace(productId,'9999999999')}),null);
  const other=url.replace('&id='+promotionId,'&id=1234567890');
  assert.equal(productSource({...row,url:other}),null);
  assert.equal(buyinTarget({...row,url:other}),null);
});
