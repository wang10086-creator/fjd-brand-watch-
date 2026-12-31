// node scripts/coverage-replay.mjs <baseline checkout> [pre-remediation 9c388c checkout]
// Synthetic queue-level replay. The HTTP results and elapsed times are fixtures,
// not measurements of production searches, dispatches or successful deliveries.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {addDay,bjDay,cycleForDay,REPORT_POLICY} from '../report-cycle.js';
import {stageQueue,siteKey,tavilyPool} from '../coverage.js';
import {initSiteStats,recordSite,indexConfirmed} from '../site-stats.js';
import {runScheduledBatches,maybeDispatchChain} from '../cloud/chain-dispatch.mjs';
import {unattemptedCount} from '../cloud/automation.mjs';
import {createRunBudget} from '../cloud/run-budget.mjs';
import {failureReplay,assertFairRotation} from './coverage-failure-replay.mjs';

globalThis.fetch=async()=>{throw Error('Network disabled during replay')};
const root=fileURLToPath(new URL('../',import.meta.url));
const BASE_DAY='2027-01-01', N=414, MINUTE=60000;
const round=n=>+n.toFixed(6);
const iso=t=>new Date(t).toISOString();
const load=(dir,path)=>import(pathToFileURL(resolve(dir,path)).href);
async function implementation(dir,upgraded) {
  const {configure,initialState}=await load(dir,'cloud/scan.mjs');
  const {createTavilyBudget}=await load(dir,'cloud/tavily-budget.mjs');
  const {coverageQueue}=await load(dir,'coverage.js');
  const {dueActions}=await load(dir,'cloud/automation.mjs');
  const plans=await configure(await initialState());
  const sites=new Map();
  for(const p of plans){
    const k=siteKey(p);
    if(!sites.has(k))sites.set(k,{platform:p.platform,domain:p.domain,id:p.id});
  }
  assert.equal(sites.size,N);
  return {upgraded,createTavilyBudget,coverageQueue,dueActions,
    planCount:plans.length,plans:[...sites.values()],keys:[...sites.keys()].sort()};
}

// Simulate a fresh worker at every cron/dispatch. Only the mock data branch
// and provider account persist. A successful POST is the sole debit event.
function account(clock) {
  let file,revision=0,usageCalls=0;
  const debits={};
  const month=()=>bjDay(clock()).slice(0,7);
  const service={
    apiKey:'offline-fixture',branch:'replay',clock,capOverride:35,
    async request(path,method='GET',payload) {
      assert.ok(path.startsWith('/contents/tavily-daily.json'));
      if(method==='GET'){
        if(!file)throw Object.assign(Error('missing'),{status:404});
        return {sha:String(revision),encoding:'base64',content:file};
      }
      assert.equal(method,'PUT');assert.equal(payload.branch,'replay');
      assert.equal(payload.sha,file?String(revision):undefined);
      file=payload.content;
      return {content:{sha:String(++revision)},commit:{sha:'e'.repeat(40)}};
    },
    async fetcher(url) {
      assert.equal(url,'https://api.tavily.com/usage');usageCalls++;
      return {ok:true,json:async()=>({account:{current_plan:'Researcher',paygo_usage:0,
        plan_limit:1000,plan_usage:debits[month()]||0},key:{limit:null}})};
    }
  };
  const post=async(url,options)=>{
    assert.equal(url,'https://api.tavily.com/search');
    assert.equal(JSON.parse(options.body).search_depth,'basic');
    const m=month();
    debits[m]=(debits[m]||0)+1;
    assert.ok(debits[m]<=1000);
    return {ok:true,status:200,json:async()=>({results:[]})};
  };
  return {service,post,summary:()=>({debits,usageCalls,reservations:revision})};
}

