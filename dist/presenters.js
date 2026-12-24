import {niches,tones,visible,photoUrl,autoCast,presentation} from './casting.js';
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(labels,value)=>Object.entries(labels).map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${h(label)}</option>`).join('');
const api=async input=>{
  const response=await fetch('/api/presenters',input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'无法读取人物库。');
  return data;
};
const picture=(person,index=0)=>person.photos[index]?`<a href="${photoUrl(person.photos[index])}" target="_blank" rel="noopener"><img alt="${h(person.name)}${index?'侧面':'正面'}" src="${photoUrl(person.photos[index])}"></a>`:'';
export function castSummary(cast){
  if(!cast)return '';
  const p=cast.person;
  return `<div class="cast-summary">${p&&visible(cast.mode)?picture(p)+picture(p,1):''}<div><b>${presentation(cast)[0]} ${p?' · '+h(p.name)+' v'+p.version+' · '+tones[p.tone]:''}</b>
    <p>${presentation(cast)[1]} ${visible(cast.mode)?'出镜段会列出人物参考图，确认授权并创建草稿后才上传。':p?'仅沿用讲述风格。':''}</p></div></div>`;
}

function asData(file){
  if(!file?.size)return null;
  if(file.size>8*1024*1024)throw Error('单张图片不能超过 8 MB。');
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('读取照片失败。'));
    reader.readAsDataURL(file);
  });
}
function edit(person,done){
  const dialog=document.createElement('dialog');
  const field=(name,title,index)=>`<label class="field">${title}<img class="cast-preview" alt="${title}" ${person?.photos[index]?'src="'+photoUrl(person.photos[index])+'"':'hidden'}>
    <input type="file" accept="image/png,image/jpeg,image/webp" name="${name}" ${!index&&!person?'required':''}></label>`;
  dialog.innerHTML=`<form><div class="dialog-head"><h2>${person?'编辑或替换人物':'新增人物'}</h2><button type="button" class="button subtle small">取消</button></div>
    <div class="dialog-body cast-fields">
      <div class="brief-pair"><label class="field">人物名<input required name="name" maxlength="24" value="${h(person?.name)}"></label>
      <label class="field">讲述风格<select name="tone">${options(tones,person?.tone)}</select></label></div>
      <label class="field">外观与穿着<textarea name="look" maxlength="100" required rows="2" placeholder="如短发、浅灰卫衣，用于保持人物形象一致">${h(person?.look)}</textarea></label>
      <div>适合品类 <div class="cast-tags">${Object.entries(niches).map(([k,title])=>`<label><input type="checkbox" name="niches" value="${k}" ${person?.niches.includes(k)?'checked':''}> ${title}</label>`).join('')}</div></div>
      <div class="brief-pair">${field('front','正面图',0)}${field('side','侧面图（选填）',1)}</div>
      ${person?.photos[1]?'<label><input type="checkbox" name="removeSide"> 移除旧侧面图</label>':''}
      <small>JPG、PNG、WebP，每张最多 8 MB。更换正面图会移除旧侧面图，请同步核对外观描述。已生成的分镜保留原版本。</small>
      <div data-rights><label class="field">新图来源<select name="source"><option>原创虚拟人物</option><option>已授权形象</option></select></label>
        <label><input type="checkbox" name="confirmed"> 我有权使用这些人物图，已核对形象与来源。</label></div>
      <div role="alert"></div>
      <button class="button primary" type="submit">保存人物</button>
    </div></form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form'),f=form.elements;
  form.querySelector('button').onclick=()=>dialog.close();
  const urls=[];
  dialog.onclose=()=>{urls.forEach(url=>URL.revokeObjectURL(url));dialog.remove();};
  const refresh=()=>{
    const changed=!!(f.front.files.length||f.side.files.length);
    form.querySelector('[data-rights]').hidden=!changed;
    f.confirmed.required=changed;
    if(f.removeSide)f.removeSide.disabled=changed;
    for(const [i,input] of [f.front,f.side].entries()){
      const img=input.parentElement.querySelector('img');
      if(input.files[0]){
        const url=URL.createObjectURL(input.files[0]);urls.push(url);img.src=url;img.hidden=false;
      }else{
        img.hidden=!person?.photos[i]||!!(i&&(f.front.files.length||f.removeSide?.checked));
        if(!img.hidden)img.src=photoUrl(person.photos[i]);
      }
    }
  };
  f.front.onchange=f.side.onchange=()=>{f.confirmed.checked=false;refresh();};
  if(f.removeSide)f.removeSide.onchange=refresh;
  refresh();
  form.onsubmit=async e=>{
    e.preventDefault();
    const data=new FormData(form),btn=form.querySelector('[type=submit]');
    btn.disabled=true;
    try{
      const people=await api({action:'save',id:person?.id,version:person?.version,name:data.get('name'),tone:data.get('tone'),look:data.get('look'),niches:data.getAll('niches'),
        front:await asData(data.get('front')),side:await asData(data.get('side')),removeSide:data.has('removeSide'),source:data.get('source'),confirmed:f.confirmed.checked});
      dialog.close();done(people);
    }catch(error){form.querySelector('[role=alert]').textContent=error.message;}
    finally{btn.disabled=false;}
  };
  dialog.showModal();
}

