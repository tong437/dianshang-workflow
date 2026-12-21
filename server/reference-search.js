import { DiscoveryError } from './request-error.js';

const bad = message => new DiscoveryError(400,message);
const id = v => {
  if(!Number.isSafeInteger(Number(v)) || Number(v)<1) throw bad('请选择有效的 CreatorHub 账号或任务。');
  return Number(v);
};
export function works(rows, jobId){
  const items=[];
  for(const row of rows){
    if(row.platform!=='douyin' || !/^\d{5,24}$/.test(row.aweme_id) || /image|photo/.test(row.media_type)) continue;
    const counts={};
    for(const [key,n] of [['likes',row.like_count],['comments',row.comment_count]])
      if(Number.isSafeInteger(n)&&n>=0) counts[key]=n;
    const time=Number(row.create_time)||Date.parse(row.create_time)/1000;
    items.push({platform:'抖音',workId:row.aweme_id,contentType:'video',
      url:'https://www.douyin.com/video/'+row.aweme_id,title:String(row.desc||'未附标题').slice(0,160),
      author:String(row.author_name||'').slice(0,100),keywords:[row.keyword].filter(Boolean),
      publishedAt:time>0?Math.floor(time>1e12?time/1000:time):undefined,
      cover:/^https:\/\//.test(row.remote_cover_url)?row.remote_cover_url:undefined,
      counts,origin:'CreatorHub #'+jobId,metricsSource:'CreatorHub 采集任务 #'+jobId});
  }
  return items;
}
export function creatorHub(transport=fetch){
  const port=Number(process.env.CREATORHUB_PORT || 4188);
  const base='http://127.0.0.1:'+port;
  async function request(path,body){
    try{
      const r=await transport(base+'/api/'+path,{redirect:'error',signal:AbortSignal.timeout(12000),
        headers:{Origin:base,'Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
      if(!r.ok) throw new DiscoveryError(502,'CreatorHub 请求失败（'+r.status+'），请检查账号和任务状态。');
      return await r.json();
    }catch(e){
      if(e instanceof DiscoveryError) throw e;
      throw new DiscoveryError(503,'未连接到本机 CreatorHub（'+port+'），请启动服务后刷新连接。');
    }
  }
  const accounts=async()=> (await request('accounts?platform=douyin'))
    .filter(a=>a.platform==='douyin'&&a.status==='active'&&a.account_role!=='publish'&&(a.has_read_login??a.has_storage))
    .map(a=>({id:a.id,name:a.alias||a.nickname||'抖音账号 '+a.id}));
  const job=j=>({id:j.id,status:j.status,count:j.content_count||0,keywords:j.keywords||[]});
  return {
    async status(){
      const [users,jobs]=await Promise.all([accounts(),request('collections?platform=douyin&limit=50')]);
      return {base,accounts:users,jobs:jobs.map(job)};
    },
    async start(input){
      const keywords=[...new Set(String(input.keyword||'').split(/[，,\n]/).map(s=>s.trim()).filter(Boolean))];
      if(!keywords.length||keywords.length>5||keywords.some(k=>k.length>80)) throw bad('请输入 1–5 个关键词，每个最多 80 字。');
      const account_id=id(input.account);
      if(!(await accounts()).some(a=>a.id===account_id)) throw bad('请先在 CreatorHub 登录可用于采集的抖音账号。');
      const limit=Number(input.limit||10);
      if(![5,10,20].includes(limit)) throw bad('每词数量无效。');
      return job(await request('collections',{platform:'douyin',account_id,keywords,content_type:'video',
        max_contents_per_keyword:limit,search_sort:input.sort||'general',publish_time:input.period||'all',
        min_likes:Number(input.likes||0),max_comments_per_content:0,download_media:false}));
    },
    async read(value,importNow=false){
      const path='collections/'+id(value);
      const j=await request(path);
      if(j.platform!=='douyin') throw bad('请选择抖音采集任务。');
      if(!importNow && ['running','pending','queued','retry_wait'].includes(j.status)) return job(j);
      const items=[];
      for(let i=1;i<=2;i++){
        const page=await request(path+'/contents?page_size=100&page='+i);
        items.push(...works(page.items,j.id));
        if(i>=page.pages||!page.items.length) break;
      }
      return {...job(j),items};
    }
  };
}
