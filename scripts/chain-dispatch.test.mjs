import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {REPORT_POLICY,addDay} from '../report-cycle.js';
import {createRunBudget} from '../cloud/run-budget.mjs';
import {dueActions,unattemptedCount} from '../cloud/automation.mjs';
import {runScheduledBatches,maybeDispatchChain} from '../cloud/chain-dispatch.mjs';

const minute=60000,day='2027-01-01';
const bj=(d,time)=>Date.parse(d+'T'+time+'+08:00');
const production={GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:'wang10086-creator/fjd-brand-watch-',GITHUB_EVENT_NAME:'schedule'};
const confirmed={sha:'a'.repeat(40),confirmed:true};
const sites=Array.from({length:414},(_,i)=>({platform:'shop',domain:'s'+i+'.example'}));
const fixture=()=>({
 state:{monitor:{reportPolicy:REPORT_POLICY,formalReports:{},coverageScopes:{[day]:sites},runs:[]}},
 runtime:{},delivery:{pushes:{},notificationsEnabled:false}
});
function harness(now=bj('2026-12-31','18:00:00'),vault=fixture()){
 let blocked=false;
 const events=[],clock=()=>now,advance=ms=>{now+=ms;};
 const start=()=>createRunBudget({clock,jobTimeoutMinutes:23});
 const due=chainEvent=>dueActions(vault,new Date(now),{chainEvent});
 const checkpoint=async options=>{
  assert.ok(options.verify&&options.incremental&&options.progressOnly);
  assert.deepEqual(vault.runtime.chain,vault.state.searchChain);
  events.push(['saved',vault.runtime.chain.count,!!vault.runtime.chain.token]);
  return confirmed;
 };
 const saveBlocked=()=>blocked;
 const dispatch=(summary,options={})=>maybeDispatchChain({
  vault,op:'auto',env:production,summary,budget:start(),saveBlocked,
  checkpoint,clock,makeToken:()=> 'offline-token',
  request:async(...args)=>{events.push(['post',...args])},...options
 });
 const run=(scanBatch,options={})=>runScheduledBatches({
  vault,due:due(false),budget:start(),saveBlocked,checkpoint,scanBatch,clock,
  sleep:async ms=>{assert.equal(ms,10000);advance(ms)},...options
 });
 return {run,dispatch,events,clock,advance,start,due,vault,checkpoint,block:()=>{blocked=true}};
}
const summary={batches:1,day,attempted:60,cycleComplete:false,stopped:'budget'};

test('a single wake per night and two confirmed handoffs cover 414 distinct sites for 14 cycles',async()=>{
 let vault=fixture();
 for(let i=0;i<14;i++){
  const d=addDay(day,i);
  vault.state.monitor.coverageScopes[d]=sites;
  let now=bj(addDay(d,-1),'18:00:00'),dispatches=0,visited=0;
  while(true){
   // Simulate a new process including a runtime reset from another job.
   vault={...vault,runtime:{},state:structuredClone(vault.state)};
   const h=harness(now,vault),due=h.due(dispatches>0);
   assert.equal(due.scan,true);
   assert.equal(due.consumeChain,dispatches>0);
   const r=await h.run(async({limit,maxDurationMs})=>{
    assert.ok(limit<=60&&maxDurationMs>=4*minute);
    const items=sites.slice(visited,visited+limit).map(p=>({...p,status:'失败'}));
    visited+=items.length;
    const startedAt=new Date(h.clock()).toISOString();
    h.advance(4*minute);
    const result={trigger:'schedule',reportDay:d,startedAt,items,attempted:items.length,
     endedAt:new Date(h.clock()).toISOString(),cycleComplete:visited===414};
    vault.state.monitor.runs.push(result);
    return result;
   },{due});
   assert.ok(r.batches<=3);
   const decision=await h.dispatch(r);
   if(!decision.requested)break;
   assert.ok(++dispatches<=6);
   assert.deepEqual(h.events.slice(-2),[
    ['saved',dispatches,true],
    ['post','/actions/workflows/fjd-cloud.yml/dispatches','POST',{ref:'main',inputs:{operation:'auto'}}]
   ]);
   now=h.clock()+minute;
  }
  assert.equal(dispatches,2);
  assert.equal(visited,414);
  assert.equal(unattemptedCount(vault.state,d),0);
  assert.equal(vault.state.searchChain.count,2);
  assert.equal(vault.state.searchChain.token,null);
 }
});

