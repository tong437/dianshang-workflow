// Classify the argument locally, separately from the sampled picture. A
// speaker can raise a problem while the screen is showing a product label.
const moves=[
  [/有没有发现|你是不是|是不是也|总是忘|容易长|越来.*越|最烦|怕.{0,5}[吗？]|头疼|困扰|怎么办|太挤/,'生活困扰'],
  [/一提.{0,6}[三四五六七]提|几提|多少包|数一数/,'数量设问'],
  [/真有|不相信|真的假的|到底|真的.*吗|值不值|是真是假/,'先质疑再验证'],
  [/实测|测一测|测试|试试看|洗完.{0,4}之后|湿水|揉搓|撕扯/,'展示验证过程'],
  [/配红|配黑|搭配|配色|同色|组合套装|配起来/,'先看搭配'],
  [/正面|侧面|转过来|上头|戴上|上手|试穿|上身/,'上身看细节'],
  [/跟.{0,12}不一样|和.{0,10}不太一样|区别|相比|比起|对比|反而|但是|可是/,'对比转折'],
  [/平时|平常|放口袋|放包里|出门|下班|回家|随身|用的时候/,'回到日常'],
  [/小黄车|点.*链接|下单|购物车|赶紧|价格|多少钱|多少块|这个价|囤货/,'给出选择条件'],
  [/感觉|舒服|闻|味道|氛围感|好看|复古|可爱|好用|摸起来/,'主观感受'],
  [/成分|材质|原料|灯芯|纯木浆|原生|铝合金|配料表|参数|规格/,'展示依据'],
  [/取出|打开|举起|涂在|推开|抽取|拉一下|拧开|单手|操作/,'动作先行']
];
export function intentOf(beat){
  const text=[beat.voice,beat.subtitle,beat.text,...(beat.lines||[]).filter(s=>!/^画面推测/.test(s))].join(' ');
  const caution=[/套装|组合|送手套|多个颜色|多款|正反两面|双面/.test(text)&&'款式',
    /毫升|抽装|[一二三四五六七八九十\d]+[包提层]|参数|灯芯|材质|原料|规格/.test(text)&&'规格',
    /持久|修护|滋润|保湿|吸收|不勒|射程|亮度|撕扯|湿水|韧性/.test(text)&&'效果',
    /优惠|价格|块钱|到手价|领券/.test(text)&&'报价'].filter(Boolean);
  return {intent:moves.find(([re])=>re.test(text))?.[1],caution};
}

export function boundary(ctx){
  const hints=ctx.context.reference.beats.flatMap(b=>b.caution);
  if(!hints.length)return '';
  const guards=[];
  if(hints.includes('款式'))guards.push(ctx.item.supplement?'借用换面动作，另一面配色须按本品复核':ctx.item.sides?'仅按已核对的两面图切换，不展示套装':ctx.item.kind==='hat'?'只演示本款，不含套装，另一面外观须单独核图':'只用当前选款');
  if(hints.includes('效果'))guards.push('不沿用原作的实测或个人感受');
  if(hints.includes('规格'))guards.push('规格只认本品已核实资料');
  if(hints.includes('报价'))guards.push('不沿用报价');
  return guards.join('，')+'。';
}

