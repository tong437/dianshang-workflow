// Public links and engagement snapshots are for review only. The director gets
// the selected mechanism and original shooting instructions, never this feed.
export const sampledOn='2026-12-31';
export const creators=[
  {handle:'stevenwommack',followers:2590000,work:'7628922990868188449',focus:'实拍一杯饮料，接两次悬浮换景'},
  {handle:'rourke.heath',followers:283390,work:'7467852864765955360',focus:'从鞋服单品图到品牌展示与虚拟试穿'},
  {handle:'john.tagudin',followers:190180,work:'7615143039325211925',focus:'饮品离手悬浮，变速接入广告镜头'}
].map(c=>({...c,stats:'https://urlebird.com/user/'+c.handle+'/',profile:'https://www.tiktok.com/@'+c.handle,
  video:'https://www.tiktok.com/@'+c.handle+'/video/'+c.work}));

// Sample times identify observations, never the length of the new edit.
// Each card has one short take and a separate 30–40 second adaptation.
export const templates=[
  {
    id:'orbit',name:'离手环绕',title:'还没落地，周围全变了',query:'悬浮环绕 商品广告',
    pattern:/悬浮|离手|环绕|绕拍|漂浮|floating|orbit/i,
    handle:'stevenwommack',work:'7628922990868188449',likes:48600,sourceLength:83.77,clips:[[80,83.7]],
    categories:'美妆、杯饮、鞋帽、数码配件',
    mechanism:'日常背景里松开手，商品悬停。两组道具先后绕过它，正面始终可辨。',
    standMechanism:'展台突然下降，商品悬停。两组道具先后绕过它，正面始终可辨。',
    guard:'先让商品脱离支撑，装饰从轮廓外掠过。未核实的成分不入画。',
    check:'悬停后有没有残留的手指或支架？经过两次遮挡，正面标识和外形是否仍一致？',
    scene:'竖屏中近景，柔光从左侧照进来，背景简洁。从手托到悬停保持同一景别，镜头小幅绕拍。',
    beats:[
      {time:80,end:1.2,label:'离手',seen:'手托抹茶杯，杯身正对镜头。',camera:'近景居中',effect:'tap',at:0.25,
        action:'{place}，手掌从下方托住{p}，正面朝前。掌心下移退出，商品停在空中。'},
      {time:81.1,end:3.6,label:'环绕',seen:'杯子悬空，椰壳和绿色弧线从外缘绕过。',camera:'主体在中间，前后分层',effect:'swish',at:0.32,
        action:'{prop}从{p}后方绕向前景，在轮廓外掠过。镜头微微横移，让{detail}始终清楚。'},
      {time:83,end:5,label:'换景定格',seen:'冰块和绿色粉雾替换上一组元素，杯子仍在中间。',camera:'近景停住',effect:'pop',at:0.25,
        action:'掠过的道具换成柔光圆环，圆环收回{p}背后，正面停稳，最后半秒看清{detail}。'}
    ],
    lines:['怎么没掉下来？','再眨一下眼，周围又换了。','绕了一圈，你第一眼看到的是哪儿？']
  },
  {
    id:'burst',name:'分层定格',title:'把一瞬间拆开看',query:'分层定格 广告特效',
    pattern:/分层|爆炸图|炸开|飞溅|定格|splash|exploded/i,
    handle:'4reels.pro',work:'7600509717273775373',likes:7939,sourceLength:14.2,clips:[[0,2.3],[8.3,10.2]],
    categories:'零食、食品、瓶装日化、文具',
    mechanism:'借汉堡分层和饮料飞溅的停格构图，把本品周围的道具分出前后层次，再收回到单品特写。',
    guard:'只拆开装饰层，保持商品完整。没有本款实物依据时不展示内馅、配料、内部结构和功能效果。',
    check:'停格时能看清商品吗？道具是否像误加的配料或赠品？包装有没有被拆坏？',
    scene:'竖屏近景，深色台面，侧后方一道暖光。商品沿竖轴保持完整，焦点从前景移到商品，最后缓推。',
    beats:[
      {time:0.2,end:1.5,label:'分层',seen:'汉堡各层悬在同一竖轴，有细屑停在外围。',camera:'近景正视',effect:'pop',at:0.12,
        action:'{place}，完整的{p}居中，{prop}突然向上下错开，露出{detail}。商品本身不拆开。'},
      {time:1.8,end:4,label:'慢停',seen:'切换到饮料瓶，飞溅和冰块停在瓶身两侧。',camera:'中心对焦',effect:'swish',at:0.25,
        action:'外围装饰由快转慢，分成前景、中景和后景悬停。镜头从空隙缓推，焦点落在{p}的{detail}。'},
      {time:9.9,end:6,label:'落版',seen:'货架上的薯片筒转入台面布景，外围道具向两侧张开。',camera:'平视商品正面',effect:'tap',at:0.5,
        action:'两侧道具落出画面，{p}在台面中央停稳，保留{detail}和干净的正面构图。'}
    ],
    lines:['暂停，就这一下。','从中间这条缝看，主角露面了。','刚才那一下，你最想放大哪儿？']
  },
  {
    id:'unbox',name:'开箱换景',title:'一只箱子，装下整个场景',query:'一键开箱 空间变换',
    pattern:/开箱换景|开箱变景|一键开箱|箱子.*(?:房间|布景)|盒盖.*场景|unbox.*room/i,
    handle:'eric.jung46',work:'7520279230438231304',likes:2008,sourceLength:12.17,clips:[[0,9]],
    categories:'家居收纳、纸品、户外用品、小家电',
    mechanism:'同一机位下，一只小箱子打开，身后的空场景迅速布置完成，商品留在前景。',
    guard:'锁定背景边线和光向。箱子、布景是特效道具，不能暗示随单附送、实际容量或功效。',
    check:'开箱前后地平线有没有跳？道具落位后，前景中能否一眼找到商品？',
    scene:'固定机位竖屏，左侧自然光，前景一只无字纸箱，后方留出布景空间。全程不切换机位，光向不变。',
    beats:[
      {time:0.6,end:2,label:'空场',seen:'空房间里只有前景中央的蓝色纸箱。',camera:'横屏固定全景',effect:'rustle',at:1.2,
        action:'{place}，固定机位，背景空着。一只无字道具箱轻轻晃动，箱盖从中间弹开。'},
      {time:4.2,end:5.5,label:'布景展开',seen:'箱盖打开，沙发、桌椅等飞向两侧。',camera:'机位和窗光不变',effect:'swish',at:0.7,
        action:'箱盖折向两侧，露出前景的{p}。后景的{prop}向两侧展开，迅速搭出使用场景，商品不移动。'},
      {time:7.4,end:8,label:'落位',seen:'家具落定，房间变成客厅，纸箱仍在前景。',camera:'同机位全景停留',effect:'tap',at:0.4,
        action:'最后一件道具落位，{p}留在画面下方中央，焦点落到{detail}，构图停稳。'}
    ],
    lines:['这么小的箱子？','一打开，连周围都布置好了。','这一角，放在你家会是什么样？']
  }
].map(t=>({...t,version:t.id+'-v1',sources:[t.id,'codes'],url:'https://www.tiktok.com/@'+t.handle+'/video/'+t.work}));