test('the 3-minute first pass gate, 15-minute fallback and one-shot token all respect cooldown',async()=>{
 const h=harness();
 const run={trigger:'schedule',reportDay:day,attempted:1,endedAt:new Date(h.clock()).toISOString(),items:[]};
 h.vault.state.monitor.runs.push(run);
 h.advance(3*minute-1);
 assert.equal(h.due(false).scan,false);
 h.advance(1);
 assert.equal(h.due(false).scan,true);
 run.items=sites.map(p=>({...p,status:'失败'}));
 assert.equal(h.due(false).scan,false);
 h.advance(12*minute);
 assert.equal(h.due(false).scan,true);
 run.endedAt=new Date(h.clock()).toISOString();
 await h.dispatch(summary,{tavilyRemaining:1});
 assert.equal(h.due(false).scan,false);
 assert.equal(h.due(true).scan,true);
 h.vault.state.searchCooldownUntil=new Date(h.clock()+100).toISOString();
 assert.equal(h.due(true).scan,false);
 h.advance(101);
 const oneShot=h.due(true);
 const r=await h.run(async()=>{
  assert.equal(h.vault.state.searchChain.token,null);
  assert.deepEqual(h.events.at(-1),['saved',1,false]);
  return {attempted:1,cycleComplete:true};
 },{due:oneShot});
 assert.equal(r.cycleComplete,true);
 assert.equal(h.due(true).scan,false);
 assert.equal((await h.run(assert.fail,{due:oneShot})).stopped,'invalid-token');
 assert.equal((await h.dispatch(summary,{tavilyRemaining:1})).reason,'pending-dispatch');
});

test('expired, cross-cycle and future tokens cannot bypass the waiting period',()=>{
 for(const [d,age]of [[day,30*minute],[addDay(day,-1),1000],[day,-1000]]){
  const h=harness(),now=h.clock();
  h.vault.state.searchChain={day:d,count:1,dispatchedAt:new Date(now-age).toISOString(),token:'mock'};
  h.vault.state.monitor.runs.push({reportDay:day,trigger:'schedule',attempted:5,endedAt:new Date(now).toISOString()});
  assert.equal(h.due(true).scan,false);
 }
});

test('never dispatch beyond six, on a disabled branch or in the final 15 minutes',async()=>{
 for(const patch of [{GITHUB_REF:'refs/heads/test'},{GITHUB_EVENT_NAME:'push'},{GITHUB_REPOSITORY:'other/fork'},{FJD_CHAIN_DISPATCH_DISABLED:'true'}]){
  const h=harness();
  assert.equal((await h.dispatch(summary,{env:{...production,...patch}})).requested,false);
  assert.deepEqual(h.events,[]);
 }
 const h=harness();
 for(let n=1;n<=6;n++){
  assert.equal((await h.dispatch(summary)).count,n);
  h.advance(2*minute);
  await h.run(async()=>({attempted:1,cycleComplete:true}),{due:h.due(true)});
 }
 assert.equal((await h.dispatch(summary)).reason,'chain-limit');
 assert.equal(h.events.filter(e=>e[0]==='post').length,6);
 for(const time of ['09:05:00','09:18:00','09:20:00','09:30:00']){
  const g=harness(bj(day,time));
  assert.equal((await g.dispatch(summary)).requested,false);
  assert.deepEqual(g.events,[]);
  if(time>='09:18:00'){
   assert.equal(g.due(false).scan,false);
   assert.equal((await g.run(assert.fail)).batches,0);
  }
 }
 const edge=harness(bj(day,'09:04:59'));
 assert.equal((await edge.dispatch(summary,{checkpoint:async()=>{edge.advance(1000);return confirmed;}})).requested,false);
 assert.deepEqual(edge.events,[]);
});

test('daily budget, total cooldown, no work or no progress stops a job without spinning',async()=>{
 const h=harness();
 h.vault.state.monitor.runs.push({trigger:'schedule',reportDay:day,attempted:701,endedAt:new Date(h.clock()-20*minute).toISOString()});
 const r=await h.run(async({limit})=>{assert.equal(limit,19);return {attempted:19}});
 assert.equal(r.batches,1);
 assert.equal(r.stopped,'daily-limit');
 assert.equal((await h.dispatch(r)).requested,false);
 const g=harness(),r2=await g.run(async()=>{g.vault.state.searchCooldownUntil=g.clock()+minute;return {attempted:1}});
 assert.equal(r2.batches,1);
 assert.equal((await g.dispatch(r2)).requested,false);
 const k=harness();
 const zero=await k.run(async()=>({attempted:0,deferred:60}));
 assert.equal(zero.batches,1);
 assert.equal((await k.dispatch(zero)).requested,false);
 assert.equal((await k.dispatch(summary,{unattempted:0,tavilyRemaining:0})).requested,false);
 assert.deepEqual(k.events,[]);
});

