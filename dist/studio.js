export function ideas(product, profile={}) {
  const name = product.name.replace(/[【】（）]/g,' ').trim();
  const item = name.match(/悬挂抽纸|西梅干|抽纸|收纳盒|收纳袋|露营灯|随行杯|修剪器|收纳架|马甲|面膜|洗衣液|纸巾|咖啡|坚果/)?.[0];
  const label = profile.label || (item ? name.slice(0,name.indexOf(item)+item.length) : name.split(/[\s\d]/)[0]).slice(0,16) || name.slice(0,12);
  const type = profile.type || item || label;
  const scene = profile.scene || (/纸巾|抽纸/.test(type)?'洗手台收纳':/西梅干|坚果|咖啡/.test(type)?'办公室零食':'日常使用');
  return {label,type,scene,queries:[label,type+' 好物分享',type+' '+scene,type+' '+(profile.question || '怎么选'),type+' 开箱测评'].map(x=>x.slice(0,60))};
}

export function rank(work, info, now=Date.now()){
  const title=work.title.toLowerCase();
  const terms=[...new Set([info.type, ...info.label.match(/.{2}/gu)||[]])].filter(t=>title.includes(t.toLowerCase()));
  const recent=work.publishedAt && now/1000-work.publishedAt<=90*86400;
  const heat=Math.log10(1+(work.counts?.likes||0)+3*(work.counts?.comments||0));
  return {score:Math.min(4,terms.length)*3+(recent?4:0)+Math.min(5,heat),
    reason:[terms.length?'标题命中 '+terms.join('、'):'标题相关性待核对',recent?'近 90 天发布':'',heat?'有互动记录':''].filter(Boolean).join(' · ')};
}

export function mainWork(task, references, history){
  const list=references.filter(r=>r.taskId===task.id);
  if(task.mainId!==undefined) return list.find(r=>r.id===task.mainId);
  const adopted=list.filter(r=>r.selected);
  return adopted.length===1?adopted[0]:list.find(r=>r.id===history?.referenceId);
}