// Only categorical signals from the local analysis cross into creation.
// Keep the first and last meaningful beats. Pick interior turns in time
// order instead of matching each shot to an independent nearest neighbour.
const firstMeaning=b=>!!b.intent||b.hints.length||b.role!=='过渡'||!!b.action;
const approach=b=>{
  if(b.intent)return b.intent;
  const topic=b.hints.join(' ');
  if(/数量悬念/.test(topic))return '数量设问';
  if(/照明质疑|质疑验证|材质测试/.test(topic))return '先质疑再验证';
  if(/穿搭配色|试穿对比/.test(topic)||b.visual==='穿搭展示')return '先看搭配';
  if(/价格疑问|购买引导/.test(topic)||b.role==='买前提醒')return '给出选择条件';
  if(/包装展示/.test(topic)||b.visual==='拆箱展示')return '拆开悬念';
  if(b.role==='使用问题')return '提出困扰';
  if(b.role==='使用演示'||/操作|演示/.test(b.visual))return '动作先行';
  if(b.role==='购买理由')return '先给结果';
  if(/细节|特写/.test(b.visual))return '细节引入';
  if(b.visual==='人物口播')return '人物提问';
  if(b.role==='商品展示'||b.visual==='手持商品')return '亮出主体';
  return '沿用切镜节奏';
};
const timed=b=>b.end>b.start&&Number.isFinite(b.end-b.start);
export function referenceArc(beats){
  const active=beats.filter(firstMeaning);
  const list=active.length?active:beats;
  if(!list.length)return {lead:'独立策划',steps:[],summary:'按商品和场景独立编排'};
  const steps=[];
  for(const b of list){
    const method=approach(b);
    const last=steps.at(-1);
    if(last&&last.method===method&&last.visual===b.visual&&last.role===b.role){
      last.to=b.i;
      if(timed(b))last.end=b.end;
    }else steps.push({from:b.i,to:b.i,start:b.start,end:b.end,method,visual:b.visual,role:b.role});
  }
  const story=[...new Set(steps.map(s=>s.method).filter(m=>m!=='沿用切镜节奏'))];
  if(story.length>5)story.splice(4,story.length-5);
  return {lead:steps[0].method,steps,summary:story.length?story.slice(0,5).join(' → '):'只借切镜节奏，原片内容待确认'};
}

// Match a real beat to the function of each shot. Search the whole order
// so a late sales line cannot steal an earlier demonstration's place.
const matchRole=[
  [/前|正面|整体|主角|展示|开孔/,/搭配|亮出|拆开|展示依据|细节引入/],
  [/问题|条件|联系|障碍|位置/,/困扰|对比|展示依据|回到日常|使用问题/],
  [/换个角度|看侧面|触碰|抓住|试配|验证|路径|步骤|取用/,/动作先行|上身|验证过程|使用演示|手部操作/],
  [/配色|细节|握持|停顿|特写/,/上身|主观感受|展示依据|细节|搭配/]
];
function storyboardCues(ctx,body){
  const {arc,reference:{beats}}=ctx.context;
  const ordered=beats.filter(firstMeaning);
  const pool=ordered.length?ordered:beats;
  if(!pool.length)return [];
  const n=body.length+1;
  if(pool.length<n){
    const cues=[pool[0]];
    for(let i=1;i<pool.length;i++)cues[Math.round(i*(n-1)/(pool.length-1))]=pool[i];
    return cues;
  }
  const rank=(i,b,j)=>{
    const last=i===n-1;
    const method=approach(b),goal=body[i-1].purpose||'';
    const affinity=matchRole.find(([re])=>re.test(goal))?.[1];
    const sales=method==='给出选择条件'||b.role==='买前提醒';
    const nearby=Math.abs(j/(pool.length-1)-i/(n-1));
    return (last?(sales?6:0):sales?-10:affinity?.test(method+' '+b.visual+' '+b.role)?5:0)+
      (b.intent?1:0)+(b.action?1:0)+(arc.steps.some(s=>s.from===b.i)?1:0)-nearby*(last?22:10);
  };
  let prev=[{score:0,beats:[pool[0]]}];
  for(let i=1;i<n;i++){
    const layer=[];
    for(let j=i;j<=pool.length-n+i;j++){
      const b=pool[j],gain=rank(i,b,j);
      for(let k=i-1;k<j;k++){
        if(!prev[k])continue;
        const score=prev[k].score+gain-(approach(pool[k])===approach(b)?3:0);
        if(!layer[j]||score>layer[j].score)layer[j]={score,beats:[...prev[k].beats,b]};
      }
    }
    prev=layer;
  }
  return prev.filter(Boolean).sort((a,b)=>b.score-a.score)[0].beats;
}

