// Only the story pattern travels across products. Concrete staging lives in the
// seven shots, so a retelling can change the cast, props and product evidence.
export const storyCards=[
  {id:'mistake',title:'误会反转',example:'第二顶呢？',product:'双面针织帽',visual:'orbit',
    hook:'明明只有一件，怎么被数成了两件？',goal:'主角急着出发，只想带一件。',
    conflict:'行李箱看见两张不同的照片，卡住拉链不放行。',
    turn:'让观众在同一件商品上认出两张照片的线索，解开误会。',
    payoff:'行李箱悄悄吞回罚单，自己拉上拉链。',sound:'用两次拉链声表现阻拦和放行。'},
  {id:'voice',title:'隐藏视角',example:'别敲了！',product:'手电筒',visual:'unbox',
    hook:'刚才是谁在说话？',goal:'藏在角落的小角色想被发现。',
    conflict:'听得见声音，却找不到它的位置。',
    turn:'用商品的实际用法或可见细节，揭开说话者的身份。',
    payoff:'回到开场机位，同一声音再次响起，这次观众知道是谁了。',sound:'声音先于角色出现，揭晓时留一拍。'},
  {id:'share',title:'夸张争抢',example:'一人一份',product:'猫耳朵零食',visual:'burst',
    hook:'说好一人一份，为什么还要换位置？',goal:'两边都想要眼前这件商品。',
    conflict:'近景看着公平，拉开才发现两份差得很远。',
    turn:'让商品和参照物同框，揭晓谁拿到了更想要的那份。',
    payoff:'对方嘴上答应，却把转盘转了半圈。',sound:'分配时郑重，转盘停下时打破安静。'}
];
export const storyById=id=>storyCards.find(c=>c.id===id);
export const suggestedStory=kind=>kind==='hat'?'mistake':['snack','food'].includes(kind)?'share':'voice';
export const storyOrigin={preset:'剧情模板',review:'视觉核对稿',legacy:'原片故事',inferred:'按镜头推断'};
export const storyFields=['title','hook','goal','conflict','turn','payoff','sound'];
export function storyCard(source,values){
  const fields=Object.fromEntries(storyFields.map(k=>[k,typeof values[k]==='string'?values[k].replace(/[<>\p{Cc}]/gu,' ').trim().slice(0,k==='title'?48:240):'']));
  return {v:1,source,...fields};
}
export const storyText=card=>[card.goal,card.conflict,card.turn,card.payoff].filter(Boolean).join(' ');
export function archiveStory(a){
  if(!a||a.caseId==='sample')return;
  if(a.storyCard)return a.storyCard;
  if(a.caseId==='film'||!(a.story||a.turn||a.goal||a.conflict||a.payoff))return;
  return storyCard('review',{...a,turn:a.turn||a.story});
}
export function storySummary(card,h){
  if(!card)return '';
  const fields=[['目的',card.goal],['阻碍',card.conflict],['商品作用',card.turn],['结尾回扣',card.payoff],['声音',card.sound]];
  return '<div class="story-summary"><b>'+h(card.hook||card.title)+'</b><small>'+h(storyOrigin[card.source])+'</small><dl>'+
    fields.filter(([,v])=>v).map(([k,v])=>'<dt>'+k+'</dt><dd>'+h(v)+'</dd>').join('')+'</dl></div>';
}

