// Compile only neutral camera/movement vocabulary from evidence. Do not append
// original product names, absolute timecodes or unreviewed captions to prompts.
const pick=(text,pattern)=>text?.match(pattern)?.[0]||'';
const light=/左上柔光|右上柔光|左侧柔光|右侧柔光|左侧光|右侧光|侧逆光|顶光|逆光|漫射光|柔光|硬光/;
const view=/固定机位|固定近景|固定镜头|俯拍|仰拍|平视|低机位|跟拍|手持跟随|缓慢推近|缓慢拉远/;
const tilt=/向左倾斜?|向右倾斜?|左倾|右倾/;
const rhythm=/先快后慢|先慢后快|逐渐加速|逐渐减速|瞬间停住|匀速|急停|短暂停顿|减速|加速/;
const material=[
  [/玻璃|透明瓶|半透明|晶体/,'高光沿实际轮廓移动，透光区域保留边界'],
  [/金属|不锈钢/,'保留金属边缘反光，亮部不过曝'],
  [/针织|织物|绒面/,'保留纤维纹理，折痕只随受力改变'],
  [/软袋|薄袋/,'保留封口结构，受力处局部起皱']
];

export function directShots(archive,shots,{scene,appearance,productLabel,asset}){
  const checks=[];
  const label=productLabel+appearance;
  const finish=material.find(([pattern])=>pattern.test(label))?.[1];
  const rules=['按图一保持商品轮廓、比例与标识，文字贴合表面，不补写小字',finish,
    '同一场景延续上一拍落点、光向和运动方向，切换场景时按新构图重新定位'].filter(Boolean);
  if(asset.width&&asset.width<480)checks.push('商品图宽度不足 480 像素，核对细小标识。');
  let prior;
  for(const [i,r] of shots.entries()){
    const s=archive.shots[r.index],d=r.direction;
    const warn=msg=>checks.push('第 '+(i+1)+' 拍 · '+msg);
    const notes=[];
    const reset=r.reset||['切镜','换景'].includes(s.transition);
    const camera=pick(s.camera,view),lighting=pick(s.light||s.color,light);
    const sourceTilt=pick(s.trajectory,tilt),pace=pick(s.pace,rhythm);
    if(s.confidence==='低'||s.transition==='待核')warn('原片依据不足，请对照取样帧。');
    if(archive.sourceLabel&&archive.sourceLabel!==productLabel&&d.includes(archive.sourceLabel)&&!productLabel.includes(archive.sourceLabel))warn('动作里可能残留原商品名。');
    if(reset)notes.push('切到新构图');
    else if(s.transition==='遮挡转场')notes.push('用前景遮挡衔接，掠过后露出主体');
    if(camera&&!view.test(d)&&(!view.test(scene)||reset))notes.push(camera);
    if(lighting&&!light.test(d)&&(!light.test(scene)||reset)&&(!prior||reset||lighting!==prior.light))notes.push(lighting);
    if(s.confidence!=='低'){
      if(sourceTilt&&!tilt.test(d)&&!/直立|竖直|不倾/.test(d))notes.push('主体'+sourceTilt);
      if(pace&&!rhythm.test(d)&&!/停住|静止|定格/.test(d))notes.push(pace);
    }
    if(!/不离手|不松开|始终握/.test(d)&&/离手|脱手|松开|撤出/.test(d)&&/悬浮|悬空|离手|脱手/.test(d)){
      notes.push('先解除接触，拍末手与商品之间可见空隙');
      if(r.duration<.4)warn('离手时间很短，审片检查手与商品是否分离。');
    }
    const orbit=/环绕|绕行|绕向|绕过/.test(d)&&!/镜头环绕|相机环绕|环绕镜头|环绕拍摄|不环绕/.test(d)&&/前后|前景|装饰|道具|遮挡/.test(d+(s.layers||''));
    if(orbit&&r.duration>=.6){
      notes.push('环绕物从侧缘绕到主体背后再从另一侧露出，近大远小，避免静态平铺');
    }
    if(/正标|商标|正面标识/.test(d)&&/遮挡|掠过|绕/.test(d)&&!/不挡|绕过正标|避开正标/.test(d))notes.push('前景只掠过边缘，正标留空');
    if(!reset&&/固定机位|固定镜头|固定近景/.test(scene)&&/镜头推近|镜头拉远|镜头环绕/.test(d))warn('运镜与固定机位冲突。');
    if(prior&&!reset&&/离场|移出画面|已取走/.test(prior.d)&&/原位静止|仍在原位/.test(d))warn('商品在上一拍离场，请检查是否为回放。');
    if(i===shots.length-1&&/定格|特写|停留/.test(d))notes.push('落点稳定，焦点留在商品');
    if(notes.length)r.staging=notes.join('，');
    if(s.pivotTime!=null){
      r.sourcePivot=s.pivotTime;
      const offset=Math.round((s.pivotTime-s.start)*10)/10;
      if(offset>0&&offset<r.duration&&s.confidence!=='低')r.pivotAt=Math.round((r.start+offset)*10)/10;
    }
    prior={light:lighting,d};
    if(reset)r.reset=true;
  }
  return {compiler:'seedance-replica@1',director:'tvc-continuity@1',rules,checks,
    ...(archive.breakdown?{breakdown:archive.breakdown}:{})};
}

export function compileBeats(cues,from,end,direct,production){
  const time=n=>Math.round((n-from)*10)/10;
  const parts=cues.map(r=>{
    const punctuate=text=>/[。！？]$/.test(text)?text:text+'。';
    const more=production&&r.staging?punctuate(r.staging):'';
    const pivot=production&&r.pivotAt>from&&r.pivotAt<end?'（约 '+time(r.pivotAt)+' 秒出现关键变化）':'';
    const action=production&&r.start<from?'延续上一段进行中的动作，不重做起势。':'';
    const description=production?punctuate(r.direction)+pivot+more:r.direction;
    return time(Math.max(from,r.start))+'–'+time(Math.min(end,r.end))+' 秒　'+action+description+
      (direct&&r.direct?(production?'':'。')+'对镜说普通话「'+r.line+'」':'');
  });
  return {parts,mode:production&&cues.slice(1).some(r=>r.reset)?'按时间轴切镜':'单个连续镜头'};
}