// Map a reference to our visual vocabulary only. Never carry over names,
// visuals of other models, dialogue, packaging, prices or demonstrations.
export function adaptStory(idea,ctx,local){
  const {arc,reference,style}=ctx.context;
  if(!ctx.guided)return;
  if(!reference.beats.length){
    if(local&&idea.adapted)idea.transfer=idea.promise;
    return;
  }
  const list=storyboardCues(ctx,idea.body);
  const start=idea.openings?.[0]?.beat;
  const first=Number.isInteger(start)&&reference.beats[start]||list[0];
  const shown=new Set();
  let prior=-1;
  const adapt=(row,b,opening=false)=>{
    if(!b||!opening&&b.i<=prior){row.beat=null;return;}
    row.beat=b.i;
    row.method=approach(b);
    if(timed(b))row.seconds=Math.max(2,Math.min(8,b.end-b.start));
    if(!row.framing&&b.framing&&style!=='A')row.framing=b.framing;
    row.cue=b.visual||'';
    if(!row.camera&&b.pace)row.camera=b.pace==='快切'?'固定':b.framing==='特写'?'缓推':'跟随';
    prior=b.i;
    shown.add(row.method);
  };
  idea.openings=[0,1].map(i=>({...idea.openings?.[i]}));
  adapt(idea.openings[0],first,true);
  Object.assign(idea.openings[1],{beat:first.i,method:approach(first)});
  for(const [i,row] of idea.body.entries()){
    const given=Number.isInteger(row.beat)?reference.beats[row.beat]:null;
    const candidate=given&&given.i>prior&&!local?given:list[i+1];
    adapt(row,candidate?.i>prior?candidate:candidate?list.find(b=>b&&b.i>prior):null);
    // Borrow the shot size only when compatible with our action. A sampled
    // detail of a competing SKU never supplies a missing side of our item.
    if(local&&ctx.casting?.mode!=='product'&&candidate?.action&&row.beat===candidate.i){
      const detail=/细节|特写/.test(candidate.visual);
      if(detail&&!/试戴|转头|侧面|全貌|伸手|间距|转回/.test(row.direction)){
        row.framing='特写';row.camera='缓推';
      }else if(candidate.visual==='手持商品'&&!/转头|转回|侧面|整体/.test(row.direction)){
        row.framing='近景';row.camera='跟随';
      }else if(candidate.visual==='穿搭展示'&&ctx.item.kind==='hat'&&ctx.casting?.mode==='half'){
        row.framing='中景';row.camera='固定';
      }
    }
  }
  if(local||!idea.transfer)idea.transfer='借用「'+(shown.size?[...shown].join(' → '):arc.summary)+'」，'+
    (idea.adapted||'用本商品的使用问题和取用动作回应，不沿用对方的结论。');
}

const pack=(title,promise,setting,hooks,start,rows,adapted)=>{
  const move=([direction,framing,camera])=>({direction,framing,camera});
  return {title,promise,setting,hooks,adapted,transfer:adapted,additional:[],
    openings:start.map(move),body:rows.map(([purpose,line,...m])=>({purpose,line,...move(m),layout:m[1]==='特写'?'detail':'scenario'}))};
};