// Keep the proof schedule, six-second reveal, product side and camera boundaries
// chosen by creativeScene. Visual-only requests never pass through this path.
export function stageStory(scene,id,{subject,sides,mode}){
  const spec=storyById(id);
  if(!spec)throw Error('故事卡已变化，请重新选择剧情或仅用视觉模板。');
  const {shots,fit,template}=scene;
  const wearing=['face','half'].includes(mode);
  const card=storyCard('preset',spec);
  const frame=(n,direction,narration)=>{
    const s=shots[n];
    if(direction&&s.source!=='proof')s.direction=direction;
    if(narration)s.narration=narration;
  };
  const show=(props,line)=>{
    const first=shots[0].direction;
    // Give the selected visual its own job in the reveal.
    const reveal=template.id==='unbox'?'道具箱打开，'+props+'在'+subject+'后方迅速落位，商品留在前景。':
      template.id==='orbit'?first+props+'环绕外缘，不挡商品正面。':
      props+'在'+subject+'周围前后错开，定格后让开正面。';
    frame(1,reveal,line);
  };
  let title=spec.example,setting=scene.setting,turn=5;
  if(id==='mistake'){
    const double=fit.kind==='hat'&&sides;
    setting='旅行收拾台，左侧一只会动的行李箱，前景保留商品，侧光固定。';
    frame(0,'行李箱的拉链突然卡住，弹出两张背面朝上的相纸。','多了一件！');
    show('两张相纸',double?'我就带了一顶。':'可我只带了一件。');
    if(double){
      frame(2,wearing?'匹配剪切到同一个人已戴好另一面的针织帽，旁边的相纸停在帽沿高度。':'匹配切到同一顶针织帽的另一面实图，相纸边缘对准帽沿。','那照片里这顶呢？');
      frame(3,'沿这一面的图案移到帽沿，两张相纸的边框贴合在同一处。','你再看一眼帽沿。');
      frame(4,'镜头拉远，另一面完整露出，两张相纸合成一张，始终只见一顶帽子。','翻过来，还是它。');
      card.turn='同一顶帽子用两面实图匹配剪辑，解开两张照片的误会。';
    }else{
      title='多出来的那一件';
      frame(2,sides?null:'前景只见一件商品，两张照片分别框住局部和全貌。','这两张怎么解释？');
      frame(3,null,'先看近的这张。');
      frame(4,null,'再看看旁边那张。');
      card.turn='把局部与全貌对齐。照片角度不同，拍的是同一件。';
      turn=6;
    }
    frame(5,'局部相框缩回完整轮廓，镜头里只剩一件商品。',double?'那我可以走了吧？':'凑近拍的，也是它。');
    frame(6,'回到收拾台，行李箱吞回无字罚单，拉链合拢，商品正面停稳。','好吧，算我数错了。');
  }
  if(id==='voice'){
    const torch=fit.kind==='torch';
    if(torch){
      setting='键盘靠桌面后沿，前景摆关着的手电。两镜照明用同一机位和曝光。';
      frame(0,'从桌面仰视空格键下沿，按键像屋顶一样震动。','别敲了！');
      show('键帽形纸片','谁在说话？');
      frame(2,'配件盘有一个空位，镜头移到键盘下沿的暗缝，手电还关着。','往下，再往下。');
      frame(3,null,'等一下，先别动。');
      frame(4,null,'对，就是我。');
      frame(5,'配件盘的空位多了一颗螺丝，手电关好放回键盘旁。','总算找到你了。');
      frame(6,'回到键盘下沿，螺丝已归位，空格键又弹了一下，前景留着手电。','这回行了。');
      card.turn='固定曝光实拍，用本款手电扫过键盘下沿，让观众看清说话的是螺丝。';
    }else{
      title='谁在叫我？';
      frame(0,'一小角彩纸在画面边缘发抖，镜头低到几乎贴住台面。','往这边看！');
      show('两片彩纸','谁在叫我？');
      frame(2,sides?null:'彩纸遮住镜头一角，商品局部从缝隙间露出。','近一点。');
      frame(5,'镜头退回商品正面，彩纸向两边让开，声音正从商品这边传来。','原来是你啊。');
      frame(6,'回到台面低机位，商品前的两片彩纸顺着声音一颤。','这次看见我了吧？');
      turn=6;
    }
  }
  if(id==='share'){
    const snack=fit.kind==='snack';
    setting=scene.setting+' 旁边放一个带两个托盘的转台。';
    frame(0,'两个一样的空托盘同时落在转台两边。','一人一份啊。');
    show(snack?'螺旋纸带':'两条彩带','你可得分公平点。');
    if(snack){
      frame(2,'镜头推向包装上的螺旋图案，圆盘边缘占满镜头。','先给你挑一个。');
      frame(3,null,'这份给你。');
      frame(4,'从实拍定格切到转台全景，另一边托盘里的同款整袋包装露出正面。','这份归我。');
      frame(5,'整袋留在远端，转台边缘轻轻一动。','行，我没意见。');
      card.turn='由一片的实拍微距切回包装全貌，揭开一片和一袋的差别。';
    }else{
      frame(2,sides?null:'左边托盘的彩带结占满画面，商品轮廓在后方。','先看看你那份。');
      frame(5,'镜头拉开，一边只有装饰彩带，另一边是整件商品。','我拿彩带，你拿它？');
      turn=6;
    }
    frame(6,'转盘突然转了半圈，整件商品停到近处，正面朝向镜头。','哎，怎么换了？');
  }
  scene.storyCard=card;
  scene.storyTurn=turn;
  scene.title=title;
  scene.setting=setting;
  scene.promise=card.hook;
  shots.forEach((s,i)=>{
    s.purpose=i===turn-1?'商品推动反转':['抛出问题','商品入场','建立冲突','寻找线索','解开疑问','人物反应','回应开头'][i];
    if(s.source!=='proof')s.camera=template.id==='unbox'&&[0,1,6].includes(i)?'固定':
      /推向|靠近/.test(s.direction)?'缓推':/退回|拉远|拉开/.test(s.direction)?'拉远':'固定';
  });
  return scene;
}
