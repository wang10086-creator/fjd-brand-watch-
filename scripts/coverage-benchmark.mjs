// Run separately in fresh Node 24 processes from the candidate checkout:
// node --expose-gc scripts/coverage-benchmark.mjs baseline ../coverage-base
// node --expose-gc scripts/coverage-benchmark.mjs candidate . --hydrate
// coverage-base must be a checkout of 100e265c47e14fa1cbca9a43dabc6ab34466cbda.
// Neither the production runner nor its credentials are used.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const [mode,directory,...flags]=process.argv.slice(2);
if(!['baseline','candidate'].includes(mode)||!directory||flags.some(a=>a!=='--hydrate')||!global.gc)
 throw Error('node --expose-gc scripts/coverage-benchmark.mjs baseline|candidate DIRECTORY [--hydrate]');
const moduleURL=path=>pathToFileURL(resolve(directory,path)).href;
const M=1024**2,days=60,siteCount=414,day='2027-01-01';
const clock=Date.parse('2026-12-31T11:00:00Z');
const round=n=>Number(n.toFixed(2));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
Date.now=()=>clock;
globalThis.fetch=async()=>{throw Error('network is forbidden during the benchmark')};

// Instrument the existing named export in memory, never the checked out source.
// Measure calls to buildPlans itself, separately from requests to configure().
const timings=[],key='fjd.bench.buildPlans';
globalThis[Symbol.for(key)]=timings;
const hook=registerHooks({
 load(url,context,next){
  const file=next(url,context);
  if(url!==moduleURL('model.js'))return file;
  const source=Buffer.from(file.source).toString('utf8');
  const declaration='export function buildPlans(';
  assert.equal(source.split(declaration).length,2,'expected one named buildPlans declaration');
  return {...file,source:source.replace(declaration,'function rawBuildPlans(')+
   '\nexport function buildPlans(...args){const t=performance.now();try{return rawBuildPlans(...args)}finally{globalThis[Symbol.for("fjd.bench.buildPlans")].push(performance.now()-t)}}\n'};
 }
});
const {formalReportPath,parseFormalReportDay,sealExternalFormalReport,unsealExternalFormalReport,
 reconcileFormalReportRefs}=await import(moduleURL('cloud/incremental-checkpoint.mjs'));
const {verifyFormal,snapshotPayload}=await import(moduleURL('cloud/formal-reports.mjs'));
const {addDay,cycleForDay}=await import(moduleURL('report-cycle.js'));

// Exactly 60 deterministic plaintext reports. Only the random, local encryption
// key and nonces differ across runs. Keep ciphertext, not pre-decoded reports.
const seedStart=performance.now();
const secret=randomUUID(),blobs=new Map(),refs={};
let jsonBytes=0;
function sample(d){
 const cycle=cycleForDay(d);
 const rows=Array.from({length:siteCount},(_,n)=>({
  key:'fixture|'+n+'.example',platform:'fixture',domain:n+'.example',
  attempted:1,success:0,failed:1,pending:0,status:'失败',keywordTotal:20,keywordCompleted:0
 }));
 const items=rows.map(({platform,domain},n)=>({
  at:cycle.startAt,platform,domain,status:'失败',errorCode:'scope-unverified',
  attempts:[{query:'mock '+n,raw:10,retained:0,stage:'mock'}],
  plan:{id:d+'-'+n,platform,domain,aliases:['FJDynamics','FJD Trion'],
   // Deterministic payload depth. This is a memory fixture, not business evidence.
   terms:Array.from({length:12},(_,i)=>('fixture-'+n+'-'+i+'-').padEnd(1053,'x'))}
 }));
 const report={version:1,day:d,cycle,generatedAt:cycle.pushAt,status:'published',publishedAt:cycle.pushAt,
  report:{items,coverage:{total:siteCount,searched:0,failedOnly:siteCount,unattempted:0,rows}},
  overview:{day:d},chain:[{type:'benchmark',day:d}]};
 report.checksum=hash(snapshotPayload(report));
 return report;
}
for(let n=days;n>0;n--){
 const d=addDay(day,-n),r=sample(d);
 jsonBytes+=Buffer.byteLength(JSON.stringify(r));
 refs[d]={day:d,status:r.status,checksum:r.checksum,publishedAt:r.publishedAt};
 blobs.set(formalReportPath(d),await sealExternalFormalReport(r,secret));
 if(n%8===0)global.gc();
}
const paths=[...blobs.keys()];
const fixtureDigest=hash(refs);
global.gc();
const seedMs=performance.now()-seedStart;
const memory=()=>({rssMiB:round(process.memoryUsage.rss()/M),
 heapUsedMiB:round(process.memoryUsage().heapUsed/M),processPeakRssMiB:round(process.resourceUsage().maxRSS/1024)});
