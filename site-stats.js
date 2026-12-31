// Operational telemetry only. Never insert projections into an already sealed report.
import {addDay,bjDay} from './report-cycle.js';
const keyOf = x => x.platform+'|'+(x.domain||x.plan?.domain||'');
const confirmed = t => t.called === true && ['hit','zero'].includes(t.outcome);
const traces = i => i.sourceTrace || [];
const detailOnly = i => !!(i.plan?.historicalEntry||i.plan?.continuationKey||/详情续查|历史电商/.test(i.provider||''));
export function noRequestItem(i){
 return !!i.noRequest||i.searchState==='deferred_no_request'||
  (detailOnly(i)&&i.marketDiscovery?.requests===0&&!traces(i).some(t=>t.called));
}
const time = value => typeof value === 'number' ? value : Date.parse(value||'') || 0;
export const SEARCH_STATES = [
 'unattempted','deferred_no_request','request_failed','scope_unverified','confirmed_zero',
 'confirmed_hit','detail_pending','detail_verified','rate_limited','long_unavailable'
];
export function indexConfirmed(i){
 if(i.plan?.watchUrl || i.plan?.historicalEntry || i.plan?.continuationKey || noRequestItem(i)) return false;
 if(traces(i).length) return traces(i).some(confirmed);
 if(typeof i.indexConfirmed==='boolean')return i.indexConfirmed;
 // Legacy continuation records are not evidence of a fresh index response.
 return !/详情续查|历史电商/.test(i.provider||'') &&
   (i.status==='成功'||(i.status==='待续查' && /Tavily|Bing|DuckDuckGo/.test(i.provider||'')));
}
export function searchState(i){
 if(noRequestItem(i))return 'deferred_no_request';
 if(i.status==='待续查')return 'detail_pending';
 if(i.status==='成功')return i.marketDiscovery?.applied&&i.marketDiscovery.complete&&i.marketDiscovery.requests>0&&i.detailVerified!==false
   ? 'detail_verified':i.retainedCount?'confirmed_hit':'confirmed_zero';
 if(i.errorCode==='scope-unverified'||traces(i).some(t=>t.outcome==='scope-unverified'))return 'scope_unverified';
 if(i.errorCode===429||traces(i).some(t=>t.httpStatus==='http-429'))return 'rate_limited';
 return 'request_failed';
}
const fresh=()=>({lastAttemptAt:null,lastIndexConfirmedAt:null,lastCleanSuccessAt:null,lastTavilyAt:null,
 lastTavilyCycleDay:null,lastContinuationCycleDay:null,consecutiveIndexFailures:0,consecutiveDetailFailures:0,
 detailQuarantineUntil:0,lastDetailProbeAt:null,consecutiveTavilyFailures:0,tavilyBackoffUntil:0});