export const inspiration={
  codes:['TikTok · 创意结构','https://ads.tiktok.com/business/en-US/creative-codes'],
  ...Object.fromEntries(templates.map(t=>[t.id,['TikTok · @'+t.handle,t.url]]))
};
export const templateById=id=>templates.find(t=>t.id===id);
export const inferTemplate=text=>templates.find(t=>t.pattern.test(String(text||'')));
export const sampleFrame=(t,i)=>'/api/creative-samples/'+t.version+'/'+i+'.jpg';
export const sourceRanges=t=>t.clips.map(pair=>pair.join('–')).join('、')+' 秒';

const fits=[
  [/针织帽|毛线帽|冷帽/,'hat','拍正面与侧面，双面款需核对两面素材'],
  [/手电筒|手电灯/,'torch','亮度和开关变化留给固定曝光实拍'],
  [/挂抽|悬挂.*纸|挂式抽纸/,'tissue','确认实际挂点和取纸开口'],
  [/护手油|精粹油/,'oil','瓶身以原图为准，质地和用量需实拍'],
  [/护手霜|香水|口红|精华液|双眼皮贴|高光棒|腮红|染发膏|唇膏|眼线|睫毛|眼影|修容|粉扑|面霜|粉底|眉笔|染眉膏|定妆|唇泥|粉饼|唇釉|指甲油|彩妆|遮瑕/,'beauty','包装和外观按原图，色号、妆效和肤感须有本款资料'],
  [/牙刷|牙膏|洗发|沐浴|护发素|洗面奶|洗脸巾|洁面|护肤|泡脚|卫生巾|湿厕纸/,'care','避开护理效果承诺，只演示取放和可见外观'],
  [/手机壳|手机保护套|(?:透明壳|保护壳|软壳).*(?:苹果|iphone)|(?:苹果|iphone).*(?:透明壳|保护壳|软壳)/i,'case','装机需核对具体机型'],
  [/锅底.*(?:清洁|去污|黑垢|除垢)|清洁.*锅底/,'pot','清洁前后需同条件、连续实拍'],
  [/(?:猫耳朵.*(?:零食|酥脆|饼干|小吃|休闲)|老面猫耳朵|零食.*猫耳朵|^猫耳朵$)/,'snack','道具与零食分开，形状按实物核对'],
  [/西梅干|果干|坚果|饼干|零食|腰果|巴旦木|瓜子|开心果|核桃仁|松子仁|煎饼|麻薯|面包|饼干|干脆面|手抓饼|巧克力|奶酪|花生|汤圆|蛋挞|香米|五谷|早餐|红枣|巧趣蛋|奇趣蛋|酸辣粉|辣椒酱|火鸡面|方便面|即食|速食|柿饼|酸菜|炒菜|枸杞|小酥肉粉|调味料/,'food','包装、颗粒和切面以本款为准'],
  [/垃圾袋|抽绳袋/,'bag','用实际桶口比大小，承重、防漏须实拍'],
  [/清洁|去污|油污净|除垢|洗衣液|洗洁精|修剪器|洗衣凝珠|干洗剂|清洗剂|去油|抹布|洗碗巾|除尘手套|祛味/,'clean','清洁前后和去污能力需同条件实拍'],
  [/露营灯|照明灯|灯串|应急灯|手提灯|太阳能灯|感应灯|营地灯|头灯|风扇|空调扇/,'appliance','照明、风力等性能须用本款实拍'],
  [/收纳|置物|整理|行李箱/,'organizer','容量和承重需实际装放'],
  [/鞋|背包|耳环|项链|围巾|穿搭|上衣|外套|卫衣|连衣裙|帽子|雷锋帽|渔夫帽|手套|打底衫|内衣|背心|牛仔裤|休闲裤|阔腿裤|长裤|袜子|打底裤|T恤|夹克|保暖衣|毛衣|毛呢|高腰|加绒|毛绒耳罩|双面绒|发圈|发绳|发饰|西装套装/i,'wear','以所选款式为准，不承诺上身效果'],
  [/水杯|保温杯|咖啡|饮料|茶包|杯子|随行杯/,'drink','容量、温度和口味不靠特效表达'],
  [/耳机|音箱|键盘|鼠标|手表|充电|手机支架|数据线/,'digital','音效不能当作音质或性能实测'],
  [/红包袋|红包封|文具|贴纸|胶带|笔袋|贺卡|利是封|便笺|铅笔|对联|春联/,'stationery','原图核对纹样、数量与实际尺寸'],
  [/纸巾|抽纸|卷纸|湿巾|卫生纸|手帕纸/,'paper','吸水、湿强和张数以实拍或资料为准']
];