test('job budget and cutoff are checked before and after the 10-second pause',async()=>{
 const h=harness();
 // Remaining job time drops below seven minutes during the pause.
 const r=await h.run(async()=>{h.advance(15*minute-5000);return {attempted:20}});
 assert.equal(r.batches,1);
 assert.equal(r.stopped,'budget');
 const g=harness(bj(day,'09:12:00'));
 const r2=await g.run(async({maxDurationMs})=>{assert.equal(maxDurationMs,8*minute);g.advance(3*minute-5000);return {attempted:20}});
 assert.equal(r2.batches,1);
 assert.equal(r2.stopped,'cutoff');
});

test('after interruption in batch two, resume from durable entries; failed persistence cannot launch another job',async()=>{
 const h=harness();
 let saved=fixture();
 const save=(amount)=>{
  const n=414-unattemptedCount(h.vault.state,day);
  const items=sites.slice(n,n+amount).map(p=>({...p,status:'失败'}));
  h.vault.state.monitor.runs.push({trigger:'schedule',reportDay:day,items,attempted:items.length,endedAt:new Date(h.clock()).toISOString()});
  saved=structuredClone(h.vault);
 };
 await assert.rejects(h.run(async({index})=>{
  save(index?15:60);
  if(index)throw Error('interrupted');
  return {attempted:60};
 }),/interrupted/);
 assert.equal(unattemptedCount(saved.state,day),339);
 assert.deepEqual(h.events,[]);
 const g=harness(h.clock()+3*minute,saved);
 const r=await g.run(async()=>{
  assert.equal(unattemptedCount(saved.state,day),339);
  g.block();return {attempted:1};
 });
 assert.equal(r.stopped,'save-blocked');
 assert.equal((await g.dispatch(summary)).requested,false);
 assert.deepEqual(g.events,[]);
});

test('failed, incomplete or uncertain checkpoints and lost dispatch replies are never retried blindly',async()=>{
 for(const value of [null,{sha:'f'.repeat(40)},{confirmed:true,sha:'abc'}]){
  const h=harness();
  assert.equal((await h.dispatch(summary,{checkpoint:async()=>value})).reason,'checkpoint-unconfirmed');
  assert.deepEqual(h.events,[]);
 }
 const h=harness();
 await assert.rejects(h.dispatch(summary,{checkpoint:async()=>{throw Error('save blocked')}}),/save blocked/);
 assert.deepEqual(h.events,[]);
 const g=harness();let posts=0;
 const request=async()=>{posts++;throw Error('private diagnostic')};
 assert.deepEqual(await g.dispatch(summary,{request}),{requested:false,reason:'dispatch-unconfirmed'});
 g.advance(2*minute);
 assert.equal((await g.dispatch(summary,{request})).reason,'pending-dispatch');
 assert.equal(posts,1);
});

test('workflow keeps original budget, permission and production disable switches',async()=>{
 const yml=await readFile(new URL('../.github/workflows/fjd-cloud.yml',import.meta.url),'utf8');
 for(const pattern of [/timeout-minutes: 23/,/FJD_JOB_TIMEOUT_MINUTES=23/,/actions: write/,/FJD_CHAIN_DISPATCH_DISABLED: .*vars\./,/FJD_TAVILY_DAILY_CAP_OVERRIDE: .*vars\./,/group: fjd-cloud-monitor/,/cancel-in-progress: false/,/mirror_guard/])assert.match(yml,pattern);
});

test('dispatch reservation and consumption both survive an incremental restart and a different runtime',async()=>{
 const {captureCheckpointBaseline,buildIncrementalCheckpoint,applyIncrementalCheckpoint,
        incrementalDeltaBusinessDigest}=await import('../cloud/incremental-checkpoint.mjs');
 const h=harness();
 const baseline=captureCheckpointBaseline(h.vault);
 const current=()=>buildIncrementalCheckpoint(h.vault,{baseline,caller:'chain-dispatch',now:()=>new Date(h.clock()).toISOString()});
 const before=current();
 h.vault.revision=1;
 const decision=await h.dispatch(summary);
 assert.equal(decision.requested,true);
 const delta=current(),copy=fixture();
 assert.notEqual(incrementalDeltaBusinessDigest(delta),incrementalDeltaBusinessDigest(before));
 assert.equal(applyIncrementalCheckpoint(copy,delta).applied,true);
 copy.runtime={operation:'images'};
 const next=harness(h.clock()+minute,copy);
 const due=next.due(true);
 assert.equal(due.consumeChain,true);
 await next.run(async()=>({attempted:1,cycleComplete:true}),{due});
 copy.revision=2;
 const done=buildIncrementalCheckpoint(copy,{baseline,caller:'chain-dispatch',now:()=>new Date(next.clock()).toISOString()});
 assert.notEqual(incrementalDeltaBusinessDigest(delta),incrementalDeltaBusinessDigest(done));
 assert.equal(applyIncrementalCheckpoint(h.vault,done).applied,true);
 assert.equal(h.vault.state.searchChain.token,null);
 assert.equal(h.vault.state.searchChain.count,1);
});

