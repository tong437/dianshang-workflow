// Shared editorial choices. The source links are for people, never loaded by the planner.
export const inspiration={
  codes:['TikTok · 创意结构','https://ads.tiktok.com/business/en/creative-codes'],
  visual:['PostPlus · 视觉开场 Skill','https://github.com/PostPlusAI/hook-skills/blob/main/creative/visual-hook/SKILL.md'],
  first:['Creator Studio · 首句与画面','https://github.com/SkillMedev/creator-studio/blob/main/skills/video-hook-writer/SKILL.md'],
  hook:['AI Content Skills · 短视频开场','https://github.com/aicontentskills/tiktok-reel-hook-generator'],
  reverse:['Creatify · 拆解广告节奏','https://github.com/creatify-ai/video-ad-reverse-engineer/blob/main/SKILL.md'],
  shoot:['TVC Director · 分镜设计','https://github.com/Ethanxwang/tvc-director/blob/main/SKILL.md'],
  motion:['Seedance 2 · 动作提示','https://github.com/zhanghaonan777/Seedance2-skill/blob/main/SKILL.md'],
  giant:['Higgsfield · 巨物场景','https://higgsfield.ai/apps/giant-product'],
  ads:['Higgsfield · 产品广告模板','https://higgsfield.ai/apps/ads-products'],
  drama:['Higgsfield · 微短剧','https://higgsfield.ai/blog/micro-drama-ads-higgsfield-ads-studio'],
  cut:['CapCut · 商品转场','https://www.capcut.com/template-detail/product-transition/7557338658290896189'],
  stop:['CapCut · 定格商品','https://www.capcut.com/template-detail/stop-motion-product/7436981391159594293'],
  props:['Pika · 道具特效','https://pika.art/apps/pikaffects?lang=en'],
  call:['花花AIGC研究室 · 电话开头','https://www.douyin.com/video/7697499517985361171'],
  shake:['Kris · 摇盒揭晓','https://www.douyin.com/video/7671153426755560347'],
  bus:['Lumeo · 悬浮商品','https://www.douyin.com/video/7686697155398350463']
};