// Product-only openings use a specific point of interest. The second half
// can return to the original photo without faking a demonstration.
const stillLife={
  hat:['让帽子挑一件上衣','衣服穿得素，差点什么？','这顶帽子，跟哪件更搭？',
    '把这顶针织帽，放在常穿的衣领旁。','沿着帽沿，看看两种颜色挨在一起。','想让帽子抢镜，上衣就选简单点的。',
    '素色上衣平铺，领口靠近帽沿，帽子正面朝上','从领口横移到帽沿，同框保留两种颜色'],
  oil:['忙起来，也看得见这瓶油','护手油又忘在包底了？','办公桌上，留哪一小块？',
    '试试把护手油放到笔筒旁边。','拿笔的时候，它也在视线里。','给它留个常看得到的位置。',
    '办公桌上，笔筒在左，单瓶护手油直立在右','从笔筒移到瓶身，瓶底与桌沿保留距离'],
  torch:['门口给手电留个位置','停电了，手电在哪？','钥匙边上，还少点什么？',
    '手电筒和钥匙，试着放在一起。','每天出门，这个地方都要看一眼。','真要用到的时候，就知道去哪儿找。',
    '暖色玄关台，左侧浅盘放钥匙，右侧是未开启的手电','由钥匙沿筒身横移至灯头，曝光保持不变'],
  tissue:['给洗手台腾个位置','杯子和抽纸，又挤一起？','这块台面还能腾出来吗？',
    '把挂抽的位置往墙上挪。','看一眼抽口下面，给手留点空。','挂得下，还得抽得开。',
    '窄洗手台右侧放杯子，单包挂抽已在左上方','从杯沿缓慢上摇，带出抽口和下方的空位'],
  case:['认手机壳，先看这一角','选手机壳，先看哪一角？','同样的颜色，差别在哪？',
    '把视线挪到镜头开孔这边。','再看开孔和边框挨得有多近。','挑中喜欢的，再把手机型号对一遍。',
    '手机壳平放在浅灰桌面，可见开孔朝向镜头','沿边框缓推至镜头开孔，保留开孔数量与相对位置'],
  cleaner:['洗锅前，多看一眼','锅底发黑，直接刷吗？','这口锅，能用清洁剂吗？',
    '先看看锅底，有没有涂层。','再对照这款清洁剂的适用范围。','认准自家锅的材质，再决定用不用。',
    '厨房台面，锅底朝上的锅具在左，密封的清洁剂在右','焦点由锅底移到同框的商品，保留完整包装'],
  food:['茶泡好了，桌上还差一袋','茶泡好了，少了点什么？','下午茶，你会配什么？',
    '让这袋零食，挨着茶杯坐。','一杯茶，一袋零食，正好摆一桌。','这次的下午茶，你想和谁一起？',
    '暖色木桌，浅色茶杯和参考图中的食品并排','从杯沿平移到同款食品，保持原有包装状态']
};
function productStory(ctx){
  const scene=stillLife[ctx.item.kind];
  if(!scene)return;
  const [title,a,b,line,detail,close,setting,move]=scene;
  return pack(title,a,setting,[a,b],
    [['从同款商品的完整轮廓带出周围环境','中景','拉远'],[move,'近景','横移']],
    [['交代关系',line,move,'近景','跟随'],
      ['看细节',detail,'从原图的可见边缘缓慢推近','特写','缓推'],
      ['回答开头',close,'原图回到完整正面，停稳','中景','拉远']],
    '沿用开场节奏，用一处静物关系引出商品，原图收尾。');
}

