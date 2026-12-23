import test from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '../server/material-profile.js';
import {chooseBase,canReference,compatible,usage} from '../dist/material-choice.js';
import {matchPicture} from '../dist/ai-board.js';
import {productPictures} from '../server/product-material.js';
const image=(id,label='白底图',colors=['红'],words=[],faces=0)=>{
  const p=profile({label,colors,white:label==='白底图'?1:0},{faces,regions:words.map(text=>({text}))});
  return {id,kind:'image',category:p.category,profile:p,rights:'preview'};
};
test('OCR price, promotion, watermark and ad text do not become model references',()=>{
  for(const [text,flag] of [['￥39','价格'],['领券','促销'],['@abc','疑似水印'],['持久','广告文字']]){
    const a=image('a','白底图',[],[text]);
    assert.ok(a.profile.flags.includes(flag));
    assert.equal(canReference(a),false);
  }
  const human=image('b','场景',[],[],1);
  assert.equal(human.category,'真人展示');
  assert.equal(canReference(human),false);
  assert.equal(chooseBase([human]),undefined);
});
test('base stays consistent across shot intents and package sizes',()=>{
  const hero=image('a'), blue=image('b','商品特写',['蓝']), red=image('c','商品特写');
  const set=[blue,red,hero,image('d','营销海报',['红','蓝'])];
  assert.equal(chooseBase(set),hero);
  assert.equal(matchPicture({framing:'特写'},set),red);
  assert.equal(matchPicture({layout:'check'},set),hero);
  assert.equal(matchPicture({framing:'特写'},[hero,blue]),hero);
  assert.equal(compatible(image('1','白底图',[],['30ml']),image('2','白底图',[],['50ml'])),false);
  assert.match(usage(hero,hero),/审片/);
  assert.match(usage({...hero,rights:'owned'},hero),/可入片/);
});
test('SKU and description images add separate candidates, with exact URL duplicates removed',async()=>{
  const root='https://p3.ecombdimg.com/',report={candidates:0};
  const sources=[];
  for await(const item of productPictures({sourceProductId:'123456789',detailImages:[root+'main'],specImages:[root+'main',root+'sku'],descriptionImages:[root+'detail','https://example.net/other']},report,async()=>new Response(Buffer.from([255,216,255]))))sources.push(item.origin);
  assert.deepEqual(sources,['百应详情轮播图','百应规格图','百应图文详情']);
});
test('close shot of a lamp head outranks surrounding night scene',()=>{
  const head=image('head','商品特写',[]),scene=image('night','使用场景',[]);
  assert.equal(matchPicture({direction:'夜间灯头特写'},[head,scene]),head);
  assert.equal(matchPicture({direction:'夜间照明'},[head,scene]),scene);
});
test('preview grouping tolerates compression but keeps visibly different colors',async()=>{
  const {alternatePreview}=await import('../server/material-scan.js');
  const raw=Buffer.alloc(1728,120),compressed=Buffer.alloc(1728,123);
  assert.ok(alternatePreview(raw,compressed));
  compressed[12]=0;
  assert.equal(alternatePreview(raw,compressed),false);
  assert.equal(alternatePreview(raw,Buffer.alloc(1728,130)),false);
});
