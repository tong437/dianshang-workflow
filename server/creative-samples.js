import {join} from 'node:path';
import {homedir} from 'node:os';
import {readFile} from 'node:fs/promises';
import {sampleTemplate,templates} from '../dist/creative-templates.js';
import {DiscoveryError} from './request-error.js';

export const sampleDirectory=join(homedir(),'.config','affiliate-workbench','creative-samples');

export function resolveSample(ref,name){
  try{return sampleTemplate(ref,name);}
  catch{throw new DiscoveryError(409,'创意模板已变化，请重新选择。');}
}

// Local reference stills only. Loading the catalogue never initiates a collection.
export function sampleFile(version){
  if(!templates.some(t=>t.version===version))throw new DiscoveryError(404,'找不到该参考选段。');
  return {path:join(sampleDirectory,version+'.mp4'),mime:'video/mp4'};
}

export async function samplePreview(version,index,directory=sampleDirectory){
  const template=templates.find(t=>t.version===version);
  if(!template?.beats[index])throw new DiscoveryError(404,'找不到该参考画面。');
  try{
    const bytes=await readFile(join(directory,template.version+'-'+index+'.jpg'));
    return {mime:'image/jpeg',bytes};
  }catch(e){
    if(e.code!=='ENOENT')throw e;
    return {mime:'image/svg+xml',bytes:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 150"><rect width="100%" height="100%" fill="#17273e"/><text x="120" y="80" text-anchor="middle" fill="white">查看 TikTok 原片 ↗</text></svg>'};
  }
}