// Each pattern describes an edit, the visual question it poses and how it pays off.
// {p} is always the target product. A reference may suggest a pattern, never the identity.
const entries=[
  ['mirror','镜像错位','反常动作','镜子里慢了半拍','两边不同步，引人找错。镜面被挡住后切回实物。','镜中错位 创意广告',/镜中|镜像|镜子|倒影|分身/,['visual','cut','shoot'],
    '镜框把画面一分为二。镜外的丝带停下，镜内的丝带却还在向右飘。','镜子慢了半拍？',
    '丝带横过镜框遮满画面，切回同位置的{p}，镜里镜外重新同步。','它在等这位主角。',
    '丝带又飘过一次，这次两边一起停在商品旁。','这一回，总算对上了。',
    '锁定镜框和视角，只错开动作。产品的款式与数量不变。'],
  ['scale','尺度错觉','视觉奇观','把一座城装上桌','用微缩景观误导视线，拉远恢复真实比例。','微缩城市 巨物产品广告',/巨物|微缩|微型|巨大|错视|尺度|小人国/,['giant','ads','motion'],
    '贴地穿过纸做的微缩街道，远处出现一个遮住天际的巨大轮廓。','这栋楼会移动？',
    '镜头升高拉远，纸街只是桌上布景。完整露出站在街角的{p}和桌沿。','换个角度，你再看。',
    '回到纸街尽头，保留桌沿和商品，让两种尺度同时入画。','现在认得这条街了吧？',
    '只改布景尺度。拉远后给出真实参照，不能用透视证明尺寸。'],
  ['call','电话误会','微短剧','这就叫不见了？','画外传来一句误会，镜头沿一条线索找到答案。','反转电话 好物短剧',/打电话|电话|误会|反转剧情|短剧|通话/,['call','drama','first'],
    '手机躺在空桌上，来电震动。镜头只看见一块空出来的位置。','你又拿走了？',
    '顺着桌边露出的一角横移，{p}原来就在手机旁边，来电声停下。','你往旁边看一眼。',
    '回到手机和那块空位，机位再偏一点，商品仍在旁边。','下次先把镜头转过去。',
    '误会来自取景，电话用画外音，不伪造聊天记录。'],
  ['freeze','时间暂停','视觉奇观','暂停一秒就找到了','杂物在半空定住，焦点穿过缝隙落向商品。','时间暂停 悬浮产品广告',/时间暂停|悬浮|子弹时间|静止|漂浮|失重|冻结/,['bus','ads','motion'],
    '几张便笺被吹到半空，纸角突然定住，只有机位还在移动。','停，往回一点。',
    '镜头从便笺缝隙钻过去，焦点落在{p}。纸片恢复下落，露出全貌。','对，就是它。',
    '一张便笺最后才落下，刚好停在商品旁边。','好了，这次一眼就能找到。',
    '让周围物件悬浮，产品结构和落点固定，避免虚构使用过程。'],
  ['shake','摇盒揭晓','转场','摇两下，猜里面是什么','形似商品的纸道具入盒，遮挡切点后换成实物。','摇盒变装 商品创意转场',/摇一摇|摇出|摇盒|变装|原料.*成品|遮挡|摇两下/,['shake','cut','props'],
    '两片彩纸滑进道具盒，盒盖合上，盒子左右晃两下。','猜能摇出什么？',
    '盒盖经过镜头遮黑，硬切同一构图，{p}已经在盒子旁边。','答案在盒子外面。',
    '盒盖再次落下，彩纸滑出，商品留在原位。','这回可别再摇了。',
    '用盖子完成遮挡剪切，不把道具说成配料或赠品，不让商品本体变形。'],
  ['match','形状匹配','转场','缺的那一块','图形追逐后留出负空间，用轮廓对齐实物。','形状匹配 产品无缝转场',/匹配剪辑|形状|几何|轮廓|无缝转场|对位/,['cut','visual','shoot'],
    '俯拍几张几何色纸滑向画面中心，整齐急停，正中留出一块空白。','还差一块。',
    '空白边缘对齐{p}的外轮廓，匹配剪切到商品正面，彩纸退到画外。','严丝合缝，就是它。',
    '色纸沿商品外沿再次围出开头的轮廓。','现在只看轮廓，你也认得了吧？',
    '按实物勾外形，匹配构图靠剪切，不能自行补画开孔或配件。'],
  ['macro','微距揭晓','视觉奇观','猜猜这片地貌','把局部纹理拍成陌生地貌，退到能认出商品的位置。','微距猜物 创意产品摄影',/微距|微观|猜物|超近景|放大镜/,['ads','hook','shoot'],
    '镜头贴着一小块可见纹理掠过，斜光下边界像一条山脊。','这是什么地方？',
    '越过边界快速拉远，从纹理回到完整的{p}，停在熟悉的正面。','其实你离它很近。',
    '镜头重新靠近那块纹理，停在和第一帧相同的位置。','刚才那条山脊，就在这里。',
    '从已有图片里找纹理。局部与全貌要能一一对应。'],
  ['stop','物体角色化','反常动作','谁不肯排队？','道具逐帧排队，有一个突然掉头去找商品。','定格动画 拟人产品广告',/定格|逐帧|拟人|排队|会跑|逃跑|stop.?motion/i,['stop','visual','codes'],
    '纸做的小脚印逐格向前排队，最后一对突然转身走向画外。','你往哪儿跑？',
    '沿脚印横移，最后一对停在{p}旁，脚印转过来排成箭头。','原来你是来找它的。',
    '最后一对小脚印悄悄掉头，走回起点。','等等，又落下一个。',
    '用逐帧位移表现性格，保持包装不变，不凭空增减套装数量。'],
  ['shadow','影子先到','反常动作','影子比主角先到','一束侧光让影子先入画，找到与它同形的实物。','影子错位 光影广告',/影子|光影|剪影|投影|扫光|布光/,['visual','shoot','motion'],
    '夸张的剪影沿白墙快速向上，影子的主人却还不在画面里。','它怎么先到了？',
    '镜头顺着影子下摇，对齐桌面{p}的轮廓。墙面只留下真实投影。','原来你在下面。',
    '镜头停在商品和短短的影子，墙上的轮廓又先动了一步。','说好一起走的呢？',
    '夸张仅限影子。用布景光形成投影，不用商品自身模拟光效。'],
  ['reverse','倒放归位','转场','打翻的桌面自己收好了','道具倒放归位，主角始终稳在原位。','倒放创意广告 收纳',/倒放|逆转|倒流|时光回溯|归位/,['motion','cut','reverse'],
    '散落的笔和纸突然逆着轨迹滑回桌角，纸页向上飞起。','谁按了倒带？',
    '最后一页纸倒着离开桌面，{p}完整露出。恢复正常速度，笔滚了一小段。','只有它一直没动。',
    '笔向外滚出画面，商品保持在第一帧的位置。','这次，就让它滚吧。',
    '只倒放道具，使用步骤和效果一律正向呈现。'],
  ['stage','橱窗越界','视觉奇观','橱窗少了一件东西','让二维背景越过画框，产品在真实桌面揭晓。','橱窗破框 裸眼3D广告',/破框|越界|橱窗|裸眼3d|冲出屏幕/i,['ads','props','drama'],
    '桌上的纸橱窗向外折叠，背景越过边框向镜头涌来。','橱窗空了？',
    '折纸边框落平，切到同一位置的{p}，完整实物留在桌面上。','主角自己走出来了。',
    '纸橱窗合拢，商品留在框外，边缘刚好相接。','看来它更喜欢待在外头。',
    '只折叠纸道具，边框从实物后方经过，商品不可穿模。'],
  ['beat','节拍猜物','声音悬念','第三拍突然落空','重复两次相同动作，第三拍停住，画面揭晓商品。','节拍卡点 产品ASMR',/卡点|节拍|解压|asmr|拟音/i,['ads','hook','first'],
    '一枚纸圆片两次跳到同一点，第三次停在半空，构图突然静止。','一，二……',
    '停顿后圆片落下，匹配剪切到{p}的正面。第三拍落在完整商品上。','第三下，该它了。',
    '纸圆片再次跳两下，第三拍定格在商品轮廓边。','这次，你数对了吗？',
    '节拍由口播和动作完成，静音也要看懂，不把拟音当作产品实测。']
];

