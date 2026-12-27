import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile);
const path=name=>fileURLToPath(new URL(name,import.meta.url));
export function profile(raw,ocr){
  const regions=ocr.regions||[];
  const words=regions.map(r=>r.text).filter(Boolean);
  const text=words.join(' ').normalize('NFKC');
  const flags=[];
  if(/[¥￥]|\d+(?:\.\d+)?\s*元|到手价|原价|券后价/.test(text))flags.push('价格');
  if(/满减|秒杀|赠送|限时|直降|大促|领券|买.{0,5}送|退全款|折扣|包邮|拍一发|第二件|优惠/.test(text))flags.push('促销');
  if(/抖音号|小红书|快手号|@|仅供参考|以实物|禁止盗|版权所有|官方旗舰店|douyin/i.test(text))flags.push('疑似水印');
  const blocked=flags.length>0;
  const slogans=/强光|照亮|便携|不挑|翻面|辨识度|改善|增强|缓解|养护|吸收|面料|散热|高清|高亮|广角|全网|热卖|持久/.test(text);
  const headline=regions.some(r=>r.height>.047&&(r.y<.21||r.y>.76)&&r.width>.15);
  const face=ocr.faces>0||raw.label==='真人展示';
  const white=raw.white>.82&&!face;
  if(slogans||headline&&!white)flags.push('广告文字');
  const multi=raw.colors.length>1&&!face||ocr.faces>1||/多色可选|多款可选/.test(text);
  const environment=raw.label==='使用场景';
  const poster=flags.includes('价格')||flags.includes('促销')||!white&&!face&&(multi||words.length>=7&&slogans);
  const category=poster?'营销海报':face?'真人展示':white?'白底图':
    environment||raw.label==='手部展示'?'使用场景':
    /变焦|纹理|配料|材质|质地|成分/.test(text)||['质地','商品特写','机械结构','织物结构','部件'].includes(raw.label)?'商品特写':
    raw.label==='营销海报'&&!/针织帽|商品全貌/.test(text)?'营销海报':raw.label==='场景'?'使用场景':'商品全貌';
  const spec=text.match(/\b[A-Z]{1,6}-\d{3,8}\b|\d+(?:\.\d+)?\s*(?:ml|毫升|抽|件装|粒装|片装)/i)?.[0]?.replace(/\s/g,'').toLowerCase()||'';
  const color=face||raw.label==='手部展示'||environment?'':raw.colors.length===1?raw.colors[0]:'';
  const packageFace=raw.label==='单品包装'&&!multi&&!face&&!flags.length;
  const usable=!blocked&&!multi&&category!=='营销海报'&&raw.label!=='质地'&&!(face&&!color);
  const edgeText=regions.some(r=>r.y<.04||r.y+r.height>.96||r.x<.025||r.x+r.width>.975);
  return {version:1,edgeText,category,flags,...(packageFace&&!edgeText?{packageFace:true}:{}),words:words.slice(0,18).map(t=>t.slice(0,60)),color,spec,multi,environment,
    usable,model:usable&&!flags.length&&!face&&!environment&&raw.label!=='手部展示'&&raw.label!=='未确认包装'&&(white||words.length<3||packageFace&&!edgeText)};
}
export async function inspectProfiles(files,{crop=false,detail=false}={}){
  const cwd=join(homedir(),'.local/share/affiliate-workbench/analysis');
  const options={cwd,timeout:90000,maxBuffer:8*1024*1024};
  const [{stdout:labels},{stdout:words}]=await Promise.all([
    run(join(cwd,'.venv/bin/python'),[path('reference-inference.py'),detail?'--detail-profiles':crop?'--crop-profiles':'--profiles',...files],options),
    run('/usr/bin/swift',[path('reference-ocr.swift'),...files],{...options,env:{...process.env,PRODUCT_PROFILE:'1',PRODUCT_REGIONS:'1'}})
  ]);
  const frames=new Map(JSON.parse(words).map(f=>[f.frame,f]));
  return JSON.parse(labels).map((raw,i)=>frames.has(i)?profile(raw,frames.get(i)):null);
}
