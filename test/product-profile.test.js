import test from 'node:test';
import assert from 'node:assert/strict';
import {assessProduct, profileEntry} from '../dist/product-profile.js';

test('image evidence links to the original and ignores conflicts, alternates and non-images',()=>{
  const asset={id:'photo',kind:'image',profile:{spec:'280抽',words:['洗手台 客厅','不适用厨房','满减50元起']}};
  const other={kind:'image',profile:{spec:'300抽',words:['办公室 USB充电']}};
  const data=assessProduct({name:'【活动】无香悬挂抽纸'},[asset,{...other,alternate:true},{...other,conflict:'不同商品'},{...other,kind:'video'}]);
  assert.equal(data.imageCount,1);
  assert.deepEqual(data.clues.map(c=>[c.id,c.text]),[['photo','280抽']]);
  assert.deepEqual(data.contexts.map(c=>c.text),['洗手台','客厅']);
  assert.match(data.scene,/客厅/);
  assert.doesNotMatch(data.feature,/活动|280抽/);
  assert.ok(data.persona && data.audience && data.question);
});

test('variant clues stay separate from title, verified facts and hand-written notes',()=>{
  const saved={persona:'原备注',facts:[]};
  const assets=['30ml','50ml'].map(spec=>({kind:'image',id:spec,profile:{spec,words:[spec]}}));
  const product={name:'香氛护手油',profile:saved};
  const result=assessProduct(product,assets);
  assert.deepEqual(result.clues.map(c=>c.text),['30ml','50ml']);
  assert.doesNotMatch(result.feature,/ml/);
  assert.deepEqual(saved,{persona:'原备注',facts:[]});
  assert.notEqual(result.persona,assessProduct({name:'手电筒'}).persona);
});

test('unknown products show only available evidence',()=>{
  const result=assessProduct({name:'新款配件'});
  assert.equal(result.feature,'新款配件');
  assert.equal(result.persona,'');
  assert.equal(result.audience,'');
  assert.equal(result.scene,'');
});

test('defaults follow new evidence while legacy notes and intentional blanks survive',()=>{
  const assessment={scene:'书桌整理、宿舍'};
  const entry=saved=>profileEntry(saved,'scene',assessment);
  assert.equal(entry({}).value,assessment.scene);
  assert.equal(entry({scene:'原备注'}).value,'原备注');
  assert.equal(entry({scene:''}).value,assessment.scene);
  assert.equal(entry({scene:'书桌整理',manualFields:[]}).value,assessment.scene);
  assert.equal(entry({scene:'手动补充',manualFields:['scene']}).value,'手动补充');
  assert.equal(entry({scene:'',manualFields:['scene']}).value,'');
});
