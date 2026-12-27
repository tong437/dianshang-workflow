// The client sends a time and normalized rectangle only. The server
// reconstructs it from this task's own cached frame before any upload.
export function mountDetailCrop(host,changed){
  let region,selected,version=0;
  const current=()=>region&&host.querySelector('[data-use-detail]')?.checked?region:null;
  function clear(){
    const input=host.querySelector('[data-use-detail]');
    if(input)input.checked=false;
  }
  function show(options,frames){
    const key=++version;
    host.replaceChildren();host.open=false;
    region=selected=null;
    host.hidden=!options?.length;
    if(host.hidden)return;
    frames?.then(windows=>{
      if(key!==version)return;
      const list=options.flatMap(o=>{
        const f=windows?.[o.beat]?.find(f=>f.time===o.time&&f.thumb);
        return f?[{...o,src:'data:image/jpeg;base64,'+f.thumb}]:[];
      });
      if(!list.length){host.hidden=true;return;}
      host.innerHTML='<summary>从同款对标裁取结构细节（可选）</summary>'+
        '<p>仅作局部结构参考。拖框避开脸、手、字幕和背景。没有干净区域时请跳过，原帧不会随裁图上传。</p>'+
        '<select aria-label="选择结构参考帧"></select><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:10px 0">'+
        '<canvas aria-label="拖动框选商品局部" style="max-width:100%;max-height:360px;touch-action:none;cursor:crosshair"></canvas>'+
        '<canvas aria-label="局部预览" hidden style="max-width:180px;max-height:220px"></canvas></div>'+
        '<p data-hint></p><label><input type="checkbox" disabled data-use-detail> 已确认同款、无人物或字幕，且有权将此局部图发到 LibTV</label>';
      const [canvas,preview]=host.querySelectorAll('canvas');
      const select=host.querySelector('select'),consent=host.querySelector('input'),note=host.querySelector('[data-hint]');
      for(const [i,f] of list.entries())select.add(new Option(f.time+' 秒 · '+f.topic,String(i)));
      const ctx=canvas.getContext('2d');
      let origin;
      const choose=()=>{
        origin=region=null;clear();consent.disabled=true;preview.hidden=canvas.hidden=true;
        note.textContent='请在原帧中拖动框选。';
        const image=new Image();
        selected=image;
        image.onload=()=>{
          if(selected!==image||key!==version)return;
          canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
          ctx.drawImage(image,0,0);canvas.hidden=false;
          if(Math.min(canvas.width,canvas.height)<240)note.textContent='原帧分辨率较低，建议重新拆解后再裁图。';
        };
        image.src=list[+select.value].src;
      };
      select.onchange=()=>{choose();changed();};
      choose();
      function point(e){
        const rect=canvas.getBoundingClientRect();
        const clamp=v=>Math.max(0,Math.min(1,v));
        return [clamp((e.clientX-rect.left)/rect.width),clamp((e.clientY-rect.top)/rect.height)];
      }
      canvas.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        canvas.setPointerCapture(e.pointerId);
        origin=point(e);region=null;clear();changed();consent.disabled=preview.hidden=true;
      };
      canvas.onpointermove=canvas.onpointerup=e=>{
        if(!origin||!e.isPrimary)return;
        const [a,b]=origin,[c,d]=point(e);
        const x=Math.min(a,c),y=Math.min(b,d),w=Math.abs(a-c),h=Math.abs(b-d);
        const X=x*canvas.width,Y=y*canvas.height,W=w*canvas.width,H=h*canvas.height;
        ctx.drawImage(selected,0,0);ctx.strokeStyle='#07c99e';ctx.lineWidth=2;ctx.strokeRect(X,Y,W,H);
        if(e.type!=='pointerup')return;
        origin=null;
        if(Math.min(W,H)<32||w*h>.65){note.textContent='框选范围过小或包含大部分原图，请重新框选。';return;}
        preview.width=Math.round(W);preview.height=Math.round(H);
        preview.getContext('2d').drawImage(selected,X,Y,W,H,0,0,preview.width,preview.height);
        preview.hidden=consent.disabled=false;
        const {beat,time}=list[+select.value];
        region={beat,time,x,y,w,h};
        note.textContent='本地预览 · '+preview.width+' × '+preview.height+(Math.min(W,H)<300?'。预检会将局部等比放大至短边 320 像素，不会增加真实细节。':'。')+'确认后请重新预检。';
      };
      canvas.onpointercancel=()=>{origin=null;};
      consent.onchange=changed;
    });
  }
  return {show,current,clear};
}