export const templates=entries.map(([id,name,group,title,mechanism,query,pattern,sources,first,line,reveal,answer,last,callback,guard])=>
  ({id,name,group,title,mechanism,query,pattern,sources,first,line,reveal,answer,last,callback,guard}));
export const templateById=id=>templates.find(t=>t.id===id);
export const inferTemplate=text=>templates.find(t=>t.pattern.test(String(text||'')));

const fits=[
  [/针织帽|毛线帽|冷帽/,'hat','mirror match shadow','帽沿和图案能制造镜中错位','拍正面与侧面，双面款需核对两面素材'],
  [/手电筒|手电灯/,'torch','scale shadow macro','小物和大场景有明显尺度反差','亮度和开关变化留给固定曝光实拍'],
  [/挂抽|悬挂.*纸|挂式抽纸/,'tissue','call reverse freeze','台面空了，纸却挂在上方','确认实际挂点和取纸开口'],
  [/护手油|精粹油/,'oil','freeze stage macro','小瓶容易藏进随身物件里','瓶身以原图为准，质地和用量需实拍'],
  [/护手霜|香水|口红|精华液|双眼皮贴|高光棒|腮红|染发膏|唇膏|眼线|睫毛|眼影|修容|粉扑|面霜|粉底|眉笔|染眉膏|定妆|唇泥|粉饼|唇釉|指甲油|彩妆|遮瑕/,'beauty','freeze stage match','化妆包里露出半个轮廓，容易制造找错的瞬间','包装和外观按原图，色号、妆效和肤感须有本款资料'],
  [/牙刷|牙膏|洗发|沐浴|护发素|洗面奶|洗脸巾|洁面|护肤|泡脚|卫生巾|湿厕纸/,'care','call shadow stop','洗漱台上常有物件遮挡，可以顺势揭晓','避开护理效果承诺，只演示取放和可见外观'],
  [/手机壳|手机保护套|(?:透明壳|保护壳|软壳).*(?:苹果|iphone)|(?:苹果|iphone).*(?:透明壳|保护壳|软壳)/i,'case','match stop shadow','开孔的负空间可直接揭晓产品','装机需核对具体机型'],
  [/锅底.*(?:清洁|去污|黑垢|除垢)|清洁.*锅底/,'pot','macro reverse call','局部黑垢与整口锅有尺度反差','清洁前后需同条件、连续实拍'],
  [/(?:猫耳朵.*(?:零食|酥脆|饼干|小吃|休闲)|老面猫耳朵|零食.*猫耳朵|^猫耳朵$)/,'snack','shake stop match','名称双关和螺旋造型可同时使用','道具与零食分开，形状按实物核对'],
  [/西梅干|果干|坚果|饼干|零食|腰果|巴旦木|瓜子|开心果|核桃仁|松子仁|煎饼|麻薯|面包|饼干|干脆面|手抓饼|巧克力|奶酪|花生|汤圆|蛋挞|香米|五谷|早餐|红枣|巧趣蛋|奇趣蛋|酸辣粉|辣椒酱|火鸡面|方便面|即食|速食|柿饼|酸菜|炒菜|枸杞|小酥肉粉|调味料/,'food','stop shake beat','食物或包装适合做停格和队列','包装、颗粒和切面以本款为准'],
  [/垃圾袋|抽绳袋/,'bag','reverse shake stop','垃圾回到袋口可以用倒放制造悬念','用实际桶口比大小，承重、防漏须实拍'],
  [/清洁|去污|油污净|除垢|洗衣液|洗洁精|修剪器|洗衣凝珠|干洗剂|清洗剂|去油|抹布|洗碗巾|除尘手套|祛味/,'clean','macro call reverse','使用对象的纹理能形成微距悬念','清洁前后和去污能力需同条件实拍'],
  [/露营灯|照明灯|灯串|应急灯|手提灯|太阳能灯|感应灯|营地灯|头灯|风扇|空调扇/,'appliance','shadow scale call','物件的影子和真实大小可以产生反差','照明、风力等性能须用本款实拍'],
  [/收纳|置物|整理|行李箱/,'organizer','reverse stop call','杂乱与归位形成方向反差','容量和承重需实际装放'],
  [/鞋|背包|耳环|项链|围巾|穿搭|上衣|外套|卫衣|连衣裙|帽子|雷锋帽|渔夫帽|手套|打底衫|内衣|背心|牛仔裤|休闲裤|阔腿裤|长裤|袜子|打底裤|T恤|夹克|保暖衣|毛衣|毛呢|高腰|加绒|毛绒耳罩|双面绒|发圈|发绳|发饰|西装套装/i,'wear','mirror shadow stage','轮廓或佩戴位置能让错位一眼可见','以所选款式为准，不承诺上身效果'],
  [/水杯|保温杯|咖啡|饮料|茶包|杯子|随行杯/,'drink','scale freeze beat','桌面有天然的大小参照和取用节奏','容量、温度和口味不靠特效表达'],
  [/耳机|音箱|键盘|鼠标|手表|充电|手机支架|数据线/,'digital','beat match scale','按键和外形适合节拍或轮廓揭晓','音效不能当作音质或性能实测'],
  [/红包袋|红包封|文具|贴纸|胶带|笔袋|贺卡|利是封|便笺|铅笔|对联|春联/,'stationery','stage reverse match','纸张边缘适合做越界与匹配剪切','原图核对纹样、数量与实际尺寸'],
  [/纸巾|抽纸|卷纸|湿巾|卫生纸|手帕纸/,'paper','call freeze stop','取用位置能制造短暂误会','吸水、湿强和张数以实拍或资料为准']
];

export function creativeFit(name){
  const [,kind,keys,why,proof]=fits.find(([pattern])=>pattern.test(name))||
    [null,'other','stage match shadow','先用商品外轮廓设计揭晓，再补充具体使用情境','核对商品正面和可见细节'];
  const ids=keys.split(' ');
  return {kind,ids,why,proof,recommended:templateById(ids[0])};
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
