export function ideas(product, profile={}) {
  const title=String(product.name||'');
  const raw=title.replace(/[【\[][^】\]]*(?:建议拍|拍一|买.{1,3}送|发[一二三四五六七八九十\d]|到手|优惠|活动|正品|清仓|立减|限时|元|\d+(?:包|件|小时|斤|盒|抽|张))[^】\]]*[】\]]/gu,'');
  const name=(raw||title).replace(/[【】（）]/g,' ').trim();
  const format=productFormat(name);
  const item=name.match(/悬挂抽纸|悬挂式抽纸|垃圾袋|抽绳袋|西梅干|抽纸|卷纸|卫生纸|湿巾|清洁剂|油污净|干洗剂|洗衣凝珠|收纳盒|收纳袋|露营灯|手电灯|随行杯|修剪器|收纳架|马甲|面膜|洗衣液|纸巾|咖啡|坚果|腰果|卫生巾|香水|精华液|眼线胶笔|眼线笔|睫毛膏|睫毛书|染眉膏|眉笔|粉扑|定妆喷雾|唇膏|口红|面霜|牙膏|牙刷|洗发水|护发素|护手霜|精油|干脆面|手抓饼|巧克力|饼干|面包|麻薯|年糕|零食|煎饼|奶酪|汤圆|蛋挞|花生|毛线帽|围巾|卫衣|帽子|渔夫帽|羊毛衫|打底衫|保暖内衣|内衣|T恤|休闲裤|阔腿裤|外套|夹克|充电宝|耳机|音箱|键盘|电风扇|风扇|手机支架|太阳能灯|应急照明灯|头灯|灯串|补光灯|耳罩|加湿器|红包袋|贴纸|手机保护套|保护壳|双眼皮贴|高光棒|腮红|染发膏|足贴|双面绒|净齿牙膏|湿厕纸|暖宝宝|百合粉|祛痘膏|甲醛自测仪|酸辣粉|调味料|自测仪|对联|洗碗巾|除尘手套|辣椒酱|泡脚液|枸杞|自热贴/i)?.[0];
  const prefix=item?name.slice(0,name.indexOf(item)):'';
  const noisy=/[\d一二三四五六七八九十百千]+(?:层|件|包|提|卷|斤|套|片|抽|张|ml|克|元|小时)|促销|赠送|买.*送|拍.*发|祛痘|保健|健脾|提亮|养胃|抗老|美白|去污|防漏|防水|除菌|抗菌|保湿|美白|不掉色|不易破|免单|领券|包邮|最低/i;
  const short=item&&(prefix.length+item.length>16||noisy.test(prefix)?item:prefix+item);
  const fallback=(name.split(/[\s\d]/)[0]||name).slice(0,16);
  const label=profile.label||format?.label||short||(!noisy.test(fallback)&&fallback)||'商品';
  const type = profile.type || format?.type || item || label;
  const scene = profile.scene || format?.scene || (/纸巾|抽纸/.test(type)?'洗手台收纳':/西梅干|坚果|咖啡/.test(type)?'办公室零食':'日常使用');
  const focus=/针织帽/.test(label+type)?'针织帽':type;
  const specific=/双面|两面戴/.test(name)&&focus==='针织帽'?'双面针织帽':focus;
  return {label,type,scene,focus,specific,queries:[specific!==focus?label.replace(/针织帽(?:和手套)?/,specific):label,
    specific+' 好物分享',focus+' '+scene,specific+' '+(profile.question || (specific!==focus?'两面试戴':format?.question) || '怎么选'),focus+' 开箱测评'].map(x=>x.slice(0,60))};
}

const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const motifs=[
  ['布景变化',/开箱换景|开箱变景|一键开箱|unbox.*room/],['分层',/分层|爆炸图|飞溅|splash|exploded/],
  ['镜像',/镜中|镜像|镜子|倒影/],['尺度',/巨物|微缩|微型|错视|错觉|巨大/],['倒放',/倒放|逆转|倒流/],
  ['物体角色化',/定格|逐帧|拟人/],['时间暂停',/悬浮|子弹时间|静止|漂浮|离手|环绕|floating|orbit/],['转场',/变装|转场|遮挡|摇一摇|变身|变出/],
  ['剧情',/反转|喜剧|剧情|误会|悬念|短剧|搞笑|脑洞/],['微距',/微距|特写|超近景|微观/],['节拍',/解压|asmr|音效/],
  ['投影',/光影|影子|投影/],['摄影',/扫光|控光|布光|光绘|延时摄影|慢动作|一镜到底|首尾帧|裸眼3d|破框|匹配剪辑/],
  ['特效',/原料.{0,6}成品|卡点|动效|特效|错位|穿越|越界|摇盒|定机位|超现实|拆解开头/]
];
const adHints=/ai(product)?(ad|commercial|video)|创意广告|产品广告|创意带货|品牌短片|产品短片|ai广告|aigc广告|爆款开头|广告片|概念广告|广告大片|ai带货|tvc|产品拍摄|创意短片|摄影教学/;

