// Shared across local planning, script export and the storyboard preview.
export const modes={
  face:['露脸讲解','正面看镜头引出问题，商品在脸侧清晰可见。'],
  half:['半身展示','同一人上半身入镜，展示搭配和操作，商品不遮脸。'],
  hands:['手部特写','只拍手与商品，不出现人脸或上半身。'],
  pov:['第一人称','以使用者的视线跟随手部动作，镜头中不出现人脸。'],
  product:['仅商品','只拍商品与静物，不出现人物或手部。']
};
export const niches={daily:'日用家居',beauty:'美妆护理',wear:'服饰穿搭',gear:'工具户外',tech:'数码',food:'食品'};
export const tones={friendly:'自然分享',calm:'耐心讲解',direct:'简洁实用',lively:'轻快活泼'};
export const visible=mode=>['face','half'].includes(mode);
export const photoUrl=key=>'/api/presenters/images/'+encodeURIComponent(key);
function matchPerson(label,list,id){
  const niche=/帽|穿搭|外套|衣服|围巾|服装/.test(label)?'wear':
    /美妆|油脂|面膜|护肤|护手|香水|精华|口红/.test(label)?'beauty':
    /手电|工具|户外|露营|扳手|螺丝/.test(label)?'gear':
    /手机|耳机|数码|键盘|充电/.test(label)?'tech':
    /零食|食品|干果|饼干|咖啡|坚果|西梅/.test(label)?'food':'daily';
  const active=list.filter(p=>!p.archived);
  const person=active.find(p=>p.id===id)||active.find(p=>p.niches.includes(niche))||active[0];
  return {niche,person};
}
// Existing saved plans can still describe a manually chosen mode.
export function castingFor(label,rec,style,list,mode='',id=''){
  const {niche,person}=matchPerson(label,list,id);
  const suggested=autoCast(label,rec,style,list,id).mode;
  const actual=style==='A'?'product':mode||suggested;
  return {mode:actual,person:actual==='product'?null:person,niche,suggested};
}
// In the current LibTV workflow the draft is silent and accepts product references only.
// Pick a visual role for the presenter without assuming face matching or lip sync.
export function autoCast(label,rec,style,people,id='',focus=''){
  const {niche,person}=matchPerson(label,people,id);
  const wear=niche==='wear'||rec.kind==='穿搭展示';
  const hands=/手部|涂抹|试用|抽纸|拆箱|单手|手背|指缘/.test(focus);
  const product=style==='A'||/只拍商品|纯商品|静物展示/.test(focus);
  const talk=rec.kind==='人物分享'||/人物分享|露脸|对镜/.test(focus);
  let mode;
  if(product)mode='product';
  else if(/第一人称|主观视角/.test(focus))mode='pov';
  else if(hands||/不露脸|不出镜/.test(focus))mode='hands';
  else if(wear)mode='half';
  else if(niche==='gear')mode='pov';
  else if(rec.demo&&(!talk||!rec.talkDominant))mode='hands';
  else if(talk)mode='face';
  else if(rec.kind==='商品展示')mode='product';
  else mode='hands';
  if(!person&&visible(mode))mode=wear?'product':'hands';
  return {mode,person:mode==='product'?null:person,automatic:true};
}
export function presentation(cast){
  if(cast.automatic&&cast.mode==='face')return ['人物引入','开头人物自然看向商品，随后切商品动作。人物不说话，后期加旁白。'];
  return modes[cast.mode];
}

export function castLine(cast){
  if(!cast)return '';
  const {mode,person}=cast;
  const identity=person?person.name+' · v'+person.version+' · '+tones[person.tone]:'';
  return [presentation(cast)[0],identity,person&&!visible(mode)&&'仅沿用讲述风格',presentation(cast)[1]].filter(Boolean).join(' · ');
}
export function castDirection(cast){
  if(!cast)return '';
  const {person,mode}=cast;
  return [presentation(cast)[1],visible(mode)&&person?.look,visible(mode)&&'各镜保持同一人物、发型和服装。'].filter(Boolean).join(' ');
}