export async function mountLibrary(host){
  function show(people){
    const card=p=>`<article class="panel cast-card">
      <div class="cast-images">${picture(p)}${picture(p,1)}</div>
      <div class="brief-between"><h2>${h(p.name)}</h2><small>${h(p.source)} · v${p.version}</small></div>
      <div class="cast-tags"><span>${tones[p.tone]}</span>${p.niches.map(k=>'<span>'+niches[k]+'</span>').join('')}</div>
      <p>${h(p.look)}</p>
      <div class="script-actions"><button type="button" class="button secondary small" data-edit="${p.id}">编辑 / 替换</button>
      <button type="button" class="button subtle small" data-archive="${p.id}">${p.archived?'恢复使用':'停用'}</button></div>
    </article>`;
    const archived=people.filter(p=>p.archived);
    host.innerHTML=`<div class="section-title"><div><h1>人物库</h1><p>不同商品可以共用同一位达人。替换形象只影响新方案。</p></div>
      <button type="button" class="button primary" data-new>新增人物</button></div>
      <p role="alert"></p>
      <div class="cast-grid">${people.filter(p=>!p.archived).map(card).join('')||'暂无在用人物，可新增或恢复。'}</div>
      ${archived.length?'<details class="cast-archive"><summary>已停用 · '+archived.length+'</summary><div class="cast-grid">'+archived.map(card).join('')+'</div></details>':''}`;
    host.onclick=async e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const p=people.find(x=>x.id===(b.dataset.edit||b.dataset.archive));
      if(!b.dataset.archive)return edit(p,show);
      b.disabled=true;
      try{show(await api({action:'archive',id:p.id,version:p.version}));}
      catch(error){host.querySelector('[role=alert]').textContent=error.message;b.disabled=false;}
    };
  }
  try{show(await api());}catch(e){host.textContent=e.message;}
}

export function pickerHtml(draft,people){
  const saved=draft?.input.casting;
  return `<section class="cast-picker">
    <div class="brief-between"><strong>虚拟人物</strong><a class="text-link" data-manage-person href="#presenters">管理人物</a></div>
    <div class="cast-choice"><div data-cast-image></div>
      <div><label class="field">人物<select name="castPerson"><option value="">自动匹配</option>${options(Object.fromEntries(people.filter(p=>!p.archived).map(p=>[p.id,p.name+' · v'+p.version])),saved?.requestedId)}</select></label>
      <p data-cast-note aria-live="polite"></p></div>
    </div></section>`;
}
export function mountPicker(form,people){
  const fields=form.elements,img=form.querySelector('[data-cast-image]'),note=form.querySelector('[data-cast-note]');
  let selection;
  fields.castPerson.onchange=()=>form.paintRoute();
  const render=(rec,style)=>{
    const decide=id=>autoCast(fields.productLabel.value,rec,style,people,id,fields.focus.disabled?'':fields.focus.value);
    const {mode,person,automatic}=decide(fields.castPerson.value);
    const suggested=decide().person;
    fields.castPerson.options[0].textContent='自动匹配'+(suggested?' · '+suggested.name:'');
    img.hidden=!person;
    if(img.dataset.photo!==(person?.photos[0]||'')){
      img.dataset.photo=person?.photos[0]||'';img.innerHTML=person?picture(person):'';
    }
    const [name]=presentation({mode,automatic});
    const usage=mode==='product'?'本版以商品为主，保留人物选择。':
      mode==='face'?(rec.spoken?'开头对镜说一句，后续商品镜头配旁白。':'开头露脸，闭口表演，后配旁白。'):
      mode==='half'?'用动作展示搭配，后期加旁白。':
      person?'不露脸，沿用'+tones[person.tone]+'风格。':'不露脸，后期加旁白。';
    note.textContent='自动安排 · '+name+'。'+usage;
    selection={mode,automatic,id:person?.id,version:person?.version,requestedId:fields.castPerson.value};
  };
  return {render,value:()=>selection};
}
