import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdir,mkdtemp,realpath,rm,symlink,writeFile} from 'node:fs/promises';
import {channelsLibrary,channelsWork} from '../server/creative-channels.js';
import {readSource,resolveSource} from '../server/creative-frames.js';
import {createCreativeArchive} from '../server/creative-vision.js';
import {ffmpegPath} from '../server/video-render.js';

const oid='18446744073709551614';
const share='https://weixin.qq.com/sph/Abcd-X';
const host='https://channels.weixin.qq.com';
const feed=host+'/web/pages/feed?oid='+oid;
const preview=host+'/finder-preview/pages/feed?eid=wx_56789';

async function setup(t){
  const root=await realpath(await mkdtemp(join(tmpdir(),'channels-import-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const data=join(root,'data'),media=join(data,'media'),collection=join(media,'keyword-collections');
  await mkdir(collection,{recursive:true});
  const db=new DatabaseSync(join(data,'creatorhub.db'));
  db.exec(`CREATE TABLE sharedownloadrecord(id INTEGER PRIMARY KEY,platform,status,item_id,title,source_url,files_json,metadata_json);
    CREATE TABLE keywordcollectioncontent(id INTEGER PRIMARY KEY,platform,download_status,aweme_id,"desc",source_url,local_path);`);
  return {root,data,media,collection,db};
}

test('视频号只识别作品，保留 64 位编号精度且排除临时分享参数',()=>{
  assert.equal(channelsWork(feed).id,channelsWork(host+'/web/pages/feed?oid=__________4&nid=unused').id);
  assert.notEqual(channelsWork(feed).id,channelsWork(feed.slice(0,-1)+'3').id);
  assert.equal(channelsWork(host+'/finder-preview/pages/sph?id=Abcd-X&x=0').url,share);
  assert.equal(channelsWork(preview+'&token=omit').url,preview);
  for(const v of [host+'/web/pages/profile?username=abc',host+'.invalid/web/pages/feed?oid='+oid,
    host+'/web/pages/feed?oid=18446744073709551616','https://example.org/sph/Abcd-X',host+'/finder-preview/pages/sph?id=../a']){
    assert.equal(channelsWork(v),null);
  }
});

test('视频号分享记录与原生链接共用本机档案，真实 MP4 抽帧和选段不访问平台',async t=>{
  const {root,data,media,collection,db}=await setup(t);
  const file=join(media,oid+'_示范.mp4');
  execFileSync(await ffmpegPath(),['-loglevel','error','-f','lavfi','-i','testsrc2=size=160x288:duration=2:rate=10','-an',file]);
  db.prepare('INSERT INTO sharedownloadrecord VALUES(1,?,?,?,?,?,?,?)').run('wechat','done',oid,'示范',share+'?tracking=omit',
    JSON.stringify([{path:file,role:'media'}]),JSON.stringify({webpage_url:preview+'&token=omit'}));
  db.close();
  const opts={directory:join(root,'archive'),channels:()=>channelsLibrary(data),resolve:value=>resolveSource(value,data),
    read:(work,inspect)=>readSource(work,inspect,collection),request:()=>assert.fail('不得调用付费模型')};
  const archive=createCreativeArchive(opts);
  const choices=await archive.run({action:'channels'});
  assert.deepEqual(choices,[{title:'示范',url:share}]);
  const doc=await archive.run({action:'open',url:'视频号 '+share+'?tracking=omit'});
  assert.match(doc.id,/^wx-[0-9a-f]{32}$/);
  assert.equal(doc.duration,2);
  assert.ok(doc.overview.frames.length>1);
  for(const url of [preview,feed,share])assert.equal((await archive.run({action:'open',url})).revision,doc.revision);
  const detail=await archive.run({action:'prepare',id:doc.id,revision:doc.revision,ranges:[[.2,1.6]]});
  assert.equal(detail.cases[0].frames[0].time,.2);
  assert.equal(detail.cases[0].frames.at(-1).time,1.5);
  assert.equal((await createCreativeArchive(opts).run({action:'list'}))[0].id,doc.id);
  await assert.rejects(archive.run({action:'get',id:'wx-../test'}));
  await writeFile(file,'changed');
  await assert.rejects(archive.run({action:'prepare',id:doc.id,revision:detail.revision,ranges:[[0,1]]}),/原片文件已变化/);
});

test('视频号关键词采集只匹配已成功下载的本平台作品，排除封面、其他平台、链接文件与目录外路径',async t=>{
  const {root,data,collection,db}=await setup(t);
  const outside=join(root,oid+'_outside.mp4');
  await writeFile(outside,'outside');
  await symlink(outside,join(collection,oid+'_linked.mp4'));
  await writeFile(join(collection,oid+'_cover.jpg'),'cover');
  await writeFile(join(collection,oid+'0_other.mp4'),'different');
  const insert=db.prepare('INSERT INTO keywordcollectioncontent VALUES(NULL,?,?,?,?,?,?)');
  insert.run('shipinhao','done',oid,'示例',feed,'data/media/keyword-collections');
  insert.run('shipinhao','done',oid,'外部',feed,outside);
  insert.run('tiktok','done',oid,'非视频号',feed,outside);
  insert.run('shipinhao','skipped',oid,'未下载',feed,outside);
  db.close();
  const work=await resolveSource(feed,data);
  await assert.rejects(readSource(work,()=>assert.fail(),collection),/本机没有/);
  const target=join(collection,oid+'_正片.mp4');
  await writeFile(target,'fixture');
  assert.equal(await readSource(work,file=>file,collection),target);
  assert.equal((await channelsLibrary(data)).length,1);
  await assert.rejects(readSource({...work,id:'1234'},()=>assert.fail(),collection),/不一致/);
});