export function ensureTavilyStats(row){
 row.consecutiveTavilyFailures??=0;
 row.tavilyBackoffUntil??=0;
 return row;
}
export function recordSite(state,i,day){
 if(i.plan?.watchUrl||noRequestItem(i)||!time(i.at)||!['成功','失败','待续查'].includes(i.status))return;
 const row=ensureTavilyStats((state.siteStats||={})[keyOf(i)]??=fresh());
 const n=time(i.at);
 if(n<time(row.lastAttemptAt))return;
 row.lastAttemptAt=i.at;
 const ok=indexConfirmed(i);
 if(ok){row.lastIndexConfirmedAt=i.at;row.consecutiveIndexFailures=0;}
 else if(!detailOnly(i)&&i.status==='失败') row.consecutiveIndexFailures=(row.consecutiveIndexFailures||0)+1;
 if(i.status==='成功')row.lastCleanSuccessAt=i.at;
 if(i.plan?.continuationKey||i.provider==='电商详情续查')row.lastContinuationCycleDay=day;
 const called=traces(i).some(t=>t.source==='primary'&&t.called);
 if(called||(!traces(i).length&&/Tavily/.test(i.provider||''))){
  row.lastTavilyAt=i.at;row.lastTavilyCycleDay=day;
 }
 // Only observed primary requests affect the probe schedule. A free-only
 // search or a legacy provider label cannot consume or clear a probe.
 if(called){
  row.consecutiveTavilyFailures=ok?0:row.consecutiveTavilyFailures+1;
  const failures=row.consecutiveTavilyFailures;
  row.tavilyBackoffUntil=failures<3?0:n+(failures===3?7:14)*86400000;
 }
}
// Private runs have the most precise request evidence. Fill only missing
// site-days using available sealed rows. A metadata stub is not an attempt.
function visitHistory(m,visit,from='',to='9999-12-31'){
 const observed=new Map();
 for(const run of m.runs||[]){
  if(run.reportDay&&(run.reportDay<from||run.reportDay>to))continue;
  for(const i of run.items||[]){
   if(i.plan?.watchUrl||!['成功','失败','待续查'].includes(i.status))continue;
   const day=run.reportDay||i.reportDay||(time(i.at||run.startedAt)&&bjDay(i.at||run.startedAt));
   if(!day||day<from||day>to)continue;
   if(!observed.has(day))observed.set(day,new Set());
   observed.get(day).add(keyOf(i));
   visit(i,day);
  }
 }
 for(const [day,r] of Object.entries(m.formalReports||{})){
  if(!r||day<from||day>to)continue;
  const rows=r.report?.coverage?.rows??r.coverage?.rows??r.overview?.coverage?.rows??r.coverageSummary?.rows;
  if(!Array.isArray(rows))continue;
  for(const row of rows){
   if(!row.attempted||row.plan?.watchUrl||observed.get(day)?.has(keyOf(row)))continue;
   const status=row.pending?'待续查':row.success?'成功':row.failed?'失败':row.status;
   if(!['成功','失败','待续查'].includes(status))continue;
   visit({...row,status,at:row.at||row.lastAttemptAt||row.lastSuccessAt},day);
  }
 }
}
export function initSiteStats(state,plans){
 const {monitor:m}=state;
 if(!state.siteStats||!Object.keys(state.siteStats).length){
  state.siteStats={};
  const items=[];
  visitHistory(m,(item,day)=>items.push([item,day]));
  items.sort(([a],[b])=>time(a.at)-time(b.at));
  for(const [i,day] of items)recordSite(state,i,day);
 }
 const keys=new Set(plans.map(keyOf));
 for(const key of keys)ensureTavilyStats(state.siteStats[key]??=fresh());
 return state.siteStats;
}
const ratio=(n,total)=>total?Number((n/total).toFixed(6)):0;
export function projectCoverage(cov,monitor,{siteStats={},quota,now=Date.now()}={}){
 const {day,total,rows}=cov,byKey=new Map(rows.map(s=>[s.key,s]));
 const windows=[3,7,30].map(days=>({days,from:addDay(day,1-days),attempted:new Set(),index:new Set(),clean:new Set()}));
 const sources={},longUnattempted=[],longUnconfirmed=[],longUnsuccessful=[],deferred=new Set(),brands=new Map(),daily=new Map();
 let attempts=0,keywords=0,completed=0,primaryCalls=0;
 for(const run of monitor.runs||[]){
  if(run.reportDay===day)for(const k of run.deferredSites||[])deferred.add(k);
 }
 visitHistory(monitor,(i,d)=>{
   const key=keyOf(i),s=byKey.get(key);if(!s)return;
   if(noRequestItem(i)){if(d===day)deferred.add(key);return}
   const ok=indexConfirmed(i);
   if(!daily.has(d))daily.set(d,new Map());
   const entries=daily.get(d);
   if(!entries.has(key))entries.set(key,{index:false,success:false,pending:false});
   const acc=entries.get(key);
   acc.index||=ok;acc.success||=i.status==='成功';acc.pending||=i.status==='待续查';
   if(d!==day)return;
   attempts+=Number.isSafeInteger(i.attempted)&&i.attempted>0?i.attempted:1;
   if(ok)s.indexConfirmed=true;
   if(!s.stateAt||time(s.stateAt)<=time(i.at)){s.searchState=searchState(i);s.stateAt=i.at;}
   for(const t of traces(i)){
    if(!['primary','rss','web'].includes(t.source)||!t.called)continue;
    const src=sources[t.source]??={called:0,confirmed:0};
    src.called++;if(confirmed(t))src.confirmed++;
    if(t.source==='primary')primaryCalls++;
   }
   if(ok)for(const a of i.queriedAliases||[])brands.set(a,(brands.get(a)||0)+1);
 },windows[2].from,day);
 // Group first: one success and one unresolved detail on the same day do
 // not constitute a clean site-day. A prior clean day still counts once.
 for(const [d,entries] of daily)for(const w of windows)if(d>=w.from){
  for(const [key,acc] of entries){
   w.attempted.add(key);
   if(acc.index)w.index.add(key);
   if(acc.success&&!acc.pending)w.clean.add(key);
  }
 }
 const age=value=>time(value)?Math.max(0,Math.floor((now-time(value))/86400000)):null;
 for(const s of rows){
  const stat=siteStats[s.key]||{};
  const entry=daily.get(day)?.get(s.key);
  s.indexConfirmed=!!s.indexConfirmed;s.detailPending=!!entry?.pending;
  s.cleanSuccess=!!entry?.success&&!entry.pending;
  s.daysSinceAttempt=age(stat.lastAttemptAt||(entry&&s.at));
  s.daysSinceIndex=age(stat.lastIndexConfirmedAt);s.daysSinceSuccess=age(stat.lastCleanSuccessAt||(entry&&s.lastSuccessAt));
  s.indexFailures=stat.consecutiveIndexFailures||0;s.detailFailures=stat.consecutiveDetailFailures||0;
  const attemptAt=time(stat.lastAttemptAt||(entry&&s.at));
  if(!attemptAt||now-attemptAt>48*3600000)longUnattempted.push(s.key);
  if(s.daysSinceIndex===null||s.daysSinceIndex>=30)longUnconfirmed.push(s.key);
  if(s.daysSinceSuccess===null||s.daysSinceSuccess>=30)longUnsuccessful.push(s.key);
  if(!s.searchState)s.searchState=deferred.has(s.key)?'deferred_no_request':'unattempted';
  if(s.indexFailures>=5&&!s.indexConfirmed&&!s.detailPending&&entry)s.searchState='long_unavailable';
  keywords+=s.keywordTotal;completed+=s.keywordCompleted;
 }
 for(const src of Object.values(sources))src.rate=ratio(src.confirmed,src.called);
 const distinct=daily.get(day)?.size||0,index=rows.filter(s=>s.indexConfirmed).length,clean=rows.filter(s=>s.cleanSuccess).length;
 cov.indexConfirmed=index;cov.detailPending=rows.filter(s=>s.detailPending).length;
 cov.rollingMetrics={
  executionRate:ratio(distinct,total),indexRate:ratio(index,total),cleanRate:ratio(clean,total),
  indexPerAttemptedSite:ratio(index,distinct),cleanSites:clean,
  periods:windows.map(w=>({days:w.days,attempted:w.attempted.size,confirmed:w.index.size,success:w.clean.size,
   executionRate:ratio(w.attempted.size,total),indexRate:ratio(w.index.size,total),successRate:ratio(w.clean.size,total)})),
  longUnattempted,longUnconfirmed,longUnsuccessful,sources,repeatRatio:ratio(Math.max(0,attempts-distinct),attempts),
  quota:{primaryCalls,...Object.fromEntries(['day','month','dailyCap','usedToday','cycleDay','usedInCycle','cycleLimit','remaining','monthlyAvailable','monthUsed'].filter(k=>typeof quota?.[k]==='number'||/^\d{4}-\d\d(?:-\d\d)?$/.test(quota?.[k])).map(k=>[k,quota[k]]))},
  combinations:{total:keywords,completed,rate:ratio(completed,keywords),distinctConfirmedAliases:brands.size}
 };
 return cov;
}
