import {cycleAt,bjDay,cycleForDay} from '../report-cycle.js';
import {siteKey,auxiliaryItem,repeatSlots,auxiliarySlots} from '../coverage.js';
import {dayOf} from '../monitor.js';
export const automationPolicy={searchHour:0,pushHour:10.5,dailyBudget:720,batchBudget:60};
export function retryAfterAt(state){
 const last=(state.monitor.runs||[]).at(-1);
 const ms=v=>Number.isFinite(Number(v))?Number(v):Date.parse(v)||0;
 return Math.max(ms(state.searchCooldownUntil),last?.cancelled&&last.stopReason?.startsWith('连续请求失败')?ms(state.searchProviders?.primaryUntil):0);
}
export function isSkippedReportDay(day,skippedRanges=[]){
 if(!day||!Array.isArray(skippedRanges))return false;
 return skippedRanges.some(r=>r&&typeof r.from==='string'&&typeof r.to==='string'&&day>=r.from&&day<=r.to);
}
export function dueActions(vault,now=new Date(),options={}){
 if(vault.state.monitor.reportPolicy)return cycleDueActions(vault,now,options);
 const day=dayOf(now.toISOString()),local=(now.getUTCHours()*60+now.getUTCMinutes()+480)%1440;
 const runs=(vault.state.monitor.runs||[]).filter(r=>r.trigger==='schedule'&&r.reportDay===day);
 const attempted=runs.reduce((n,r)=>n+(r.attempted||0),0),last=runs.at(-1);
 const retryDue=(!last||+now-Date.parse(last.endedAt||last.startedAt)>=15*60000)&&+now>=retryAfterAt(vault.state);
 const push=vault.delivery.pushes?.[day]||{},age=+now-Date.parse(push.at||'1970-01-01');
 const pushDue=push.status==='sending'?age>=20*60000:!['sent','uncertain'].includes(push.status)&&(push.status!=='failed'||age>=15*60000&&(push.attempts||1)<3);
 return {day,scan:local>=0&&local<1080&&attempted<automationPolicy.dailyBudget&&retryDue,budget:Math.min(60,Math.max(0,automationPolicy.dailyBudget-attempted)),digest:local>=630&&pushDue};
}
export function progressSnapshot(state){
 const runs=state.monitor.runs||[],current=runs.findLast(r=>r.running),last=runs.filter(r=>!r.running).sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt))[0],r=current||last;
 return r?{id:r.id,startedAt:r.startedAt,endedAt:r.endedAt||null,reportDay:r.reportDay,trigger:r.trigger,running:!!r.running,planned:r.planned,attempted:r.attempted,success:r.success,pending:r.pending||0,deferred:r.deferred||0,failed:r.failed,added:r.added,cancelled:!!r.cancelled,stopReason:r.stopReason||'',lastFailure:(r.items||[]).filter(i=>i.status==='失败').slice(-1).map(i=>({code:i.errorCode,message:i.message}))[0]||null,lastItemAt:r.items?.at(-1)?.at||null}:null;
}

export const MAX_CHAIN_DISPATCHES=6;
const minute=60_000;

// Count the same distinct sites as the coverage view, not plans or API calls.
// Older states may not have a scope yet. Unknown is different from zero.
export function unattemptedCount(state,day){
 const m=state.monitor,scope=m.coverageScopes?.[day];
 if(!Array.isArray(scope)||!scope.length)return null;
 const missing=new Set(scope.filter(p=>!p.watchUrl).map(siteKey));
 for(const run of m.runs||[]){
  if(run.reportDay!==day)continue;
  for(const item of run.items||[]){
   if(item.plan?.watchUrl||auxiliaryItem(item)||item.noRequest||item.searchState==='deferred_no_request')continue;
   if(['成功','失败','待续查'].includes(item.status))missing.delete(siteKey(item));
  }
 }
 return missing.size;
}

// Both the private projection and the read-only cron guard must give
// unfinished delivery, publication and persistence priority over a scan skip.
export function recoveryNeeded(runtime,archiveError,botError){
 return !!(runtime.lastError||runtime.deliveryError||runtime.persistence==='unconfirmed'||
  runtime.deferredStages?.length||archiveError||botError||runtime.deferredStage||
  runtime.textExport?.status==='unconfirmed'||runtime.phase==='failed'||runtime.phase==='partial');
}