export function rank(work,info,now=Date.now(),purpose='product'){
  const title=normalize(work.title),label=normalize(info.label),type=normalize(info.focus||info.type);
  const terms=[];
  let relevance=0,mechanism='';
  if(purpose==='creative'){
    for(const [label,motif] of motifs){
      const word=title.match(motif)?.[0];
      if(word){terms.push(word);mechanism||=label;}
    }
    const broad=title.match(adHints)?.[0];
    const same=type.length>=2&&(title.includes(type)||type==='针织帽'&&/帽子|毛线帽|冷帽/.test(title));
    // A named technique matters more than a generic advertising hashtag.
    relevance=Math.min(3,terms.length)*6+(broad?3:0)+(same?(terms.length?3:1):0);
    if(broad)terms.push(broad);
    if(same)terms.push('同品类');
  }else{
    // Never split a model number into fragments. A type hit outranks popularity.
    const category=type.length>=2&&title.includes(type);
    const exact=label.length>1&&title.includes(label);
    const model=label.match(/[a-z]*\d{3,}[a-z\d-]*/)?.[0];
    const matchesModel=model&&new RegExp('(?:^|[^a-z0-9])'+model+'(?![a-z0-9])').test(title);
    const special=normalize(info.specific);
    if(exact){terms.push(info.label);relevance=14;}
    else if(category){terms.push(info.focus||info.type);relevance=8;}
    else if(type==='针织帽'&&/毛线帽|针织冷帽|帽子/.test(title)){terms.push('帽类');relevance=5;}
    else if(type==='手电筒'&&/手电|电筒/.test(title)){terms.push('手电');relevance=5;}
    if(!exact&&matchesModel){terms.push(model);relevance+=category?4:1;}
    if(special&&special!==type&&title.includes(special)){terms.push(info.specific);relevance+=4;}
  }
  const age=now/1000-work.publishedAt;
  const recent=work.publishedAt&&age>=0&&age<=90*86400;
  const heat=Math.log10(1+Math.max(0,Number(work.counts?.likes)||0)+3*Math.max(0,Number(work.counts?.comments)||0));
  return {...(mechanism?{mechanism}:{}),score:relevance+(recent?0.75:0)+Math.min(3,heat/2),
    reason:[terms.length?(purpose==='creative'?'创意线索 ':'标题命中 ')+terms.join('、'):'标题相关性待核对',recent?'近 90 天发布':'',heat?'有互动记录':''].filter(Boolean).join(' · ')};
}

// Only diversify recommended creative results. Users can still explicitly
// order every candidate by engagement and inspect every original record.
export function recommendWorks(items,info,purpose,now=Date.now()){
  const scored=items.map(work=>({work,...rank(work,info,now,purpose)})).sort((a,b)=>b.score-a.score);
  if(purpose==='creative'){
    const seen=new Map();
    for(const row of scored){
      if(!row.mechanism)continue;
      const repeats=seen.get(row.mechanism)||0;
      row.score-=Math.min(3,repeats)*1.5;
      seen.set(row.mechanism,repeats+1);
    }
    scored.sort((a,b)=>b.score-a.score);
  }
  return scored.map(r=>r.work);
}

export function mainWork(task, references, history){
  const list=references.filter(r=>r.taskId===task.id);
  if(task.mainId!==undefined) return list.find(r=>r.id===task.mainId);
  const adopted=list.filter(r=>r.selected);
  return adopted.length===1?adopted[0]:list.find(r=>r.id===history?.referenceId);
}


