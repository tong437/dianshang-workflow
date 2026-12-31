// Only compare variants inside one task. Missing evidence is not a confirmed match.
export function compatible(base,item){
  if(!base||!item||base.id===item.id)return true;
  if(base.productId&&item.productId&&base.productId!==item.productId)return false;
  const a=base.profile,b=item.profile;
  if(!a||!b)return true;
  if(a.multi||b.multi)return false;
  const spec=p=>p.spec?.replace(/\s/g,'').replace('毫升','ml').toLowerCase();
  if(a.spec&&b.spec&&spec(a)!==spec(b))return false;
  if(a.color&&b.color&&a.color!==b.color)return false;
  if(a&&b&&(item.parent===base.id||base.parent===item.id))return true;
  if(b.category==='使用场景'&&b.environment&&!b.color&&!b.spec)return true;
  return (!a.color&&!b.color||a.color===b.color)&&(!a.spec&&!b.spec||spec(a)===spec(b));
}
export function chooseBase(assets,requested=''){
  const pool=assets.filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&a.profile?.usable&&!a.profile.multi&&!a.profile.environment&&!variantIssue(a.profile,requested));
  const {colors,specs}=variantOf(requested);
  const score=a=>(colors.includes(a.profile.color)?50:0)+(a.profile.spec&&specs.includes(a.profile.spec)?50:0)+
    ({单包正面:95,白底图:100,商品全貌:80,商品特写:55,使用场景:45,真人展示:30}[a.category]||0)
    +(a.profile.model?80:0)-((a.profile.flags?.length||0)*4)+Math.min(8,(a.width||0)/200);
  return pool.sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
}
export function canReference(a){
  return !a.alternate&&!a.conflict&&!['营销海报','真人展示'].includes(a.category)&&
    (!a.profile||!!(a.profile.model&&!a.profile.multi&&!a.profile.flags?.length));
}

// A catalogue page is evidence, never a second model input. Only bind a
// distinct, clean image after the operator confirms the exact variant.
export function sideCandidate(a,base){
  return !!(base&&a&&a.kind==='image'&&a.id!==base.id&&a.id!==base.parent&&a.parent!==base.id&&
    (!a.parent||a.parent!==base.parent)&&a.profile?.usable&&a.profile.model&&
    ['owned','licensed','preview'].includes(a.rights)&&canReference(a)&&compatible(base,a));
}

export function verifiedMaterials(assets,base,selection){
  const {reverseId,sku,proofIds,confirmed}=selection;
  const other=assets.find(a=>a.id===reverseId);
  if(!base?.profile?.usable||base.id!==selection.baseId||base.conflict||base.alternate)
    throw Error('基准图已变化，请重新核对商品资料。');
  if(reverseId&&(!canReference(base)||!sideCandidate(other,base)))
    throw Error('两面需要不同的同款干净商品图，请核对颜色、规格和图片。');
  if(confirmed!==true||typeof sku!=='string'||!sku.trim()||sku.length>32||/[<>\p{Cc}]/u.test(sku)||
    variantIssue(base.profile,sku)||variantIssue(other?.profile,sku))throw Error('请核对款式名称、颜色和规格。');
  if(!Array.isArray(proofIds)||!proofIds.length||proofIds.length>8||new Set(proofIds).size!==proofIds.length)
    throw Error('请选择 1–8 张同款商品资料图。');
  const selected=proofIds.map(id=>assets.find(a=>a.id===id));
  if(selected.some(a=>!a||a.kind!=='image'||a.conflict||a.alternate||a.category==='场景末帧')||
    new Set([base,other,...selected].map(a=>a?.productId).filter(Boolean).map(String)).size>1||
    selected.some(a=>a.profile?.model&&!compatible(base,a)))
    throw Error('关联图与当前商品不一致，请重新核对。');
  return {baseId:base.id,reverseId:other?.id,sku:sku.trim(),proofIds,confirmed:true};
}

