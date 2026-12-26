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

function eligible(text,item){
  if(!text||risky.test(text)||ads.test(text)||instructions.test(text)||unsupported.test(text)||productIssue(item,text))return false;
  if(item.kind==='hat'&&/手套|耳机|触屏|手机|套装|折边|尖角/.test(text))return false;
  if(/品牌|牌子|型号|旗舰店|系列|出品/.test(text))return false;
  return !/[红橙黄绿青蓝紫黑白灰粉棕咖]色|[红蓝黑灰白]帽|黑灰|藏青/.test(text);
}

function clauses(raw,item){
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
  const parts=[];
  for(const m of text.matchAll(/([^,，。！？!?；;\n]+)([,，。！？!?；;\n]*)/g)){
    const phrase=m[1].trim();
    if(!eligible(phrase,item)||dangling.test(phrase))continue;
    if(/^(男生和女生)?披头发扎辫子$|可以[带戴]$/.test(phrase))continue;
    const stop=/[?？]/.test(m[2])?'？':/[!！]/.test(m[2])?'！':/[。；;]/.test(m[2])?'。':'，';
    parts.push({phrase,stop});
  }
  return parts;
}

function candidates(raw,item,limit,continues){
  const parts=clauses(raw,item);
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
      if(eligible(value,item))result.push(value);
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
      const choices=candidates(raw,item,i?36:18,continues);
      for(const line of choices){
        if(keys.has(bare(line)))continue;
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