// Suggested topics only. Never treat titles or image text as verified benefits.
const formats=[
  [/手电筒/,'手电筒','夜间找钥匙','照近处还是看远处？','夜间回家的门口，钥匙和锁孔在同一侧。',
    ['钥匙掉台阶上了，先照哪儿？','手电筒，越亮越好吗？'],
    ['先看手电筒','先贴着地面照，找找台阶缝里的反光。','中景，门边出现钥匙和手电筒，光束不对人。'],
    ['单手操作','捡起钥匙，再把光移到门锁上。','近景，一手持钥匙，另一手握住筒身，不虚构按键位置。'],
    ['回应开场','能看清锁孔，才不用摸黑试半天。','固定拍钥匙对准锁孔，效果以实拍为准。'],'补拍同一曝光下的照明实测，别用模拟光束证明亮度'],
  [/针织帽.*手套|手套.*针织帽/,'针织帽和手套','冬日通勤','图里两件都包含吗？','冬日门厅，围巾、帽子和手套分开放置。',
    ['这顶帽子，配哪副手套？','一身黑，怎么搭才有亮点？'],
    ['看配色','把针织帽放在黑外套的领口旁边。','中景，沿主图帽子轮廓缓推，避开人物正脸。'],
    ['看手套','再拿两副手套，一副配帽子，一副配外套。','近景，框住画面里的手套，保留原有配色。'],
    ['回应搭配','想让帽子抢眼，就选跟外套同色的手套。','回到搭配全貌，不增加赠品。'],'确认各选项的实际件数，商家模特图不默认用于人物生成'],
  [/护手油|手部精粹油/,'护手油','办公桌手部护理','选哪一瓶？','窗边办公桌，单瓶直立，侧光照在瓶身。',
    ['护手油放哪儿才记得用？','买了护手油，又忘在包底了？'],
    ['忘记取用','包里一堆东西，找支笔都得翻半天。','俯拍打开的通勤包，手指拨开笔袋。'],
    ['换个位置','不如把护手油放到桌上的笔筒旁。','近景，把单瓶护手油立在笔筒旁，远离桌沿。'],
    ['回应开场','下次伸手拿笔，就能想起照顾一下手。','固定拍拿笔时手停在瓶边，不做功效对比。'],'补一张单瓶干净图，肤感和功效不由图片推断'],
  [/手机壳/,'手机壳','换壳前核对机型','镜头开孔合适吗？','浅灰桌面，手机壳背面朝上。',
    ['这块大开孔，适合你的手机吗？','挑手机壳，别只看颜色。'],
    ['看开孔','先看手机壳顶部的镜头开孔。','特写，沿主图顶部开孔横移，保持轮廓不变。'],
    ['核对型号','再去手机设置里确认完整机型。','正面固定展示外框，机型文字后期加。'],
    ['选版本','下单时，把型号后缀也对一遍。','拉回手机壳全貌，不凭空装上手机。'],'补同型号装机实拍，确认开孔与按键'],
  [/锅底.*(?:黑垢|除垢|清洁剂)/,'锅底清洁剂','厨房清洁前检查','自家锅底适用吗？','干燥厨房台面，锅具与密封产品并排。',
    ['锅底发黑，先别急着刷。','你的锅底是什么材质？'],
    ['检查锅底','先确认锅底材质，有没有涂层。','俯拍锅底与未开启的清洁剂，不涂抹。'],
    ['看说明','再看这款清洁剂标注的适用范围。','近景，清洁剂正面缓推，说明文字不重绘。'],
    ['购买判断','拿不准的锅具，先问清楚再买。','固定产品全貌，不生成清洁前后对比。'],'去污效果只用同机位真实拍摄，先核实适用材质'],
  [/猫耳朵.*(?:零食|酥脆)|老面猫耳朵/,'猫耳朵零食','下午茶','选什么口味和份量？','暖色木桌，浅色碟子和零食袋同框。',
    ['一圈一圈的，你吃过吗？','下午茶，想起了猫耳朵。'],
    ['看纹路','看这圈圈纹路，原来是猫耳朵零食。','微距，推近画面中一片零食的螺旋纹，不出现人脸。'],
    ['挑口味','想吃哪种口味，先对照包装。','近景，移向包装正面，不编造配料和口感。'],
    ['看分量','自己吃还是分着吃？看清每袋净含量。','拉回商品包装，不重复海报促销信息。'],'补拍真实开袋，不能用合成咀嚼声冒充试吃']
];

export function productFormat(name){
  const found=formats.find(([pattern])=>pattern.test(name));
  if(!found)return null;
  const [,type,scene,question,setting,hooks,...rest]=found;
  const extra=rest.pop();
  const prefix=name.match(/微笑鲨\s*5003|澎湃力量|驯鹿7号|老面(?=猫耳朵)|润养手甲/)?.[0]||'';
  return {type,label:prefix+type,scene,question,setting,hooks,rows:rest,extra};
}
