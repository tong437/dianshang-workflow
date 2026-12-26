import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {seedStudio} from './seed-voice.js';
import {streamVideoFile} from './video-production.js';
import {DiscoveryError} from './request-error.js';

const assets=new Map([
  ['/', ['seed-voice.html','text/html']],
  ['/seed-voice.js',['seed-voice.js','text/javascript']],
  ['/seed-voice.css',['seed-voice.css','text/css']],
  ['/xiaoyou.png',['assets/presenters/xiaoyou.png','image/png']]
]);
export function voiceServer(studio=seedStudio()){
  return createServer(async(req,res)=>{
    const host=req.headers.host||'';
    const json=(status,body)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    try{
      if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host))return json(403,{error:'仅供本机访问。'});
      const path=new URL(req.url,'http://'+host).pathname;
      if(req.method==='POST'){
        if(req.headers.origin!=='http://'+host||req.headers['content-type']?.split(';')[0]!=='application/json')
          return json(403,{error:'请在本机配音台操作。'});
        const chunks=[];
        let bytes=0;
        for await(const chunk of req.iterator({destroyOnReturn:false})){
          bytes+=chunk.length;
          if(bytes>8192){req.resume();return json(413,{error:'口播稿过长。'});}
          chunks.push(chunk);
        }
        let input;
        try{input=JSON.parse(Buffer.concat(chunks).toString());}catch{return json(400,{error:'请求格式有误。'});}
        if(path==='/api/check')return json(200,await studio.check());
        if(path==='/api/voices')return json(202,await studio.start(input));
      }
      if(['GET','HEAD'].includes(req.method)){
        if(assets.has(path)){
          const [file,type]=assets.get(path);
          const body=await readFile(new URL('../dist/'+file,import.meta.url));
          res.writeHead(200,{'Content-Type':type.startsWith('text/')?type+'; charset=utf-8':type,'Content-Length':body.length});
          return res.end(req.method==='HEAD'?undefined:body);
        }
        if(path==='/api/voices')return json(200,await studio.list());
        if(path==='/api/preset')return json(200,{reference:await studio.preset()});
        const route=path.match(/^\/api\/voices\/([a-f0-9-]{36})(?:\/(voice\.wav|captions\.srt))?$/);
        if(route){
          if(!route[2])return json(200,await studio.get(route[1]));
          const file=await studio.file(route[1],route[2]);
          return await streamVideoFile(req,res,file);
        }
      }
      return json(404,{error:'未找到配音。'});
    }catch(e){
      if(res.headersSent)return res.destroy();
      return e instanceof DiscoveryError?json(e.status,{error:e.message}):json(500,{error:'配音服务暂不可用，请检查本地文件。'});
    }
  });
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{process.loadEnvFile(new URL('../.env',import.meta.url));}catch(e){if(e.code!=='ENOENT')throw e;}
  const port=Number(process.env.VOICE_PORT||4174);
  voiceServer().listen(port,'127.0.0.1',()=>console.log('小悠配音台 http://127.0.0.1:'+port));
}
