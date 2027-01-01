import {storyCard,storyFields,storyText} from '../dist/story-cards.js';

// Project the frozen review to cross-product text. The original review and
// final cut remain available locally, including their real dialogue.
export function filmStory(data){
  const {recipe,shots}=data;
  const person=data.mode?.split(' · ')[0];
  const subject=data.product;
  const clean=value=>{
    if(typeof value!=='string')return '';
    let text=value;
    if(subject)text=text.replaceAll(subject,'商品');
    if(person&&person!=='商品展示')text=text.replaceAll(person,'主角');
    // Old review labels can be shorter than the saved catalog name.
    return text.replace(/(?:一袋|老面)?猫耳朵(?:零食)?|(?:双面)?针织帽|(?:微笑鲨\s*5003)?手电筒/g,'商品')
      .replace(/https?:\/\/\S+|data:\S+|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}/gi,'')
      .replace(/[<>\p{Cc}]/gu,' ').trim();
  };
  if(recipe.storyMode==='visual')return {clean};
  let card,originalStory;
  if(recipe.storyCard?.v===1){
    const raw=recipe.storyCard;
    card=storyCard(['legacy','review','inferred','preset'].includes(raw.source)?raw.source:'inferred',
      Object.fromEntries(storyFields.map(k=>[k,clean(raw[k])])));
  }
  if(!card||!storyText(card)){
    const methods=shots.map(s=>s.method).join(' → ');
    const original=clean(data.story);
    const legacy=original&&original!==clean(methods)&&!original.includes('→');
    const title=clean(recipe.title);
    if(legacy)originalStory=original;
    const window=/碎窗|破窗/.test(methods)&&/取走/.test(methods)&&/街角/.test(methods);
    if(window){
      card=storyCard(legacy?'legacy':'inferred',{title,hook:'主角看中了什么，离开时还舍不得移开目光？',
        goal:'主角被座位上的商品吸引，想把它带走。',conflict:'隔着完整车窗，视线先落到商品。',
        turn:'用一次虚构碎窗特效夸张表现吸引力。抓稳后取走，空座证明商品已离开。',
        payoff:'跑开时还忍不住低头再看商品一眼。',sound:'用远处的声音提前引出街角。'});
    }else if(legacy)card=storyCard('legacy',{title,turn:original});
    else{
      const labels=shots.map(s=>clean(s.method));
      card=storyCard('inferred',{title,hook:labels[0],turn:labels.slice(1,-1).filter(Boolean).join(' → ')||labels[0],
        payoff:labels.at(-1),sound:'仅有动作记录，改编前请核对动机和结尾。'});
    }
  }
  return {clean,storyCard:card,story:originalStory||storyText(card)};
}

// Carry rhythm and delivery, never the old copy, to the next brief.
export function reusablePost(post){
  if(!Array.isArray(post?.shots))return;
  return {mode:post.mode,music:post.music,shots:post.shots.map(({effect,at,join})=>({effect,at,join,line:''}))};
}
