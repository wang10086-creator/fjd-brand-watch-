import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {cycleAt} from '../report-cycle.js';
import {MAX_CHAIN_DISPATCHES,retryAfterAt,unattemptedCount,validChain} from './automation.mjs';

export {MAX_CHAIN_DISPATCHES};
export const MAX_BATCHES_PER_JOB=3;
const minute=60_000;
const workflow='/actions/workflows/fjd-cloud.yml/dispatches';
const isBlocked=value=>Boolean(typeof value==='function'?value():value);
const chainOf=vault=>vault.state.searchChain??vault.runtime?.chain;

// The encrypted cursor survives intervening jobs that replace runtime. Never
// pass the token to the workflow, the public status projection or the logs.
async function persistChain(vault,chain,checkpoint){
 vault.state.searchChain=chain;
 vault.runtime={...vault.runtime,chain};
 const result=await checkpoint({verify:true,incremental:true,progressOnly:true,caller:'chain-dispatch'});
 return result?.confirmed===true&&/^[0-9a-f]{40}$/.test(result.sha||'');
}

function available(vault,day,now){
 const cycle=cycleAt(now,vault.state.monitor.reportPolicy);
 return cycle.active&&cycle.day===day&&!vault.state.monitor.formalReports?.[day]&&
   retryAfterAt(vault.state)<=now;
}

// scanBatch is the production scan(), which checkpoints scan-start, partial
// progress and scan-end. Never start the next batch until that promise settles.
export async function runScheduledBatches({
 vault,due,budget,scanBatch,checkpoint,saveBlocked,clock=Date.now,sleep=pause
}){
 const summary={day:due.day,batches:0,attempted:0,cycleComplete:false,stopped:'batch-limit'};
 const stop=reason=>({...summary,stopped:reason});
 if(!due.scan||!due.cycle?.active)return stop('not-due');
 const cutoff=Date.parse(due.cycle.cutoffAt);
 const gate=()=>{
  if(isBlocked(saveBlocked))return 'save-blocked';
  const now=clock(),more=summary.batches>0;
  if(now>=cutoff-(more?5:2)*minute)return 'cutoff';
  if(!available(vault,due.day,now))return 'unavailable';
  if(!budget.allow((more?7:4)*minute))return 'budget';
  if((due.attempted||0)+summary.attempted>=720)return 'daily-limit';
  return null;
 };
 while(summary.batches<MAX_BATCHES_PER_JOB){
  const reason=gate();
  if(reason)return stop(reason);
  if(summary.batches){
   await sleep(10_000);
  }else if(due.consumeChain){
   const chain=chainOf(vault);
   if(!validChain(chain,due.day,clock()))return stop('invalid-token');
   // Persist consumption before the first search. Keep count and time to bound
   // the whole business cycle even across a crash or another dispatch.
   if(!await persistChain(vault,{...chain,token:null},checkpoint))return stop('save-blocked');
  }
  const afterWait=gate();
  if(afterWait)return stop(afterWait);
  const limit=Math.min(60,due.budget,720-(due.attempted||0)-summary.attempted);
  if(!(limit>0))return stop('daily-limit');
  const maxDurationMs=Math.min(budget.slice(10*minute),cutoff-clock(),
    budget.remaining()-(summary.batches?5:3)*minute);
  if(maxDurationMs<=0)return stop('budget');
  const run=await scanBatch({index:summary.batches,limit,maxDurationMs});
  if(isBlocked(saveBlocked)||run?.persistence==='unconfirmed')return stop('save-blocked');
  summary.batches++;
  summary.attempted+=run?.attempted||0;
  if(run?.cycleComplete){summary.cycleComplete=true;return stop('cycle-complete');}
  if(!run?.attempted||run.skipped)return stop('no-progress');
  if(run.cancelled)return stop(run.stopReason?.startsWith('达到单次云端时间预算')?'time-slice':'interrupted');
 }
 return summary;
}

export async function maybeDispatchChain({
 vault,op,env={},budget,summary,unattempted,tavilyRemaining=0,saveBlocked,checkpoint,
 request,clock=Date.now,makeToken=randomUUID
}){
 const skip=reason=>({requested:false,reason});
 if(!['auto','schedule'].includes(op)||!['schedule','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)||
    env.GITHUB_REPOSITORY!=='wang10086-creator/fjd-brand-watch-'||
    env.GITHUB_REF!=='refs/heads/main'||/^(true|1|yes)$/i.test(env.FJD_CHAIN_DISPATCH_DISABLED||''))return skip('disabled');
 if(!summary?.attempted||summary.cycleComplete||
    ['no-progress','daily-limit','invalid-token','save-blocked','unavailable','interrupted'].includes(summary.stopped))return skip('not-needed');
 const day=summary.day,m=vault.state.monitor;
 const attempted=m.runs.reduce((n,r)=>n+(r.reportDay===day&&r.trigger==='schedule'?r.attempted||0:0),0);
 if(attempted>=720||!((unattempted??unattemptedCount(vault.state,day))>0||tavilyRemaining>0))return skip('not-needed');
 const canDispatch=now=>!isBlocked(saveBlocked)&&!vault.lastError&&vault.runtime?.persistence!=='unconfirmed'&&
  vault.runtime?.phase!=='failed'&&budget.allow(30_000)&&available(vault,day,now)&&
  now<Date.parse(cycleAt(now,m.reportPolicy).cutoffAt)-15*minute;
 const now=clock();
 if(!canDispatch(now))return skip('guard');
 const previous=chainOf(vault);
 if(previous?.day>day)return skip('invalid-chain');
 let count=0;
 if(previous?.day===day){
  count=previous.count;
  const age=now-Date.parse(previous.dispatchedAt);
  if(!Number.isSafeInteger(count)||count<0||!Number.isFinite(age))return skip('invalid-chain');
  if(count>=MAX_CHAIN_DISPATCHES)return skip('chain-limit');
  if(age<minute||validChain(previous,day,now))return skip('pending-dispatch');
 }
 const chain={day,count:count+1,token:makeToken(),dispatchedAt:new Date(now).toISOString()};
 if(!await persistChain(vault,chain,checkpoint))return skip('checkpoint-unconfirmed');
 // The Git readback may have crossed the cutoff. Check again immediately before
 // this single non-idempotent POST. A lost response must not cause a retry.
 if(!canDispatch(clock()))return skip('guard');
 try{
  await request(workflow,'POST',{ref:env.GITHUB_REF.slice('refs/heads/'.length),inputs:{operation:'auto'}});
  return {requested:true,reason:'accepted',count:chain.count};
 }catch{
  return skip('dispatch-unconfirmed');
 }
}