// When there is no verified performance footage, answer a useful question
// with an observable action. The choreography and the words change together.
export function stagedStory(ctx){
  const {arc,item,style}=ctx.context;
  if(!ctx.guided)return;
  if(style==='A')return productStory(ctx);
  const detail=/细节|拆开|亮出/.test(arc.lead);
  const reveal=/搭配|先给结果|动作先行/.test(arc.lead);
  const reversal=arc.steps.findIndex(s=>s.method==='动作先行');
  const close=arc.steps.findIndex(s=>s.method==='细节引入');
  const inspect=close>=0&&(reversal<0||close<reversal);
  const proof=arc.steps.some(s=>s.method==='先质疑再验证');
  const hat=item.kind==='hat';
  if(hat){
    const front=reveal||/搭配|上身/.test(arc.lead);
    const wearing=ctx.casting?.mode!=='hands'&&ctx.casting?.mode!=='pov';
    if(!wearing)return pack('从衣领旁挑配色','拿常穿的外套当底色。','木桌上的外套领口在左，帽子放在右侧。',
      ['帽子跟外套搭不搭？','挑帽子，带上你的外套。'],
      [['手拿住帽沿，衣领与帽子同框','近景','固定'],['沿外套领口移向桌上的针织帽','近景','横移']],
      [['对照','让针织帽贴着常穿的那件外套。','将帽沿靠近领口，图案朝上','近景','跟随'],
       ['看细节','看一眼帽沿，再退远看整体。','拉远到帽子和衣领同框','近景','拉远'],
       ['回应','想让帽子显眼，就留点颜色反差。','手退出，保留两者相邻的构图','近景','固定']],'保留配色对照，用手部动作代替试戴。');
    return pack(front?'出门前，换个角度看帽子':'帽沿落在哪儿，正侧面都看看',
      '先看戴上时的正面，再看侧面和衣领的关系。','冬日玄关，左窗柔光，沿用人物参考的上衣。帽子从首帧起已戴好，一直不摘。',
      front?['穿得太素，要换衣服吗？','出门前，差一点颜色？']:['帽子戴好了，侧面呢？','挑帽子只看正面吗？'],
      [[front?'正对镜头，轻抬下巴，露出帽沿和衣领':'从帽沿靠近眉梢的位置拉开到正面',front?'中景':'近景',front?'固定':'拉远'],
       ['侧身看向门口，回到正面，手放在衣领旁','中景','固定']],
      [['先看正面',front?ctx.item.color==='蓝'?'这身的颜色，留给蓝色针织帽。':'试试用这顶针织帽，点亮整身搭配。':'先把帽沿理到舒服的位置。',front?'右手把衣领放平，露出帽子的正面':'右手指尖轻理帽沿后放下','中景','固定'],
       ['换个角度',front?'把帽沿理平，侧过来再看一眼。':'再侧过脸，看帽边落在耳边哪儿。',front?'右手指尖掠过帽沿，手放下后向左小幅转头':'向左缓慢转头，露出耳边的帽沿','近景','跟随'],
       ['回答开头',front?'衣服照旧，今天让帽子抢个镜。':'正面看配色，侧面看帽沿，这样再挑。','转回正面，手离开帽子，停在与开头相同的构图','中景','拉远']],
      '把搭配问题交给试戴回答，用正面、侧转、回正展示同一顶帽子。');
  }
  if(item.kind==='oil'){
    const near=arc.lead!=='生活困扰'&&(detail||inspect);
    return pack(near?'护手油别再收进抽屉':'电脑一合，想起该护手了',
      '用每天合上电脑的动作提醒自己护手。','窗边办公桌，笔记本电脑在左，合盖的单瓶护手油直立在键盘右侧，右手入画。',
      near?['护手油放哪儿才记得用？','下班前，手边还差什么？']:['下班了，又忘记护手？','电脑一合，还差哪一步？'],
      [[near?'从瓶身正面拉开，带出左侧键盘':'右手从键盘上停下，右边缘露出瓶身',near?'特写':'近景',near?'拉远':'固定'],
       ['沿键盘右边缘横移，露出同一只直立小瓶','近景','横移']],
      [['建立联系',near?'让护手油待在电脑旁，别藏进抽屉。':'护手油藏在抽屉里，怎么想得起？',near?'右手在瓶旁轻点桌面，手指避开标签':'右手轻合桌沿下方的抽屉，抬到键盘右侧的瓶子旁','近景','跟随'],
       ['抓住时机','回完最后一封邮件，合上电脑。','手从右侧扶住笔记本上沿，缓慢合盖，瓶子不动','近景','固定'],
       ['回应问题','手往旁边一伸，就想起该护手了。','右手从合好的电脑移到瓶侧，轻扶瓶身停住，保持瓶底着桌','近景','缓推']],
      '保留手部动作和局部观察，改用合电脑提醒护手，避开吸收测试。');
  }
  if(item.kind==='torch'){
    return pack(proof?'比亮度之前，先试试单手拿':'夜里回家，哪只手有空',
      '用一只手从包里取到手电。','暖灯照着玄关，背包靠左，手电筒插在敞开的侧袋口。左手拎袋，全程只用右手取物。',
      proof?['挑手电，光看亮不亮？','手占着，怎么拿手电？']:['一手拎着菜，手电放哪？','摸黑翻包，你也遇到过吗？'],
      [[detail?'从侧袋口的筒身缓慢拉开':'左手拎袋入画，视线落向背包侧袋','近景',detail?'拉远':'固定'],
       ['右手在背包主袋口迟疑半拍，手电在侧袋','近景','固定']],
      [['限定条件',detail?'把手电留在伸手就够到的侧袋。':'左手拎着菜，右手还得翻包。',detail?'右手靠近侧袋，露出可握的筒身':'右手离开主袋，向侧袋移动','近景','跟随'],
       ['验证取用','手顺着袋口一摸，往上一提。','右手握住筒身，从侧袋垂直抽出，保持关闭','近景','跟随'],
       ['回应开头','挑随身手电，带上常背的包试试。','右手停在侧袋旁，露出袋口和完整手电轮廓','近景','固定']],
      '保留先提问再验证的方式，只演示取用。亮度和射程另需实拍。');
  }
  if(item.kind==='tissue'){
    const quantity=arc.lead==='数量设问'||arc.lead==='拆开悬念';
    return pack(quantity?'囤纸之前，先看每天抽纸的地方':'挂抽和杯子，谁该挪一点',
      '用伸手和下拉两个动作检查挂位。','窄洗手台，白杯靠右。挂抽在左上方，靠墙挂好，右手从下方伸向纸端。',
      quantity?['挂抽囤几提才够？','先别数，试试能不能抽。']:['纸能挂下，手伸得开吗？','抽张纸，会碰到杯子吗？'],
      [[quantity?'单包挂抽占据画面，拉开露出下方白杯':'手伸向纸端，手肘在靠近杯沿时停住',quantity?'近景':'中景',quantity?'拉远':'固定'],
       ['白杯在右前景，向上带出左侧挂抽','近景','上摇']],
      [['换成日常问题',quantity?'先看每天洗完手，抽纸顺不顺手。':'先从平时洗手的位置，自然伸手。',quantity?'右手从台面上方靠近抽口，在纸端下方停住':'侧拍手肘与杯沿的间距，右手沿杯子左侧向上伸','近景','跟随'],
       ['演示路径','捏住露出来的纸，往下一抽。','右手捏住露出的纸端，垂直向下抽出一张，挂抽留在原位，杯子不动','近景','跟随'],
       ['给选择条件',quantity?'挂对这一包，再想囤几提。':'手肘会碰杯子，就给挂抽换个位置。','视线落在手肘和杯沿之间，留出间距，杯子保持直立','中景','拉远']],
      '用能否放下、能否取用的反差回应开头，不照搬包装数量或测试结果。');
  }
}

