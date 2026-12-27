import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {seal,unseal} from '../cloud/crypto.js';
import {initialState,scan} from '../cloud/scan.mjs';
import {createGithubStore,safeGithubError} from '../cloud/github-store.mjs';
import {gitDiagnostic} from '../cloud/git-diagnostic.mjs';
import {publicStorageEntries,prunePublicPartEntries} from '../cloud/public-storage.mjs';
import {isIrrelevantLead,compactLeadForStorage,compactRowsForStorage,compactRunRecord} from '../cloud/lead-retention.mjs';
import {
 INCREMENTAL_CHECKPOINT_PATH,
 captureCheckpointBaseline,
 buildIncrementalCheckpoint,
 sealIncrementalCheckpoint,
 unsealIncrementalCheckpoint,
 applyIncrementalCheckpoint
} from '../cloud/incremental-checkpoint.mjs';
import {
 SNAPSHOT_STORE_MISSING_REQUIREMENTS,
 assertNotEphemeralPath,
 createUnconfiguredSnapshotStore,
 createSnapshotStore,
 createMemorySnapshotStore
} from '../cloud/snapshot-store.mjs';
import {REPORT_POLICY} from '../report-cycle.js';
import {verifyFormal} from '../cloud/formal-reports.mjs';

const PASSWORD='synthetic-monitor-password-2026';

