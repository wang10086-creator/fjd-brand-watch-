import {createHash} from 'node:crypto';
import {requestPagesBuild} from './pages-publish.mjs';
import {gzipSync} from 'node:zlib';
import {createGithubStore} from './github-store.mjs';
export const WEB_SNAPSHOT_META_PATH='public-snapshot-meta.json';
function stableRowForDigest(row){
 if(!row?.priorityV2?.auto||!('evaluatedAt' in row.priorityV2.auto))return row;
 const {evaluatedAt:_ignored,...auto}=row.priorityV2.auto;
 return {...row,priorityV2:{...row.priorityV2,auto}};
}
export function snapshotBusinessDigest(feed){
 if(feed?.version!==1||!Array.isArray(feed.rows))throw Error('公开快照数据不完整');
 const m=feed.monitor||{};
 const stable={
  version:feed.version,
  brandOwnership:feed.brandOwnership||null,
  removedRecordKeys:feed.removedRecordKeys||[],
  rows:feed.rows.map(stableRowForDigest),
  receipts:feed.receipts||{},
  monitor:{
   reportPolicy:m.reportPolicy||null,
   formalReports:m.formalReports||{},
   observations:m.observations||[],
   reviews:m.reviews||[],
   updateChain:m.updateChain||[]
  }
 };
 return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}
function coreRowForDigest(row){
 if(!row||typeof row!=='object')return row;
 const {
  urlCheck:_u,
  imageEvidence:_ie,
  imageAnalysis:_ia,
  priorityV2:_pv,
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
 const stable={
  version:feed.version,
  brandOwnership:feed.brandOwnership||null,
  removedRecordKeys:feed.removedRecordKeys||[],
  rows:feed.rows.map(coreRowForDigest),
  monitor:{
   reportPolicy:m.reportPolicy||null,
   formalReports:formalMeta,
   reviews:m.reviews||[]
  }
 };
 return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}
export function snapshotBytes(feed,status){if(feed?.version!==1||!Array.isArray(feed.rows)||!status?.runtime)throw Error('公开快照数据不完整');return gzipSync(Buffer.from(JSON.stringify({version:1,feed,status,updatedAt:feed.updatedAt})));}
export async function publishWebSnapshot({repository,token,feed,status,deadline=Infinity,store=null,pagesBuilder=requestPagesBuild,force=false,minIntervalMs=0,now=Date.now}){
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
 const bytes=snapshotBytes(feed,status);
 const meta={version:1,feedDigest,coreDigest,revision:feed.revision??null,updatedAt:feed.updatedAt??null,byteLength:bytes.length};
 const saved=await target.write([
  {path:'public-snapshot.json.gz',bytes,bytesInput:true},
  {path:WEB_SNAPSHOT_META_PATH,value:meta}
 ],'Refresh public monitoring snapshot');
 // GITHUB_TOKEN commits do not themselves trigger Pages; explicitly request a build.
 await pagesBuilder(target);
 return {skipped:false,feedDigest,coreDigest,sha:saved?.sha||null,byteLength:bytes.length};
}
