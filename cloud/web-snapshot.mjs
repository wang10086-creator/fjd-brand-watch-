import {createHash} from 'node:crypto';
import {requestPagesBuild} from './pages-publish.mjs';
import {createGzip,gzipSync} from 'node:zlib';
import {createGithubStore} from './github-store.mjs';
export const WEB_SNAPSHOT_META_PATH='public-snapshot-meta.json';
function stableRowForDigest(row){
 if(!row?.priorityV2?.auto||!('evaluatedAt' in row.priorityV2.auto))return row;
 const {evaluatedAt:_ignored,...auto}=row.priorityV2.auto;
 return {...row,priorityV2:{...row.priorityV2,auto}};
}
function formalReportsForBusinessDigest(formalReports){
 const out={};
 for(const [day,r]of Object.entries(formalReports||{}).sort(([a],[b])=>a.localeCompare(b))){
  if(!r||typeof r!=='object')continue;
  out[day]=r.checksum?{checksum:r.checksum,status:r.status||null,publishedAt:r.publishedAt||null,receipt:r.receipt||null}:r;
 }
 return out;
}
export function snapshotBusinessDigest(feed){
 if(feed?.version!==1||!Array.isArray(feed.rows))throw Error('公开快照数据不完整');
 const m=feed.monitor||{};
 const h=createHash('sha256');
 h.update(JSON.stringify({
  version:feed.version,
  brandOwnership:feed.brandOwnership||null,
  removedRecordKeys:feed.removedRecordKeys||[],
  receipts:feed.receipts||{},
  reportPolicy:m.reportPolicy||null,
  formalReports:formalReportsForBusinessDigest(m.formalReports)
 }));
 h.update('\nrows:');
 for(const row of feed.rows)h.update(JSON.stringify(stableRowForDigest(row))+',');
 h.update('\nobservations:');
 for(const obs of m.observations||[])h.update(JSON.stringify(obs)+',');
 h.update('\nreviews:');
 for(const rev of m.reviews||[])h.update(JSON.stringify(rev)+',');
 h.update('\nupdateChain:');
 for(const ev of m.updateChain||[])h.update(JSON.stringify(ev)+',');
 return h.digest('hex');
}
function coreRowForDigest(row){
 if(!row||typeof row!=='object')return row;
 const {
  urlCheck:_u,
  imageEvidence:_ie,
  imageAnalysis:_ia,
  trademarkImageMatch:_tm,
  productImageMatch:_pm,
  priorityV2:_pv,
  marketEvidence:_me,
  lastSeen:_ls,
  checkedAt:_ca,
  alternateUrls:_au,
  ...rest
 }=row;
 return rest;
}
export function snapshotCoreDigest(feed){
 if(feed?.version!==1||!Array.isArray(feed.rows))throw Error('公开快照数据不完整');
 const m=feed.monitor||{};
 const formalMeta=Object.fromEntries(
  Object.entries(m.formalReports||{})
   .sort(([a],[b])=>a.localeCompare(b))
   .map(([day,r])=>[day,{checksum:r?.checksum||null,status:r?.status||null,publishedAt:r?.publishedAt||null}])
 );
 const h=createHash('sha256');
 h.update(JSON.stringify({
  version:feed.version,
  brandOwnership:feed.brandOwnership||null,
  removedRecordKeys:feed.removedRecordKeys||[],
  reportPolicy:m.reportPolicy||null,
  formalReports:formalMeta,
  reviews:m.reviews||[]
 }));
 h.update('\nrows:');
 for(const row of feed.rows)h.update(JSON.stringify(coreRowForDigest(row))+',');
 return h.digest('hex');
}
export function snapshotBytes(feed,status){if(feed?.version!==1||!Array.isArray(feed.rows)||!status?.runtime)throw Error('公开快照数据不完整');return gzipSync(Buffer.from(JSON.stringify({version:1,feed,status,updatedAt:feed.updatedAt})));}
// Stream JSON pieces directly into zlib.createGzip() so large historical
// formalReports + runs collections never materialize a >300 MiB JS string.
export async function snapshotBytesAsync(feed,status){
 if(feed?.version!==1||!Array.isArray(feed.rows)||!status?.runtime)throw Error('公开快照数据不完整');
 const gzip=createGzip();
 const chunks=[];
 const done=new Promise((resolve,reject)=>{
  gzip.on('data',c=>chunks.push(c));
  gzip.on('end',()=>resolve(Buffer.concat(chunks)));
  gzip.on('error',reject);
 });
 const write=async text=>{
  if(!gzip.write(text))await new Promise(r=>gzip.once('drain',r));
 };
 const writeArray=async(arr,step=50)=>{
  await write('[');
  for(let i=0;i<arr.length;i+=step){
   const slice=arr.slice(i,i+step).map(x=>JSON.stringify(x)).join(',');
   await write((i>0?',':'')+slice);
  }
  await write(']');
 };
 const writeObjectMap=async obj=>{
  await write('{');
  let first=true;
  for(const [k,v]of Object.entries(obj||{})){
   if(v===undefined)continue;
   await write((first?'':',')+JSON.stringify(k)+':'+JSON.stringify(v));
   first=false;
  }
  await write('}');
 };
 await write('{"version":1,"feed":{');
 let firstFeed=true;
 for(const [k,v]of Object.entries(feed)){
  if(v===undefined)continue;
  await write((firstFeed?'':',')+JSON.stringify(k)+':');
  firstFeed=false;
  if(k==='rows'&&Array.isArray(v)){
   await writeArray(v,25);
  }else if(k==='monitor'&&v&&typeof v==='object'){
   await write('{');
   let firstMon=true;
   for(const [mk,mv]of Object.entries(v)){
    if(mv===undefined)continue;
    await write((firstMon?'':',')+JSON.stringify(mk)+':');
    firstMon=false;
    if(mk==='formalReports'&&mv&&typeof mv==='object'){
     await writeObjectMap(mv);
    }else if((mk==='runs'||mk==='observations'||mk==='updateChain')&&Array.isArray(mv)){
     await writeArray(mv,50);
    }else{
     await write(JSON.stringify(mv));
    }
   }
   await write('}');
  }else{
   await write(JSON.stringify(v));
  }
 }
 await write('},"status":'+JSON.stringify(status));
 if(feed.updatedAt!==undefined)await write(',"updatedAt":'+JSON.stringify(feed.updatedAt));
 await write('}');
 gzip.end();
 return done;
}
export async function publishWebSnapshot({repository,token,feed,status,deadline=Infinity,store=null,pagesBuilder=requestPagesBuild,force=false,minIntervalMs=0,now=Date.now,prepareFull}){
 const target=store||createGithubStore({repository,branch:'main',token,deadline});
 const feedDigest=snapshotBusinessDigest(feed);
 const coreDigest=snapshotCoreDigest(feed);
 if(!force){
  const existing=(await target.readJSON(WEB_SNAPSHOT_META_PATH))?.value;
  if(existing?.version===1&&existing.feedDigest===feedDigest){
   return {skipped:true,reason:'unchanged-feed',feedDigest,coreDigest};
  }
  if(minIntervalMs>0&&existing?.version===1&&existing.coreDigest&&existing.coreDigest===coreDigest){
   const lastAt=Date.parse(existing.updatedAt||'');
   if(Number.isFinite(lastAt)&&(now()-lastAt)<minIntervalMs){
    return {skipped:true,reason:'throttled-background-churn',feedDigest,coreDigest};
   }
  }
 }
 if(prepareFull){
  await prepareFull(feed);
  if(snapshotBusinessDigest(feed)!==feedDigest||snapshotCoreDigest(feed)!==coreDigest)throw Error('历史正文回载状态发生变化，取消快照发布');
 }
 const bytes=await snapshotBytesAsync(feed,status);
 const meta={version:1,feedDigest,coreDigest,revision:feed.revision??null,updatedAt:feed.updatedAt??null,byteLength:bytes.length};
 const saved=await target.write([
  {path:'public-snapshot.json.gz',bytes,bytesInput:true},
  {path:WEB_SNAPSHOT_META_PATH,value:meta}
 ],'Refresh public monitoring snapshot');
 // GITHUB_TOKEN commits do not themselves trigger Pages; explicitly request a build.
 await pagesBuilder(target);
 return {skipped:false,feedDigest,coreDigest,sha:saved?.sha||null,byteLength:bytes.length};
}