const prelude=memory();
let sampledHeap=0,verified=0;
const sampleHeap=()=>{sampledHeap=Math.max(sampledHeap,process.memoryUsage().heapUsed)};
const reads=[];
async function load(path){
 assert.ok(blobs.has(path));reads.push(path);
 const r=await unsealExternalFormalReport(blobs.get(path),secret);
 assert.equal(parseFormalReportDay(path),r.day);
 sampleHeap();return r;
}
function verify(r){
 const result=verifyFormal(r);
 assert.equal(r.checksum,refs[r.day].checksum);
 verified++;sampleHeap();return result;
}

// Cold operational path = offline load, verify, initialState and two calls
// to configure (runner and first batch). Excludes seeding and network latency.
const start=performance.now();
const {initialState,configure}=await import(moduleURL('cloud/scan.mjs'));
const state=await initialState();
const t0=performance.now();
let cache;
if(mode==='baseline'){
 const reports={};
 for(const path of paths){
  const r=await load(path);
  verify(r);
  reports[r.day]=r;
 }
 reconcileFormalReportRefs(reports,refs);
 cache={reports};
}else{
 const {loadFormalCache}=await import(moduleURL('cloud/formal-cache.mjs'));
 cache=await loadFormalCache({paths,refs,load,verify,day,light:true});
}
state.monitor.formalReports=cache.reports;
const reportMs=performance.now()-t0;
const historyMemory=memory();
const configMs=[];
let first;
for(let i=0;i<2;i++){
 const before=performance.now();
 const plans=await configure(state);
 configMs.push(round(performance.now()-before));
 sampleHeap();
 if(!i)first=plans;
 else if(mode==='candidate')assert.strictEqual(plans,first,'same state must reuse plans');
 else assert.equal(plans.length,first.length);
}
const coldMs=performance.now()-start;
const sites=[...new Set(first.map(p=>p.platform+'|'+(p.domain||'')))].sort();
assert.equal(sites.length,siteCount);
assert.equal(timings.length,mode==='baseline'?2:1);
assert.equal(reads.length,mode==='baseline'?60:3);
assert.equal(verified,reads.length);
const coldMemory=memory();
const result={
 scenario:'offline synthetic reports + full checkout catalog; no production results',
 mode,node:process.version,platform:process.platform,arch:process.arch,clock:new Date(clock).toISOString(),
 days,jsonMiB:round(jsonBytes/M),meanReportMiB:round(jsonBytes/(days*M)),fixtureDigest,
 firstDay:parseFormalReportDay(paths[0]),lastDay:parseFormalReportDay(paths.at(-1)),
 sites:sites.length,sitesDigest:hash(sites),planCount:first.length,
 setupExcludedMs:round(seedMs),prelude,bodyLoads:reads.length,verified,reportsMs:round(reportMs),
 historyMemory,configureCalls:configMs.length,configureMs:configMs,buildPlansCalls:timings.length,
 buildPlansMs:timings.map(round),buildTotalMs:round(timings.reduce((a,b)=>a+b,0)),
 coldMs:round(coldMs),sampledHeapPeakMiB:Math.max(round(sampledHeap/M),coldMemory.heapUsedMiB),coldMemory
};
if(flags.includes('--hydrate')&&mode==='candidate'){
 const t=performance.now();
 await cache.hydrate();
 assert.equal(new Set(reads).size,days);
 for(const d of Object.keys(refs))verify(cache.reports[d]);
 result.separateFullReadback={checksums:days,totalBodyReads:reads.length,ms:round(performance.now()-t),memory:memory()};
}
hook.deregister();
delete globalThis[Symbol.for(key)];
console.log(JSON.stringify(result,null,2));