// Only a confirmed, durable end of work may suppress the rest of the night.
// A single empty batch, a temporary source outage or a failed usage read
// does not establish that the business cycle is complete.
export function cycleCompletion(vault,day,now=Date.now()){
 const {state,runtime={},delivery={}}=vault,quota=state.searchQuota;
 const open={cycleComplete:false};
 const cycle=cycleAt(now,state.monitor.reportPolicy);
 if(!cycle.active||cycle.day!==day||vault.lastError||runtime.phase==='running'||
    recoveryNeeded(runtime,delivery.archiveError,delivery.botError))return open;
 if(quota?.cycleDay!==day||quota.remaining!==0||quota.day!==bjDay(now)||
    (quota.reason&&!['daily-limit','monthly-limit'].includes(quota.reason)))return open;
 const scope=state.monitor.coverageScopes?.[day];
 if(!scope?.length||scope.some(p=>!p.watchUrl&&!state.siteStats?.[siteKey(p)])||
    unattemptedCount(state,day)!==0||repeatSlots(state,day)!==0)return open;
 // With the standard scope, history and detail work share the exhausted
 // repeat slots. Small scopes can still have executable auxiliary work.
 if(auxiliarySlots(state,day,1)>0&&(state.marketHistory?.day===day||
    Object.values(state.marketDiscovery||{}).some(d=>d?.pending?.length)))return open;
 // Calendar exhaustion may lift at midnight, including on a month rollover.
 // A cycle limit already spent cannot be replenished by a date change.
 const cycleSpent=Number.isInteger(quota.cycleLimit)&&quota.cycleLimit>0&&
  Number.isInteger(quota.usedInCycle)&&quota.usedInCycle>=quota.cycleLimit;
 if(quota.day!==day&&!cycleSpent){
  return {cycleComplete:true,recheckAt:Date.parse(day+'T00:00:00+08:00')};
 }
 return {cycleComplete:true};
}

export function validChain(chain,day,now){
 const age=+now-Date.parse(chain?.dispatchedAt);
 return chain?.day===day&&typeof chain.token==='string'&&chain.token.length>0&&
  Number.isInteger(chain.count)&&chain.count>=1&&chain.count<=MAX_CHAIN_DISPATCHES&&
  age>=0&&age<30*minute;
}

export function cycleDueActions(vault,now=new Date(),{skippedRanges=[],chainEvent=false}={}){
 const m=vault.state.monitor,policy=m.reportPolicy,c=cycleAt(now,policy);
 const runs=m.runs.filter(r=>r.trigger==='schedule'&&r.reportDay===c.day);
 const attempted=runs.reduce((n,r)=>n+(r.attempted||0),0),last=runs.at(-1);
 const chain=vault.state.searchChain??vault.runtime?.chain;
 const useChain=chainEvent===true&&validChain(chain,c.day,now);
 const firstPass=c.active&&unattemptedCount(vault.state,c.day)>0;
 const elapsed=!last||+now-Date.parse(last.endedAt||last.startedAt)>=(firstPass?3:15)*minute;
 const running=last?.running&&+now-Date.parse(last.startedAt)<23*minute;
 const retryDue=!running&&(elapsed||useChain)&&+now>=retryAfterAt(vault.state);
 const scan=c.active&&+now<Date.parse(c.cutoffAt)-2*minute&&!m.formalReports?.[c.day]&&
  !isSkippedReportDay(c.day,skippedRanges)&&attempted<720&&retryDue;
 const today=bjDay(now),days=[...new Set([today,...Object.keys(m.formalReports||{}),...m.runs.map(r=>r.reportDay)])].filter(d=>d&&d>=policy.firstDay&&!isSkippedReportDay(d,skippedRanges)&&Date.parse(cycleForDay(d,policy).pushAt)<=+now).sort();
 const digestDay=days.find(day=>{if(vault.delivery.notificationsEnabled===false&&m.formalReports?.[day]?.status==='published')return false;const p=vault.delivery.pushes?.[day]||{},age=+now-Date.parse(p.at||'1970-01-01');return p.status==='sending'?age>=1200000:!['sent','uncertain'].includes(p.status)&&(p.status!=='failed'||age>=900000&&(p.attempts||1)<3)});
 return {day:c.day,cycle:c,scan,consumeChain:scan&&useChain,budget:Math.min(60,Math.max(0,720-attempted)),attempted,digest:!!digestDay,digestDay};
}
