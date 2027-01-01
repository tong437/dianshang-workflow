import {loadAds,renderAds,bindPreviews} from './creative-picker.js';
import {templates,creators,sampledOn} from './creative-templates.js';
const q=id=>document.getElementById(id);
const task=q('task');
const [data,workspace]=await Promise.all([loadAds(),fetch('/api/workspace').then(r=>r.json()).catch(()=>null)]);
for(const t of workspace?.state?.tasks||[]){
  const p=workspace.state.products.find(p=>p.id===t.productId&&['抖音','视频号'].includes(p.platform));
  if(p)task.add(new Option(t.profile?.label||p.name,t.id));
}
const initial=new URLSearchParams(location.search).get('task');
if([...task.options].some(o=>o.value===initial))task.value=initial;
function draw(){
  const search=task.value?'?task='+encodeURIComponent(task.value):'';
  q('back').href='/'+search+'#briefs';
  q('import').href='/creative-analysis'+search;
  q('cards').innerHTML=renderAds(data,task.value);
  history.replaceState(null,'',location.pathname+search);
}
bindPreviews(q('cards'));
task.onchange=draw;
draw();
if(!workspace)q('cards').prepend('商品任务暂不可用，请刷新。');
q('samples').innerHTML=templates.map(t=>`<div><video controls muted playsinline preload="none" poster="/api/creative-samples/${t.version}/1.jpg" src="/api/creative-samples/${t.version}/clip.mp4"></video>
  <a href="${t.url}" target="_blank" rel="noopener noreferrer">${t.name} · @${t.handle} ↗</a></div>`).join('');
q('creators').innerHTML=sampledOn+' 记录　'+creators.map(c=>'<a href="'+c.profile+'" target="_blank" rel="noopener noreferrer">@'+c.handle+' ↗</a>').join('　');