// Staging props never describe ingredients, included accessories or performance.
const styling={
  hat:['orbit','试衣台上','两缕针织线','帽沿弧线','线条顺着帽沿绕，轮廓在转动时依然好认'],
  torch:['unbox','键盘旁的桌面上','键帽形纸片','关灯的灯头与筒身','盒后搭出夜间桌面，接回找螺丝的场景'],
  tissue:['unbox','洗手台旁','杯形剪影和挂架','下沿的抽口','空台面适合交代悬挂位置'],
  oil:['orbit','布包旁','一对发圈','瓶盖与瓶肩','用侧袋旁的发圈勾出小瓶轮廓'],
  beauty:['orbit','梳妆台上','两条柔光色带','正面标记','让色带绕过包装，保留识别点'],
  care:['unbox','洗漱台上','毛巾和杯架','包装正面','将收纳位置变成揭晓的一部分'],
  case:['orbit','浅灰桌面上','几何镂空纸片','镜头开孔','让道具沿开孔扫过，强调真实孔位'],
  pot:['unbox','冷锅旁的操作台上','锅盖和隔热垫','包装轮廓','先布置厨房，再接实拍'],
  snack:['burst','下午茶桌上','螺旋纸带','包装图案','用螺旋轮廓呼应猫耳朵，不虚构配料'],
  food:['burst','餐桌上','彩色餐垫和纸碟','包装正面','餐具错层露出包装，内容物由实拍展示'],
  bag:['unbox','空桶旁的地面上','纸片和空桶','袋口位置','用场景交代用途，承重另外核实'],
  clean:['unbox','家务台上','抹布和收纳篮','瓶身或包装边缘','清洁用具落位后接使用场景'],
  appliance:['unbox','窗边桌上','折尺和纸板模型','机身边缘','参照物落位，交代摆放位置'],
  organizer:['unbox','空置的台面上','便笺和笔筒','外部轮廓','空桌变成收纳区，实际装放另拍'],
  wear:['orbit','试衣间里','两条织带','外缘纹理','织带的运动能衬托款式的轮廓'],
  drink:['orbit','窗边吧台上','两片透明装饰圆环','正面轮廓','环绕时让正面保持可见'],
  digital:['orbit','深色工作台上','两圈冷光线','外壳边缘','光线环绕时能突出外形'],
  stationery:['burst','书桌上','几张彩纸','正面的纹样','纸片分层让出商品位置'],
  paper:['unbox','日常取纸处','纸质背景板和置物架','包装边缘','从取用环境揭晓摆放位置'],
  other:['orbit','窗边展台上','两条细彩带','外形与正面','从轮廓和正面设计展示，补充实际使用情境'],
};

