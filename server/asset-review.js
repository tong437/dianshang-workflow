import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec=promisify(execFile);
const script=fileURLToPath(new URL('./reference-ocr.swift',import.meta.url));
const groups=[
  [/挂抽|悬挂.*抽纸|挂式抽纸/,'悬挂抽纸'],
  [/餐巾纸|手帕纸|口袋纸/,'餐巾纸或手帕纸'],
  [/湿纸巾|湿巾/,'湿巾'],
  [/厨房用纸|厨房纸/,'厨房纸'],
  [/卷纸|卷筒纸/,'卷纸']
];
export function mismatch(name,lines){
  const expected=groups.find(([pattern])=>pattern.test(name));
  if(!expected||lines.some(line=>expected[0].test(line))) return '';
  const conflict=lines.find(line=>groups.some(([pattern])=>pattern.test(line)));
  return conflict?'图片文字「'+conflict.slice(0,25)+'」与任务的'+expected[1]+'可能不符，已排除自动绑定。':'';
}

// Keep OCR text in memory; only expose the conflicting label, never send it to AI.
export function imageReview(){
  const seen=new Map();
  return async (product,assets,path)=>{
    const candidates=assets.filter(a=>!a.screened&&a.kind==='image'&&a.id&&(/^[a-z0-9-]+$/i.test(a.id)));
    if(!product)return assets;
    const pending=candidates.filter(a=>!seen.has(a.id));
    if(pending.length&&groups.some(([pattern])=>pattern.test(product.name))&&process.platform==='darwin'){
      try{
        const {stdout}=await exec('/usr/bin/swift',[script,...pending.map(path)],{timeout:50000,maxBuffer:800000});
        for(const {frame,lines} of JSON.parse(stdout)) if(pending[frame]) seen.set(pending[frame].id,lines);
      }catch{ /* Manual review remains available when Vision is missing. */ }
    }
    return assets.map(a=>{
      if(a.kind!=='image')return a;
      const mismatchId=a.productId&&a.productId!==String(product.sourceProductId||product.buyinEvidence?.productId||'');
      return {...a,conflict:mismatchId?'商品 ID 已变更，已停用旧主图。':mismatch(product.name,seen.get(a.id)||[])};
    });
  };
}
