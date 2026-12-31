import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {creativePotential,selectionStory} from '../dist/creative-potential.js';
import {planBuyinSearch,rankBuyinProducts} from '../server/buyin-ranking.js';
import {captureWechat} from '../server/wechat-catalog.js';
import {createScripts} from '../server/video-director.js';
import {buildBoard} from '../dist/ai-board.js';
import {addSelected} from '../dist/model.js';

const base={price:12,monthly:'890',shopScore:95,pageCommission:10,canAdd:true,imageUrl:'https://img.example.org/a.jpg'};
const cards=['普通商品','秋冬户外双面针织帽','高亮迷你户外手电筒','便携香氛护手油','桌面手机壳'].map((title,index)=>({...base,title,productId:String(900000+index)}));
const plan=overrides=>planBuyinSearch({direction:'好物',...overrides});
const rank=overrides=>rankBuyinProducts(cards,plan(overrides));

test('创意潜力只取商品线索，主图和实拍成本可解释，互动和成交不改变结果',()=>{
  const known=creativePotential(cards[1]);
  const changed=creativePotential({...cards[1],monthly:'999万',shopScore:0,roi:183,views:500,deal:200});
  assert.deepEqual(known,changed);
  assert.equal(known.points.reduce((sum,p)=>sum+p.score,0),known.score);
  assert.equal(known.points.reduce((sum,p)=>sum+p.max,0),100);
  assert.equal(known.level,'high');
  assert.equal(known.templateId,'mirror');
  assert.ok(known.score>creativePotential(cards[0]).score);
  assert.equal(known.score-creativePotential({...cards[1],imageUrl:''}).score,12);
  assert.match(known.points.at(-1).reason,/双面图/);
  assert.ok(known.score<100);
  assert.equal(rank().candidates[0].strategy.appeal.score,null);
});

test('默认门槛和权重为零，手动启用后才筛除或加分，创意分与互动分独立',()=>{
  const result=rank();
  assert.deepEqual(result,rank({creativeWeight:0,minCreative:0}));
  assert.equal(result.candidates[0].title,cards[0].title);
  assert.ok(!Object.hasOwn(result.candidates[0].breakdown,'创意潜力'));
  const tuned=rank({creativeWeight:'20',minCreative:75});
  assert.ok(tuned.summary.creativeExcluded>0);
  assert.equal(tuned.summary.passed+tuned.summary.creativeExcluded,cards.length);
  assert.equal(tuned.candidates[0].strategy.creative.level,'high');
  for(const card of tuned.candidates){
    assert.equal(card.breakdown.创意潜力,20*card.strategy.creative.score/100);
    assert.equal(card.strategy.production.seconds,35);
    assert.equal(card.strategy.production.templateId,card.strategy.creative.templateId);
    assert.ok(!card.strategy.production.scenes);
  }
  assert.throws(()=>plan({creativeWeight:21}),/阈值/);
  assert.throws(()=>plan({minCreative:101}),/阈值/);
  assert.throws(()=>plan({minCreative:-1}),/阈值/);
  const top=addSelected([],result.candidates,true);
  assert.equal(top.added,3);
  top.products[0].outOfPool=true;
  assert.equal(addSelected(top.products,result.candidates,true).added,0);
  assert.equal(addSelected(top.products,[result.candidates[3]]).added,1);
});

test('历史选品和新分镜共用七镜时间轴，广告前缀不进入短名，不篡改旧记录',async()=>{
  const titles=['【40包】香脆干脆面零食','千层巧克力脆皮麻薯零食','【72小时留香】试用香水',
    '【买一送一】抗菌牙膏','【建议拍三件】纸巾','锅底黑垢清洁剂','抽绳垃圾袋','户外照明灯','秋冬双面针织帽子手套','手电筒','西梅干','悬挂式抽纸'];
  const legacy={production:{pitch:'旧版',scenes:['甲','乙','丙']}};
  for(const title of titles){
    const card={title,strategy:legacy};
    const {timeline,title:topic,seconds}=selectionStory(card);
    assert.equal(seconds,35);
    assert.equal(timeline.length,7);
    assert.equal(timeline[1].end,6);
    assert.equal(timeline.at(-1).end,35);
    assert.equal(legacy.production.scenes.length,3);
    const draft=await createScripts({name:title},[],{route:'creative',seconds:35,casting:{mode:'product'}},[]);
    const board=buildBoard(draft.concepts[0],[],draft.structure);
    assert.equal(topic,board.title);
    assert.deepEqual(board.issues,[],title);
    assert.deepEqual(timeline.map(s=>[s.from,s.end,s.narration]),board.rows.map(r=>[r.start,r.end,r.line]));
  }
});

test('视频号与抖音共享创意筛选，保留视频号店铺分、原图线索和禁止橱窗约束',()=>{
  const store=[];
  const result=captureWechat({capture:row=>store.push(row)},{runId:randomUUID(),query:{keyword:'好物'},
    cards:cards.map((c,i)=>({...c,imageUrl:'https://cdn.qq.com/item.jpg',shopScore:4.8,showcaseStatus:i===2?'不可加橱窗':'可加橱窗'})),
    conditions:{minCreative:75,creativeWeight:7}});
  assert.equal(store.length,1);
  assert.equal(store[0].observations.length,cards.length);
  assert.ok(result.candidates.length>0);
  assert.equal(result.summary.rejected,1);
  assert.ok(result.summary.creativeExcluded>0);
  const row=result.candidates[0];
  const product=addSelected([],[row],true).products[0];
  assert.deepEqual(creativePotential(product),row.strategy.creative);
  assert.equal(row.breakdown.店铺,row.shopScore*3);
});
