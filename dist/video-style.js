import {chooseBase,compatible} from './material-choice.js';
export const styles={
  A:{name:'商品展示',target:2,advice:'优先 2–3 张同款图，正面、侧面或细节各有用途。只有 1 张也可做正面展示，无需视频。',brief:'以真实商品外观为主，先整体再局部，最后回到购买选择。只用图中有的角度，单图不做转背面、开箱或手部实测。'},
  B:{name:'生活场景种草',target:1,advice:'1–2 张商品图确定外观。手部动作复杂时，可加 1 段 3–6 秒授权视频，简单动作用文字。',brief:'先交代具体生活困难，再用一个人的手部动作展示解决思路。同一空间内完成，动作示意不得冒充实测。'},
  C:{name:'按主对标重拍',target:1,advice:'1–2 张商品图配 1 条 CreatorHub 主对标。优先保留原片动作与顺序，效果验证镜头需同款实拍。',brief:'迁移主对标的悬念、展示、转折节奏和景别变化，替换人物场地和文案。不得复述他人体验、照抄台词或沿用价格。'}
};
export const styleOf=value=>Object.hasOwn(styles,value)?value:'B';
const round=n=>Math.round(n*10)/10;
const crop=a=>a.crop&&(a.crop.w<1||a.crop.h<1);

export function materialAdvice(value,assets,ref){
  const type=styleOf(value),style=styles[type];
  const base=chooseBase(assets);
  const photos=assets.filter(a=>(!a.profile||a.profile.usable&&compatible(base,a))&&!a.conflict&&a.kind==='image'&&a.category!=='营销海报');
  const clear=photos.filter(a=>!crop(a)&&(a.rights!=='preview'||a.screened));
  const video=assets.filter(a=>!a.conflict&&a.kind==='video'&&['owned','licensed'].includes(a.rights)&&a.duration>=2);
  const notes=['现有 '+photos.length+' 张候选图'];
  if(!photos.length)notes.push('缺商品外观，先做文字规划');
  else if(!clear.length)notes.push('需复核裁切和促销字样');
  else if(photos.length<style.target)notes.push('单图只展示可见面');
  if(type==='C')notes.push(ref?'已选主对标':'请先选主对标');
  if(type!=='A')notes.push(video.length?'有 '+video.length+' 条自有或授权视频待核对动作与人脸':'暂无授权动作片，按文字设计动作');
  return style.advice+' '+notes.join(' · ')+'。';
}

export function medianDuration(beats){
  const lengths=beats.map(b=>b.end-b.start).filter(t=>Number.isFinite(t)&&t>0).sort((a,b)=>a-b);
  return lengths.length?round((lengths[Math.floor((lengths.length-1)/2)]+lengths[Math.floor(lengths.length/2)])/2):0;
}