// Use a matching listing only to support a reversible design. The other
// work's colours, kit, product claims and talent never establish SKU facts.
export function reversibleEvidence(assets,base,facts=[],selection){
  if(!base?.profile?.usable||!canReference(base)||!base.profile.color)return;
  const dual=/双面双色|一帽两戴|翻面即换色/;
  const contrary=/单面款|仅单面|只能单面|不能翻面|(?:并非|非|不支持|不是|没有|不可)(?:双面|一帽两戴|翻面)/;
  if(facts.some(text=>contrary.test(text))||contrary.test(selection?.sku))return;
  if(facts.some(text=>dual.test(text)))return {ids:[],basis:'已核实商品资料'};
  const photos=assets.filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&a.id!==base.id&&
    (selection?.proofIds.includes(a.id)||base.productId&&a.productId===base.productId)&&
    !a.profile?.words?.some(w=>contrary.test(w))&&a.profile?.words?.some(w=>dual.test(w)));
  const confirmed=photos.find(a=>selection?.proofIds.includes(a.id));
  if(confirmed)return {ids:[confirmed.id],basis:'已选商品资料图'};
  const listing=photos.filter(a=>a.productId&&a.productId===base.productId&&a.rights==='preview'&&
    (!a.profile.color||a.profile.color===base.profile.color));
  if(listing.length>=2)return {ids:listing.slice(0,2).map(a=>a.id),basis:'同一商品的两张详情图 · 款式待核'};
}

export function checkMaterials(plan,assets){
  const selection=plan.item?.materials;
  const supplement=plan.item?.supplement;
  if(!selection&&!supplement)return;
  const base=assets.find(a=>a.id===plan.item.anchor);
  const sides=selection?verifiedMaterials(assets,base,selection):{baseId:plan.item.anchor};
  if(supplement){
    const evidence=reversibleEvidence(assets.filter(a=>a===base||supplement.ids.includes(a.id)),base,plan.verified,selection);
    if(!evidence||evidence.ids.length!==supplement.ids.length)throw Error('换面依据已变化，请重新核对商品资料。');
  }
  if(!sides.reverseId&&!supplement)return;
  let switched=false;
  for(const key of ['hookA','hookB',...plan.order]){
    const shot=plan.shots[key];
    if(shot.side==='reverse'){
      if(!switched&&shot.method!=='换面展示')throw Error('另一面应从换面镜头开始。');
      switched=true;
    }else if(switched)throw Error('换面前后顺序已变更，请重新编排。');
    if(shot.pictureId!==(switched&&sides.reverseId?sides.reverseId:sides.baseId))throw Error('本镜与已核实的两面图不符，请恢复对应图片。');
    if(switched&&supplement&&shot.sourceMode==='still')throw Error('换面需按对标重拍，不能用基准面静图代替另一面。');
  }
  if(!switched)throw Error('缺少另一面的展示镜头。');
}
// Describe what can actually be fixed with the available material.
export function materialGap(assets){
  const images=assets.filter(a=>a.kind==='image'&&!a.alternate&&!a.conflict);
  if(!images.length)return '缺同款商品图，请先在素材库获取详情图。';
  const crop=images.filter(a=>canCrop(a)&&!canReference(a));
  if(crop.length){
    const kind=[...new Set(crop.map(a=>a.category).filter(Boolean))].slice(0,2).join('、')||'原图';
    const reason=crop.some(a=>a.profile?.flags?.includes('广告文字'))?'含广告字':'需要复核';
    return kind+reason+'。可在分镜中裁出完整单品，避开手部、文字和标注。';
  }
  if(images.every(a=>a.category==='真人展示'))return '现有图片都含人物，不能作为单品参考。请在素材库获取同款商品图。';
  const problems=[...new Set(images.flatMap(a=>a.profile?.flags||[]))].slice(0,3);
  return (problems.length?'图片含'+problems.join('、'):'没有可确认的单款外观')+'，请补充同款商品图。';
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
  return assets.filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&a.profile?.usable&&compatible(base,a)&&a.category===action)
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
// An identified single-SKU poster can be a crop source only. Never pass
// the poster itself to the generator or trust unscreened historical crops.
function singlePoster(a){
  const p=a.profile;
  return a.category==='营销海报'&&a.productId&&p?.spec&&!p.multi&&!p.environment&&
    p.category==='营销海报'&&p.flags?.every(f=>f==='广告文字');
}
function portraitPoster(a){
  const p=a.profile;
  return a.category==='真人展示'&&a.screened===true&&a.productId&&p?.category==='真人展示'&&
    !p.multi&&!p.environment&&p.flags?.length===1&&p.flags[0]==='广告文字';
}
export function canCrop(a){
  if(a.kind!=='image'||a.conflict||a.alternate||!['owned','licensed','preview'].includes(a.rights))return false;
  const p=a.profile;
  if(a.category==='真人展示')return !!portraitPoster(a);
  return canReference(a)||!!singlePoster(a)||!!(p?.usable&&!p.multi&&!p.environment&&p.category!=='真人展示'&&
    p.flags.every(flag=>flag==='广告文字'));
}