async function replay(impl,{days,cron,phase=false}){
  const {plans,keys,upgraded}=impl;
  const vault={state:{monitor:{reportPolicy:REPORT_POLICY,coverageScopes:{},formalReports:{},runs:[]},cursor:0},
    runtime:{},delivery:{pushes:{},notificationsEnabled:false}};
  const {state}=vault, {monitor}=state;
  if(upgraded)initSiteStats(state,plans);
  let now=0;
  const clock=()=>now, sleep=async ms=>{now+=ms};
  const provider=account(clock), free=new Set(phase?[]:[keys[17],keys[155],keys[293]]);
  const total=new Map(keys.map(k=>[k,0])),streak=new Map(total),daily=[],windows=[];
  const anyIndex=new Set(),anyTavily=new Set();
  let longest=0,totalCalls=0,totalSites=0,totalTavily=0,dispatches=0;
  for(let d=0;d<days;d++){
    const day=addDay(BASE_DAY,d), cycle=cycleForDay(day), start=Date.parse(cycle.startAt);
    monitor.coverageScopes[day]=plans.map(({platform,domain})=>({platform,domain}));
    const attempts=new Set(),confirmed=new Set(),primary=new Set();
    let batches=0,calls=0,chain=0,tavilyCalls=0;
    const wakeups=phase&&!upgraded?[0,30,60,90,120,150,180]:cron===1?[0]:[0,440,760];
    for(const offset of wakeups){
      assert.ok(now<=start+offset*MINUTE);
      now=start+offset*MINUTE;
      for(let hop=0;;hop++){
        assert.ok(hop<=6);
        const quota=impl.createTavilyBudget(provider.service);
        const due=impl.dueActions(vault,new Date(now),{chainEvent:hop>0});
        if(!due.scan)break;
        const budget=createRunBudget({clock,jobTimeoutMinutes:23});
        const checkpoint=async()=>({confirmed:true,sha:'c'.repeat(40)});
        const scanBatch=async({limit})=>{
          const units=phase?Math.min(limit,N-attempts.size):limit;
          const stage=upgraded?stageQueue(plans,state,day,{now,limit:units,ready:()=>true,available:()=>!phase}):null;
          const batch=stage?.batch??impl.coverageQueue(plans,monitor,day,{limit:units,cursor:state.cursor,now});
          assert.ok(batch.length<=60);
          if(!batch.length)return {attempted:0,cycleComplete:true};
          // Select across all remaining candidates; never sort a batch by eligibility.
          const pool=upgraded?tavilyPool(stage.candidates,state.siteStats,day,await quota.remaining(),now):null;
          const run={reportDay:day,trigger:'schedule',startedAt:iso(now),attempted:0,items:[]};
          for(const p of batch){
            const k=siteKey(p), sourceTrace=[];
            if(!pool||pool.has(k)){
              try{
                const response=await quota.search('https://api.tavily.com/search',
                  {method:'POST',body:JSON.stringify({search_depth:'basic',max_results:upgraded?10:5,query:'fixture'})},provider.post);
                assert.equal(response.ok,true);assert.deepEqual((await response.json()).results,[]);
                primary.add(k);tavilyCalls++;
                sourceTrace.push({source:'primary',called:true,outcome:'zero'});
              }catch(err){
                assert.equal(err.code,'quota-skip');
                assert.ok(['daily-limit','monthly-limit'].includes(err.reason));
              }
            }
            if(!sourceTrace.length){
              sourceTrace.push({source:'rss',called:true,outcome:free.has(k)?'zero':'scope-unverified'});
              if(!free.has(k))sourceTrace.push({source:'web',called:true,outcome:'access-challenge'});
            }
            now+=4000;
            const item={plan:p,platform:p.platform,domain:p.domain,at:iso(now),sourceTrace,
              status:sourceTrace.some(t=>t.outcome==='zero')?'成功':'失败',keywordCombination:0,
              retry:stage?.first===false};
            if(upgraded)recordSite(state,item,day);
            if(indexConfirmed(item))confirmed.add(k);
            run.items.push(item);run.attempted++;
            attempts.add(k);calls++;total.set(k,total.get(k)+1);
            state.cursor=(plans.indexOf(p)+1)%plans.length;
          }
          run.endedAt=iso(now);monitor.runs.push(run);batches++;
          return {...run,cycleComplete:stage?.cycleComplete||phase&&attempts.size===N};
        };
        if(!upgraded){await scanBatch({limit:due.budget});break;}
        const summary=await runScheduledBatches({vault,due,budget,scanBatch,checkpoint,clock,sleep});
        const unattempted=unattemptedCount(state,day);
        assert.equal(unattempted,N-attempts.size);
        let queued=0;
        const result=await maybeDispatchChain({vault,op:'auto',budget,summary,clock,checkpoint,unattempted,
          tavilyRemaining:await quota.remaining(),makeToken:()=> 'offline-token',
          // Production guards see their expected labels. No token, no real request.
          env:{GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:'wang10086-creator/fjd-brand-watch-',
            GITHUB_EVENT_NAME:hop?'workflow_dispatch':'schedule'},
          request:async(path,method)=>{assert.match(path,/dispatches$/);assert.equal(method,'POST');queued++;}});
        assert.equal(queued,Number(!!result.requested));
        if(!result.requested)break;
        now+=MINUTE;chain++;dispatches++;
      }
    }
    assert.ok(chain<=6&&calls<=720&&now<Date.parse(cycle.cutoffAt));
    for(const k of keys){
      streak.set(k,attempts.has(k)?0:streak.get(k)+1);
      longest=Math.max(longest,streak.get(k));
    }
    for(const k of primary)anyTavily.add(k);
    for(const k of confirmed)anyIndex.add(k);
    totalCalls+=calls;totalSites+=attempts.size;totalTavily+=tavilyCalls;
    windows.push(attempts);
    const trailing3=d<2?null:new Set(windows.slice(-3).flatMap(s=>[...s])).size;
    daily.push({day,cron:wakeups.length,chain,batches,calls,distinct:attempts.size,trailing3,
      repeated:calls-attempts.size,repeatRatio:round((calls-attempts.size)/(calls||1)),index:confirmed.size,
      tavilyCalls,tavilySites:primary.size,cumulativeTavily:anyTavily.size,cumulativeIndex:anyIndex.size});
    if(upgraded){
      assert.equal(primary.size,tavilyCalls);
      assert.ok(tavilyCalls<=35);
      if(phase)assert.equal(attempts.size,N);
    }
  }
  function range(prefix=''){
    const values=keys.filter(k=>k.startsWith(prefix)).map(k=>total.get(k));
    const min=Math.min(...values),max=Math.max(...values);
    return {count:values.length,min,max,spread:max-min,ratio:min===0?null:round(max/min)};
  }
  const accounting=provider.summary();
  assert.equal(totalTavily,Object.values(accounting.debits).reduce((a,b)=>a+b,0));
  assert.equal(totalTavily,accounting.reservations);
  const summary={days,plans:impl.planCount,sites:N,dispatches,calls:totalCalls,
    meanDailyCoverage:round(totalSites/(N*days)),minRolling3:Math.min(...daily.slice(2).map(d=>d.trailing3)),
    longestUnattempted:longest,repeatRatio:round((totalCalls-totalSites)/totalCalls),
    maxDailyRepeatRatio:Math.max(...daily.map(d=>d.repeatRatio)),
    all:range(),amazon:range('amazon|'),ebay:range('ebay|'),
    tavilyCalls:totalTavily,tavilyConfirmed14:daily[13].cumulativeTavily,
    tavilyConfirmed:anyTavily.size,indexConfirmed:anyIndex.size,neverIndexConfirmed:N-anyIndex.size,
    ...accounting,paidCalls:0};
  assert.equal(summary.amazon.count,23);assert.equal(summary.ebay.count,14);
  if(upgraded){
    assert.ok(summary.meanDailyCoverage>=0.95);assert.equal(summary.minRolling3,N);
    assert.ok(longest<=2&&summary.all.min>0&&summary.all.ratio<=1.5);
    assert.ok(summary.amazon.spread<=3&&summary.ebay.spread<=3);
    assert.ok(summary.maxDailyRepeatRatio<=0.05);
    assert.ok(summary.tavilyConfirmed14>=Math.ceil(N*0.95));
    assert.ok(totalTavily<=1000);
    if(days===30)assert.equal(summary.tavilyConfirmed,N);
    if(phase)assert.ok(summary.tavilyConfirmed>=400);
    if(cron===1)assert.ok(daily.every(d=>d.chain>=2));
  }
  return {summary,daily};
}

