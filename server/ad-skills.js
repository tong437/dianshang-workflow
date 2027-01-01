// Only bundled instructions are loaded. A reference, model or user cannot select a file.
import {readFileSync} from 'node:fs';

function load(name){
  const md=readFileSync(new URL('../skills/'+name+'/SKILL.md',import.meta.url),'utf8');
  const [,header,body]=md.split(/^---\s*$/m);
  const version=header?.match(/^version: (\d+)$/m)?.[1];
  if(!version||!body?.trim())throw Error('无效的制作技能 '+name);
  return {id:name+'@'+version,instruction:body.trim()};
}
export const breakdown=load('ad-breakdown');
export const seedance=load('seedance-replica');
export const tvc=load('tvc-continuity');