// A previous canvas can contain older crops made before local screening was added.
export function validPack(pack,sources){
  if(pack.category!=='单包正面'||pack.conflict||!canReference(pack)||pack.profile?.edgeText)return false;
  const src=sources.find(a=>a.id===pack.parent&&a.kind==='image'&&!a.conflict&&!a.alternate);
  if(!src||!compatible(src,pack))return false;
  if(src.category==='真人展示')return !!(canCrop(src)&&pack.screenedDetail===true&&pack.productId===src.productId&&
    pack.profile?.packageFace&&pack.profile.model&&pack.region?.w>0&&pack.region.h>0&&pack.region.w*pack.region.h<.35);
  if(singlePoster(src)&&pack.screenedDetail===true)return !!(pack.productId===src.productId&&pack.profile?.model&&
    pack.region?.w>0&&pack.region.h>0&&pack.region.w*pack.region.h<.65);
  if(canCrop(src)&&!singlePoster(src))return !!(canReference(src)||pack.profile?.model);
  // A previously saved single pack cut from a poster must pass a fresh
  // crop-level inspection. The original itself is never a model input.
  const p=src.profile;
  return !!(src.category==='营销海报'&&p&&!p.multi&&p.color&&p.color===pack.profile?.color&&
    !p.flags?.includes('疑似水印')&&pack.productId&&pack.productId===src.productId&&
    pack.profile.packageFace&&pack.profile.model&&pack.region&&pack.region.w>0&&pack.region.h>0&&pack.region.w*pack.region.h<.65);
}

// Shared by setup, editing, rendering and LibTV. A crop is a new image,
// never evidence for the source poster's claims, variants or video.
export function planningAssets(assets=[],media=[],product){
  const productId=String(product?.sourceProductId||product?.buyinEvidence?.productId||'');
  const current=a=>!productId||!a.productId||String(a.productId)===productId;
  const selected=assets.map(a=>current(a)?a:{...a,conflict:'商品 ID 已变更'});
  const derived=media.filter(a=>a.kind==='image'&&current(a)&&validPack(a,selected)&&!selected.some(b=>b.id===a.id));
  return [...selected,...derived.map(a=>({...a,name:'单品裁图'+(a.profile?.color?' · '+a.profile.color+'色':''),screened:true}))];
}

const identityColors=/冰渊蓝|壤丘金|红运灰|石墨灰|云霜紫|冰蓝|天蓝|浅蓝|深蓝|宝蓝|藏蓝|玫红|大红|酒红|墨绿|浅绿|米白|纯白|纯黑|浅灰|深灰|奶白|[红蓝绿黑白黄灰粉紫橙棕]色/g;
export function variantOf(value=''){
  const normalized=value.normalize('NFKC').replaceAll('毫升','ml').replace(/\s/g,'').toLowerCase();
  const colors=[...new Set([...(normalized.match(identityColors)||[]),
    ...(normalized.match(/[红蓝绿黑白黄灰粉紫橙棕](?=瓶|款|帽|色款)/g)||[])].map(s=>s.replace('色','').at(-1)))];
  const specs=normalized.match(/\d+(?:\.\d+)?(?:ml|抽(?!纸)|件装|片装|粒装)/g)||[];
  return {colors,specs};
}
export function variantIssue(profile,text){
  if(!profile)return '';
  const {colors,specs}=variantOf(text);
  if(profile.color&&colors.some(v=>!profile.color.includes(v)))return '颜色与商品基准图不符';
  const expected=variantOf(profile.spec||'').specs;
  if(expected.some(w=>specs.some(s=>s.replace(/^[\d.]+/,'')===w.replace(/^[\d.]+/,'')&&s!==w)))return '规格与商品基准图不符';
  return '';
}
