import './observe-page.js';

// This function is serialized by Edge and runs in the page's main world.
export const startImageObservation = globalThis.affiliateStartObservation;

export async function finishImageObservation(token) {
  const observer = globalThis.__affiliateBuyinImageObserver;
  if (observer?.token !== token) return [];
  try {
    if (observer.pending.size) {
      await Promise.race([
        Promise.allSettled([...observer.pending]),
        new Promise(resolve => setTimeout(resolve, 500))
      ]);
    }
    return observer.batches;
  } finally {
    observer.stop();
  }
}

export function mergeObservedImages(cards, batches) {
  const key = value => (value || '').trim().replace(/\s+/g, ' ');
  const identifiable = cards.map(card => ({ card, title: key(card.title), shop: key(card.shop) }));
  let best = [];
  for (const batch of batches) {
    const matches = identifiable.map(({ card, title, shop }) => {
      const matching = batch.filter(row => card.productId ? row.productId === card.productId :
        key(row.title) === title && (!shop || !row.shop || key(row.shop) === shop));
      if (matching.length !== 1) return null;
      if (!card.productId && identifiable.filter(other => other.title === title &&
          (!shop || !other.shop || other.shop === shop)).length !== 1) return null;
      return matching[0];
    });
    const count = matches.filter(Boolean).length;
    if (count >= Math.ceil(cards.length / 2) && count >= best.filter(Boolean).length) best = matches;
  }
  return cards.map((card,index)=>{
    const row=best[index];
    if(!row)return card;
    const same=card.productId&&row.productId===card.productId;
    const result={...card};
    if(row.imageUrl)Object.assign(result,{imageUrl:row.imageUrl,imageSource:'response'});
    if(same){
      const images=new Set(card.imageUrls||[]);
      for(const batch of batches){
        for(const item of batch){
          if(item.productId!==card.productId)continue;
          for(const url of item.imageUrls||[])if(images.size<12)images.add(url);
        }
      }
      if(images.size)result.imageUrls=[...images];
      for(const key of ['commodityId','promotionId'])if(row[key]?.length&&!result[key]?.length)result[key]=row[key];
    }
    return result;
  });
}
