import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cardGallery,productPictures,gallery,productSource } from '../server/product-material.js';
import { createVideoProduction } from '../server/video-production.js';
import { ffmpegPath } from '../server/video-render.js';
import { near } from '../server/material-scan.js';
import { createScripts,referenceCues } from '../server/video-director.js';
import { buildBoard,boardText,boardHtml,matchPicture } from '../dist/ai-board.js';
import { mergeObservedImages } from '../browser-extension/observe-images.js';
import { readBuyinBrowserBatches } from '../server/buyin-snapshot.js';

const id='3465596642357579043';
const [a,b,c,d]=['a','b','c','d'].map(k=>'https://p3.ecombdimg.com/'+k);
const product={name:'维达悬挂抽纸',sourceProductId:id,buyinEvidence:{imageUrl:a,imageUrls:[b]}};
test('same ID gallery survives extension and snapshot, rejects unrelated cards and unsafe URLs',()=>{
  const imageUrls=cardGallery({images:[{url_list:[a,b]},{url_list:[b]},'http://p3.ecombdimg.com/c','https://other.test/d']});
  assert.deepEqual(imageUrls,[a,b]);
  const row={productId:id,title:product.name,imageUrl:a,imageUrls};
  const cards=mergeObservedImages([{productId:id,title:row.title}],[[row]]);
  const result=readBuyinBrowserBatches([{keyword:'纸',cards}],['纸'],'');
  assert.deepEqual(result.observations[0].imageUrls,[a,b]);
  assert.equal(productSource({...product,url:'https://haohuo.jinritemai.com/?product_id=123456789'}),null);
  assert.deepEqual(productSource({...product,market:{productId:'123456789',imageUrl:d}}).urls,[a,b]);
  const body={data:{product_id:id,product_info:{images:[b,c]}},recommend:[{productId:id,images:[d]}],
    other:{productId:'123456789',images:[a]}};
  const html='<script type="application/json">'+JSON.stringify(body)+'</script><img src="'+d+'">';
  assert.deepEqual(gallery(html,id),[b,c]);
  assert.deepEqual(gallery(html+'安全风险',id),[]);
});

test('with a live primary, keep scanning the detail gallery and tolerate an expired alternate',async()=>{
  const report={unavailable:0,candidates:0};
  const html='<script type="application/ld+json">'+JSON.stringify({'@type':'Product',productID:id,image:[b,c]})+'</script>';
  const transport=async url=>new Response(url===b?'expired':url.includes('jinritemai')?html:Buffer.from([255,216,255]));
  const items=[];
  for await(const item of productPictures(product,report,transport))items.push(item.origin);
  assert.deepEqual(items,['百应商品主图','商品详情图']);
  assert.equal(report.candidates,3);
  assert.equal(report.unavailable,1);
  assert.ok(near([120,10,8],[121,10,7]));
  assert.ok(!near([120,10,8],[120,10,80]));
});

test('concurrent rescans store distinct valid preview assets once and keep the storyboard',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'board-gallery-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const frame=async color=>(await promisify(execFile)(await ffmpegPath(),['-loglevel','error','-f','lavfi','-i',
    'color='+color+':s=360x360','-frames:v','1','-c:v','png','-f','image2pipe','-'],{encoding:'buffer'})).stdout;
  const red=await frame('red'),blue=await frame('blue');
  let count=0;
  async function *pictures(p,report){
    count++;
    for(const bytes of [red,blue,red,Buffer.from('invalid')]){
      report.candidates++;
      yield {bytes,productId:id,ext:'.png',origin:'同款商品图',host:'p3.ecombdimg.com'};
    }
  }
  const service=createVideoProduction({directory,pictures,vision:async()=>['商品全貌','使用场景'],reviewPicture:async()=>({screened:true})});
  const draft=await service.previewQuick('test',{},product,[]);
  const run=()=>service.collectPictures('test',product);
  const [r]=await Promise.all([run(),run()]);
  assert.equal(count,1);
  assert.deepEqual([r.added,r.duplicate,r.rejected],[2,1,1]);
  const again=await run();
  assert.equal(again.added,0);
  assert.equal(again.duplicate,3);
  const state=await service.summary('test',{},product);
  assert.equal(state.assets.length,2);
  assert.ok(state.assets.every(a=>a.rights==='preview'&&a.productId===id&&a.category));
  assert.equal(state.storyboard.previewToken,draft.previewToken);
  assert.equal(state.materialScan.revision,state.galleryRevision);
});

test('AI metadata, matching, edits, variants and safe export retain shot provenance',async()=>{
  const mediaAnalysis={windows:[{start:0,end:2.4,lines:['一提两提'],visual:'手持商品'}],scenes:[],duration:2.4,fullDuration:2.4};
  const cues=referenceCues(mediaAnalysis);
  assert.equal(cues[0].pace,'快切');
  assert.equal(cues[0].framing,'近景');
  const assets=['商品全貌','使用场景','包装细节'].map((category,i)=>({id:'img'+i,kind:'image',rights:'preview',category,name:'图片'+i}));
  assert.equal(matchPicture({narration:'站在桌边伸手'},assets).id,'img1');
  assert.equal(matchPicture({fact:true},assets).id,'img2');
  assert.equal(matchPicture({fact:true},[{...assets[2],conflict:'错品'},assets[0]]).id,'img0');
  const draft=await createScripts(product,assets,{useDeepSeek:true,seconds:30},[{mediaAnalysis}],{},async context=>{
    assert.equal(context.available[1].category,'使用场景');
    assert.doesNotMatch(JSON.stringify(context),/图片0|一提两提/);
    return [{title:'找挂点',promise:'看位置',hooks:['先找挂点','先试手势'],openings:[{framing:'中景',camera:'横移',direction:'手指向台面'}],
      body:[{line:'站在桌边伸手试一下',direction:'自然伸手停在桌边',camera:'未知参数'},{line:'伸手挡路就换位置'}]}];
  });
  const concept=draft.concepts[0],p=concept.plan;
  assert.equal(p.shots.middle.camera,'');
  assert.equal(p.shots.middle.pictureId,'img1');
  const board=v=>buildBoard(concept,assets,draft.structure,v);
  assert.match(board('A').rhythm,/2.4 秒/);
  assert.equal(board('A').rows[0].camera,'横移');
  assert.match(boardText(board('A')),/举起商品/);
  assert.equal(board('B').total,30);
  p.shots.middle.duration=4;
  p.shots.middle.direction='<b>自定动作</b>';
  const revised=board('B');
  assert.equal(revised.rows[2].start,p.shots.hookB.duration+4);
  assert.match(revised.rows[1].prompt,/自定动作/);
  assert.doesNotMatch(boardHtml(revised,'task'),/<b>自定动作/);
  assert.match(boardText(buildBoard(concept,[],draft.structure)),/未绑定画面/);
});