// A voice line may span several edits. These editing points never break or repeat its audio.
export function editPlan(value,rows,beats){
  const type=styleOf(value);
  const median=medianDuration(beats);
  const pace=type==='C'?Math.max(2,Math.min(4,median||3)):type==='A'?3.8:3.3;
  const total=rows.at(-1)?.end||0;
  const cuts=[];
  const sample=beats.filter(b=>b.end>b.start&&Number.isFinite(b.end-b.start));
  const target=Math.max(1,Math.round(total/pace));
  // A visual plan already describes continuous movements. Do not shift
  // automatic insert shots into its local fallback rows to meet a cut quota.
  const visualPlan=rows.some(r=>r.creativePhase||r.cue?.evidence?.vision);
  const counts=rows.map(()=>1);
  for(let i=rows.length;!visualPlan&&i<target;i++){
    let pick=-1;
    rows.forEach((r,j)=>{
      if(r.direct||r.source&&r.source!=='ai')return;
      if(r.duration/(counts[j]+1)<1.65||j===0&&r.duration<=4)return;
      if(pick<0||r.duration/counts[j]>rows[pick].duration/counts[pick])pick=j;
    });
    if(pick<0)break;
    counts[pick]++;
  }
  rows.forEach((row,i)=>{
    const count=counts[i];
    row.cuts=[];
    const weights=Array.from({length:count},(_,j)=>{
      if(type!=='C'||!sample.length)return 1;
      const b=(row.cue&&sample.find(b=>b.i===row.cue.i+j))||sample[Math.min(sample.length-1,Math.floor((cuts.length+j)*sample.length/target))];
      return Math.max(.7,Math.min(1.35,(b.end-b.start)/(median||3)));
    });
    const sum=weights.reduce((a,b)=>a+b,0);
    let cursor=row.start;
    for(let j=0;j<count;j++){
      const start=cursor,end=j===count-1?row.end:round(start+row.duration*weights[j]/sum);
      cursor=end;
      const last=i===rows.length-1&&j===count-1;
      let shot=row.framing+' · '+row.camera+' · '+row.action;
      if(type==='A'){
        shot=j===0?(row.role==='核对资料'?'保持真实商品正面清晰':row.source==='ai'?shot:row.action):
          j===1?'推近可见包装局部，保留原标签':'沿原图缓移，回到整体';
      }else if(j>0){
        shot=j===1?insert(row):'拉回中景，交代动作结束后的空间关系';
      }
      if(last&&count>1)shot=row.source==='ai'?'沿当前构图缓慢停稳，保留动作结果，商品仍清晰可见':'回到商品正面，主体完整入画';
      const cut={start,end,shot};
      cuts.push(cut);row.cuts.push(cut);
    }
  });
  // Draft generation windows are integral seconds. A short tail is trimmed in the editor.
  const length=Math.max(4,Math.ceil(total));
  const n=Math.max(1,Math.round(length/10),Math.ceil(length/15));
  const groups=[];
  let from=0;
  for(let i=1;i<=n;i++){
    const goal=length*i/n;
    const end=i===n?length:Math.round(goal);
    const parts=cuts.filter(c=>c.start<end&&c.end>from).map(c=>{
      const a=round(Math.max(c.start,from)-from),b=round(Math.min(c.end,end)-from);
      return a+'–'+b+' 秒　'+(c.start<from?'延续上一段姿势和机位，':'')+c.shot;
    });
    groups.push({from,end,seconds:end-from,parts});
    from=end;
  }
  const demo=[];
  for(const b of beats){
    if(!b.action||!/操作|演示|悬挂|拆箱/.test(b.visual||'')||!Number.isFinite(b.start)||!Number.isFinite(b.end))continue;
    const last=demo.at(-1);
    if(last&&last.visual===b.visual&&last.end===b.start&&last.end-last.start<3)last.end=b.end;
    else demo.push({...b});
  }
  const pick=type==='A'||type==='B'&&!rows.some(r=>r.role==='使用场景')?[]:demo.filter(b=>b.end-b.start>=2).slice(0,type==='C'?2:1).map(b=>round(b.start)+'–'+round(Math.min(b.end,b.start+6))+' 秒 '+b.visual);
  return {cuts,groups,median,reference:pick.length?'对标可回看 '+pick.join('、')+'。仅作动作线索，未选作模型输入。':'',
    summary:'成片 '+cuts.length+' 镜，平均 '+round(total/cuts.length)+' 秒。预排 '+groups.length+' 段（'+groups.map(g=>g.seconds).join(' + ')+' 秒）'+(length>total?'，尾部裁掉 '+round(length-total)+' 秒':'')+'。'};
}

function insert(r){
  if(r.source==='ai'){
    if(r.cue&&r.follow)return '沿用本镜动作，靠近操作位置，保持主体和道具连续';
    if(/帽沿|帽子|衣领/.test(r.action))return '沿帽沿和衣领的交界轻推，不改变当前朝向和佩戴位置';
    if(/键盘|电脑|瓶身|瓶子/.test(r.action))return '跟到手指停住的位置，保留瓶身与桌面的接触';
    if(/侧袋|筒身|背包/.test(r.action))return '手部近景，保留手和袋口的相对位置，灯仍关闭';
    if(/指缘|手背/.test(r.action+r.line))return '切到手部近景，指尖自然停住，不做前后效果对比';
    if(r.role.includes('细节'))return '镜头停在参考图可见的商品细节，不补画背面';
    if(/柜|收纳/.test(r.line))return '柜内近景，保留物品和空位的相对位置';
  }
  if(r.role==='核对资料')return '切回真实商品轮廓，保留可见细节';
  if(r.role.includes('细节'))return '停在有原图依据的细节，缺图则改用字幕';
  if(/杯/.test(r.line))return '侧面特写手肘与杯沿的空隙，杯子不动';
  if(/膝|腿/.test(r.line))return '侧面近景，保留膝盖与拟挂位置的间距';
  if(/抽屉/.test(r.line))return '跟随手部移到抽屉口';
  if(/柜|收纳/.test(r.line))return '柜内近景，标出剩余空位';
  if(/高度|高于/.test(r.line))return '侧面中景，对照手掌高度与台面最高物品';
  if(/伸手|挂|手|抽口/.test(r.line))return '切手部近景，保留指尖与目标的距离';
  return r.role==='使用场景'?'切换到手部动作落点':'切到商品正面可见局部';
}
export function cutText(row){
  return row.cuts.map(c=>c.start+'–'+c.end+' 秒　'+c.shot).join('\n');
}
