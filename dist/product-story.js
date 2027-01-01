import {variantIssue} from './material-choice.js';

// These are staging constraints, never verified product benefits.
const formats=[
  [/针织帽|毛线帽|冷帽/,'hat','试戴展示','同一顶帽子的轮廓、正面图案和颜色全程一致。只演示图中这一面。','半身试戴，转头和理帽沿时保留图案。'],
  [/护手油|手部精粹油|手甲.*油/,'oil','手部护理','只出现一瓶，保持瓶身、标签和盖子形状，不开盖，不演示吸收或护理效果。','手与瓶子接触，交代取用位置和时机。'],
  [/手电筒|手电灯/,'torch','工具取用','保持筒身和灯头比例，灯保持关闭，禁止用模拟光束证明亮度、射程。','第一人称完成寻找和拿取，保持曝光不变。'],
  [/挂抽|悬挂.*纸|挂式抽纸/,'tissue','居家取纸','只展示同一包挂抽，挂孔在上、抽口在下，不展示整箱数量和虚构赠品。','从常用位置伸手，比划取纸路径与障碍物的距离。'],
  [/手机壳/,'case','机型选择','保留原有镜头开孔和边框，禁止推断兼容机型。','沿可见开孔移动，回到完整轮廓。'],
  [/清洁剂|除垢剂/,'cleaner','使用前检查','只展示未开封的商品，不模拟清洁前后对比。','从锅底材质切到包装正面，提示核对适用范围。'],
  [/零食|猫耳朵|饼干|坚果|果干|西梅干/,'food','食品展示','只拍图中可见包装或食物，不虚构内馅、口感或配料。','整体与局部交替，回到食用场景。']
];
const identify=name=>formats.find(([re])=>re.test(name));
export function itemGuide(name,label,base){
  const item=identify(name),alias=identify(label);
  if(item&&alias&&item!==alias)throw Error('短名与当前商品品类不一致，请核对选品。');
  const [,kind,topic,limit,action]=item||alias||[null,'other','商品展示','只展示图中可见的部位，不补画背面或演示未经核实的效果。','完整外观、可见细节、取用场景。'];
  const subject=kind==='hat'?label.replace(/针织帽.*/,'针织帽').replace(/^(?:[^帽]*手套[和与搭配+]*)/,'')||'针织帽':label;
  return {kind,topic,limit,action,subject,anchor:base?.id||'',color:base?.profile?.color||'',spec:base?.profile?.spec||''};
}

// A camera movement or background colour need not be a property of the product.
const reject=/https?:\/\/|www\.|二维码|领券|赠送|买.{0,4}送|[¥￥]|下单立减|全网最低|免单|保证有效|治疗|根治|无效退款|限时抢|到手价|[\d一二三四五六七八九十两百千]+(?:块钱|元|折)/;
const claim=/不油腻|秒吸收|不留油印|改善干裂|不掉屑|不易破|不掉色|防水|耐磨|保暖效果|长效保湿|绝不|百分之百|抗菌|美白|修复受损|一擦就净|亮如白昼|[0-9]+(?:\.\d+)?\s*(?:米|小时|流明|瓦|层|提|包|瓶装|斤|克|毫升|ml|抽(?!纸))|[一二三四五六七八九十两百千万]+(?:层|提|件套|包邮|倍|小时|米远)/i;
export function productIssue(item,text='',verified=[],visual=false,realFootage=false){
  if(!item||!text)return '';
  const normalized=text.normalize('NFKC');
  const body=verified.reduce((s,v)=>v?s.replaceAll(v.normalize('NFKC'),''):s,normalized);
  const subject=visual?normalized.replace(/(?:冰蓝|天蓝|浅蓝|深蓝|宝蓝|藏蓝|玫红|大红|酒红|墨绿|浅绿|米白|纯白|纯黑|浅灰|深灰|奶白|[红蓝绿黑白黄灰粉紫橙棕]色)(?:的)?(?:背景|光源|墙面?|衣服|衣领|上衣|外套|桌面|杯子?|衬衫|毛衣|键盘|鼠标|布景)/g,'布景').split(/[，。！？；、\n]/).filter(s=>/瓶|商品|包装|针织帽|帽子|[色款]帽|筒身|灯头|外壳|纸巾|盒身|挂抽|手机壳|护手油/.test(s)).join(' '):normalized;
  const issue=variantIssue(item,subject);
  if(issue)return issue;
  if(visual&&/标题卡|字幕条|价格牌|广告牌|价签|写上|文字卡|上下横幅|叠加字幕|分屏对比|促销海报|弹出文字|人声旁白/.test(body))
    return '画面只拍动作，标题和文字请留给后期字幕';
  if(visual&&!realFootage&&item.kind==='oil'&&/拧开|打开瓶盖|挤出|滴出|换瓶|两瓶|多瓶/.test(body))return '本款仅拍单瓶取放，不模拟开盖或用量';
  if(visual&&!realFootage&&item.kind==='torch'&&/打开灯|照亮|光束照|模拟光柱|点亮灯|射出光/.test(body))return '亮度演示请使用同款实拍';
  if(reject.test(normalized))return '请移除价格、促销、链接或效果承诺';
  if(item.kind==='hat'&&(/手套|套装|两件套/.test(body)||!item.sides&&/双面|两面|翻面|另一面|换面|反面|翻过来/.test(body)))return '单品图不能推断套装、赠品或另一面';
  if(item.kind==='oil'&&/乌木雪松|乌木玫瑰|玫瑰香|雪松香/.test(body))return '请先核实当前款式的香型';
  if(item.kind==='tissue'&&/原生木浆|纯木浆|赠挂钩/.test(body))return '请核实纸品成分或赠品';
  if(claim.test(body.replace(/(?:往|向)上(?:轻轻)?一提/g,'')))return '请核实商品参数或功效，避免自行推断';
  return '';
}

// These claims would need an actual performance demonstration regardless of
// the text prompt. AI segments can only show an imaginative setup.
export function effectProof(kind,text){
  if(/连续实拍|同一曝光|灯光实测|实测亮度|实拍对比|实拍推开|同机位记录/.test(text))return true;
  if(kind==='torch')return /开灯|打开.{0,4}灯|点亮|光束|光柱|光斑|照亮|照墙|射程|亮度实测|照明实测|伸缩变焦|推拉.{0,5}灯头|(?:拉长|拉伸|推出|拔出).{0,4}灯头|灯头.{0,5}(?:拉伸|伸长|拉长|伸缩|伸出)/.test(text);
  if(kind==='cleaner')return /擦去|去污效果|[擦去洗清]掉|恢复光洁|焕然一新|洁净如新|一擦|前后对比|变干净|黑垢消失|清洁效果/.test(text);
  if(kind==='case')return /摔落|摔不坏|跌落|防摔测试|装入手机|套上手机/.test(text);
  if(kind==='tissue')return /浸湿|拉扯|湿水|撕扯|吸水|遇水/.test(text);
  if(kind==='oil')return /挤出|打开瓶盖|滴出|推开油|吸收|涂抹/.test(text);
  return false;
}
