import test from 'node:test';
import assert from 'node:assert/strict';
import {creativeHome,matchingTemplate,renderAds} from '../dist/creative-picker.js';
import {replicaDefaults,replicaPlan,templateSound,replicaBoard} from '../dist/replica-plan.js';
import {directReplica} from '../server/replica-director.js';
import {reusablePost} from '../server/film-stories.js';

const ad={id:'123456789012',caseId:'option1',version:'one',ranges:[[1,4],[6,11]],
  title:'桌面寻物',story:'找到自己的保温杯',productOnly:true,completeAd:true,sourceLabel:'保温杯',
  shots:[
    {start:1,end:3.9,first:0,last:5,action:'推近保温杯',camera:'桌面俯拍',delivery:'旁白',dialogue:'我的保温杯呢？'},
    {start:6,end:10.9,first:6,last:10,action:'一只手拿起保温杯',dialogue:''}
  ]};
const image={kind:'image',id:'pic',category:'白底图',profile:{usable:true,model:true},rights:'owned'};
const name='迷你手电';
test('用整条广告换品，保留分镜时长、口播位置和语气，不需要故事或效果选项',()=>{
  const plan=replicaPlan(ad,{mode:'product'},image,{label:name});
  const board=replicaBoard(plan,[image]);
  assert.equal(plan.total,8);
  assert.equal(plan.storyCard,undefined);
  assert.deepEqual(board.rows.map(r=>[r.start,r.end,r.line]),[[0,3,'我的迷你手电呢？'],[3,8,'']]);
  assert.equal(plan.replica.post.mode,'voice');
  assert.match(board.shoot.groups[0].prompt,/一只手拿起迷你手电/);
  assert.doesNotMatch(board.shoot.groups[0].prompt,/保温杯/);
  assert.equal(ad.shots[0].dialogue,'我的保温杯呢？');
});
test('验收片仅在选中后带入原有台词，无口播时留空，音效不变',()=>{
  const base=replicaDefaults(ad,name);
  const post=templateSound(ad,base,name);
  const film={caseId:'film',post:reusablePost(post)};
  assert.equal(film.post.shots[0].line,'');
  const review={product:name,shots:[{dialogue:'我的迷你手电呢？'},{}]};
  const adapted=templateSound(film,base,'杯子',review);
  assert.deepEqual(adapted.shots[0],{...post.shots[0],line:'我的杯子呢？'});
  assert.equal(film.post.shots[0].line,'');
  film.post.mode='sync';
  assert.equal(templateSound(film,base,'超长商品称呼超过对镜口播镜头时长的上限',review).mode,'voice');
  film.post.mode='none';
  assert.deepEqual(templateSound(film,base,'杯子',review).shots.map(s=>s.line),['','']);
});
test('微调只读当前口播并保留留白、配音方式、配乐及剪辑点',async()=>{
  const post=templateSound(ad,replicaDefaults(ad,name),name);
  post.shots[0].line='谁拿走了我的手电？';
  const opts={confirm:true,label:name,post};
  const transport=async(_,req)=>{
    const context=JSON.parse(JSON.parse(req.body).messages[1].content);
    assert.equal(context.storyCard,undefined);
    assert.equal(context.shots[0].dialogue,post.shots[0].line);
    return Response.json({choices:[{message:{content:JSON.stringify({
      music:'chase',mode:'sync',shots:[{i:0,line:'谁拿了我的手电？',direction:'推近手电',join:'flash'},
        {i:1,line:'模型多加的口播',direction:'握稳筒身'}]})}}]});
  };
  const {post:edited,directions}=await directReplica(ad,{name},opts,{key:'test',transport});
  assert.deepEqual(edited,{...post,shots:[{...post.shots[0],line:'谁拿了我的手电？'},post.shots[1]]});
  assert.deepEqual(directions,['推近手电','握稳筒身']);
  await assert.rejects(directReplica(ad,{name},{...opts,post:{...post,shots:[]}},{key:'test',transport}),/镜头数量/);
});
test('成片卡片带上精确版本和商品，需实拍的档案仅可查看',()=>{
  const item={...ad,seconds:8,steps:['发现','取走'],count:2,spoken:true};
  const markup=renderAds({ads:[item]},'a&b');
  assert.match(markup,/version=one&amp;task=a%26b/);
  assert.match(markup,/有口播，可修改/);
  assert.doesNotMatch(markup,/七镜|故事卡|视觉模板/);
  assert.doesNotMatch(renderAds({ads:[{...item,caseId:'film',archiveOnly:true}]}),/\/replica\?/);
});

test('内容创作首页只显示广告模板和作品，保留商品与其他方式的独立入口',()=>{
  const task={id:'product 1'};
  const html=creativeHome(task,[{...task,label:'手电筒',name:'手电筒 <蓝色>',platform:'抖音'}],()=> '');
  assert.match(html,/data-creative-home/);
  assert.match(html,/data-tab="templates" aria-pressed="true"/);
  assert.match(html,/data-works hidden/);
  assert.match(html,/手电筒 &lt;蓝色&gt;/);
  assert.match(html,/product%201&setup=1#briefs/);
  assert.match(html,/product%201&library=1#briefs/);
  assert.equal((html.match(/其他创作方式/g)||[]).length,1);
  assert.doesNotMatch(html,/创作设置|分镜|跟拍|原创编导|故事卡|data-brief-go/);
});
test('同一作品只恢复匹配的可用版本，镜头定位与记录链接对应所选成片',()=>{
  const film={id:'source',caseId:'film',version:'accepted',title:'车窗反转',count:2,seconds:6,steps:['靠近','取走'],frames:[1.5,4.5]};
  const stale={...film,version:'old'};
  for(const other of [stale,{...film,id:'different'},{...film,caseId:'other'}]){
    assert.equal(matchingTemplate([film],other),undefined);
  }
  assert.equal(matchingTemplate([{...film,archiveOnly:true}],film),undefined);
  const home=renderAds({ads:[film]},'target',stale);
  assert.doesNotMatch(home,/继续制作|resume=1/);
  assert.match(home,/data-cue="4.5"/);
  assert.match(home,/source\/versions\/accepted\/cut1.jpg/);
  assert.match(home,/task=source&amp;stage=versions&amp;version=accepted/);
  assert.match(renderAds({ads:[film]},'target',film),/task=target&amp;resume=1/);
});