export function creativeFit(name){
  const [,kind,proof]=fits.find(([pattern])=>pattern.test(name))||[null,'other','核对商品正面和可见细节'];
  const [first,place,prop,detail,why]=styling[kind];
  const ids=[first,...templates.map(t=>t.id).filter(id=>id!==first)];
  return {kind,ids,why,proof,recommended:templateById(first),place,prop,detail};
}
export function stagedBeats(t,fit,subject,{hands=true}={}){
  const values={...fit,p:subject};
  return t.beats.map((b,i)=>{
    const action=!hands&&t.id==='orbit'&&!i?
      '{place}，{p}正面朝前，下方展台突然下降，商品仍停在空中。':b.action;
    return action.replace(/\{(place|prop|detail|p)\}/g,(_,k)=>values[k]);
  });
}

// Adapted seconds drive rendering. Source frame timestamps remain separate.
export function sampleTemplate(ref,name=''){
  const t=templateById(ref?.id);
  if(!t||ref.caseId!=='sample'||ref.version!==t.version)throw Error('创意模板已变化，请重新选择。');
  const fit=creativeFit(name),actions=stagedBeats(t,fit,'商品');
  const total=t.beats.at(-1).end;
  return {id:t.id,version:t.version,caseId:'sample',title:t.name,scene:t.scene,story:t.mechanism+t.guard,
    ranges:[[0,total]],grouped:true,productOnly:true,appearance:'仅一件本款商品，保持图一的形状、比例和标识。'+t.guard,
    shots:t.beats.map((b,i)=>({start:t.beats[i-1]?.end??0,end:b.end,first:i,last:i,time:b.time,action:b.seen,
      camera:b.camera,purpose:b.label,adapt:actions[i],seconds:total})),
    post:{mode:'none',music:'curious',shots:t.beats.map(({effect,at})=>({effect,at,line:'',join:'cut'}))}};
}

export function creativeQueries(name,type){
  const {ids}=creativeFit(name);
  return [type+' 创意广告',...ids.map(id=>templateById(id).query),'AI 产品创意广告'];
}
export function creativeTimes(seconds){
  if(![30,35,40].includes(seconds))throw Error('AI 创意带货仅支持 30、35 或 40 秒。');
  const body=(seconds-5)/5;
  return [2,4,body,body,body,body,body-1];
}
