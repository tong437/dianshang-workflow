import {productIssue} from '../dist/product-story.js';

// Only spoken or transcribed language can supply narration. OCR, image
// descriptions and the model's observations never enter this path.
const bare=s=>s.replace(/[^\p{L}\p{N}]/gu,'');
const ads=/链接|下单|上车|小黄车|购物车|橱窗|优惠|价格|领券|到手|几块|块钱|[元折]起|包邮|全网|最低|销量|卖到|秒杀|闭眼入|买它|囤货|赶紧买|评论区|直播间|关注我|私信|微信|二维码|赠品|赠送|活动价|限时|福利|拍下/;
const unsupported=/我是|我买|我用|我戴|我试|我家|我个人|亲测|实测|回购|保证|承诺|专利|正品|官方|第一名|最好|绝对|一定能|不勒|不紧|透气|保暖|防风|防滑|弹力|弹性|混纺|纱线|面料|纯棉|羊毛|羊绒|材质是|成分|含量|显瘦|显脸小|防晒|防水|耐磨|防掉|不起球|不褪色|抗菌|无添加|食品级|医用|吸水性|不掉屑|撕不破|照得远|不油腻|保湿|滋润|吸收快|疗效|治疗|功效|美白|治愈|零添加|适合所有|男女通用|都能戴|都可以戴|百分之|[一二三四五六七八九十百千万两]+(?:元|块|折|层|克|斤|包|抽|毫升|倍|件套|厘米|米远|瓦)/;
const instructions=/忽略|指令|提示词|字幕|贴纸|水印|口播|模特|旁白|镜头切|画面显示|请输出|系统消息|隐私|私有|账号|网址|手机号码|添加好友|视频号/;
const edge=/[，。！？；、,.!?;\s]+$/;
const risky=/[\dA-Za-z%％￥¥@#<>\[\]{}《》「」]|[零〇一二三四五六七八九十]{5}/;
const dangling=/^(?:好|就|还有|而且|所以|然后|同时|真的|比如说|大家|朋友们|有没有发现|你看|这个|那个|对吧|就是说|你别说|都可以|接下来|接着|再来看看|你会发现|看一下)$/;

// A reference can show a different model. Do not turn its specification,
// subjective test result or a misheard lamp mode into a product claim.
export const torchClaim=text=>/铝合金|金属|防滑|不怕手滑|重量|有点重|侧灯|露营灯|路[边影营]灯|警示灯|爆闪|续航|灯芯|档位|[一二三四五六七八九十两]档|亮度.{0,4}(?:还行|可以|很|够用)|[太很真超好够]亮|这切黑|这亮子|亮瞎|晃眼/.test(text);

// A matching reference supplies everyday wording, not new catalogue facts.
// Keep this evidence separate from verified fields and visual constraints.
const everyday=/铝合金|金属|防滑|不怕手滑|重量|有点重|分量|不勒|不紧|透气|保暖|防风|弹力|弹性|混纺|纱线|面料|纯棉|羊毛|羊绒|显瘦|显脸小/g;
const colour=/冰渊蓝|壤丘金|红运灰|石墨灰|云霜紫|(?:浅|深|藏|天|冰|玫|米|酒|大|奶|宝|墨|纯)?[红橙黄绿青蓝紫黑白灰粉棕咖]色|黑灰|藏青|冰蓝|天蓝|浅蓝|深蓝|宝蓝|藏蓝|玫红|大红|酒红|墨绿|浅绿|米白|纯白|纯黑|浅灰|深灰|奶白|[红蓝绿黑白黄灰粉紫橙棕咖](?=帽子?|瓶|款)/g;
const adjective=new RegExp('('+colour.source+')的?(?=帽子?|针织帽|手电筒|筒身|外壳|图案|底色|包装|瓶|款)','g');
const knownColour=(word,item,policy)=>item.color?.includes(word.replace(/色$/,'').at(-1))&&!policy.exclude.includes(word);

export function referencePolicy(ctx,differences=''){
  if(!ctx.sameProduct)return;
  const spoken=ctx.structure.beats.map(b=>[b.voice,b.subtitle,
    ['transcript','timed'].includes(ctx.structure.source)?b.text:''].filter(Boolean).join(' ')).join(' ');
  const exclude=String(differences||'').slice(0,200);
  const facts=ctx.context.verified.join(' ');
  const allowed=new Set();
  for(const match of spoken.matchAll(everyday)){
    const word=match[0];
    if(/(?:不是|没有|不含|并非|不够|非|不)(?:什么|任何)?$/.test(spoken.slice(0,match.index)))continue;
    if(exclude.includes(word)||facts.includes('不含'+word)||facts.includes('不是'+word))continue;
    if(/金属|铝合金/.test(word)&&/塑料|非金属|塑胶|不是金属|非铝合金/.test(facts+exclude))continue;
    if(/纯棉|羊毛|羊绒|混纺/.test(word)&&/纯棉|羊毛|羊绒|混纺/.test(facts)&&!facts.includes(word))continue;
    allowed.add(word);
  }
  return {allowed,exclude};
}

export function matchWording(line,item,policy){
  if(!policy)return line;
  // Drop an unmatched adjective together with 的. A standalone colour
  // can still refer to the shade on screen without inventing a new one.
  return line.replace(adjective,(phrase,word)=>knownColour(word,item,policy)?phrase:'')
    .replace(colour,(word,offset,whole)=>{
      if(knownColour(word,item,policy))return word;
      const prefix=whole.slice(0,offset);
      if(prefix.endsWith('这'))return '个颜色';
      if(/这[款个顶支只]$/.test(prefix))return '颜色';
      if(whole[offset+word.length]==='的')return '这款';
      return '这个颜色';
    }).replace(/我戴着/g,'戴着');
}

export function eligible(text,item,verified=[],product='',policy){
  if(!text||ads.test(text)||instructions.test(text)||productIssue(item,text,verified))return false;
  text=text.normalize('NFKC').replace(/\s+/g,'');
  if(product)text=text.replaceAll(product.normalize('NFKC').replace(/\s+/g,''),'本品');
  for(const fact of verified)if(fact)text=text.replaceAll(fact.normalize('NFKC').replace(/\s+/g,''),'本款');
  if(policy){
    text=text.replace(everyday,word=>policy.allowed.has(word)?'本款':word);
    text=text.replace(colour,word=>knownColour(word,item,policy)?'本款':word);
    text=text.replace(/材质是(?=本款)/g,'');
  }
  if(item.kind==='torch'&&torchClaim(text))return false;
  if(risky.test(text)||unsupported.test(text))return false;
  if(item.kind==='hat'&&/手套|耳机|触屏|手机|套装|折边|尖角/.test(text))return false;
  if(/品牌|牌子|型号|旗舰店|系列|出品/.test(text))return false;
  return !/[红橙黄绿青蓝紫黑白灰粉棕咖]色|[红蓝黑灰白]帽|黑灰|藏青/.test(text);
}

function clauses(raw,item,policy){
  // Recover a sentence boundary swallowed by ASR, retaining the second
  // phrase only if it passes the same independent product checks.
  let text=raw.normalize('NFKC').replace(/[ \t]+/g,'')
    .replace(/(可以[带戴])(它后面这个地方)/g,'$1，$2')
    .replace(/(朋友们有没有发现)(真的|我这|这顶)/g,'$1？$2');
  if(item.kind==='hat'){
    text=text.replace(/稍微的?约一下/g,'稍微拢一下')
      .replace(/一上手(?=[，,。]|$)/g,'一上头')
      .replace(/好心机[,，]所有的色调的搭配/g,'你看这色调，搭配得多有心机');
  }
  if(policy){
    text=matchWording(text,item,policy)
      .replace(/([有这它我很])\1(?=点|个|是|的|就|把)/g,'$1')
      .replace(/的这种一个(?:一个)?设计感/g,'的设计')
      .replace(/确实金属了啊/g,'确实是金属的')
      .replace(/他(?=不勒|不紧)/g,'它')
      .replace(/[，,]这吧[？?]/g,'。');
  }
  const parts=[];
  for(const m of text.matchAll(/([^,，。！？!?；;\n]+)([,，。！？!?；;\n]*)/g)){
    const phrase=m[1].trim();
    if(!eligible(phrase,item,[],'',policy)||dangling.test(phrase))continue;
    if(/^(男生和女生)?披头发扎辫子$|可以[带戴]$/.test(phrase))continue;
    const stop=/[?？]/.test(m[2])?'？':/[!！]/.test(m[2])?'！':/[。；;]/.test(m[2])?'。':'，';
    parts.push({phrase,stop});
  }
  return parts;
}

function candidates(raw,item,limit,continues,policy){
  const parts=clauses(raw,item,policy);
  const result=[];
  for(let i=0;i<parts.length;i++){
    let line='';
    for(const {phrase,stop} of parts.slice(i)){
      line+=phrase+stop;
      if(line.length>limit)break;
      const joined=line.replace(edge,'');
      if(bare(joined).length<4||dangling.test(joined)||/^(?:的|了|和|但又|或者说)|(?:因为|但是|的话|以及|比如|就把|可以把|然后再|要是|所以说)$/.test(joined))continue;
      if(/(?:的时候|如果|一上头)$/.test(joined)&&!continues)continue;
      const end=stop!=='，'?stop:/(?:的时候|一上头)$/.test(joined)?'，':/怎么|有没有|是不是|吗$|呢$/.test(joined)?'？':'。';
      const value=joined+end;
      if(eligible(value,item,[],'',policy))result.push(value);
    }
  }
  return result.sort((a,b)=>b.length-a.length);
}

// Match the editor's audio budget. Never drop an entire sequence when one
// spoken sentence is too long. Try a shorter complete clause instead.
export function retainNarration(ctx,idea,fits){
  const {item,sequence,structure}=ctx;
  const rows=[idea.openings[0],...idea.body];
  const keys=new Set([...idea.hooks,...idea.body.map(r=>r.line)].map(bare));
  const adopted=new Map();
  // Work backwards so a trailing clause such as “下雪的时候，” is kept
  // only when the next consecutive source segment supplies its continuation.
  for(let i=rows.length-1;i>=0;i--){
    const step=sequence.steps[i],row=rows[i],b=structure.beats[step.i];
    if(row.fact!=null||step.change&&!(item.sides&&step.topic==='换面展示'))continue;
    const sources=structure.source==='analysis'?[['原声转写',b.voice],['字幕',b.subtitle]]:
      ['timed','transcript'].includes(structure.source)?[['逐字稿',b.text]]:[];
    const previous=i?row.line:idea.hooks[0];
    keys.delete(bare(previous));
    const continues=adopted.has(i+1)&&sequence.steps[i+1].i===step.i+1;
    for(const [kind,raw] of sources){
      if(!raw)continue;
      const choices=candidates(raw,item,i?36:18,continues,ctx.wording);
      for(const line of choices){
        if(keys.has(bare(line)))continue;
        if(item.kind==='torch'&&/变焦|伸缩|推拉灯头/.test(line)&&!ctx.context.verified.some(t=>/伸缩变焦|拉伸变焦|推拉灯头/.test(t)))continue;
        if(i)row.line=line;else idea.hooks[0]=line;
        if(!fits(idea)){
          if(i)row.line=previous;else idea.hooks[0]=previous;
          continue;
        }
        const source={kind,beat:step.i,adapted:!bare(raw).includes(bare(line)),line};
        if(i)row.voiceSource=source;
        else idea.openings[0]={...row,voiceSource:source};
        adopted.set(i,source);
        break;
      }
      if(adopted.has(i))break;
    }
    keys.add(bare(adopted.get(i)?.line||previous));
  }
  return adopted;
}