// Give longer edits an additional change of viewpoint or an action beat.
// Each one has a visible start and finish in the same set as its neighbours.
export function extendScene(idea,ctx){
  if(!idea||ctx.target<20||ctx.context.style==='A')return;
  const kind=ctx.item.kind;
  const add=(i,purpose,line,direction,framing,camera)=>{
    idea.body.splice(i,0,{purpose,line,direction,framing,camera,layout:'scenario'});
  };
  const evidence=ctx.context.arc.steps.some(s=>/展示依据|细节引入|上身看细节/.test(s.method));
  if(kind==='hat'){
    if(['pov','hands'].includes(ctx.casting?.mode)){
      add(1,'试配','把拉链放低一点，让领口露得多一些。','另一只手沿衣领向下拉开一小截拉链，帽子留在原处','近景','固定');
      return;
    }
    const contrast=ctx.context.arc.steps.some(s=>s.method==='对比转折');
    if(contrast)add(1,'对照','先看领口，再把视线移到帽沿。','固定机位，右手沿衣领向上比到帽沿，再放下','中景','固定');
    else add(1,'看配色',evidence?'领口越简单，帽子上的图案越显眼。':'领口简单一点，帽子就更显眼。',
      '稍微低头，露出帽子正面的图案，保持面部放松','近景','缓推');
    if(ctx.target>=30)add(3,'看侧面','再看看耳边，喜欢露多少？','保持左侧姿势，右手放下，侧面停一拍','近景','固定');
  }
  if(kind==='oil'){
    const contrast=ctx.context.arc.steps.some(s=>s.method==='对比转折');
    add(1,'动作提醒',contrast?'换到鼠标旁边，一抬手就看得见。':evidence?'伸手拿鼠标，刚好能看见瓶子。':'放在鼠标旁边，抬手就碰得到。',
      contrast?'右手轻扶瓶身，向右平移一小段，在鼠标旁停稳':'手从瓶侧移到鼠标上，瓶子始终在键盘右侧','近景',contrast?'固定':'跟随');
    if(ctx.target>=30)add(3,'动作停顿','关了电脑，刚好给手留点时间。','手在合上的电脑边停住，焦点转到瓶身','近景','固定');
  }
  if(kind==='torch'){
    add(1,'先找位置','手电放侧袋，留一截在外面。','让背包侧袋占据画面，右手两指靠近露出的筒身','近景','缓推');
    if(ctx.target>=30)add(3,'检查握持','换个角度，看看握住以后还有没有余地。','镜头在同一侧向右移动，手电停在侧袋旁，手指握住筒身','近景','固定');
  }
  if(kind==='tissue'){
    add(1,'看清障碍','旁边这只杯子，平时就放在这儿。','从纸端下移到台面，杯子保持原位，手仍悬在抽口下方','近景','下摇');
    if(ctx.target>=30)add(3,'换个角度','从侧面看，手肘会不会蹭到杯沿？','同一轴线侧移一点，手保持原位，让杯沿和手肘同框','中景','横移');
  }
}

