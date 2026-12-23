export function ideas(product, profile={}) {
  const name = product.name.replace(/[【】（）]/g,' ').trim();
  const format=productFormat(name);
  const item = name.match(/悬挂抽纸|西梅干|抽纸|收纳盒|收纳袋|露营灯|随行杯|修剪器|收纳架|马甲|面膜|洗衣液|纸巾|咖啡|坚果/)?.[0];
  const label = profile.label || format?.label || (item ? name.slice(0,name.indexOf(item)+item.length) : name.split(/[\s\d]/)[0]).slice(0,16) || name.slice(0,12);
  const type = profile.type || format?.type || item || label;
  const scene = profile.scene || format?.scene || (/纸巾|抽纸/.test(type)?'洗手台收纳':/西梅干|坚果|咖啡/.test(type)?'办公室零食':'日常使用');
  return {label,type,scene,queries:[label,type+' 好物分享',type+' '+scene,type+' '+(profile.question || format?.question || '怎么选'),type+' 开箱测评'].map(x=>x.slice(0,60))};
}

export function rank(work, info, now=Date.now()){
  const title=work.title.toLowerCase();
  const terms=[...new Set([info.type, ...info.label.match(/.{2}/gu)||[]])].filter(t=>title.includes(t.toLowerCase()));
  const recent=work.publishedAt && now/1000-work.publishedAt<=90*86400;
  const heat=Math.log10(1+(work.counts?.likes||0)+3*(work.counts?.comments||0));
  return {score:Math.min(4,terms.length)*3+(recent?4:0)+Math.min(5,heat),
    reason:[terms.length?'标题命中 '+terms.join('、'):'标题相关性待核对',recent?'近 90 天发布':'',heat?'有互动记录':''].filter(Boolean).join(' · ')};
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
