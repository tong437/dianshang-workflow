// Only compare variants inside one task. Missing evidence is not a confirmed match.
export function compatible(base,item){
  if(!base||!item||base.id===item.id)return true;
  if(base.productId&&item.productId&&base.productId!==item.productId)return false;
  const a=base.profile,b=item.profile;
  if(!a||!b)return true;
  if(a.multi||b.multi)return false;
  if(a.spec&&b.spec&&a.spec!==b.spec)return false;
  if(a.color&&b.color&&a.color!==b.color)return false;
  if(b.category==='使用场景'&&b.environment&&!b.color&&!b.spec)return true;
  return (!a.color&&!b.color||a.color===b.color)&&(!a.spec&&!b.spec||a.spec===b.spec);
}
export function chooseBase(assets){
  const pool=assets.filter(a=>a.kind==='image'&&!a.conflict&&a.profile?.usable&&!a.profile.multi&&!a.profile.environment);
  const score=a=>({白底图:100,商品全貌:80,商品特写:55,使用场景:45,真人展示:30}[a.category]||0)
    +(a.profile.model?20:0)-(a.profile.flags.length*4)+Math.min(8,(a.width||0)/200);
  return pool.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
}
export function canReference(a){
  return a.category!=='营销海报'&&(a.profile?a.profile.model:true);
}
export function usage(a,base){
  if(!a.profile)return '待识别';
  if(!a.profile.usable)return a.category==='真人展示'?'仅参考动作 · 核对款式和肖像授权':'仅供理解卖点';
  if(!compatible(base,a))return '颜色或规格待核对';
  return [a.rights==='preview'||a.profile.flags.length?'仅审片':'可入片',a.profile.model?'Seedance 参考':''].filter(Boolean).join(' · ');
}
export function selectShot(shot,assets){
  const base=chooseBase(assets);
  if(!base)return;
  const text=[shot.label,shot.purpose,shot.framing,shot.direction,shot.narration].join(' ');
  const detail=/特写|微距|瓶口|灯头|纹理|质地/.test(text);
  const action=detail?'商品特写':/佩戴|上身|穿搭|戴上|试穿|搭配|模特/.test(text)?'真人展示':
    /伸手|手持|抬手|取用|照明|光束|夜间|门锁|锁孔|台阶|户外|远射|抽取|演示|场景/.test(text)?'使用场景':
    /近景|特写|纹理|瓶口|灯头|推开|质地|细节|微距/.test(text)||shot.layout==='detail'?'商品特写':'';
  if(!action||shot.fact||shot.layout==='check')return base;
  const night=/夜|照明|光束|锁孔|台阶/.test(text);
  const score=a=>(a.profile.environment&&night?8:0)+(a.profile.words||[]).filter(w=>w.length>=2&&text.includes(w)).length-a.profile.flags.length;
  return assets.filter(a=>a.kind==='image'&&!a.conflict&&a.profile?.usable&&compatible(base,a)&&a.category===action)
    .sort((a,b)=>score(b)-score(a))[0]||base;
}

// Keep OCR local until a person verifies the variant and selects a short excerpt.
export function productClues(assets){
  const rows=new Map();
  for(const a of assets){
    if(a.kind!=='image'||a.conflict||a.alternate)continue;
    for(const word of a.profile?.words||[]){
      const line=word.normalize('NFKC').trim();
      if(/折扣|券|¥|元起|买赠|免费|满减|退款|包邮|赠送|加量|翻倍|销量|不含|不支持|不适用|非标|不能/.test(line))continue;
      const matches=line.match(/(?:\b[A-Z]{1,6}-\d{3,8}\b|(?<![\d.])\d{1,5}(?:\.\d+)?\s*(?:ml|毫升|克装|抽装|件装|片装)|USB充电|机械伸缩变焦|双面双色|双面针织帽|一帽两戴|触屏手套|乌木玫瑰|乌木雪松)/gi)||[];
      for(const text of matches){
        const key=text.toLowerCase().replace(/\s/g,'').replace('毫升','ml');
        if(!rows.has(key))rows.set(key,{text,line,id:a.id,name:a.name});
      }
    }
  }
  return [...rows.values()].slice(0,8);
}

// A source may be suitable for local editing while still blocked for upload.
export function canCrop(a){
  if(a.kind!=='image'||a.conflict||a.alternate||!['owned','licensed','preview'].includes(a.rights))return false;
  const p=a.profile;
  return canReference(a)||!!(p?.usable&&!p.multi&&!p.environment&&p.category!=='真人展示'&&
    p.flags.every(flag=>flag==='广告文字'));
}

// A previous canvas can contain older crops made before local screening was added.
export function validPack(pack,sources){
  return pack.category==='单包正面'&&!pack.conflict&&canReference(pack)&&
    sources.some(src=>src.id===pack.parent&&canCrop(src)&&(canReference(src)||pack.profile?.model));
}
