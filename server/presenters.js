import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {ffmpegPath,inspectClip} from './video-render.js';
import {DiscoveryError} from './request-error.js';
import {modes,niches,tones,visible} from '../dist/casting.js';

const defaults=[
  {id:'xiaoyou',version:1,name:'小悠',niches:['beauty','wear','daily','food'],tone:'friendly',
    look:'深棕色侧分及肩发，米白针织衫、深色牛仔裤。',photos:['xiaoyou','xiaoyou-side'],source:'内置虚拟人物'},
  {id:'ajie',version:1,name:'阿杰',niches:['gear','tech'],tone:'direct',
    look:'利落黑短发，墨绿工装衬衫、浅灰圆领内搭。',photos:['ajie','ajie-side'],source:'内置虚拟人物'}
];
const fail=(message,status=400)=>{throw new DiscoveryError(status,message);};
const clean=(v,max)=>typeof v==='string'?v.trim().replace(/[<>\p{Cc}]/gu,'').slice(0,max):'';
const run=promisify(execFile);
async function storePhoto(directory,data){
  const match=typeof data==='string'&&data.match(/^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+=*)$/);
  if(!match)fail('请上传 JPG、PNG 或 WebP 图片。');
  const bytes=Buffer.from(match[2],'base64');
  if(bytes.length>8*1024*1024)fail('单张图片不能超过 8 MB。');
  if(!(bytes.subarray(0,3).equals(Buffer.from([255,216,255]))||
    bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||
    bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'))fail('图片格式不正确。');
  const key=randomUUID(),file=join(directory,key+'.src'),dest=join(directory,key+'.jpg');
  try{
    await writeFile(file,bytes,{mode:0o600});
    const info=await inspectClip(file);
    if(!['mjpeg','png','webp'].includes(info.codec)||!(Math.min(info.width,info.height)>=256&&Math.max(info.width,info.height)<=6144))
      fail('请使用宽高都在 256 到 6144 像素之间的清晰照片。');
    await run(await ffmpegPath(),['-v','error','-i',file,'-frames:v','1','-map_metadata','-1','-q:v','2',dest],{timeout:15000});
    return key;
  }catch(e){
    await rm(dest,{force:true});
    if(e.status)throw e;
    fail('无法读取人物图，请更换静态照片。');
  }finally{await rm(file,{force:true});}
}

export function createPresenterLibrary(directory=join(homedir(),'.config','affiliate-workbench','presenters')){
  const file=join(directory,'library.json');
  let queue=Promise.resolve();
  async function list(){
    try{return JSON.parse(await readFile(file,'utf8'));}
    catch(e){if(e.code==='ENOENT')return structuredClone(defaults);throw e;}
  }
  async function image(key){
    if(defaults.some(p=>p.photos.includes(key)))return {mime:'image/png',bytes:await readFile(new URL('../dist/assets/presenters/'+key+'.png',import.meta.url))};
    if(!/^[a-f0-9-]{36}$/.test(key))fail('人物图不存在。',404);
    try{return {mime:'image/jpeg',bytes:await readFile(join(directory,key+'.jpg'))};}
    catch(e){if(e.code==='ENOENT')fail('人物图不存在。',404);throw e;}
  }
  async function save(input){
    const people=await list(),old=people.find(p=>p.id===input.id);
    if(input.id&&(!old||old.version!==input.version))fail('人物已更新，请刷新后再操作。',409);
    await mkdir(directory,{recursive:true,mode:0o700});
    const added=[];
    const tmp=file+'.'+randomUUID();
    try{
      if(input.action==='archive'&&old){
        old.archived=!old.archived;old.version++;
      }else if(input.action==='save'){
        const name=clean(input.name,24),look=clean(input.look,100);
        const tags=Object.keys(niches).filter(k=>Array.isArray(input.niches)&&input.niches.includes(k));
        if(!name||!look||!tags.length||typeof input.tone!=='string'||!Object.hasOwn(tones,input.tone))fail('请补齐姓名、形象、讲述风格和适合品类。');
        if(people.some(p=>p!==old&&p.name===name))fail('该人物名称已存在，请换一个。');
        if(!input.front&&!old)fail('请上传正面参考图。');
        if((input.front||input.side)&&(!['原创虚拟人物','已授权形象'].includes(input.source)||input.confirmed!==true))fail('请确认人物图来源和使用权限。');
        async function add(data){const key=await storePhoto(directory,data);added.push(key);return key;}
        const front=input.front?await add(input.front):old.photos[0];
        // Never carry an old face over to a replacement identity.
        const side=input.side?await add(input.side):input.front||input.removeSide?null:old?.photos[1];
        const item={id:old?.id||randomUUID(),version:(old?.version||0)+1,name,look,tone:input.tone,niches:tags,
          photos:[front,side].filter(Boolean),source:added.length?input.source:old.source,archived:!!old?.archived};
        if(old)people[people.indexOf(old)]=item;else people.unshift(item);
      }else fail('不支持的人物操作。');
      await writeFile(tmp,JSON.stringify(people),{mode:0o600});await rename(tmp,file);
      return people;
    }catch(e){
      await Promise.all([tmp,...added.map(k=>join(directory,k+'.jpg'))].map(path=>rm(path,{force:true})));
      throw e;
    }
  }
  async function resolve(selection){
    if(!selection)return null;
    const {mode,id,version}=selection;
    if(typeof mode!=='string'||!Object.hasOwn(modes,mode))fail('请选择出镜方式。');
    if(mode==='product'||!id&&!visible(mode))return {mode,person:null};
    const person=(await list()).find(p=>!p.archived&&p.id===id&&p.version===version);
    if(!person)fail('所选人物已变更或停用，请刷新并重新选择。',409);
    return {mode,person};
  }
  function update(input){
    const job=queue.then(()=>save(input));
    queue=job.catch(()=>{});
    return job;
  }
  return {list,image,update,resolve};
}
