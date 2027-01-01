// Local CreatorHub index only. No access to accounts, browser profiles or network.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,resolve,basename,sep} from 'node:path';
import {realpath,stat,readdir} from 'node:fs/promises';
import {DiscoveryError} from './request-error.js';

export const channelsRoot=join(homedir(),'.local/share/affiliate-workbench/creatorhub/data');
const feed='https://channels.weixin.qq.com/web/pages/feed';
function objectId(raw){
  if(/^\d{1,20}$/.test(raw)&&BigInt(raw)>0n&&BigInt(raw)<2n**64n)return String(BigInt(raw));
  if(/^\d+$/.test(raw)||!/^[\w-]{11}=?$/.test(raw))return '';
  const bytes=Buffer.from(raw,'base64url');
  return bytes.toString('base64url')===raw.replace(/=$/,'')&&bytes.readBigUInt64BE()?String(bytes.readBigUInt64BE()):'';
}
function nativeUrl(id){
  const bytes=Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(id));
  return feed+'?oid='+bytes.toString('base64url');
}

// Drop transient query parameters before storing a link or exposing it to the UI.
export function channelsWork(value){
  let u;
  try{u=new URL(value);}catch{return null;}
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const path=u.pathname.replace(/\/$/,'');
  const params=u.searchParams;
  let share,url;
  if(['weixin.qq.com','www.weixin.qq.com'].includes(u.hostname)){
    share=path.match(/^\/sph\/([\w-]+)$/)?.[1];
  }else if(u.hostname==='channels.weixin.qq.com'){
    if(path==='/finder-preview/pages/sph')share=params.get('id');
    if(['/finder-preview/pages/feed','/web/pages/feed'].includes(path)){
      const raw=params.get('oid')||params.get('objectId');
      const eid=params.get('eid')||params.get('exportId');
      if(raw&&path==='/web/pages/feed'){
        const oid=objectId(raw);
        if(oid)url=nativeUrl(oid);
      }else if(eid&&/^[\w=+./%-]{4,512}$/.test(eid)){
        url='https://channels.weixin.qq.com/finder-preview/pages/feed?eid='+encodeURIComponent(eid);
      }
    }
  }
  if(share&&/^[\w-]{4,64}$/.test(share))url='https://weixin.qq.com/sph/'+share;
  if(!url)return null;
  return {url,id:'wx-'+createHash('sha256').update(url).digest('hex').slice(0,32)};
}

function parse(value){
  try{return JSON.parse(value);}catch{return null;}
}
function records(file){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    const rows=[];
    const platforms="platform IN ('shipinhao','wechat','channels')";
    for(const table of ['sharedownloadrecord','keywordcollectioncontent','contentrecord']){
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;
      if(table==='sharedownloadrecord'){
        const sql='SELECT item_id AS item,title,source_url,files_json,metadata_json FROM sharedownloadrecord WHERE '+platforms+" AND status='done' ORDER BY id DESC";
        for(const row of db.prepare(sql).iterate()){
          const meta=parse(row.metadata_json),files=parse(row.files_json);
          if(!Array.isArray(files))continue;
          const paths=files.filter(f=>f?.role==='media').map(f=>f.path);
          rows.push({item:row.item,title:row.title,paths,urls:[row.source_url,meta?.original_url,meta?.webpage_url]});
        }
      }else{
        const link=table==='contentrecord'?"''":'source_url';
        const sql='SELECT aweme_id AS item, "desc" AS title, local_path, '+link+' AS url FROM '+table+' WHERE '+platforms+" AND download_status='done' ORDER BY id DESC";
        for(const row of db.prepare(sql).iterate())rows.push({item:row.item,title:row.title,paths:[row.local_path],urls:[row.url]});
      }
    }
    return rows;
  }finally{db.close();}
}
async function mediaFile(data,item,paths){
  const root=join(data,'media')+sep;
  for(const path of paths){
    if(typeof path!=='string'||!path)continue;
    const local=resolve(data,'..',path);
    if(!local.startsWith(root)||await realpath(local).catch(()=>null)!==local)continue;
    const file=await stat(local).catch(()=>null);
    const names=file?.isDirectory()?await readdir(local,{withFileTypes:true}).catch(()=>[]):null;
    const candidates=names?names.filter(f=>f.isFile()).map(f=>join(local,f.name)):[local];
    for(const candidate of candidates){
      if(!basename(candidate).startsWith(item+'_')||!/\.mp4$/i.test(candidate)||/\.cover\./i.test(candidate))continue;
      const entry=names?await stat(candidate).catch(()=>null):file;
      if(entry?.isFile()&&entry.size>0)return candidate;
    }
  }
}

export async function channelsLibrary(root=channelsRoot,requested){
  const data=await realpath(root).catch(()=>null);
  if(!data||!await stat(join(data,'creatorhub.db')).catch(()=>null))return [];
  let rows;
  try{rows=records(join(data,'creatorhub.db'));}
  catch{throw new DiscoveryError(503,'无法读取 CreatorHub 视频号本机索引，请检查本机采集库。');}
  const found=new Map();
  for(const {item,title,urls,paths} of rows){
    if(!item)continue;
    const links=urls.map(channelsWork).filter(Boolean);
    const oid=/^\d+$/.test(item)?objectId(item):'';
    if(oid)links.push(channelsWork(nativeUrl(oid)));
    if(!links.length||requested&&!links.some(link=>link.id===requested.id))continue;
    const path=await mediaFile(data,item,paths);
    if(!path)continue;
    if(requested)return [{path,work:links[0]}];
    if(!found.has(item))found.set(item,{url:links[0].url,title:(title||'视频号作品').slice(0,56)});
    if(found.size===100)break;
  }
  return [...found.values()];
}
