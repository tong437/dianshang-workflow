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

test('C 类编排按品类匹配原片动作，缺失的收尾不倒借前面的镜头',async()=>{
  for(const [name,lines,hook] of [
    ['护手油',['美甲','指缘','推开','展示'],/键盘/],
    ['手电筒',['亮度','关灯','地库','展示'],/够亮/],
    ['针织帽和手套',['搭配','帽子','同色搭配','展示'],/帽子/]
  ]){
    const windows=lines.map((text,i)=>({start:i*3,end:i*3+3,lines:[text]}));
    const ref={mediaAnalysis:{duration:12,fullDuration:12,scenes:[],windows}};
    const d=await createScripts({name},[],{productLabel:name,videoStyle:'C',seconds:20},[ref]);
    const {shots}=d.concepts[0].plan;
    assert.match(shots.hookA.narration,hook);
    assert.deepEqual([shots.middle.reference.beat,shots.beat1.reference.beat],[1,2]);
    assert.match(shots.close.reference.notes,/独立编排/);
  }
});

test('retry a late gallery once, never retry verification or a foreign product',async()=>{
  const {collectBuyinGallery}=await import('../dist/product-source.js');
  const target={productId,commodityId:promotionId};
  const ready={...target,imageUrls:['a','b']};
  for(const [first,count] of [[{error:'未定位到商品轮播区'},2],[{error:'请完成安全验证'},1],[{...ready,productId:'9999999999'},1]]){
    let attempts=0;
    const read=()=>collectBuyinGallery(async action=>action==='ping'?{detailGallery:true}:++attempts===1?first:ready,target);
    if(count===2)assert.deepEqual(await read(),ready);
    else await assert.rejects(read());
    assert.equal(attempts,count);
  }
});

test('explicit foreground recovery opens then reads the verified promotion',async()=>{
  const {collectBuyinGallery}=await import('../dist/product-source.js');
  const calls=[];
  await collectBuyinGallery(async (action,_,timeout,q)=>{
    if(action==='ping')return {detailGallery:true};
    calls.push([q.open,q.commodityId]);
    return {productId,commodityId:promotionId};
  },{productId},undefined,true);
  assert.deepEqual(calls,[[true,undefined],[false,promotionId]]);
});

test('merge exact product galleries across batches without importing similar cards',async()=>{
  const {cardGallery}=await import('../server/product-material.js');
  const [a,b,c,d]=['a','b','c','d'].map(key=>'https://p3.ecombdimg.com/'+key);
  const urls=cardGallery({sku_images:[{url_list:[b]}],spec_images:[c],detail_imgs:['http://other.test/b']});
  const [merged]=mergeObservedImages([{...card,imageUrls:[a]}],[[{productId,imageUrls:urls}],[{productId,imageUrls:[b]},{productId:'1234567890',imageUrls:[d]}]]);
  assert.deepEqual(merged.imageUrls,[a,b,c]);
});
