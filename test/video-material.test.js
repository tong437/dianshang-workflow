import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trustedUrl,productSource,obtainProductImage,gallery,readMedia,safeFrame} from '../server/product-material.js';
import {generateScene,sceneRequest} from '../server/scene-generation.js';
import {createVideoProduction} from '../server/video-production.js';
import {shotDesign} from '../server/video-motion.js';

const id='1234500000000000000';
const url='https://p9-aio.ecombdimg.com/obj/example';
const product={name:'维达悬挂抽纸',sourceProductId:id,buyinEvidence:{imageUrl:url,productId:id}};
test('only same-product source URLs are accepted and media is bounded',async()=>{
  assert.equal(productSource(product).urls[0],url);
  assert.equal(productSource({...product,sourceProductId:'123456789'}),null);
  assert.equal(productSource({...product,url:'https://haohuo.jinritemai.com/?id=11111111'}),null);
  for(const value of ['http://p9.ecombdimg.com/a','https://notdouyinpic.com/a','https://p3.douyinpic.com/aweme-qrcode/x','https://p3.douyinpic.com:4000/','https://user:pass@ecombdimg.com/x','https://p3.douyinpic.com.example.org/a']){
    assert.equal(trustedUrl(value),'');
  }
  await assert.rejects(readMedia(url,undefined,2,500,async(u,options)=>{
    assert.equal(options.redirect,'error');
    return new Response('toolong');
  }),/限制/);
});
test('detail metadata can supply a missing still, risk pages and QR codes never become product images',async()=>{
  const html='<meta property="og:image" content="'+url+'">';
  assert.deepEqual(gallery(html,id),[url]);
  assert.deepEqual(gallery(html+'检测到当前环境存在安全风险',id),[]);
  assert.deepEqual(gallery('<script type="application/ld+json">{"@type":"Product","productID":"other","image":"'+url+'"}</script>',id),[]);
  const result=await obtainProductImage({...product,buyinEvidence:{}},async u=>new Response(u===url?Buffer.from([255,216,255]):html));
  assert.equal(result.origin,'商品详情图');
  assert.equal(result.ext,'.jpg');
  await assert.rejects(obtainProductImage(product,async()=>new Response('not an image')),/未取得/);
});
test('remove promotional edges and reject a central price tag',()=>{
  const crop=safeFrame([{text:'¥29.9',x:.1,y:.89,width:.2,height:.05},{text:'赠',x:.18,y:.54,width:.05,height:.04}]);
  assert.ok(crop.x>.23 && crop.h<.89);
  assert.throws(()=>safeFrame([{text:'秒杀',x:.45,y:.46,height:.03,width:.2}]),/中央/);
});
test('motion follows the script, not a uniform set of picture movements',()=>{
  const s={productLabel:product.name,caption:'手背碰到杯子。',key:'beat1'};
  assert.equal(shotDesign(s).room,'low');
  assert.equal(shotDesign({...s,caption:'抬手比划高度'}).room,'high');
  assert.equal(shotDesign({...s,caption:'改放抽屉'}).room,'drawer');
  assert.equal(shotDesign({...s,productLabel:'随行杯'}).room,'');
});
test('Seedance requests contain only scene text and keep authorization off the file download',async()=>{
  const request=sceneRequest({shots:{middle:{duration:6.2,direction:'侧拍小厨房',narration:'试试 https://example.org/a',evidence:'本地证据',pictureName:'photo.jpg'}}},'middle','model');
  assert.equal(request.duration,7);
  assert.doesNotMatch(JSON.stringify(request),/example.org|本地证据|photo.jpg/);
  let count=0;
  const bytes=await generateScene(request,{key:'mock',wait:async()=>{},transport:async(u,opt)=>{
    count++;
    if(count===4){
      assert.equal(opt.headers,undefined);
      return new Response('mockmp4');
    }
    assert.equal(opt.headers.Authorization,'Bearer mock');
    if(count===1){assert.equal(opt.method,'POST');return Response.json({id:'test-job'});}
    return Response.json(count===2?{status:'running'}:{status:'succeeded',content:{video_url:'https://cdn.volces.com/demo.mp4'}});
  }});
  assert.equal(bytes.toString(),'mockmp4');
  assert.equal(count,4);
});
test('paid scene runs require an explicit count, ordinary upload cannot fake preview provenance',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'auto-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const service=createVideoProduction({directory});
  const d=await service.previewQuick('example',{},product,[]);
  const p=d.concepts[0].plan;
  await assert.rejects(service.startQuick('example',{concept:0,previewToken:d.previewToken,shots:p.shots,order:p.order,motion:'seedance'},product),/确认/);
  await assert.rejects(service.upload('example',new URLSearchParams('kind=image&name=a.jpg&rights=preview'),Buffer.from('bad')),/授权/);
});