if(!process.argv[2])throw Error('Specify the baseline checkout directory');
const baseline=await implementation(process.argv[2],false);
const candidate=await implementation(root,true);
assert.deepEqual(candidate.keys,baseline.keys);
const results={
  method:'Synthetic queue replay, no live traffic. Real configured site keys, one representative plan/site. No detail, watch or history load.',
  fixture:'4 s/request slot, 60 s/chain handoff. Verified mock primary always returns an empty in-scope response. RSS confirms only sorted site keys [17,155,293] (0-based); remaining RSS out-of-scope, HTML challenged.',
  scenarios:{}
};
for(const [name,config] of Object.entries({
  normal:{days:30,cron:3},weak:{days:14,cron:1},phase:{days:15,cron:1,phase:true}
})){
  results.scenarios[name]={baseline:await replay(baseline,config),candidate:await replay(candidate,config)};
}
results.phaseFixture='Full first pass only, no free confirmations. Baseline gets seven 30-minute spaced cron starts; candidate gets one and must relay.';
// Replay the exact same 414-site sequence against both versions, varying
// only the pool and the recorded outcome of a primary request.
const previous=process.argv[3]&&{
  tavilyPool:(await load(process.argv[3],'coverage.js')).tavilyPool,
  recordSite:(await load(process.argv[3],'site-stats.js')).recordSite
};
results.faultFixture='30 full daily passes at 32 primary slots/day. The first N lexically sorted site keys always fail primary scope checks. No free fallback confirms. Late = days 15 through 30 inclusive.';
results.faults={};
for(const n of [15,35]){
  const group=results.faults[n]={};
  if(previous)group.before=failureReplay(candidate.plans,n,previous);
  group.candidate=failureReplay(candidate.plans,n,{tavilyPool,recordSite});
  assertFairRotation(group.candidate);
}
console.log(JSON.stringify(results,null,2));