// Match the existing runner-business-budget harness: execute the production
// orchestration with a virtual clock, no network, and no business effects.
test('runner night path batches only scheduled scans, commits pending items and never dispatches after an error',async()=>{
 const source=await readFile(new URL('../cloud/runner.mjs',import.meta.url),'utf8');
 const begin=source.indexOf(" vault.runtime={phase:'running',operation:op,currentSite:payload.site||null");
 const end=source.indexOf('// Bulk public/dashboard snapshot',begin);
 assert.ok(begin>0&&end>begin);
 for(const scenario of ['scheduled','manual','interrupted','failed-save']){
  const manual=scenario==='manual',events=[],h=harness(),vault=h.vault;
  vault.integrationPolicy={historyNative:false};
  vault.delivery.receipts={};
  vault.state.monitor.formalReports[addDay(day,-1)]={status:'published'};
  const FakeDate=class extends Date{
   constructor(...args){super(...(args.length?args:[h.clock()]))}
   static now(){return h.clock()}
  };
  const noop=async()=>{};
  const checkpoint=async options=>{
   events.push(options.caller);
   if(options.caller==='finalize'&&scenario==='failed-save')throw Error('save blocked');
   return confirmed;
  };
  const deps={
   Date:FakeDate,env:{...production,GITHUB_EVENT_NAME:manual?'workflow_dispatch':'schedule'},
   op:manual?'scan':'auto',config:{},payload:{},vault,budget:h.start(),checkpoint,saveBlocked:null,
   process:{exitCode:0},console:{log(){},info(){},warn(){},error(){}},fetch:assert.fail,
   dueActions,baseDeliveryOptions:()=>({}),deliverBaseReviews:noop,runReportCriticalPath:noop,
   tavily:{summary:()=>({remaining:0})},publishConfirmedText:noop,publicStatus:()=>({}),put:noop,
   pendingBaseUrlChecks:()=>[],priorityContext:()=>({}),brandCatalog:{},enqueueBaseStatus:()=>{},
   deliverBaseStatus:noop,delivery:noop,enrichPictures:async()=>({}),checkUrlBatch:async()=>({}),
   runScheduledBatches:opts=>runScheduledBatches({...opts,clock:h.clock,sleep:async ms=>h.advance(ms)}),
   maybeDispatchChain:opts=>maybeDispatchChain({...opts,clock:h.clock,makeToken:()=>'offline-token'}),
   github:async(path,method,body)=>{
    assert.equal(method,'POST');
    assert.equal(body.inputs.operation,'auto');
    events.push('dispatch');
   },
   scan:async(state,opts)=>{
    const index=state.monitor.runs.length;
    assert.equal(opts.trigger,manual?'manual':'schedule');
    assert.equal(opts.budget,60);
    if(index===1&&scenario==='interrupted')throw Error('interrupted');
    h.advance(4*minute);
    const items=sites.slice(index*60,index*60+60).map(p=>({...p,status:'待续查'}));
    const run={reportDay:day,trigger:opts.trigger,attempted:60,success:0,pending:60,failed:0,added:0,items};
    state.monitor.runs.push(run);
    await opts.checkpoint({caller:'scan-end'});
    return run;
   }
  };
  const execute=new Function(...Object.keys(deps),'return async()=>{'+source.slice(begin,end)+'};')(...Object.values(deps));
  if(scenario==='failed-save')await assert.rejects(execute(),/save blocked/);
  else await execute();
  const expected=manual||scenario==='interrupted'?1:3;
  assert.equal(events.filter(e=>e==='scan-end').length,expected);
  assert.equal(vault.state.monitor.runs.length,expected);
  assert.equal(events.filter(e=>e==='dispatch').length,scenario==='scheduled'?1:0);
  if(scenario==='scheduled')assert.deepEqual(events.slice(-3),['finalize','chain-dispatch','dispatch']);
 }
});
