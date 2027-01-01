import {canReference,sideCandidate,verifiedMaterials} from './material-choice.js';
import {thumbnail} from './ai-board.js';

const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const description=a=>[a.profile?.color&&a.profile.color+'色系',a.profile?.spec,
  ...(a.profile?.words||[]).filter(w=>/双面|两戴|[AB]面|规格|型号|色|蓝|灰/.test(w))].filter(Boolean).join(' · ').slice(0,40);

export function materialReview(assets,saved,taskId){
  const photos=assets.filter(a=>a.kind==='image'&&!a.conflict&&!a.alternate&&a.category!=='场景末帧');
  if(!photos.length)return '';
  const dual=photos.some(a=>/双面|两戴|[AB]面/.test(description(a)));
  return `<details class="brief-supplement material-review" data-material-review>
    <summary>同款多图核对 <span data-review-count>${saved?h(saved.sku):dual?'有双面线索':'选填'}</span></summary>
    <p>勾选同一款式的资料图，可跨图核对规格。点击图片查看原图。资料图仅供核对，不能代替生成用图。</p>
    <div class="review-gallery">${photos.map((a,i)=>`<div>${thumbnail(a,taskId)}
      <label><input type="checkbox" name="proof-${h(a.id)}" data-proof="${h(a.id)}" ${saved?.proofIds.includes(a.id)?'checked':''}>图 ${i+1} · ${h(description(a)||a.category||'自有素材')}</label>
      <small>${canReference(a)?'可作外观参考':'只看资料'}</small></div>`).join('')}</div>
    <label class="field">选中款式或规格<input name="skuName" maxlength="32" value="${h(saved?.sku)}" placeholder="按商品详情填写"></label>
    <div data-side-options hidden>
      <label class="field">针织帽另一面<select name="reverseId"><option value="">自动判断</option>
      ${photos.map((a,i)=>canReference(a)?`<option value="${h(a.id)}" ${saved?.reverseId===a.id?'selected':''}>图 ${i+1} · ${h(description(a)||a.name)}</option>`:'').join('')}</select></label>
      <div class="review-pair" data-side-preview></div><p data-side-note></p>
    </div>
    <label class="reference-reviewed"><input type="checkbox" name="skuConfirmed" ${saved?'checked':''}>已核对资料、基准图及所选另一面，确认同款</label>
    <p data-review-note role="status"></p>
  </details>`;
}

export function bindMaterialReview(form,assets,taskId,saved){
  const root=form.querySelector('[data-material-review]');
  if(!root)return ()=>{};
  const fields=form.elements;
  const {reverseId,skuConfirmed,skuName}=fields;
  const proofs=[...root.querySelectorAll('[data-proof]')];
  const find=id=>assets.find(a=>a.id===id);
  const proofIds=()=>proofs.filter(el=>el.checked).map(el=>el.dataset.proof);
  const text=root.querySelector('[data-review-note]');
  let base,previous=saved?.baseId;
  function note(){
    const count=proofIds().length;
    root.querySelector('[data-review-count]').textContent=count?count+' 张 · '+(skuConfirmed.checked?'已核对':'待核对'):
      assets.some(a=>/双面|两戴|[AB]面/.test(description(a)))?'有双面线索':'选填';
    text.textContent=count&&!skuConfirmed.checked?'核对勾选的图片后确认款式。取消所有选择可按单图编排。':'';
  }
  function preview(){
    const other=find(reverseId.value);
    const el=root.querySelector('[data-side-preview]');
    el.innerHTML=other?thumbnail(base,taskId)+'<span>剪切换面</span>'+thumbnail(other,taskId):'';
  }
  root.addEventListener('input',e=>{
    if(e.target!==skuConfirmed)skuConfirmed.checked=false;
    preview();note();
  });
  form.readMaterials=()=>{
    if(!proofIds().length&&!reverseId.value&&!skuName.value.trim()&&!skuConfirmed.checked)return;
    try{
      return verifiedMaterials(assets,base,{baseId:base?.id,sku:skuName.value,reverseId:reverseId.value,
        proofIds:proofIds(),confirmed:skuConfirmed.checked});
    }catch(e){
      root.open=true;text.textContent=e.message;
      root.scrollIntoView({block:'nearest'});throw e;
    }
  };
  return (current,style,route)=>{
    base=current;
    const allow=(style==='C'||route==='creative')&&/针织帽|毛线帽|冷帽/.test(fields.productLabel.value)&&route!=='director';
    root.querySelector('[data-side-options]').hidden=!allow;
    if(previous&&base?.id!==previous)skuConfirmed.checked=false;
    previous=base?.id;
    let found=0;
    for(const opt of [...reverseId.options].slice(1)){
      const ok=allow&&base&&canReference(base)&&sideCandidate(find(opt.value),base);
      opt.disabled=opt.hidden=!ok;
      if(ok)found++;
      if(!ok&&opt.selected){reverseId.value='';skuConfirmed.checked=false;}
    }
    reverseId.disabled=!found;
    root.querySelector('[data-side-note]').textContent=(found?'已选的另一面商品图优先。':'没有单独的另一面商品图。')+
      (route==='creative'?'创意模式只用已核对的两张图剪辑换面。未选另一面时只展示基准面。':'开启借用后，有双面商品依据和换面参考帧即可试排两面。缺少依据时只拍基准面。');
    note();preview();
  };
}
