import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const home = join(homedir(),'.local/share/affiliate-workbench/analysis');
const script = fileURLToPath(new URL('./reference-inference.py',import.meta.url));

export async function cachedPoses(path){
  const {stdout}=await exec(join(home,'.venv/bin/python'),[script,'--cached',path],{
    cwd:home,timeout:45000,env:{...process.env,TOKENIZERS_PARALLELISM:'false'}
  });
  return JSON.parse(stdout);
}

export async function infer(dir, ffmpeg, file, duration, audio, frames) {
  if (audio) {
    await exec(ffmpeg,['-nostdin','-loglevel','error','-y','-i',file,'-t',String(duration),
      '-vn','-ac','1','-ar','16000',join(dir,'speech.wav')],{timeout:30000}).catch(()=>{});
  }
  const {stdout}=await exec(join(home,'.venv/bin/python'),[script,dir,...frames],{
    cwd:home,timeout:180000,maxBuffer:32*1024*1024,env:{...process.env,TOKENIZERS_PARALLELISM:'false'}
  });
  return JSON.parse(stdout);
}
