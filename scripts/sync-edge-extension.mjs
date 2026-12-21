import {copyFile,cp,lstat,mkdir,readFile,readdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';

const src=fileURLToPath(new URL('../browser-extension',import.meta.url));
const root=join(homedir(),'.config','affiliate-workbench');
const dst=join(root,'browser-extension');
const stat=path=>lstat(path).catch(e=>{if(e.code!=='ENOENT')throw e;});
const existing=await stat(dst);
if(existing){
  if(!existing.isDirectory())throw Error('安装目录不是普通文件夹，未更新。');
  const manifest=JSON.parse(await readFile(join(dst,'manifest.json'),'utf8'));
  if(manifest.name!==JSON.parse(await readFile(join(src,'manifest.json'),'utf8')).name)throw Error('扩展名称不匹配，未更新。');
}
const changed=[];
for(const entry of await readdir(src,{withFileTypes:true})){
  if(!entry.isFile()||!/\.(?:json|js|html|css)$/.test(entry.name))continue;
  const file=join(dst,entry.name);
  const target=await stat(file);
  if(target&&!target.isFile())throw Error('扩展包含非普通文件，未更新。');
  if(!target||!(await readFile(file)).equals(await readFile(join(src,entry.name))))changed.push(entry.name);
}
if(!changed.length){console.log('安装副本已是最新版本。');process.exit(0);}
if(process.argv.includes('--check')){
  console.error('安装副本与项目不一致，请运行 npm run extension:sync。',changed);
  process.exit(1);
}
if(existing){
  const backup=join(root,'extension-backups',new Date().toISOString().replaceAll(':','-'));
  await cp(dst,backup,{recursive:true,errorOnExist:true,force:false});
  console.log('备份位置',backup);
}
await mkdir(dst,{recursive:true,mode:0o700});
const priority=file=>file==='manifest.json'?2:file==='background.js'?1:0;
for(const name of changed.sort((a,b)=>priority(a)-priority(b))){
  const tmp=join(dst,randomUUID()+'.tmp');
  await copyFile(join(src,name),tmp);
  await rename(tmp,join(dst,name));
}
console.log('已更新',dst,changed);
console.log('请在 Edge 扩展管理页重新加载百应连接，随后刷新工作台。');
