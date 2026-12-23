import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpegPath } from './video-render.js';
import { productPictures } from './product-material.js';

const run=promisify(execFile);
const modelDir=join(homedir(),'.local/share/affiliate-workbench/analysis');
const script=fileURLToPath(new URL('./reference-inference.py',import.meta.url));

export async function classify(files){
  if(!files.length)return [];
  try{
    const {stdout}=await run(join(modelDir,'.venv/bin/python'),[script,'--products',...files],
      {cwd:modelDir,timeout:45000});
    return JSON.parse(stdout);
  }catch{return [];}
}

// Compare low-resolution colour as well as layout so different colour variants remain distinct.
async function fingerprint(file){
  const {stdout}=await run(await ffmpegPath(),['-loglevel','error','-i',file,'-frames:v','1',
    '-vf','scale=12:12:flags=area','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer',timeout:8000});
  if(stdout.length===432)return stdout;
}

export function near(a,b){
  if(!a||!b||!a.length||a.length!==b.length)return false;
  let diff=0;
  for(let i=0;i<a.length;i++){
    const delta=Math.abs(a[i]-b[i]);
    if(delta>30)return false;
    diff+=delta;
  }
  return diff/a.length<2;
}

export async function scan({product,assets,path,upload,read,pictures=productPictures,vision=classify}){
  const productId=String(product.sourceProductId||product.buyinEvidence.productId);
  const report={productId,extension:product.detailExtension||'',detailError:product.detailError||'',candidates:0,added:0,duplicate:0,rejected:0,unavailable:0,reasons:[],detail:''};
  const hashes=new Set(),prints=[],items=[];
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
  for(const a of assets.filter(a=>a.productId===productId&&a.kind==='image')){
    try{
      hashes.add(digest(await read(path(a))));
      prints.push(await fingerprint(path(a)).catch(()=>null));
      items.push(a);
    }catch{report.reasons.push('已有图片文件缺失');}
  }
  for await(const item of pictures(product,report)){
    if(item.productId!==productId){report.rejected++;continue;}
    const hash=digest(item.bytes);
    if(hashes.has(hash)){report.duplicate++;continue;}
    let signature;
    const duplicate=async file=>{
      signature=await fingerprint(file).catch(()=>null);
      return prints.some(prev=>near(signature,prev));
    };
    try{
      const name=item.origin+'-'+productId+'-'+hash.slice(0,5)+item.ext;
      const query=new URLSearchParams({kind:'image',name,source:item.origin+' · '+productId+' · '+item.host});
      const asset=await upload(query,item.bytes,{product,productId,duplicate});
      if(!asset){report.duplicate++;continue;}
      items.push(asset);
      prints.push(signature);
      hashes.add(hash);
      report.added++;
    }catch(e){
      report.rejected++;
      report.reasons.push(e.status===400||/促销|暂|不符|识别|商品图/.test(e.message)?e.message:'图片未通过格式或尺寸检查');
    }
  }
  const pending=items.filter(a=>!a.category);
  const types=await vision(pending.map(path));
  const categories=new Map(pending.map((a,i)=>[a.id,types[i]||'未确定']));
  report.reasons=[...new Set(report.reasons)].slice(0,4);
  report.checkedAt=new Date().toISOString();
  return {report,categories};
}

// A preview CDN may re-encode the same carousel frame. Only group across
// sources for this product, never delete files or invalidate historical IDs.
export function alternatePreview(a,b){
  if(!a||!b||a.length!==1728||b.length!==a.length)return false;
  let total=0;
  for(let i=0;i<a.length;i++){
    const delta=Math.abs(a[i]-b[i]);
    if(delta>65)return false;
    total+=delta;
  }
  return total/a.length<4;
}
export async function previewGroups(assets,path){
  const candidates=assets.filter(a=>a.kind==='image'&&a.rights==='preview'&&a.productId);
  const incoming=candidates.filter(a=>a.name.startsWith('百应预览主图'));
  const originals=candidates.filter(a=>!a.name.includes('预览'));
  const cache=new Map();
  async function pixels(a){
    if(!cache.has(a.id)){
      const data=await run(await ffmpegPath(),['-v','error','-i',path(a),'-frames:v','1','-vf','scale=24:24:flags=area','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:'buffer',timeout:8000}).catch(()=>null);
      cache.set(a.id,data?.stdout);
    }
    return cache.get(a.id);
  }
  const groups=new Map();
  for(const a of incoming){
    const result={detail:a.height/a.width>=1.2};
    for(const b of originals){
      if(a.productId!==b.productId||Math.abs(a.width/a.height-b.width/b.height)>.01)continue;
      if(alternatePreview(await pixels(a),await pixels(b))){
        result.alternate=b.id;
        result.detail=false;
        break;
      }
    }
    groups.set(a.id,result);
  }
  return groups;
}