function sha1Blob(bytes){
 return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

function makeInMemoryGithubFetcher(initialFiles={}){
 const commits=new Map();
 const trees=new Map();
 const blobs=new Map();
 let headSha='1'.repeat(40);
 let treeSha='2'.repeat(40);
 let seq=3;
 const nextSha=()=>String(seq++).padStart(40,'0');
 const initialEntries=new Map();
 for(const [path,content]of Object.entries(initialFiles)){
  const bytes=Buffer.isBuffer(content)?content:Buffer.from(typeof content==='string'?content:JSON.stringify(content));
  const bsha=sha1Blob(bytes);
  blobs.set(bsha,bytes);
  initialEntries.set(path,bsha);
 }
 trees.set(treeSha,initialEntries);
 commits.set(headSha,{tree:treeSha,parents:[]});
 const writtenCommits=[];
 let failNextWrite=null;

 const fetcher=async(url,options={})=>{
  const method=options.method||'GET';
  const pathname=new URL(url).pathname;
  const body=options.body?JSON.parse(options.body):null;
  const respond=(status,val)=>new Response(JSON.stringify(val),{status,headers:{'Content-Type':'application/json'}});

  if(method==='GET'&&pathname.includes('/git/ref/heads/')){
   return respond(200,{object:{sha:headSha}});
  }
  if(method==='GET'&&pathname.includes('/git/commits/')){
   const sha=pathname.split('/git/commits/')[1];
   const c=commits.get(sha);
   return c?respond(200,{sha,tree:{sha:c.tree}}):respond(404,{message:'Not Found'});
  }
  if(method==='GET'&&pathname.includes('/git/trees/')){
   const sha=pathname.split('/git/trees/')[1];
   const t=trees.get(sha);
   if(!t)return respond(404,{message:'Not Found'});
   return respond(200,{sha,truncated:false,tree:[...t.entries()].map(([path,bsha])=>({path,type:'blob',sha:bsha}))});
  }
  if(method==='GET'&&pathname.includes('/git/blobs/')){
   const sha=pathname.split('/git/blobs/')[1];
   const b=blobs.get(sha);
   return b?respond(200,{sha,encoding:'base64',content:b.toString('base64')}):respond(404,{message:'Not Found'});
  }
  if(failNextWrite&&method!=='GET'){
   const f=failNextWrite;failNextWrite=null;
   return respond(f.status,f.payload);
  }
  if(method==='POST'&&pathname.endsWith('/git/blobs')){
   const bytes=Buffer.from(body.content,body.encoding==='base64'?'base64':'utf8');
   const bsha=sha1Blob(bytes);
   blobs.set(bsha,bytes);
   return respond(201,{sha:bsha});
  }
  if(method==='POST'&&pathname.endsWith('/git/trees')){
   const base=new Map(trees.get(body.base_tree)||[]);
   for(const item of body.tree||[]){
    if(item.sha===null)base.delete(item.path);
    else if(item.sha)base.set(item.path,item.sha);
    else{
     const bytes=Buffer.from(item.content,'utf8');
     const bsha=sha1Blob(bytes);
     blobs.set(bsha,bytes);
     base.set(item.path,bsha);
    }
   }
   const newTree=nextSha();
   trees.set(newTree,base);
   return respond(201,{sha:newTree});
  }
  if(method==='POST'&&pathname.endsWith('/git/commits')){
   const newCommit=nextSha();
   commits.set(newCommit,{tree:body.tree,parents:body.parents||[]});
   return respond(201,{sha:newCommit});
  }
  if(method==='PATCH'&&pathname.includes('/git/refs/heads/')){
   const prevTree=trees.get(commits.get(headSha).tree);
   const nextTree=trees.get(commits.get(body.sha).tree);
   const changedPaths=[];
   for(const [p,s]of nextTree.entries())if(prevTree.get(p)!==s)changedPaths.push(p);
   for(const p of prevTree.keys())if(!nextTree.has(p))changedPaths.push('REMOVE:'+p);
   headSha=body.sha;
   writtenCommits.push({sha:headSha,changedPaths});
   return respond(200,{object:{sha:headSha}});
  }
  return respond(404,{message:'unhandled'});
 };

 return {
  fetcher,
  writtenCommits,
  setFailNextWrite(status,payload){failNextWrite={status,payload};},
  currentTree(){return trees.get(commits.get(headSha).tree);}
 };
}

test('relevant leads retain full evidence while irrelevant leads keep only dedup and traceability fields',()=>{
 const relevant={
  id:'lead-rel-1',
  url:'https://shop.example/fjd-at2?utm_source=ad',
  title:'FJDynamics AT2 Autosteer Kit',
  snippet:'Full original evidence snippet with product specs and pricing',
  platform:'dealer',country:'US',language:'en',
  status:'reviewing',reviewOutcome:'investigate',confirmedIssue:false,
  imageUrl:'https://shop.example/img1.png',
  imageUrls:['https://shop.example/img1.png','https://shop.example/img2.png'],
  imageEvidence:{at:'2026-11-10T00:00:00Z',checkedImages:2,images:[{url:'https://shop.example/img1.png'}]},
  marketEvidence:{identity:'sku-123',origins:['https://shop.example/list']},
  note:'Private reviewer note preserved for relevant lead',
  evidence:'Private evidence reference',
  reviewWorkflow:{version:2,currentStage:'ip_review',round:1}
 };
 const irrelevant={
  id:'lead-irr-1',
  url:'https://news.example/unrelated-fjd-article',
  title:'Unrelated article mentioning acronym',
  snippet:'Very large irrelevant text body '.repeat(500),
  platform:'news',country:'DE',language:'de',
  query:'FJD',searchUrl:'https://search.example/?q=FJD',
  firstSeen:'2026-11-01T00:00:00Z',lastSeen:'2026-11-10T00:00:00Z',
  status:'cleared',reviewOutcome:'irrelevant',reviewedAt:'2026-11-11T01:00:00Z',
  decision:'exclude',confirmedIssue:false,
  imageUrl:'https://news.example/banner.png',
  imageUrls:['https://news.example/banner.png'],
  imageEvidence:{at:'2026-11-02T00:00:00Z',images:[{url:'https://news.example/banner.png'}]},
  marketEvidence:{identity:'irr-1',origins:['https://news.example']},
  urlCheck:{current:{status:'normal',at:'2026-11-10T00:00:00Z',httpStatus:200},history:[{id:'h1',body:'huge html'}]},
  reviewWorkflow:{version:2,currentStage:'excluded',round:1,exclusion:{reason:'irrelevant',at:'2026-11-11T01:00:00Z'},history:[{id:'ev1',stage:'excluded',at:'2026-11-11T01:00:00Z',reason:'irrelevant',privateBlob:'drop-me'}]}
 };
 // Source failure (HTTP 403) on unreviewed lead must NOT mark it irrelevant!
 const sourceFailed={
  id:'lead-403',
  url:'https://restricted.example/fjd-rtk',
  title:'FJD RTK listing',
  snippet:'Evidence before 403',
  platform:'dealer',country:'CN',language:'zh',
  status:'pending',
  urlCheck:{current:{status:'unavailable',httpStatus:403,at:'2026-11-12T00:00:00Z'}}
 };

 assert.equal(isIrrelevantLead(relevant),false);
 assert.equal(isIrrelevantLead(irrelevant),true);
 assert.equal(isIrrelevantLead(sourceFailed),false);

 const compacted=compactRowsForStorage([relevant,irrelevant,sourceFailed]);
 assert.deepEqual(compacted[0],relevant);
 assert.deepEqual(compacted[2],sourceFailed);

 const slim=compacted[1];
 assert.equal(slim.evidenceCompacted,true);
 assert.equal(slim.id,'lead-irr-1');
 assert.equal(slim.url,'https://news.example/unrelated-fjd-article');
 assert.equal(slim.canonicalKey,'https://news.example/unrelated-fjd-article');
 assert.equal(slim.reviewOutcome,'irrelevant');
 assert.equal(slim.reviewedAt,'2026-11-11T01:00:00Z');
 assert.equal(slim.firstSeen,'2026-11-01T00:00:00Z');
 assert.equal(slim.query,'FJD');
 assert.equal(slim.urlCheck.current.status,'normal');
 assert.equal(slim.urlCheck.history,undefined);
 assert.equal(slim.snippet,undefined);
 assert.equal(slim.imageEvidence,undefined);
 assert.equal(slim.marketEvidence,undefined);
 assert.equal(slim.imageUrls,undefined);
 assert.equal(slim.reviewWorkflow.exclusion.reason,'irrelevant');
 assert.equal(slim.reviewWorkflow.history[0].privateBlob,undefined);
 assert.ok(JSON.stringify(slim).length<JSON.stringify(irrelevant).length*0.1);
});

test('consecutive routine rounds write encrypted incremental deltas without rewriting full vault or public snapshots',async()=>{
 const baseState=await initialState();
 baseState.rows=[
  {id:'r1',url:'https://dealer.example/fjd-1',title:'FJD AT2',snippet:'A'.repeat(20000),platform:'dealer',country:'US',status:'pending'},
  {id:'r2',url:'https://dealer.example/irrelevant',title:'Not FJD',snippet:'B'.repeat(20000),platform:'dealer',country:'US',status:'cleared',reviewOutcome:'irrelevant',reviewedAt:'2026-11-10T00:00:00Z'}
 ];
 // Large sealed formal report simulating 24 days of frozen daily reports
 const sealedPayload={version:1,day:'2026-11-14',cycle:{id:'c1'},generatedAt:'2026-11-14T01:30:00Z',report:{body:'S'.repeat(80000)},overview:{day:'2026-11-14'},chain:[]};
 const sealedChecksum=createHash('sha256').update(JSON.stringify(sealedPayload)).digest('hex');
 baseState.monitor.formalReports={'2026-11-14':{...sealedPayload,checksum:sealedChecksum,status:'published',publishedAt:'2026-11-14T01:31:00Z'}};

 const vault={
  version:2,revision:100,
  state:baseState,
  delivery:{receipts:{},pages:{},pushes:{'2026-11-14':{status:'sent',checksum:sealedChecksum,sentAt:'2026-11-14T01:31:00Z',attempts:1}}},
  runtime:{phase:'ready'}
 };
 const baseCipher=await seal(vault,PASSWORD,'vault');baseCipher.keyScheme='data-password-v2';
 const baseVaultBytes=Buffer.byteLength(JSON.stringify(baseCipher));

 const mock=makeInMemoryGithubFetcher({'vault.json':baseCipher});
 const store=createGithubStore({repository:'synthetic/repo',branch:'data-cloud',token:'tok',fetcher:mock.fetcher});
 const baseline=captureCheckpointBaseline(vault);

 // Simulate 4 consecutive routine rounds (startup + batch updates)
 for(let round=1;round<=4;round++){
  vault.revision=100+round;
  vault.state.cursor=round*5;
  vault.state.completed=[...new Set([...(vault.state.completed||[]),'plan-'+round])];
  vault.runtime={phase:'running',stage:'scan',round};
  if(round===2){
   vault.state.rows.push({id:'r-new',url:'https://dealer.example/fjd-new',title:'FJD New Lead',snippet:'Complete new evidence',platform:'dealer',country:'DE',status:'pending'});
  }
  const delta=buildIncrementalCheckpoint(vault,{baseline,caller:round===1?'startup':'scan-batch',stage:'scan'});
  // Must NOT embed the 80KB formalReports body or unchanged r1 snippet!
  assert.ok(!JSON.stringify(delta).includes('S'.repeat(5000)));
  assert.ok(!JSON.stringify(delta).includes('A'.repeat(5000)));
  const deltaCipher=await sealIncrementalCheckpoint(delta,PASSWORD);
  const deltaBytes=Buffer.byteLength(JSON.stringify(deltaCipher));
  assert.ok(deltaBytes<baseVaultBytes*0.25,`expected compact delta (${deltaBytes}) << base vault (${baseVaultBytes})`);

  const entries=[{path:INCREMENTAL_CHECKPOINT_PATH,value:deltaCipher},{path:'status.json',value:{version:3,revision:vault.revision,runtime:vault.runtime}}];
  const res=await store.write(entries);
  const verified=await store.verifyWrite(entries,res.sha);
  assert.equal(verified.confirmed,true);
 }

 assert.equal(mock.writtenCommits.length,4);
 for(const c of mock.writtenCommits){
  assert.ok(c.changedPaths.includes(INCREMENTAL_CHECKPOINT_PATH));
  assert.ok(!c.changedPaths.includes('vault.json'),'routine round must never rewrite vault.json');
  assert.ok(!c.changedPaths.includes('dashboard.json'),'routine round must never rewrite dashboard.json');
  assert.ok(!c.changedPaths.includes('public-dashboard.json.gz'));
 }

 // Simulate process crash and cold restart from base vault.json + checkpoint-delta.json
 const reloadedVault=await unseal((await store.readJSON('vault.json')).value,PASSWORD,'vault');
 const loadedDelta=await unsealIncrementalCheckpoint((await store.readJSON(INCREMENTAL_CHECKPOINT_PATH)).value,PASSWORD);
 const replayed=applyIncrementalCheckpoint(reloadedVault,loadedDelta);
 assert.equal(replayed.applied,true);
 assert.equal(reloadedVault.revision,104);
 assert.equal(reloadedVault.state.cursor,20);
 assert.deepEqual(reloadedVault.state.completed,['plan-1','plan-2','plan-3','plan-4']);
 // Newly discovered relevant lead recovered with full evidence
 const recoveredNew=reloadedVault.state.rows.find(r=>r.url==='https://dealer.example/fjd-new');
 assert.equal(recoveredNew?.snippet,'Complete new evidence');
 // Untouched existing relevant lead still present with full evidence
 const recoveredOld=reloadedVault.state.rows.find(r=>r.url==='https://dealer.example/fjd-1');
 assert.equal(recoveredOld?.snippet,'A'.repeat(20000));
 // Sealed formal report checksum remains valid and untouched
 assert.equal(verifyFormal(reloadedVault.state.monitor.formalReports['2026-11-14']),true);
 // Stale delta replay is idempotent no-op
 assert.equal(applyIncrementalCheckpoint(reloadedVault,loadedDelta).applied,false);
});

test('delivered Feishu and formal report receipts survive incremental replay and never rebuild or resend',async()=>{
 const baseState=await initialState();
 baseState.rows=[];
 const sealedPayload={version:1,day:'2026-11-14',cycle:{id:'c1'},generatedAt:'2026-11-14T01:30:00Z',report:{body:'sealed'},overview:{day:'2026-11-14'},chain:[]};
 const checksum=createHash('sha256').update(JSON.stringify(sealedPayload)).digest('hex');
 baseState.monitor.formalReports={'2026-11-14':{...sealedPayload,checksum,status:'pending'}};

 const vault={
  version:2,revision:10,state:baseState,
  delivery:{receipts:{'ev-1':{status:'synced',at:'2026-11-14T01:31:00Z'}},pages:{},pushes:{}},
  baseReview:{items:{'rev-1':{status:'queued'}}},
  runtime:{phase:'running'}
 };
 const baseline=captureCheckpointBaseline(vault);

 // Mark formal report delivered and baseReview accepted in incremental checkpoint
 vault.revision=11;
 vault.state.monitor.formalReports['2026-11-14'].status='published';
 vault.state.monitor.formalReports['2026-11-14'].publishedAt='2026-11-14T01:32:00Z';
 vault.delivery.pushes['2026-11-14']={status:'sent',checksum,at:'2026-11-14T01:32:00Z',sentAt:'2026-11-14T01:32:00Z',attempts:1};
 vault.delivery.pushes['2026-11-15']={status:'sending',checksum:'b'.repeat(64),at:'2026-11-15T01:30:00Z',attempts:1};
 vault.baseReview.items['rev-1']={status:'accepted',recordId:'rec_001'};
 const delta=buildIncrementalCheckpoint(vault,{baseline,caller:'report-after-delivery'});
 const cipher=await sealIncrementalCheckpoint(delta,PASSWORD);

 // Cold reload old base vault (before push), replay delta
 const restored={version:2,revision:10,state:structuredClone(baseState),delivery:{receipts:{},pages:{},pushes:{}},baseReview:{items:{'rev-1':{status:'queued'}}},runtime:{phase:'ready'}};
 restored.state.monitor.formalReports['2026-11-14'].status='pending';
 applyIncrementalCheckpoint(restored,await unsealIncrementalCheckpoint(cipher,PASSWORD));

 assert.equal(restored.state.monitor.formalReports['2026-11-14'].status,'published');
 assert.equal(restored.delivery.pushes['2026-11-14'].status,'sent');
 assert.equal(restored.delivery.pushes['2026-11-15'].status,'sending');
 assert.equal(restored.baseReview.items['rev-1'].status,'accepted');

 // Attempt to replay a hostile downgrade delta (sent -> failed) must NEVER downgrade!
 const downgradeDelta={...delta,revision:12,deliveryReceipts:{...delta.deliveryReceipts,pushes:{'2026-11-14':{status:'failed',attempts:2},'2026-11-15':{status:'failed',attempts:2}}}};
 applyIncrementalCheckpoint(restored,downgradeDelta);
 assert.equal(restored.delivery.pushes['2026-11-14'].status,'sent');
 assert.equal(restored.delivery.pushes['2026-11-15'].status,'sending');

 // Actual Python digest() must refuse to resend already-sent or in-flight sending record
 for(const [day,expectedStatus]of [['2026-11-14','sent'],['2026-11-15','uncertain']]){
  const payload={...restored.delivery,digestDay:day,reportPolicy:{version:1},formalReports:restored.state.monitor.formalReports};
  const pyCode=`import sys,json,datetime as dt
sys.path.insert(0,'cloud')
from runtime import digest
s=json.load(sys.stdin)
def forbidden(*args): raise AssertionError('duplicate Feishu POST forbidden')
digest(s,'https://open.feishu.cn/open-apis/bot/v2/hook/synthetic','',lambda:None,request=forbidden,now=dt.datetime(2026,11,15,2,0,tzinfo=dt.timezone.utc))
assert s['pushes'][${JSON.stringify(day)}]['status']==${JSON.stringify(expectedStatus)}, s['pushes'][${JSON.stringify(day)}]
`;
  const py=spawnSync('python3',['-c',pyCode],{input:JSON.stringify(payload),encoding:'utf8'});
  assert.equal(py.status,0,py.stderr);
 }
});

test('save failure on repo size quota stops immediately without retries and blocks downstream execution',async()=>{
 assert.deepEqual(safeGithubError({message:'Repository is above its size quota.'}).messageKinds,['repo-size-quota']);
 const gd=gitDiagnostic('remote: error: Repository is above its size quota.\nfatal: unable to access',{stage:'push',exitCode:1});
 assert.equal(gd.reason,'size-quota');
 assert.equal(gd.confirmation,'rejected');

 const mock=makeInMemoryGithubFetcher();
 mock.setFailNextWrite(422,{message:'Repository is above its size quota. PRIVATE_SENTINEL'});
 let retries=0;
 const store=createGithubStore({
  repository:'synthetic/repo',branch:'data-cloud',token:'tok',fetcher:mock.fetcher,
  wait:async()=>{},onRetry:()=>{retries++;}
 });
 await assert.rejects(store.putJSON('checkpoint-delta.json',{ok:true}),err=>{
  assert.equal(err.status,422);
  assert.deepEqual(err.diagnostic.messageKinds,['repo-size-quota']);
  assert.ok(!err.message.includes('PRIVATE_SENTINEL'));
  return true;
 });
 assert.equal(retries,0,'repo-size-quota must not retry repeatedly');

 // End-to-end runner process: startup incremental checkpoint fails -> zero search/delivery downstream!
 const root=await mkdtemp(join(tmpdir(),'fjd-quota-block-'));
 try{
  const state=await initialState();state.rows=[{url:'https://fixture.example/item',title:'FJD AT2',snippet:randomBytes(50000).toString('base64'),platform:'dealer',country:'US'}];
  state.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
  state.imagePolicy={id:'new-leads-only-v1',activatedAt:'2026-11-05T00:00:00Z',runId:'prev',commit:'prev',blocked:[],enrolled:{}};
  const cipher=await seal({version:2,revision:1,state,delivery:{receipts:{},pages:{},pushes:{}},runtime:{}},PASSWORD,'vault');cipher.keyScheme='data-password-v2';
  const bytes=Buffer.from(JSON.stringify(cipher)),sha=sha1Blob(bytes);
  await writeFile(join(root,'fixture.json'),JSON.stringify({sha,content:bytes.toString('base64')}));
  await writeFile(join(root,'preload.mjs'),`
import {readFileSync,appendFileSync} from 'node:fs';import child from 'node:child_process';import {syncBuiltinESMExports} from 'node:module';
const f=JSON.parse(readFileSync(process.env.FIXTURE_PATH+'/fixture.json')),record=x=>appendFileSync(process.env.FIXTURE_PATH+'/calls.jsonl',JSON.stringify(x)+'\\n');
child.spawn=(...args)=>{record({spawn:true});throw Error('downstream forbidden')};syncBuiltinESMExports();
globalThis.fetch=async(url,o={})=>{
 const u=new URL(url),p=u.pathname,m=o.method||'GET';record({host:u.hostname,p,m});
 if(u.hostname!=='api.github.com')throw Error('external search/feishu call forbidden: '+u.hostname);
 if(p.includes('/git/ref/'))return Response.json({object:{sha:'a'.repeat(40)}});
 if(p.includes('/git/commits/')&&m==='GET')return Response.json({tree:{sha:'b'.repeat(40)}});
 if(p.includes('/git/trees/')&&m==='GET')return Response.json({tree:[{path:'vault.json',sha:f.sha,type:'blob'}],truncated:false});
 if(p.includes('/git/blobs/')&&m==='GET')return Response.json({content:f.content,encoding:'base64'});
 return new Response(JSON.stringify({message:'Repository is above its size quota. SECRET_TEXT'}),{status:422,headers:{'Content-Type':'application/json'}});
};
`);
  const res=spawnSync(process.execPath,['--import',join(root,'preload.mjs'),'cloud/runner.mjs'],{
   cwd:new URL('../',import.meta.url),
   env:{...process.env,FIXTURE_PATH:root,GITHUB_TOKEN:'tok',MONITOR_CLOUD_PASSWORD:PASSWORD,FJD_OPERATION:'scan',GITHUB_EVENT_NAME:'workflow_dispatch'},
   encoding:'utf8',timeout:60000
  });
  assert.equal(res.status,1,res.stderr);
  const calls=(await readFile(join(root,'calls.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
  assert.ok(!calls.some(c=>c.spawn),'must not spawn delivery');
  assert.ok(!calls.some(c=>c.host&&c.host!=='api.github.com'),'must not call Tavily or Feishu');
  assert.ok(!calls.some(c=>c.p?.endsWith('/git/blobs')&&c.m==='POST'),'startup incremental checkpoint must not upload large full vault blob');
  assert.ok(!(res.stderr+res.stdout).includes('SECRET_TEXT'),'must never leak raw API error text');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('end-to-end consecutive runner.mjs runs reuse checkpoint-delta.json without rewriting vault.json',async()=>{
 const root=await mkdtemp(join(tmpdir(),'fjd-runner-e2e-'));
 try{
  const state=await initialState();
  state.rows=[
   {id:'r1',url:'https://dealer.example/fjd-at2',title:'FJD AT2',snippet:'Relevant evidence',platform:'dealer',country:'US',status:'pending'},
   {id:'r2',url:'https://news.example/irr',title:'Irrelevant',snippet:'Should compact',platform:'news',country:'US',status:'cleared',reviewOutcome:'irrelevant',reviewedAt:'2026-11-10T00:00:00Z'}
  ];
  state.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
  state.imagePolicy={id:'new-leads-only-v1',activatedAt:'2026-11-05T00:00:00Z',runId:'prev',commit:'prev',blocked:[],enrolled:{}};
  const baseVault={version:2,revision:500,state,delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};
  const cipher=await seal(baseVault,PASSWORD,'vault');cipher.keyScheme='data-password-v2';
  const vBytes=Buffer.from(JSON.stringify(cipher)),vSha=sha1Blob(vBytes);
  const dbPath=join(root,'mock-git.json');
  await writeFile(dbPath,JSON.stringify({
   heads:{'data-cloud':'a'.repeat(40),main:'c'.repeat(40)},
   seq:10,
   commits:{['a'.repeat(40)]:{tree:'b'.repeat(40),parents:[]},['c'.repeat(40)]:{tree:'d'.repeat(40),parents:[]}},
   trees:{['b'.repeat(40)]:{'vault.json':vSha},['d'.repeat(40)]:{}},
   blobs:{[vSha]:vBytes.toString('base64')},
   writes:[]
  }));
  await writeFile(join(root,'preload.mjs'),`
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import child from 'node:child_process';
import {EventEmitter} from 'node:events';
import {syncBuiltinESMExports} from 'node:module';
const dbPath=process.env.MOCK_GIT_DB;
const sha1=b=>createHash('sha1').update('blob '+b.length+'\\0').update(b).digest('hex');
const load=()=>JSON.parse(readFileSync(dbPath,'utf8'));
const save=d=>writeFileSync(dbPath,JSON.stringify(d));
// Stub python delivery for 'check' operation to avoid external calls
const origSpawn=child.spawn;
child.spawn=(cmd,args,opts)=>{
 if(String(cmd)==='python3'&&String(args?.[0]||'').endsWith('delivery.py')){
  const ee=new EventEmitter();
  ee.stdout=new EventEmitter();ee.stderr=new EventEmitter();ee.stdin={write:()=>{}};ee.kill=()=>{};
  setTimeout(()=>ee.emit('exit',0),10);
  return ee;
 }
 return origSpawn(cmd,args,opts);
};
syncBuiltinESMExports();
globalThis.fetch=async(url,o={})=>{
 const u=new URL(url),p=u.pathname,m=o.method||'GET';
 if(u.hostname!=='api.github.com')throw Error('external host forbidden: '+u.hostname);
 const db=load();
 const body=o.body?JSON.parse(o.body):null;
 const json=(s,v)=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json'}});
 if(m==='GET'&&p.includes('/git/ref/heads/')){const br=p.split('/git/ref/heads/')[1];return json(200,{object:{sha:db.heads[br]}});}
 if(m==='GET'&&p.includes('/git/commits/')){const id=p.split('/git/commits/')[1];return json(200,{sha:id,tree:{sha:db.commits[id].tree}});}
 if(m==='GET'&&p.includes('/git/trees/')){const id=p.split('/git/trees/')[1];return json(200,{sha:id,truncated:false,tree:Object.entries(db.trees[id]||{}).map(([path,sha])=>({path,type:'blob',sha}))});}
 if(m==='GET'&&p.includes('/git/blobs/')){const id=p.split('/git/blobs/')[1];return json(200,{sha:id,encoding:'base64',content:db.blobs[id]});}
 if(m==='POST'&&p.endsWith('/git/blobs')){const b=Buffer.from(body.content,body.encoding==='base64'?'base64':'utf8');const id=sha1(b);db.blobs[id]=b.toString('base64');save(db);return json(201,{sha:id});}
 if(m==='POST'&&p.endsWith('/git/trees')){
  const next={...(db.trees[body.base_tree]||{})};const touched=[];
  for(const item of body.tree||[]){
   touched.push(item.path);
   if(item.sha===null)delete next[item.path];
   else if(item.sha)next[item.path]=item.sha;
   else{const b=Buffer.from(item.content,'utf8');const id=sha1(b);db.blobs[id]=b.toString('base64');next[item.path]=id;}
  }
  const tid=String(++db.seq).padStart(40,'0');db.trees[tid]=next;db.lastTouched=touched;save(db);return json(201,{sha:tid});
 }
 if(m==='POST'&&p.endsWith('/git/commits')){const cid=String(++db.seq).padStart(40,'0');db.commits[cid]={tree:body.tree,parents:body.parents||[]};save(db);return json(201,{sha:cid});}
 if(m==='PATCH'&&p.includes('/git/refs/heads/')){const br=p.split('/git/refs/heads/')[1];db.heads[br]=body.sha;db.writes.push({branch:br,sha:body.sha,paths:db.lastTouched||[]});save(db);return json(200,{object:{sha:body.sha}});}
 if(m==='GET'&&p.endsWith('/pages'))return json(200,{build_type:'legacy'});
 if(p.endsWith('/pages/builds')||p.includes('/actions/workflows/'))return json(204,null);
 return json(404,{message:'unhandled'});
};
`);

  // Run #1, #2 & #3 with FULL 23-minute budget (reaches end of main() including tail & publishWebSnapshot!)
  for(const runNum of [1,2,3]){
   const res=spawnSync(process.execPath,['--import',join(root,'preload.mjs'),'cloud/runner.mjs'],{
    cwd:new URL('../',import.meta.url),
    env:{...process.env,MOCK_GIT_DB:dbPath,GITHUB_TOKEN:'tok',MONITOR_CLOUD_PASSWORD:PASSWORD,FJD_OPERATION:'check',GITHUB_EVENT_NAME:'workflow_dispatch',FJD_JOB_STARTED_AT:new Date().toISOString(),FJD_JOB_TIMEOUT_MINUTES:'23'},
    encoding:'utf8',timeout:60000
   });
   assert.equal(res.status,0,`run ${runNum} failed: ${res.stderr}`);
  }
  const db=JSON.parse(await readFile(dbPath,'utf8'));
  const dataWrites=db.writes.filter(w=>w.branch==='data-cloud');
  const mainWrites=db.writes.filter(w=>w.branch==='main');
  assert.ok(dataWrites.length>=6,`expected multiple incremental writes across 3 full-budget runs, got ${dataWrites.length}`);
  // Run #1 compacts irrelevant row r2 in checkpoint-delta.json -> run #2 sees compacted r2 once, run #3 MUST skip main rewrite!
  assert.ok(mainWrites.length<=2,`expected main public-snapshot.json.gz to stabilize after compaction, got ${mainWrites.length}`);
  assert.equal(mainWrites.filter(w=>w.paths.includes('public-snapshot.json.gz')).length,mainWrites.length);
  for(const w of dataWrites){
   assert.ok(!w.paths.includes('vault.json'),`consecutive full-budget runs must not rewrite full vault.json, saw ${JSON.stringify(w.paths)}`);
   assert.ok(!w.paths.includes('dashboard.json'),`consecutive full-budget runs must not rewrite dashboard.json`);
   assert.ok(!w.paths.includes('public-dashboard.json.gz'),`consecutive full-budget runs must not rewrite public-dashboard.json.gz`);
   assert.ok(!w.paths.some(p=>p.startsWith('public-parts/')),`consecutive full-budget runs must not write public-parts`);
  }
  assert.ok(dataWrites.some(w=>w.paths.includes(INCREMENTAL_CHECKPOINT_PATH)),'must persist encrypted checkpoint-delta.json');
  const headTree=db.trees[db.commits[db.heads['data-cloud']].tree];
  assert.equal(headTree['vault.json'],vSha,'base vault.json blob SHA must remain unchanged across routine full-budget runs');
  assert.ok(headTree[INCREMENTAL_CHECKPOINT_PATH],'checkpoint-delta.json must exist in branch head');
  const deltaCipher=JSON.parse(Buffer.from(db.blobs[headTree[INCREMENTAL_CHECKPOINT_PATH]],'base64').toString('utf8'));
  const deltaPlain=await unsealIncrementalCheckpoint(deltaCipher,PASSWORD);
  assert.ok(deltaPlain.revision>500);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('pre-cutoff draft and monitor.known survive cold restart via checkpoint-delta.json alone and freeze cleanly',async()=>{
 const {updateCycleDraft,cycleDraftProofs,restoreCycleDrafts,freezeReport}=await import('../cloud/formal-reports.mjs');
 const {observe}=await import('../monitor.js');
 const baseState=await initialState();
 baseState.rows=[];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const baseVault={version:2,revision:10,state:structuredClone(baseState),delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};
 const baseline=captureCheckpointBaseline(baseVault);

 // Pre-cutoff discovery + draft update (no full vault.json write!)
 const liveVault=structuredClone(baseVault);
 liveVault.revision=11;
 const lead={id:'l1',url:'https://dealer.example/fjd-new-at2',title:'FJD AT2',snippet:'Evidence',platform:'dealer',country:'US',firstSeen:'2026-11-14T22:00:00Z'};
 const obs=observe(liveVault.state.monitor,[lead],liveVault.state.rows,{at:'2026-11-14T22:00:00Z',reportDay:'2026-11-15',runId:'run-1',query:'FJD AT2'});
 assert.equal(obs[0].isNew,true);
 liveVault.state.rows.push(lead);
 updateCycleDraft(liveVault.state,'2026-11-14T22:05:00Z');
 const checkpointSha='c'.repeat(40);
 const proofs=cycleDraftProofs(liveVault.state,'2026-11-14T22:05:10Z',checkpointSha);
 const delta=buildIncrementalCheckpoint(liveVault,{baseline,caller:'finalize',includeDrafts:true});
 const cipher=await sealIncrementalCheckpoint(delta,PASSWORD);

 // Cold restart from old baseVault (without lead, known, or draft) + replay delta
 const restored=structuredClone(baseVault);
 const replayed=applyIncrementalCheckpoint(restored,await unsealIncrementalCheckpoint(cipher,PASSWORD));
 assert.equal(replayed.applied,true);
 restoreCycleDrafts(restored.state,proofs);

 // Post-cutoff freeze succeeds with exact checksum
 const frozen=freezeReport(restored.state,'2026-11-15','2026-11-15T01:30:00Z');
 assert.equal(verifyFormal(frozen),true);
 assert.equal(frozen.day,'2026-11-15');

 // Re-observing the same URL after cold restart must recognize monitor.known (NOT duplicate isNew!)
 const again=observe(restored.state.monitor,[lead],restored.state.rows,{at:'2026-11-15T11:00:00Z',reportDay:'2026-11-16',runId:'run-2',query:'FJD AT2'});
 assert.equal(again[0].isNew,false);
});

test('scan() passes incremental checkpoint options at start, batch, and end without full snapshot dumps',async()=>{
 const state=await initialState();
 state.rows=[];
 state.config.regions=['US'];
 state.config.platforms=['dealer'];
 const checkpointCalls=[];
 const fakeFetcher=async()=>new Response(JSON.stringify({results:[]}),{status:200,headers:{'Content-Type':'application/json'}});
 await scan(state,{
  budget:2,trigger:'manual',fetcher:fakeFetcher,wait:async()=>{},
  imageVerifier:async()=>{},
  checkpoint:async opts=>{checkpointCalls.push(opts||{});}
 });
 assert.ok(checkpointCalls.length>=2);
 for(const opts of checkpointCalls){
  assert.equal(opts.progressOnly,true);
  assert.equal(opts.incremental,true);
  assert.ok(['scan-start','scan-batch','scan-end'].includes(opts.caller));
 }
 assert.equal(checkpointCalls.at(-1).caller,'scan-end');
});

test('publicStorageEntries atomically prunes obsolete public-parts files',()=>{
 const feed1={version:1,rows:[{id:'1',text:'round-1'.repeat(20)}],monitor:{version:1,observations:[]}};
 const feed2={version:1,rows:[{id:'2',text:'round-2'.repeat(20)}],monitor:{version:1,observations:[]}};
 const e1=publicStorageEntries(feed1,{threshold:1,partBytes:40});
 const oldParts=e1.filter(e=>e.path.startsWith('public-parts/')).map(e=>e.path);
 assert.ok(oldParts.length>0);

 const e2=publicStorageEntries(feed2,{threshold:1,partBytes:40,existingParts:oldParts});
 const removals=e2.filter(e=>e.remove).map(e=>e.path);
 assert.deepEqual(removals.sort(),oldParts.sort());
 assert.equal(prunePublicPartEntries(['public-parts/keep.json','public-parts/old.json','reports/a.png'],[{path:'public-parts/keep.json'}]).length,1);
});

test('private persistent snapshot store rejects temp dirs, unencrypted payloads, and unconfigured production use',async()=>{
 const unconfigured=createUnconfiguredSnapshotStore();
 assert.equal(unconfigured.configured,false);
 assert.deepEqual(unconfigured.missingRequirements,SNAPSHOT_STORE_MISSING_REQUIREMENTS);
 const health=await unconfigured.healthCheck();
 assert.equal(health.ok,false);
 await assert.rejects(unconfigured.putSnapshot({}),err=>err.code==='FJD_SNAPSHOT_STORE_UNCONFIGURED');

 for(const badLoc of [tmpdir(),join(tmpdir(),'fjd-snaps'),'/tmp/snaps','/var/tmp/fjd','/home/user/tmp/snaps']){
  assert.throws(()=>assertNotEphemeralPath(badLoc),err=>err.code==='FJD_SNAPSHOT_STORE_EPHEMERAL_FORBIDDEN');
  assert.throws(()=>createSnapshotStore({location:badLoc,put:async()=>{},get:async()=>{},getLatest:async()=>{}}),err=>err.code==='FJD_SNAPSHOT_STORE_EPHEMERAL_FORBIDDEN');
 }

 const mem=createMemorySnapshotStore();
 assert.equal(mem.configured,true);
 assert.equal(mem.testOnly,true);
 await assert.rejects(mem.putSnapshot({snapshotId:'snap-1',revision:1,ciphertext:{plain:true}}),err=>err.code==='FJD_SNAPSHOT_UNENCRYPTED');

 const cipher1=await seal({version:2,revision:1,state:{rows:[]},delivery:{}},PASSWORD,'vault');
 const r1=await mem.putSnapshot({snapshotId:'vault-1',revision:1,ciphertext:cipher1});
 assert.equal(r1.confirmed,true);
 assert.equal(r1.revision,1);
 const latest=await mem.getLatestSnapshot();
 assert.equal(latest.sha256,r1.sha256);
 const decrypted=await unseal(latest.cipher,PASSWORD,'vault');
 assert.equal(decrypted.revision,1);

 // Single-writer conflict & stale revision guards
 const cipher2=await seal({version:2,revision:2,state:{rows:[]},delivery:{}},PASSWORD,'vault');
 await assert.rejects(mem.putSnapshot({snapshotId:'vault-stale',revision:1,ciphertext:cipher2}),err=>err.code==='FJD_SNAPSHOT_STALE_REVISION');
 await assert.rejects(mem.putSnapshot({snapshotId:'vault-conflict',revision:2,expectedRevision:99,ciphertext:cipher2}),err=>err.code==='FJD_SNAPSHOT_CONFLICT');
 const r2=await mem.putSnapshot({snapshotId:'vault-2',revision:2,expectedRevision:1,ciphertext:cipher2});
 assert.equal(r2.confirmed,true);
});

test('compactRunRecord strips duplicated aliases/termRules from item.plan while keeping query traceability',()=>{
 const run={
  id:'run-1',startedAt:'2026-11-14T00:00:00Z',
  items:[{
   query:'FJD AT2',status:'成功',rawCount:3,retainedCount:1,
   plan:{id:'p1',platform:'dealer',domain:'shop.example',country:'US',language:'en',query:'FJD AT2',searchUrl:'https://s',aliases:['a','b','c'],termRules:[{big:true}],models:['AT2'],excluded:['x']}
  }]
 };
 const slim=compactRunRecord(run);
 assert.equal(slim.items[0].plan.id,'p1');
 assert.equal(slim.items[0].plan.domain,'shop.example');
 assert.equal(slim.items[0].plan.aliases,undefined);
 assert.equal(slim.items[0].plan.termRules,undefined);
});

test('formal report critical path persists newly frozen day via checkpoint-delta.json without rewriting full vault.json',async()=>{
 const {runReportCriticalPath,formalTextFeed}=await import('../cloud/report-critical-path.mjs');
 const {updateCycleDraft,cycleDraftProofs,restoreCycleDrafts}=await import('../cloud/formal-reports.mjs');
 const {observe}=await import('../monitor.js');
 const baseState=await initialState();
 baseState.rows=[{id:'r-old',url:'https://dealer.example/fjd-old',title:'FJD Old',snippet:'O'.repeat(30000),platform:'dealer',country:'US',status:'pending'}];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const oldDay={version:1,day:'2026-11-14',cycle:{id:'c14'},generatedAt:'2026-11-14T01:30:00Z',report:{body:'H'.repeat(40000)},overview:{day:'2026-11-14'},chain:[]};
 const oldChecksum=createHash('sha256').update(JSON.stringify(oldDay)).digest('hex');
 baseState.monitor.formalReports={'2026-11-14':{...oldDay,checksum:oldChecksum,status:'published',publishedAt:'2026-11-14T01:31:00Z'}};
 const baseVault={version:2,revision:200,state:structuredClone(baseState),delivery:{receipts:{},pages:{},pushes:{'2026-11-14':{status:'sent',checksum:oldChecksum,sentAt:'2026-11-14T01:31:00Z',attempts:1}}},runtime:{phase:'ready'}};
 const baseCipher=await seal(baseVault,PASSWORD,'vault');baseCipher.keyScheme='data-password-v2';
 const mock=makeInMemoryGithubFetcher({'vault.json':baseCipher});
 const store=createGithubStore({repository:'synthetic/repo',branch:'data-cloud',token:'tok',fetcher:mock.fetcher});
 const baseline=captureCheckpointBaseline(baseVault);

 const liveVault=structuredClone(baseVault);
 const newLead={id:'r-15',url:'https://dealer.example/fjd-15',title:'FJD Day15',snippet:'New evidence for day 15',platform:'dealer',country:'US',firstSeen:'2026-11-14T22:00:00Z'};
 observe(liveVault.state.monitor,[newLead],liveVault.state.rows,{at:'2026-11-14T22:00:00Z',reportDay:'2026-11-15',runId:'run-15',query:'FJD AT2'});
 liveVault.state.rows.push(newLead);
 updateCycleDraft(liveVault.state,'2026-11-14T22:05:00Z');
 restoreCycleDrafts(liveVault.state,cycleDraftProofs(liveVault.state,'2026-11-14T22:05:10Z','d'.repeat(40)));

 const calls=[];
 const reportSave=async({caller='other'}={})=>{
  calls.push(caller);
  liveVault.revision++;
  const delta=buildIncrementalCheckpoint(liveVault,{baseline,caller,includeDrafts:caller==='report-before-delivery'});
  assert.ok(!JSON.stringify(delta).includes('H'.repeat(5000)),'delta must omit historic 2026-11-14 formal report body');
  const entries=[{path:INCREMENTAL_CHECKPOINT_PATH,value:await sealIncrementalCheckpoint(delta,PASSWORD)},{path:'status.json',value:{version:3,revision:liveVault.revision}}];
  const res=await store.write(entries);
  const v=await store.verifyWrite(entries,res.sha);
  assert.equal(v.confirmed,true);
 };

 let publishedFeed=null;
 await runReportCriticalPath({
  vault:liveVault,day:'2026-11-15',now:()=>'2026-11-15T01:30:00Z',
  checkpoint:reportSave,
  deliver:async()=>{
   const frozen=liveVault.state.monitor.formalReports['2026-11-15'];
   assert.equal(verifyFormal(frozen),true);
   liveVault.delivery.pushes['2026-11-15']={status:'sent',checksum:frozen.checksum,at:'2026-11-15T01:31:00Z',sentAt:'2026-11-15T01:31:00Z',attempts:1};
   frozen.status='published';frozen.publishedAt='2026-11-15T01:31:00Z';
  },
  publish:async()=>{publishedFeed=formalTextFeed(liveVault.state);return {status:'verified'};}
 });

 assert.deepEqual(calls,['report-before-delivery','report-after-delivery']);
 assert.equal(mock.writtenCommits.length,2);
 for(const c of mock.writtenCommits){
  assert.ok(c.changedPaths.includes(INCREMENTAL_CHECKPOINT_PATH));
  assert.ok(!c.changedPaths.includes('vault.json'),'report critical path must not rewrite full vault.json');
 }
 assert.ok(publishedFeed?.monitor?.formalReports?.['2026-11-15']);

 // Cold restart from base vault.json + checkpoint-delta.json restores 2026-11-15 sealed report & sent receipt cleanly
 const restored=await unseal((await store.readJSON('vault.json')).value,PASSWORD,'vault');
 const delta=await unsealIncrementalCheckpoint((await store.readJSON(INCREMENTAL_CHECKPOINT_PATH)).value,PASSWORD);
 assert.equal(applyIncrementalCheckpoint(restored,delta).applied,true);
 assert.equal(verifyFormal(restored.state.monitor.formalReports['2026-11-14']),true);
 assert.equal(verifyFormal(restored.state.monitor.formalReports['2026-11-15']),true);
 assert.equal(restored.state.monitor.formalReports['2026-11-15'].status,'published');
 assert.equal(restored.delivery.pushes['2026-11-15'].status,'sent');
});

test('sparse baseline diff omits unchanged cursors, delivery maps, and 977 workflow items while replaying deltas and removals losslessly',async()=>{
 const baseState=await initialState();
 baseState.rows=[];
 baseState.completed=Array.from({length:1000},(_,i)=>`plan-${i}`);
 baseState.queryRotation=Object.fromEntries(Array.from({length:2000},(_,i)=>[`rot-${i}`,{day:'2026-11-14',status:'completed',at:'2026-11-14T00:00:00Z'}]));
 baseState.marketDiscovery=Object.fromEntries(Array.from({length:500},(_,i)=>[`mkt-${i}`,{applied:true,pending:[],complete:true,notes:'M'.repeat(200)}]));
 const baseVault={
  version:2,revision:300,state:baseState,
  delivery:{
   receipts:Object.fromEntries(Array.from({length:300},(_,i)=>[`ev-${i}`,{status:'synced',at:'2026-11-14T00:00:00Z'}])),
   layoutBlocks:Object.fromEntries(Array.from({length:300},(_,i)=>[`blk-${i}`,{id:`blk-${i}`,hash:'h'.repeat(64)}])),
   pages:{'2026-11-14':{id:'page-14'}},
   pushes:{'2026-11-14':{status:'sent',at:'2026-11-14T02:50:00Z'}}
  },
  baseStatus:{
   lastAttemptAt:'2026-11-14T00:00:00Z',
   items:Object.fromEntries(Array.from({length:977},(_,i)=>[`st-${i}`,{status:'queued',url:`https://shop.example/item-${i}`,payload:{k:'P'.repeat(120)}}]))
  },
  baseReview:{
   items:Object.fromEntries(Array.from({length:30},(_,i)=>[`rv-${i}`,{status:'waiting-url',payload:{summary:'R'.repeat(300)}}]))
  },
  runtime:{phase:'running'}
 };
 const baseline=captureCheckpointBaseline(baseVault);

 // 1. Unchanged startup checkpoint must omit all bulky maps -> tiny ciphertext (< 6 KB!)
 const live=structuredClone(baseVault);
 live.revision=301;
 const startupDelta=buildIncrementalCheckpoint(live,{baseline,caller:'startup',includeDrafts:false});
 assert.equal(Object.keys(startupDelta.cursors).length,0);
 assert.equal(startupDelta.cursorMapDeltas,undefined);
 assert.equal(startupDelta.completedAdded,undefined);
 assert.equal(Object.keys(startupDelta.deliveryReceipts).length,0);
 assert.equal(Object.keys(startupDelta.workflowReceipts).length,0);
 const startupCipher=await sealIncrementalCheckpoint(startupDelta,PASSWORD);
 assert.ok(Buffer.byteLength(JSON.stringify(startupCipher))<6000,`expected tiny startup delta, got ${Buffer.byteLength(JSON.stringify(startupCipher))}`);

 // 2. Mutate 1 rotation key, remove 1 marketDiscovery key, append 2 completed IDs, update 1 of 977 baseStatus items
 live.revision=302;
 live.state.cursor=42;
 live.state.completed.push('plan-1000','plan-1001');
 live.state.queryRotation['rot-5']={day:'2026-11-27',status:'pending',at:'2026-11-26T14:30:00Z'};
 delete live.state.marketDiscovery['mkt-10'];
 live.delivery.receipts['ev-300']={status:'synced',at:'2026-11-26T14:30:00Z'};
 live.baseStatus.items['st-99']={status:'sent',url:'https://shop.example/item-99',payload:{k:'UPDATED'}};
 delete live.baseStatus.items['st-0'];

 const batchDelta=buildIncrementalCheckpoint(live,{baseline,caller:'scan-batch',includeDrafts:false});
 assert.deepEqual(batchDelta.completedAdded,['plan-1000','plan-1001']);
 assert.deepEqual(Object.keys(batchDelta.cursorMapDeltas.queryRotation),['rot-5']);
 assert.deepEqual(batchDelta.cursorMapRemovals.marketDiscovery,['mkt-10']);
 assert.deepEqual(Object.keys(batchDelta.workflowReceipts.baseStatus.__deltaItems),['st-99']);
 assert.deepEqual(batchDelta.workflowReceipts.baseStatus.__removedItems,['st-0']);
 assert.equal(batchDelta.workflowReceipts.baseReview,undefined);
 const batchCipher=await sealIncrementalCheckpoint(batchDelta,PASSWORD);
 assert.ok(Buffer.byteLength(JSON.stringify(batchCipher))<8000,`expected compact batch delta, got ${Buffer.byteLength(JSON.stringify(batchCipher))}`);

 // 3. Replay onto untouched baseVault must match live state identically!
 const restored=structuredClone(baseVault);
 const replayed=applyIncrementalCheckpoint(restored,await unsealIncrementalCheckpoint(batchCipher,PASSWORD));
 assert.equal(replayed.applied,true);
 assert.equal(restored.state.cursor,42);
 assert.equal(restored.state.completed.length,1002);
 assert.equal(restored.state.queryRotation['rot-5'].day,'2026-11-27');
 assert.equal(restored.state.queryRotation['rot-0'].day,'2026-11-14');
 assert.equal('mkt-10' in restored.state.marketDiscovery,false);
 assert.equal(restored.state.marketDiscovery['mkt-0'].applied,true);
 assert.equal(restored.delivery.receipts['ev-300'].status,'synced');
 assert.equal(restored.delivery.layoutBlocks['blk-0'].id,'blk-0');
 assert.equal(restored.baseStatus.items['st-99'].status,'sent');
 assert.equal('st-0' in restored.baseStatus.items,false);
 assert.equal(Object.keys(restored.baseStatus.items).length,976);
 assert.equal(Object.keys(restored.baseReview.items).length,30);
});

test('updateCycleDraft builds valid draft without cloning historic monitor.formalReports',async()=>{
 const {updateCycleDraft}=await import('../cloud/formal-reports.mjs');
 const state=await initialState();
 state.rows=[];
 state.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 let touchedFormal=false;
 state.monitor.formalReports={
  '2026-10-28':new Proxy({},{
   ownKeys(){touchedFormal=true;throw Error('must-not-clone-historic-formalReport');},
   get(){touchedFormal=true;throw Error('must-not-read-historic-formalReport');}
  })
 };
 updateCycleDraft(state,'2026-11-26T14:30:00Z');
 assert.equal(touchedFormal,false);
 assert.ok(state.monitor.reportDrafts['2026-11-27']);
 assert.match(state.monitor.reportDrafts['2026-11-27'].checksum,/^[a-f0-9]{64}$/);
});

test('mid-run incremental checkpoints (startup/scan-batch) preserve already-confirmed unsealed drafts and omit drafts once sealed',async()=>{
 const {updateCycleDraft,cycleDraftProofs,restoreCycleDrafts,freezeReport}=await import('../cloud/formal-reports.mjs');
 const {observe}=await import('../monitor.js');
 const baseState=await initialState();
 baseState.rows=[];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const baseVault={version:2,revision:400,state:structuredClone(baseState),delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};
 const baseline=captureCheckpointBaseline(baseVault);

 const liveVault=structuredClone(baseVault);
 const lead={id:'r-dec04',url:'https://dealer.example/fjd-dec04',title:'FJD Dec04',snippet:'Evidence',platform:'dealer',country:'US',firstSeen:'2026-12-03T13:30:00Z'};
 observe(liveVault.state.monitor,[lead],liveVault.state.rows,{at:'2026-12-03T13:30:00Z',reportDay:'2026-12-04',runId:'run-dec04',query:'FJD AT2'});
 liveVault.state.rows.push(lead);
 updateCycleDraft(liveVault.state,'2026-12-03T22:55:35Z');
 const proofs=cycleDraftProofs(liveVault.state,'2026-12-03T22:55:38.977Z','a'.repeat(40));
 restoreCycleDrafts(liveVault.state,proofs);

 // 1. startup checkpoint with includeDrafts:false MUST preserve the confirmed unsealed 2026-12-04 draft
 liveVault.revision=401;
 const startupDelta=buildIncrementalCheckpoint(liveVault,{baseline,caller:'startup',includeDrafts:false});
 assert.ok(startupDelta.reportDrafts?.['2026-12-04'],'startup delta must preserve confirmed unsealed draft');
 assert.equal(startupDelta.reportDrafts['2026-12-04'].checksum,proofs['2026-12-04'].checksum);
 assert.equal(startupDelta.reportDrafts['2026-12-04'].savedAt,'2026-12-03T22:55:38.977Z');

 // Cold restart after crash immediately following startup must still freeze 2026-12-04 cleanly!
 const crashedRestore=structuredClone(baseVault);
 assert.equal(applyIncrementalCheckpoint(crashedRestore,startupDelta).applied,true);
 restoreCycleDrafts(crashedRestore.state,proofs);
 const frozen=freezeReport(crashedRestore.state,'2026-12-04','2026-12-04T01:32:00Z');
 assert.equal(frozen.sourceSavedAt,'2026-12-03T22:55:38.977Z');
 assert.equal(verifyFormal(frozen),true);

 // 2. When a newer unconfirmed draft wraps .confirmed, scan-batch preserves .confirmed cleanly
 updateCycleDraft(liveVault.state,'2026-12-04T01:12:00Z');
 assert.equal(liveVault.state.monitor.reportDrafts['2026-12-04'].savedAt,undefined);
 assert.equal(liveVault.state.monitor.reportDrafts['2026-12-04'].confirmed.checksum,proofs['2026-12-04'].checksum);
 liveVault.revision=402;
 const batchDelta=buildIncrementalCheckpoint(liveVault,{baseline,caller:'scan-batch',includeDrafts:false});
 assert.equal(batchDelta.reportDrafts['2026-12-04'].checksum,proofs['2026-12-04'].checksum);
 assert.equal(batchDelta.reportDrafts['2026-12-04'].savedAt,'2026-12-03T22:55:38.977Z');

 // 3. Once 2026-12-04 is sealed in formalReports, includeDrafts:false emits no reportDrafts
 freezeReport(liveVault.state,'2026-12-04','2026-12-04T01:32:00Z');
 liveVault.revision=403;
 const afterSealDelta=buildIncrementalCheckpoint(liveVault,{baseline,caller:'report-after-delivery',includeDrafts:false});
 assert.equal(afterSealDelta.reportDrafts,undefined);
});

test('recoverMissingConfirmedDrafts restores verified pre-cutoff draft from checkpointSha commit, skips retired days, and rejects tampering',async()=>{
 const {updateCycleDraft,cycleDraftProofs,restoreCycleDrafts,recoverMissingConfirmedDrafts,freezeReport}=await import('../cloud/formal-reports.mjs');
 const {observe}=await import('../monitor.js');
 const baseState=await initialState();
 baseState.rows=[];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const baseVault={version:2,revision:500,state:structuredClone(baseState),delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};
 const baseCipher=await seal(baseVault,PASSWORD,'vault');baseCipher.keyScheme='data-password-v2';
 const mock=makeInMemoryGithubFetcher({'vault.json':baseCipher});
 const store=createGithubStore({repository:'synthetic/repo',branch:'data-cloud',token:'tok',fetcher:mock.fetcher});
 const baseline=captureCheckpointBaseline(baseVault);

 // Commit 1: pre-cutoff finalize saves confirmed 2026-12-04 draft in checkpoint-delta.json
 const liveVault=structuredClone(baseVault);
 const lead={id:'r-rec04',url:'https://dealer.example/fjd-rec04',title:'FJD Rec04',snippet:'Evidence',platform:'dealer',country:'US',firstSeen:'2026-12-03T13:30:00Z'};
 observe(liveVault.state.monitor,[lead],liveVault.state.rows,{at:'2026-12-03T13:30:00Z',reportDay:'2026-12-04',runId:'run-rec04',query:'FJD AT2'});
 liveVault.state.rows.push(lead);
 updateCycleDraft(liveVault.state,'2026-12-03T22:55:35Z');
 liveVault.revision=501;
 const draftDelta=buildIncrementalCheckpoint(liveVault,{baseline,caller:'finalize',includeDrafts:true});
 const commit1=await store.write([{path:INCREMENTAL_CHECKPOINT_PATH,value:await sealIncrementalCheckpoint(draftDelta,PASSWORD)}]);
 const proofs={
  '2026-11-15':{checksum:'f'.repeat(64),savedAt:'2026-11-14T10:28:34.590Z',checkpointSha:'0'.repeat(40)},
  ...cycleDraftProofs(liveVault.state,'2026-12-03T22:55:38.977Z',commit1.sha)
 };

 // Commit 2: simulate legacy bug where a subsequent checkpoint-delta.json dropped reportDrafts
 const wipedDelta=structuredClone(draftDelta);
 delete wipedDelta.reportDrafts;
 wipedDelta.revision=502;
 await store.write([{path:INCREMENTAL_CHECKPOINT_PATH,value:await sealIncrementalCheckpoint(wipedDelta,PASSWORD)}]);

 // Cold restart loads vault + wiped delta -> reportDrafts['2026-12-04'] is missing
 const restored=await unseal((await store.readJSON('vault.json')).value,PASSWORD,'vault');
 const latestDelta=await unsealIncrementalCheckpoint((await store.readJSON(INCREMENTAL_CHECKPOINT_PATH)).value,PASSWORD);
 applyIncrementalCheckpoint(restored,latestDelta);
 restoreCycleDrafts(restored.state,proofs);
 assert.equal(restored.state.monitor.reportDrafts?.['2026-12-04'],undefined);

 const loadedDays=[];
 const recovered=await recoverMissingConfirmedDrafts(restored.state,proofs,{
  skipDay:day=>day>='2026-11-15'&&day<='2026-11-26',
  loadDraftAt:async(day,sha)=>{
   loadedDays.push(day);
   const atDelta=await store.readJSONAt(INCREMENTAL_CHECKPOINT_PATH,sha);
   return atDelta?.value?(await unsealIncrementalCheckpoint(atDelta.value,PASSWORD))?.reportDrafts?.[day]:null;
  }
 });
 assert.deepEqual(loadedDays,['2026-12-04'],'must skip retired 2026-11-15 without reading git history');
 assert.equal(recovered.length,1);
 assert.equal(recovered[0].day,'2026-12-04');
 assert.equal(recovered[0].checkpointSha,commit1.sha);

 const frozen=freezeReport(restored.state,'2026-12-04','2026-12-04T01:32:00Z');
 assert.equal(frozen.sourceSavedAt,'2026-12-03T22:55:38.977Z');
 assert.equal(verifyFormal(frozen),true);

 // Tampered historic draft or post-cutoff receipt must be rejected silently without modifying state
 const tamperedState=structuredClone(baseState);
 const badRecovered=await recoverMissingConfirmedDrafts(tamperedState,proofs,{
  skipDay:day=>day>='2026-11-15'&&day<='2026-11-26',
  loadDraftAt:async()=>{
   const bad=structuredClone(draftDelta.reportDrafts['2026-12-04']);
   bad.report.pending=999;
   return bad;
  }
 });
 assert.equal(badRecovered.length,0);
 assert.equal(tamperedState.monitor.reportDrafts?.['2026-12-04'],undefined);
});

test('externalized formal-reports/YYYY-MM-DD.json keeps checkpoint-delta.json compact and preserves full formalReports across cold restart',async()=>{
 const {
  formalReportPath,parseFormalReportDay,sealExternalFormalReport,unsealExternalFormalReport,incrementalDeltaBusinessDigest
 }=await import('../cloud/incremental-checkpoint.mjs');
 const baseState=await initialState();
 baseState.rows=[];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const baseVault={version:2,revision:600,state:structuredClone(baseState),delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};
 const baseline=captureCheckpointBaseline(baseVault);

 const liveVault=structuredClone(baseVault);
 const bigBody={version:1,day:'2026-12-04',cycle:{id:'c04'},generatedAt:'2026-12-04T02:15:00Z',report:{body:'X'.repeat(50000)},overview:{day:'2026-12-04'},chain:[]};
 const checksum=createHash('sha256').update(JSON.stringify(bigBody)).digest('hex');
 liveVault.state.monitor.formalReports={'2026-12-04':{...bigBody,checksum,status:'pending'}};
 liveVault.revision=601;

 // Externalize 2026-12-04 once to formal-reports/2026-12-04.json -> delta omits 50 KB body!
 const path=formalReportPath('2026-12-04');
 assert.equal(path,'formal-reports/2026-12-04.json');
 assert.equal(parseFormalReportDay(path),'2026-12-04');
 assert.equal(parseFormalReportDay('formal-reports/bad.json'),null);
 const extCipher=await sealExternalFormalReport(liveVault.state.monitor.formalReports['2026-12-04'],PASSWORD);
 const extDays=new Set(['2026-12-04']);

 // Update status to published after delivery -> formalReportRefs carries only tiny metadata
 liveVault.state.monitor.formalReports['2026-12-04'].status='published';
 liveVault.state.monitor.formalReports['2026-12-04'].publishedAt='2026-12-04T02:15:25Z';
 liveVault.revision=602;
 const delta=buildIncrementalCheckpoint(liveVault,{baseline,caller:'finalize',externalFormalDays:extDays});
 assert.equal(delta.newFormalReports,undefined,'externalized day must not bloat checkpoint-delta.json');
 assert.equal(delta.formalReportRefs['2026-12-04'].status,'published');
 assert.ok(!JSON.stringify(delta).includes('X'.repeat(1000)));

 // No-op runtime/stage/revision change yields identical business digest
 const delta2=buildIncrementalCheckpoint({...liveVault,revision:603,state:{...liveVault.state,cloudRevision:603},runtime:{phase:'running',stage:'delivery'}},{baseline,caller:'stage-batch',stage:'delivery',externalFormalDays:extDays});
 assert.equal(incrementalDeltaBusinessDigest(delta2),incrementalDeltaBusinessDigest(delta));

 // Cold restart: load external formal-reports/2026-12-04.json then replay delta -> published status reconciled & checksum valid
 const restored=structuredClone(baseVault);
 const loadedReport=await unsealExternalFormalReport(extCipher,PASSWORD);
 assert.equal(verifyFormal(loadedReport),true);
 restored.state.monitor.formalReports={'2026-12-04':loadedReport};
 assert.equal(applyIncrementalCheckpoint(restored,delta).applied,true);
 assert.equal(restored.state.monitor.formalReports['2026-12-04'].status,'published');
 assert.equal(restored.state.monitor.formalReports['2026-12-04'].publishedAt,'2026-12-04T02:15:25Z');
 assert.equal(verifyFormal(restored.state.monitor.formalReports['2026-12-04']),true);
});

test('publishWebSnapshot throttles background url-check/image/updateChain churn within minIntervalMs while publishing new leads and sealed reports immediately',async()=>{
 const {publishWebSnapshot}=await import('../cloud/web-snapshot.mjs');
 const mock=makeInMemoryGithubFetcher({});
 const store=createGithubStore({repository:'synthetic/repo',branch:'main',token:'tok',fetcher:mock.fetcher});
 let pagesBuilds=0;
 const pagesBuilder=async()=>{pagesBuilds++;};
 const t0=Date.parse('2026-12-04T02:00:00Z');
 const baseFeed={
  version:1,revision:1,updatedAt:'2026-12-04T02:00:00Z',
  rows:[{id:'r1',url:'https://shop.example/1',title:'FJD AT2',status:'pending',urlCheck:{checkedAt:'2026-12-04T01:00:00Z',state:'live'}}],
  receipts:{},
  monitor:{reportPolicy:REPORT_POLICY,formalReports:{'2026-12-04':{checksum:'a'.repeat(64),status:'published',publishedAt:'2026-12-04T02:00:00Z'}},observations:[],reviews:[],updateChain:[]}
 };
 const status={runtime:{phase:'ready'}};

 // 1. Initial publish writes public-snapshot.json.gz + meta with coreDigest
 const r1=await publishWebSnapshot({repository:'synthetic/repo',token:'tok',feed:baseFeed,status,store,pagesBuilder,minIntervalMs:12*3600*1000,now:()=>t0});
 assert.equal(r1.skipped,false);
 assert.equal(pagesBuilds,1);

 // 2. Background urlCheck/imageEvidence/updateChain churn 1 hour later is throttled (0 writes to main!)
 const churnFeed=structuredClone(baseFeed);
 churnFeed.revision=2;churnFeed.updatedAt='2026-12-04T03:00:00Z';
 churnFeed.rows[0].urlCheck={checkedAt:'2026-12-04T03:00:00Z',state:'live'};
 churnFeed.rows[0].imageEvidence={at:'2026-12-04T03:00:00Z',checked:true};
 churnFeed.monitor.updateChain.push({id:'ev-empty',day:'2026-12-05',at:'2026-12-04T03:00:00Z',added:0});
 const r2=await publishWebSnapshot({repository:'synthetic/repo',token:'tok',feed:churnFeed,status,store,pagesBuilder,minIntervalMs:12*3600*1000,now:()=>t0+3600*1000});
 assert.equal(r2.skipped,true);
 assert.equal(r2.reason,'throttled-background-churn');
 assert.equal(pagesBuilds,1);

 // 3. Real new lead 2 hours later publishes IMMEDIATELY despite minIntervalMs
 const leadFeed=structuredClone(churnFeed);
 leadFeed.revision=3;leadFeed.updatedAt='2026-12-04T04:00:00Z';
 leadFeed.rows.push({id:'r2',url:'https://shop.example/2',title:'FJD P3',status:'pending'});
 const r3=await publishWebSnapshot({repository:'synthetic/repo',token:'tok',feed:leadFeed,status,store,pagesBuilder,minIntervalMs:12*3600*1000,now:()=>t0+2*3600*1000});
 assert.equal(r3.skipped,false);
 assert.equal(pagesBuilds,2);

 // 4. Background churn after 13 hours (> 12h minIntervalMs) publishes cleanly
 const laterFeed=structuredClone(leadFeed);
 laterFeed.revision=4;laterFeed.updatedAt='2026-12-04T17:00:00Z';
 laterFeed.rows[0].urlCheck={checkedAt:'2026-12-04T17:00:00Z',state:'live'};
 const r4=await publishWebSnapshot({repository:'synthetic/repo',token:'tok',feed:laterFeed,status,store,pagesBuilder,minIntervalMs:12*3600*1000,now:()=>t0+15*3600*1000});
 assert.equal(r4.skipped,false);
 assert.equal(pagesBuilds,3);
});

test('compactVaultForStorage strips externalized formalReports, compacts runs/history, and preserves published status via externalFormalRefs',async()=>{
 const {compactVaultForStorage,reconcileFormalReportRefs,sealExternalFormalReport,unsealExternalFormalReport}=await import('../cloud/incremental-checkpoint.mjs');
 const baseState=await initialState();
 baseState.rows=[{id:'r1',url:'https://dealer.example/a',title:'FJD A',platform:'dealer',country:'US',status:'pending'}];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const body={version:1,day:'2026-12-07',cycle:{id:'c07'},generatedAt:'2026-12-07T01:33:05Z',report:{body:'Z'.repeat(80000)},overview:{day:'2026-12-07'},chain:[]};
 const checksum=createHash('sha256').update(JSON.stringify(body)).digest('hex');
 baseState.monitor.formalReports={
  '2026-12-07':{...body,checksum,status:'published',publishedAt:'2026-12-07T01:33:25Z',receipt:{checksum,savedAt:'2026-12-07T01:33:25Z'}}
 };
 const heavyRun={id:'run-1',reportDay:'2026-12-07',startedAt:'2026-12-06T22:00:00Z',items:[{query:'FJD AT2',plan:{id:'p1',platform:'dealer',domain:'dealer.example',aliases:['A','B','C'],termRules:[{k:'x'.repeat(2000)}]}}]};
 baseState.monitor.runs=[heavyRun];
 baseState.history=[structuredClone(heavyRun)];
 const vault={version:2,revision:700,state:baseState,delivery:{receipts:{},pages:{},pushes:{},formalReports:{huge:'Y'.repeat(50000)}},runtime:{phase:'ready'}};

 // External file saved when pending; vault.json compacted after published
 const extCipher=await sealExternalFormalReport({...body,checksum,status:'pending'},PASSWORD);
 const {state:persistedState,delivery:persistedDelivery}=compactVaultForStorage(vault,new Set(['2026-12-07']));
 assert.equal(persistedState.monitor.formalReports['2026-12-07'],undefined,'externalized day must be omitted from vault.json');
 assert.equal(persistedState.monitor.externalFormalRefs['2026-12-07'].status,'published');
 assert.equal(persistedState.monitor.runs[0].items[0].plan.termRules,undefined,'runs plan termRules must be stripped');
 assert.equal(persistedState.history[0].items[0].plan.termRules,undefined,'history plan termRules must be stripped');
 assert.equal(persistedDelivery.formalReports,undefined);
 assert.ok(!JSON.stringify(persistedState).includes('Z'.repeat(1000)));

 // Cold start reloads formal-reports/2026-12-07.json (pending) then reconciles externalFormalRefs -> published & checksum valid
 const reloaded={version:2,revision:700,state:structuredClone(persistedState),delivery:structuredClone(persistedDelivery)};
 reloaded.state.monitor.formalReports['2026-12-07']=await unsealExternalFormalReport(extCipher,PASSWORD);
 reconcileFormalReportRefs(reloaded.state.monitor.formalReports,reloaded.state.monitor.externalFormalRefs);
 assert.equal(reloaded.state.monitor.formalReports['2026-12-07'].status,'published');
 assert.equal(reloaded.state.monitor.formalReports['2026-12-07'].publishedAt,'2026-12-07T01:33:25Z');
 assert.equal(verifyFormal(reloaded.state.monitor.formalReports['2026-12-07']),true);
});

test('reconstructPreCutoffDraftFromCommit rebuilds verifiable draft from pre-cutoff commit and rejects post-cutoff or empty commits',async()=>{
 const {reconstructPreCutoffDraftFromCommit,freezeReport}=await import('../cloud/formal-reports.mjs');
 const {observe}=await import('../monitor.js');
 const state=await initialState();
 state.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const lead={id:'r-dec08',url:'https://dealer.example/fjd-dec08',title:'FJD Dec08',snippet:'Evidence',platform:'dealer',country:'US',firstSeen:'2026-12-07T11:30:00Z'};
 observe(state.monitor,[lead],state.rows,{at:'2026-12-07T11:30:00Z',reportDay:'2026-12-08',runId:'run-dec08',query:'FJD AT2'});
 state.rows.push(lead);
 state.monitor.runs.push({id:'run-dec08',reportDay:'2026-12-08',trigger:'schedule',startedAt:'2026-12-07T11:25:00Z',endedAt:'2026-12-07T11:31:00Z',planned:60,attempted:60,success:17,failed:43,added:1,running:false,items:[]});

 const commitSha='c723b906d76fa22c044d82e157d1509b5036398f';
 // Reject post-cutoff timestamp (>= 2026-12-08T01:20:00Z)
 assert.throws(()=>reconstructPreCutoffDraftFromCommit({state,day:'2026-12-08',commitSha,committedAt:'2026-12-08T01:20:00Z'}),/截止前/);
 // Reject invalid commitSha
 assert.throws(()=>reconstructPreCutoffDraftFromCommit({state,day:'2026-12-08',commitSha:'bad',committedAt:'2026-12-07T23:58:41Z'}),/提交编号/);
 // Reject empty activity day
 assert.throws(()=>reconstructPreCutoffDraftFromCommit({state,day:'2026-12-09',commitSha,committedAt:'2026-12-08T23:58:41Z'}),/当期检索记录/);

 // Accept valid pre-cutoff commit and freeze cleanly
 const {draft,proof}=reconstructPreCutoffDraftFromCommit({state,day:'2026-12-08',commitSha,committedAt:'2026-12-07T23:58:41Z'});
 assert.equal(proof.checkpointSha,commitSha);
 assert.equal(proof.savedAt,'2026-12-07T23:58:41Z');
 state.monitor.reportDrafts={'2026-12-08':draft};
 const frozen=freezeReport(state,'2026-12-08','2026-12-08T06:30:00Z');
 assert.equal(frozen.sourceSavedAt,'2026-12-07T23:58:41Z');
 assert.equal(verifyFormal(frozen),true);

 // Ensure scan.mjs uses caller:'scan-end' on completion and runner does not skip draft refresh for scan-end
 const scanSrc=await readFile(new URL('../cloud/scan.mjs',import.meta.url),'utf8');
 const runnerSrc=await readFile(new URL('../cloud/runner.mjs',import.meta.url),'utf8');
 const cloudYml=await readFile(new URL('../.github/workflows/fjd-cloud.yml',import.meta.url),'utf8');
 assert.match(scanSrc,/caller:'scan-end'/);
 assert.doesNotMatch(runnerSrc,/skipDraftRefresh=.*'scan-end'/);
 assert.match(runnerSrc,/import\s+\{[^}]*\breconstructPreCutoffDraftFromCommit\b[^}]*\}\s+from\s+'\.\/formal-reports\.mjs'/);
 assert.match(runnerSrc,/r\.status!=='published'\|\|day===onlyDay/);
 assert.match(runnerSrc,/delete vault\.delivery\.formalReports;/);
 assert.match(cloudYml,/NODE_OPTIONS:\s*--max-old-space-size=4096/);
});

test('zombie sealed reportDrafts are pruned in compactVaultForStorage, diffed out of fresh rebaseline delta, and never resurrect on replay',async()=>{
 const {pruneSealedReportDrafts,compactVaultForStorage,captureCheckpointBaseline,buildIncrementalCheckpoint,applyIncrementalCheckpoint}=await import('../cloud/incremental-checkpoint.mjs');
 const baseState=await initialState();
 baseState.rows=[{id:'r1',url:'https://dealer.example/a',title:'FJD A',platform:'dealer',country:'US',status:'pending'}];
 baseState.monitor.reportPolicy={...REPORT_POLICY,firstDay:'2026-10-22'};
 const sealedPayload={version:1,day:'2026-12-26',cycle:{id:'c26'},generatedAt:'2026-12-26T01:33:05Z',report:{body:'S'.repeat(50000)},overview:{day:'2026-12-26'},chain:[]};
 const sealedChecksum=createHash('sha256').update(JSON.stringify(sealedPayload)).digest('hex');
 baseState.monitor.formalReports={'2026-12-26':{...sealedPayload,checksum:sealedChecksum,status:'published',publishedAt:'2026-12-26T01:35:00Z'}};
 const activeDraft={version:1,day:'2026-12-27',cycle:{id:'c27',cutoffAt:'2026-12-27T01:20:00Z'},generatedAt:'2026-12-26T22:00:00Z',savedAt:'2026-12-26T22:00:05Z',checkpointSha:'a'.repeat(40),checksum:'b'.repeat(64),report:{body:'A'.repeat(20000)},overview:{day:'2026-12-27'},chain:[]};
 // Simulate a bloated vault.json still holding sealed 2026-12-26 & externalized 2026-12-25 zombie drafts alongside active 2026-12-27 draft
 baseState.monitor.reportDrafts={
  '2026-12-25':{version:1,day:'2026-12-25',report:{body:'Z'.repeat(60000)}},
  '2026-12-26':{version:1,day:'2026-12-26',report:{body:'Y'.repeat(60000)}},
  '2026-12-27':activeDraft
 };
 const externalDays=new Set(['2026-12-25','2026-12-26']);
 const vault={version:2,revision:800,state:baseState,delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};

 // 1. compactVaultForStorage omits sealed/externalized zombie drafts while preserving the active unsealed draft
 const {state:persistedState,delivery:persistedDelivery}=compactVaultForStorage(vault,externalDays);
 assert.deepEqual(Object.keys(persistedState.monitor.reportDrafts),['2026-12-27']);
 assert.ok(!JSON.stringify(persistedState).includes('Z'.repeat(1000)));
 assert.ok(!JSON.stringify(persistedState).includes('Y'.repeat(1000)));

 // 2. Fresh delta right after rebaseline emits 0 bytes for unchanged activeDraft and omits zombie drafts
 const baselineView={...vault,state:{...persistedState,monitor:{...persistedState.monitor,formalReports:vault.state.monitor.formalReports}},delivery:persistedDelivery};
 const baseline=captureCheckpointBaseline(baselineView);
 const freshDelta=buildIncrementalCheckpoint(vault,{baseline,caller:'rebaseline',includeDrafts:true,externalFormalDays:externalDays});
 assert.equal(freshDelta.reportDrafts,undefined,'unchanged active draft already in vault.json must take 0 bytes in delta');
 assert.ok(!JSON.stringify(freshDelta).includes('A'.repeat(1000)));
 assert.ok(!JSON.stringify(freshDelta).includes('Z'.repeat(1000)));

 // 3. Mid-run includeDrafts:false also takes 0 bytes when vault.json already has the same confirmed draft
 const midDelta=buildIncrementalCheckpoint(vault,{baseline,caller:'startup',includeDrafts:false,externalFormalDays:externalDays});
 assert.equal(midDelta.reportDrafts,undefined);

 // 4. Once 2026-12-27 is sealed, buildIncrementalCheckpoint emits removedReportDraftDays and replay prunes it from legacy vault.json
 vault.revision=801;
 vault.state.monitor.formalReports['2026-12-27']={version:1,day:'2026-12-27',checksum:'c'.repeat(64),status:'pending'};
 delete vault.state.monitor.reportDrafts['2026-12-27'];
 const sealedDelta=buildIncrementalCheckpoint(vault,{baseline,caller:'finalize',includeDrafts:true,externalFormalDays:new Set(['2026-12-25','2026-12-26','2026-12-27'])});
 assert.deepEqual(sealedDelta.removedReportDraftDays,['2026-12-27']);

 const legacyReload=structuredClone({version:2,revision:800,state:baseState,delivery:{receipts:{},pages:{},pushes:{}}});
 legacyReload.state.monitor.formalReports['2026-12-25']={version:1,day:'2026-12-25',checksum:'d'.repeat(64),status:'published'};
 assert.equal(applyIncrementalCheckpoint(legacyReload,sealedDelta).applied,true);
 assert.deepEqual(Object.keys(legacyReload.state.monitor.reportDrafts||{}),[]);

 // 5. Direct pruneSealedReportDrafts also drops explicitly retired/skipped days
 const mon={formalReports:{},externalFormalRefs:{},reportDrafts:{'2026-11-16':{day:'2026-11-16'},'2026-12-28':{day:'2026-12-28'}}};
 const pruned=pruneSealedReportDrafts(mon,{skipDay:d=>d==='2026-11-16'});
 assert.deepEqual(pruned,['2026-11-16']);
 assert.deepEqual(Object.keys(mon.reportDrafts),['2026-12-28']);
});

test('formalTextFeed and publicFeed isolate mutable status/receipt metadata without deep-cloning immutable formalReports payloads',async()=>{
 const {formalTextFeed}=await import('../cloud/report-critical-path.mjs');
 const {publicFeed}=await import('../cloud/public-feed.js');
 const state=await initialState();
 const sharedBody={cohort:[{key:'k1'}],summary:{total:1}};
 state.monitor.formalReports={
  '2026-12-27':{version:1,day:'2026-12-27',checksum:'e'.repeat(64),status:'pending',report:sharedBody,overview:{day:'2026-12-27'},chain:[],receipt:{status:'pending'}}
 };
 const textFeed=formalTextFeed(state);
 const pubFeed=publicFeed(state,{revision:10,refresh:false});
 assert.equal(textFeed.monitor.formalReports['2026-12-27'].report,sharedBody,'formalTextFeed must share immutable report body reference');
 assert.equal(pubFeed.monitor.formalReports['2026-12-27'].report,sharedBody,'publicFeed must share immutable report body reference');
 // Mutating live status/receipt must not leak into previously captured snapshots
 state.monitor.formalReports['2026-12-27'].status='published';
 state.monitor.formalReports['2026-12-27'].receipt.status='saved';
 assert.equal(textFeed.monitor.formalReports['2026-12-27'].status,'pending');
 assert.equal(textFeed.monitor.formalReports['2026-12-27'].receipt.status,'pending');
 assert.equal(pubFeed.monitor.formalReports['2026-12-27'].status,'pending');
 assert.equal(pubFeed.monitor.formalReports['2026-12-27'].receipt.status,'pending');
});

test('snapshotBytesAsync matches snapshotBytes JSON losslessly and publishWebSnapshot throttles repeat-hit lastSeen/checkedAt/marketEvidence churn',async()=>{
 const {gunzipSync}=await import('node:zlib');
 const {snapshotBytes,snapshotBytesAsync,publishWebSnapshot}=await import('../cloud/web-snapshot.mjs');
 const mock=makeInMemoryGithubFetcher({});
 const store=createGithubStore({repository:'synthetic/repo',branch:'main',token:'tok',fetcher:mock.fetcher});
 let pagesBuilds=0;
 const pagesBuilder=async()=>{pagesBuilds++;};
 const t0=Date.parse('2026-12-27T02:00:00Z');
 const baseFeed={
  version:1,revision:1,updatedAt:'2026-12-27T02:00:00Z',
  rows:[{id:'r1',url:'https://shop.example/1',title:'FJD AT2',status:'pending',firstSeen:'2026-12-20T00:00:00Z',lastSeen:'2026-12-27T01:00:00Z',checkedAt:'2026-12-27T01:00:00Z',marketEvidence:{at:'2026-12-27T01:00:00Z'}}],
  receipts:{},
  monitor:{reportPolicy:REPORT_POLICY,formalReports:{'2026-12-27':{checksum:'f'.repeat(64),status:'published',publishedAt:'2026-12-27T02:00:00Z',report:{big:'R'.repeat(10000)}}},observations:[],reviews:[],runs:[{id:'run1'}],updateChain:[]}
 };
 const status={runtime:{phase:'ready'}};
 const syncJson=JSON.parse(gunzipSync(snapshotBytes(baseFeed,status)).toString('utf8'));
 const asyncJson=JSON.parse(gunzipSync(await snapshotBytesAsync(baseFeed,status)).toString('utf8'));
 assert.deepEqual(asyncJson,syncJson,'streaming gzip snapshot must be JSON-identical to synchronous snapshotBytes');

 const r1=await publishWebSnapshot({repository:'synthetic/repo',token:'tok',feed:baseFeed,status,store,pagesBuilder,minIntervalMs:12*3600*1000,now:()=>t0});
 assert.equal(r1.skipped,false);
 assert.equal(pagesBuilds,1);

 // Overnight repeat-hit timestamp & marketEvidence churn must stay throttled within 12h
 const repeatHitFeed=structuredClone(baseFeed);
 repeatHitFeed.revision=2;repeatHitFeed.updatedAt='2026-12-27T04:00:00Z';
 repeatHitFeed.rows[0].lastSeen='2026-12-27T04:00:00Z';
 repeatHitFeed.rows[0].checkedAt='2026-12-27T04:00:00Z';
 repeatHitFeed.rows[0].marketEvidence={at:'2026-12-27T04:00:00Z',excerpt:'updated'};
 repeatHitFeed.rows[0].alternateUrls=['https://m.shop.example/1'];
 const r2=await publishWebSnapshot({repository:'synthetic/repo',token:'tok',feed:repeatHitFeed,status,store,pagesBuilder,minIntervalMs:12*3600*1000,now:()=>t0+2*3600*1000});
 assert.equal(r2.skipped,true);
 assert.equal(r2.reason,'throttled-background-churn');
 assert.equal(pagesBuilds,1);
});


