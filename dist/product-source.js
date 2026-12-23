const valid=x=>typeof x==='string'&&/^\d{8,24}$/.test(x);
export const plaza='https://buyin.jinritemai.com/dashboard/merch-picking-library';
export function buyinTarget(row){
  if(!row||row.platform&&row.platform!=='抖音')return null;
  const card=row.buyinEvidence||row;
  const productId=row.sourceProductId||card.productId;
  if(!valid(productId)||card.productId&&productId!==card.productId)return null;
  let commodityId=[card.commodityId,card.promotionId].find(valid)||'';
  if(row.url){
    try{
      const u=new URL(row.url);
      const decision=u.origin+u.pathname===plaza+'/merch-promoting';
      if((decision?['product_id','productId']:['id','product_id','productId']).some(k=>u.searchParams.has(k)&&u.searchParams.get(k)!==productId))return null;
      if(decision){
        const supplied=u.searchParams.get('commodity_id');
        if(!valid(supplied)||u.searchParams.has('id')&&u.searchParams.get('id')!==supplied)return null;
        if(!u.searchParams.has('product_id')&&commodityId!==supplied)return null;
        commodityId=supplied;
      }
    }catch{return null;}
  }
  return {productId,commodityId,shop:card.shop||row.shop||'',keyword:String(card.title||row.name||card.keyword||productId).trim().slice(0,120)};
}
export function detailLink(target){
  if(!valid(target?.commodityId)||!valid(target.productId))return '';
  const {commodityId:id,productId}=target;
  return plaza+'/merch-promoting?'+new URLSearchParams({commodity_id:id,commodity_location:'1',id,product_id:productId});
}
export async function fetchBuyinDetail(request,target,open=false,onStatus=()=>{}){
  onStatus('未连接');
  const status=await request('ping','',4000);
  onStatus(status?.detailGallery?(status.version||'已连接'):status?.ready?'旧版':'未连接');
  if(status?.error)throw Error(status.error);
  if(!status?.detailGallery)throw Error('当前扩展缺少详情取图功能。请在 Edge 扩展管理中重新加载「百应连接」，核对版本为 0.2.1 或以上，随后刷新工作台。');
  const result=await request('buyin-detail','',95000,{...target,open});
  if(result.error)throw Error(result.error);
  if(result.productId!==target.productId||!valid(result.commodityId)||target.commodityId&&result.commodityId!==target.commodityId)
    throw Error('百应返回的商品标识不一致。');
  return result;
}

// An inactive Edge tab can finish navigation before the gallery mounts.
export function galleryPending(message){
  return /未定位到商品轮播区|未加载出内容|未就绪|尚未读到/.test(message||'')&&
    !/验证|登录|频繁|下架|不一致/.test(message);
}

export async function collectBuyinGallery(request,target,onStatus,foreground=false){
  let resolved=target;
  if(foreground){
    const opened=await fetchBuyinDetail(request,target,true,onStatus);
    resolved={...target,commodityId:opened.commodityId};
    await new Promise(resolve=>setTimeout(resolve,2500));
  }
  const read=()=>fetchBuyinDetail(request,resolved,false,onStatus);
  try{return await read();}
  catch(error){
    if(foreground||!galleryPending(error.message))throw error;
    return read();
  }
}