// Other director treatments use distinct situations and payoffs. Never
// turn the generic shopping checklist into a second and third sales pitch.
const alternatives={
  tissue:[
    ['晚饭桌上的空位','餐桌摆满了，纸放哪？','上菜了，抽纸又得挪？','餐桌靠墙，碗盘在下，挂抽在左侧墙面。','镜头掠过摆满的碗盘','不跟盘子抢地方，往墙边看。','从盘沿上摇到挂抽','从座位上试试，伸手能不能够到。','侧拍抽口和椅背的位置','坐着就能抽，才是合适的挂位。'],
    ['别让柜门碰到纸','挂在柜边，会挡门吗？','贴之前，先开一次柜门。','浅木橱柜，柜门半开，单包挂抽在柜侧外壁。','从门边停在纸端附近的位置拉开','厨房里最容易漏看的，是这条缝。','对准门边和纸包之间的空隙','看门往哪边开，再看纸往哪边抽。','沿着柜门边缘向下移到抽口','给门留条路，也给抽纸留点空。']],
  hat:[
    ['围巾和帽子，谁抢镜','一戴围巾，帽子还显眼吗？','今天只留一个亮点。','冬日门廊，素色围巾松搭肩头，帽子已戴好。','正面露出帽沿和围巾','把围巾放低，先露出一点领口。','指尖把围巾轻放到肩头','再看帽子上的图案，视线落在哪？','向帽沿轻推，图案保持完整','想让帽子抢镜，围巾就选素一点。'],
    ['一张出门照','拍照时，帽子歪了吗？','别急着按快门。','门边柔光，人物戴好帽子，正对镜头。','正面看向镜头，微微歪头','先看帽沿，跟眉毛平行吗？','慢慢摆正头部，下巴略抬','再让正面的图案留在画面中间。','半身构图，轻转回正中','好，停在这里，就是今天的出门照。']],
  oil:[
    ['睡前的最后一个动作','关灯前，还忘了什么？','手机放下，轮到手了。','暖光床头柜，台灯在左，单瓶护手油直立在右，瓶盖闭合。','手机屏幕朝下放在桌上','把护手油留在台灯旁边。','从手机缓移到瓶身','伸手关灯，刚好经过它。','右手伸向灯座，在瓶旁停住','把护手留给睡前这几分钟。'],
    ['洗完手之后','洗完手，下一步呢？','毛巾旁边留点空。','洗手台干区，毛巾靠左，单瓶护手油盖紧，立在右侧。','镜头停在折好的毛巾边','擦完手，别急着走。','右手把毛巾放回原处','顺着毛巾边看过去，护手油就在旁边。','从毛巾横移到瓶身正面','每天用的东西，放在顺手的地方。']],
  torch:[
    ['床头伸手的距离','半夜醒了，手电在哪？','伸手找得到吗？','床头暖光，关着的手电筒平放在床头柜内侧，书在旁边。','右手从床边伸向桌面','要是压在书底下，还得翻一遍。','沿书脊带到旁边的筒身','让手电挨着书，握的位置留出来。','右手握住筒身，灯头保持关闭','躺下之前，伸手试一次。'],
    ['出门前的抽屉','翻了半天，还没找到？','手电别再往里塞了。','玄关抽屉已打开，钥匙在后，未开启的手电横放在前。','俯拍抽屉前后两排物件','不常用的东西，最怕压在最里面。','右手略过钥匙停在抽屉前沿','把手电横过来，给手指留个空。','靠近筒身，指尖从侧边轻轻握住','拉开就能拿到，省得临走前再翻。']],
  case:[
    ['桌上的一抹颜色','换手机，还是换个心情？','桌面看腻了？','浅色桌面，一本素色笔记本靠着平放的手机壳。','从笔记本一角拉到手机壳','试试给每天都看的东西换个颜色。','沿着书边移到壳面','跟常用的本子摆一起，喜欢这组配色吗？','完整保留壳面和边框','颜色选好了，别忘了对一下机型。'],
    ['从边框认出它','遮住中间，还认得出吗？','先别看大图。','窗边桌面，手机壳正面平放，边框受柔光。','从边框一角起镜','第一眼先看转角的弧线。','沿可见外缘缓慢横移','再拉远一点，看看整个轮廓。','缓缓拉回完整壳面','喜欢这个轮廓，再核对镜头开孔。']],
  cleaner:[
    ['收拾完厨房再决定','锅刷完，怎么还发黑？','锅底这一圈，你会怎么处理？','灶台已冷却，锅底朝上，清洁剂盖好放在旁边。','从锅边带出完整锅底','先别急着给它加东西。','保持锅底原样，移向旁边的包装','看看是哪种锅，再核对清洁剂的说明。','沿密封包装正面缓推','说明里没写清的材质，先问清楚。'],
    ['厨房里最容易拿错的瓶子','清理锅底，该拿哪瓶？','锅底和灶台，你会分开看吗？','单瓶清洁剂直立在收纳架上，锅具在远处。','由虚化的锅具移焦到密封瓶身','先认准要清理的是哪里。','带出背景中的锅底','拿这一款来说，先看包装写的用途。','镜头回到包装正面','不确定能不能用，先把说明看完。']],
  food:[
    ['追剧前的一分钟','剧选好了，还差什么？','沙发旁边，留个小位置。','沙发边的小桌上，遥控器靠左，猫耳朵零食在右。','从遥控器按钮起镜','遥控器放这边，零食就在旁边。','沿桌沿移到同款零食','今天这位追剧搭子，叫猫耳朵。','缓推至食品原图可见部分','片头一响，今晚就从这里开始。'],
    ['小时候的名字','听到猫耳朵，你想到什么？','你小时候也这么叫吗？','旧木桌，搪瓷杯旁摆放同款猫耳朵零食。','从搪瓷杯的杯沿进入画面','说的是桌上这份小零食。','由杯子移向商品正面','光听名字，就想起放学那条街。','保持原包装，缓缓推近','你们那儿，管它叫什么？']]
};
export function alternateStories(ctx){
  const {kind}=ctx.item;
  if(kind==='hat'&&ctx.casting?.mode!=='half'&&ctx.casting?.mode!=='face')return [];
  const still=ctx.context.style==='A';
  if(still&&['oil','torch'].includes(kind))return [];
  return (alternatives[kind]||[]).map(([title,a,b,setting,opening,line,move,detail,focus,close])=>{
    const framing=kind==='hat'?'中景':'近景';
    return pack(title,a,setting,[a,b],[[opening,framing,'固定'],[opening,framing,'缓推']],
      [['交代场景',line,move,framing,'跟随'],['看清细节',detail,focus,framing,'缓推'],
       ['回应开头',close,kind==='hat'?'回正看向镜头，停半拍':'回到同一商品和道具的关系，停稳',framing,'拉远']],
      '换到「'+title+'」的情境，用一个看得见的细节回应开头。');
  });
}
