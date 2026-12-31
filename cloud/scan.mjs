import {searchDiagnostics} from './search-diagnostics.mjs';
import {enrollNewImages,imageEligible} from './image-policy.js';
import {historyPlansForCycle,recordHistoryDiscovery} from './market-history.mjs';
import {marketBatch,marketRows,marketSource} from './market-discovery.mjs';
import {queueUrlCheck,urlStatusOf} from '../url-status.js';
import {rotationPlan,recordRotation,rotationReady} from './search-rotation.mjs';
import {firstImagePass} from './first-images.mjs';
import {cycleAt,activityDay} from '../report-cycle.js';
import {refreshPriorities} from '../priority.js';
export {applyReviews} from './review-reconciliation.js';
import {planReviewBatch} from './review-reconciliation.js';
import {aliasTerritories} from '../territory.js';
import {selectContinuations,expandMarket} from './detail-queue.mjs';
import {initSiteStats,recordSite,ensureTavilyStats} from '../site-stats.js';
import {coverageQueue,siteCoverage,stageQueue,siteKey,tavilyPool,repeatSlots,runnableBatch} from '../coverage.js';
import {cooling} from './search-health.mjs';
import {cloudSearch} from './search.mjs';
import {readFile} from 'node:fs/promises';
import {defaults,normalizeConfig,buildPlans,normalizeResults,mergeRows,enrichLead,canonical} from '../model.js';
import {initMonitor,observe,recordRun,recordCheck,dayOf,dayReport} from '../monitor.js';
import {appendRun,appendReview,sitePlans,migrateChain} from '../report-chain.js';
import {pacedWait} from '../search-engine.js';
import {mergeWorkspace} from './state.js';
import {canonicalizeIncomingRows} from '../lead-identity.js';
const read=async name=>JSON.parse(await readFile(new URL('../'+name,import.meta.url),'utf8'));
export async function initialState(){const rows=(await read('leads.json')).map(enrichLead);return {config:structuredClone(defaults),rows,monitor:{...initMonitor(null,rows),updateChain:[],chainVersion:1},history:[],selectedBrandIds:null,customAliases:defaults.aliases,batchSize:60,cursor:0,completed:[],siteCursors:{},deviceId:'fjd-cloud',schedule:{enabled:true,hour:9,timezone:'Asia/Shanghai'},archive:{receipts:{}}};}
const planCache=new WeakMap();
let registry,catalogData;
export async function configure(state){
 const catalog=catalogData??=await read('brand-catalog.json');
 const ids=Array.isArray(state.selectedBrandIds)?state.selectedBrandIds:catalog.entries.map(e=>e.id);
 state.selectedBrandIds=ids;
 const groups=catalog.entries.filter(g=>ids.includes(g.id));
 state.config=normalizeConfig(state.config);
 state.config.aliases=[...new Set([...groups.flatMap(g=>g.searchTerms),...(state.customAliases||state.config.aliases)])];
 state.config.termRules=groups.flatMap(g=>g.termRules||[]);
 state.config.languageMode='all';
 state.config.aliasTerritories=aliasTerritories(catalog,ids);
 refreshPriorities(state,catalog);
 const signature=JSON.stringify([state.config,ids]);
 const cached=planCache.get(state);
 if(cached?.signature===signature)return cached.plans;
 const plans=buildPlans(state.config,registry??=await read('platform-languages.json'));
 planCache.set(state,{signature,plans});
 return plans;
}
export function mergeState(current,incoming){
 if(!incoming?.config||!Array.isArray(incoming.rows))throw Error('未找到原网站的完整台账');
 const accepted=new Set((current.monitor?.updateChain||[]).map(e=>e.id)),known=new Set(current.rows.map(r=>canonical(r.url)));
 const pending=(incoming.monitor?.updateChain||[]).filter(e=>e.type==='review'&&!e.publicOnly&&!accepted.has(e.id)&&known.has(e.entries?.[0]?.key)).map(e=>({...e,reviewRecord:e.reviewRecord||incoming.monitor.reviews?.find(r=>e.id==='review:'+r.id)}));
 if(pending.length&&planReviewBatch(current,pending).conflicts.length)throw Error('已有线索的复核存在版本冲突，完整迁移不能覆盖原人工处理；请先核对三方记录');
 const out=mergeWorkspace(current,incoming);migrateChain(out.monitor);
 out.monitor.formalReports=structuredClone(current.monitor.formalReports||{});out.monitor.reportDrafts=structuredClone(current.monitor.reportDrafts||{});out.monitor.reportPolicy=current.monitor.reportPolicy;
 out.archive={...out.archive,receipts:{...incoming.archive?.receipts,...current.archive?.receipts}};
 const scope=s=>JSON.stringify([s.config?.regions,s.config?.platforms,s.config?.intent,s.config?.models,s.config?.exclude,s.config?.platformTerritory,s.config?.broad,s.selectedBrandIds,s.customAliases]);
 const unchanged=scope(current)===scope(incoming);out.imagePolicy=structuredClone(current.imagePolicy);if(current.imagePolicy){const originals=new Map(current.rows.map(r=>[canonical(r.url),r]));for(const r of out.rows){const old=originals.get(canonical(r.url));if(old&&!imageEligible(current,old))for(const k of ['imageEvidence','trademarkImageMatch','productImageMatch','imageAnalysis']){if(old[k]===undefined)delete r[k];else r[k]=structuredClone(old[k]);}}}out.urlCheckQueue=current.urlCheckQueue;out.urlCheckSummary=current.urlCheckSummary;
 // A workspace import cannot supply or reset the server's quota history.
 out.siteStats=structuredClone(current.siteStats);
 for(const row of Object.values(out.siteStats||{}))if(row&&typeof row==='object')ensureTavilyStats(row);
 for(const k of ['searchQuota','searchChain','continuationCursor','searchCooldownUntil'])out[k]=current[k];out.searchProviders=current.searchProviders;out.queryRotation=current.queryRotation;out.marketDiscovery=current.marketDiscovery;out.marketHistory=current.marketHistory;out.deviceId='fjd-cloud';out.cursor=unchanged?current.cursor||0:0;out.completed=unchanged?current.completed||[]:[];out.siteCursors=unchanged?current.siteCursors||{}:{};return out;
}
// The historical plan carries the entire keyword group. Only the successful
// provider's query is evidence of which aliases were actually checked.
function confirmedAliases(plan,data){
 const query=data.attempts?.findLast(a=>a.status==='成功'&&a.query)?.query||data.effectivePlan?.query||'';
 const terms=new Set();
 for(const [,negative,term] of query.matchAll(/(-?)"([^"]+)"/g)){
  if(!negative)terms.add(term.trim().toLowerCase());
 }
 return (plan.aliases||[]).filter(a=>terms.has(a.trim().toLowerCase()));
}
export async function scan(state,{trigger='manual',site=null,watchOnly=false,now=()=>new Date().toISOString(),fetcher=fetch,wait=pacedWait,checkpoint=async()=>{},onSite=()=>{},budget:queryBudget=null,maxDurationMs=10*60000,clock=Date.now,siteUrl='',imageVerifier=firstImagePass,marketProcessor=null,discoveryPlans=null,checkpointInterval=5,tavily}={}){
 const scheduledAt=now(),cycle=state.monitor.reportPolicy&&trigger==='schedule'?cycleAt(scheduledAt,state.monitor.reportPolicy):null;
 if(cycle&&(!cycle.active||state.monitor.formalReports?.[cycle.day]))return {attempted:0,success:0,failed:0,added:0,skipped:true};
 const reportDay=cycle?.day||activityDay(state.monitor,scheduledAt);const plans=await configure(state),budget=Math.min(120,Math.max(1,Number(queryBudget??state.batchSize)||60)),pinned=state.rows.filter(r=>r.watch);
 if(!plans.length&&!watchOnly)throw Error('未启用可执行的品牌、市场和平台');
 const key=site?site.platform+'|'+(site.domain||''):null;
 const count=site?0:watchOnly?Math.min(budget,pinned.length):state.includeWatch===false?0:Math.min(2,pinned.length,budget),watched=Array.from({length:count},(_,i)=>{const r=pinned[((state.watchCursor||0)+i)%pinned.length],query='"'+r.url.replaceAll('"','')+'"';return {id:'watch:'+canonical(r.url),watchUrl:r.url,query,aliases:state.config.aliases,platform:r.platform||'dealer',country:r.country||'US',language:r.language||'en',searchUrl:'https://www.google.com/search?'+new URLSearchParams({q:query}),domain:new URL(r.url).hostname}});
 initSiteStats(state,plans);
 const scheduled=trigger==='schedule'&&!site&&!watchOnly&&!discoveryPlans;
 const room=scheduled&&Object.keys(state.siteStats).length>=19?repeatSlots(state,reportDay):budget;
 const historical=trigger==='schedule'&&!watchOnly?historyPlansForCycle(state,reportDay,clock()).slice(0,Math.min(2,budget-count,room)):[];
 const continuations=watchOnly||site||discoveryPlans?[]:selectContinuations(state,plans,reportDay,clock(),Math.min(2,budget-count-historical.length,room-historical.length));
 const slots=Math.max(0,budget-count-historical.length-continuations.length);
 const ready=p=>rotationReady(state,p,reportDay,clock());
 const remaining=tavily?.remaining&&!discoveryPlans&&!watchOnly?await tavily.remaining():0;
 const health=state.searchProviders??={};
 const free=p=>['rss','web'].some(n=>!cooling(health,n,p.domain,clock()));
 const available=p=>free(p)||
   (remaining>0&&state.siteStats[siteKey(p)]?.lastTavilyCycleDay!==reportDay&&
    !(state.siteStats[siteKey(p)]?.tavilyBackoffUntil>clock())&&!cooling(health,'primary',p.domain,clock()));
 const stage=scheduled?stageQueue(plans,state,reportDay,{limit:slots,now:clock(),excluded:[...historical,...continuations],ready,available}):null;
 const pool=choices=>tavilyPool(choices.filter(p=>!cooling(health,'primary',p.domain,clock())),state.siteStats,reportDay,remaining,clock());
 const selected=stage&&tavily?pool(stage.candidates):null;
 if(selected)stage.batch=runnableBatch(stage,selected,free);
 let queue;
 if(discoveryPlans)queue=discoveryPlans.slice(0,budget);
 else if(site)queue=sitePlans(plans,state.completed||[],site,{limit:5,cursor:state.siteCursors?.[key]||0,failed:dayReport(state.monitor,dayOf()).pendingFailures.map(i=>i.plan)});
 else if(watchOnly)queue=watched;
 else{
  const reserved=new Set(continuations.map(siteKey));
  const regular=stage?.batch??coverageQueue(plans.filter(p=>!reserved.has(siteKey(p))&&ready(p)),state.monitor,reportDay,{limit:slots,cursor:state.cursor||0,now:clock()});
  queue=[...watched,...historical,...continuations,...regular];
 }
 if(tavily)state.searchQuota=tavily.summary();
 if(!queue.length){if(site)throw Error('该网站不在云端任务范围');return {attempted:0,success:0,failed:0,added:0,skipped:true,cycleComplete:!!stage?.cycleComplete};}
 const tavilyEligibleSites=tavily?(selected??pool(queue)):undefined;
 const startedAt=scheduledAt,h={id:crypto.randomUUID(),startedAt,reportDay,...(cycle?{cycleId:cycle.id,cycleCutoff:cycle.cutoffAt}:{}),trigger,...(stage?.cycleComplete?{cycleComplete:true}:{}),planned:queue.length,attempted:0,success:0,pending:0,failed:0,added:0,delta:[],items:[],running:true,deviceId:'fjd-cloud'};
 state.monitor.coverageScopeAt||={};state.monitor.coverageScopeAt[h.reportDay]=startedAt;state.monitor.coverageScopes||={};state.monitor.coverageScopes[h.reportDay]=siteCoverage(plans,state.monitor,h.reportDay).rows.map(({platform,domain,keywordTotal})=>({platform,domain,keywordTotal}));state.history.unshift(h);state.history=state.history.slice(0,100);recordRun(state.monitor,h);state.lastAttempt=startedAt;let errors=0,imageTime=0,saveFailed=false;const persist=async options=>{try{await checkpoint(options)}catch(e){saveFailed=true;h.persistence='unconfirmed';throw e}};const deadline=Math.min(clock()+maxDurationMs,cycle?Date.parse(cycle.cutoffAt):Infinity);
 const market=marketProcessor||marketBatch({deadline,clock,verifyImages:(row,ms)=>imageVerifier([row],state,{maxDurationMs:ms})});
 try{await persist({progressOnly:true,incremental:true,caller:'scan-start'});for(const originalPlan of queue){const p=originalPlan.historicalEntry?{...originalPlan,keywordCombination:0,keywordCombinationCount:1}:rotationPlan(state,originalPlan,reportDay,clock());if(!p)continue;if(clock()>=deadline){h.cancelled=true;h.stopReason='达到单次云端时间预算，进度已保存，下次续查';break}await onSite({platform:p.platform,domain:p.domain||''});if(h.attempted)await wait(2500);if(clock()>=deadline){h.cancelled=true;h.stopReason='达到单次云端时间预算，进度已保存，下次续查';break}h.attempted++;const start=Date.now();let deferred=false;
   try{const continuing=!!p.continuationKey;const data=p.historicalEntry?{results:[{url:p.historicalEntry}],effectivePlan:p,rawCount:0,provider:'历史电商入口详情核验',sourceTrace:[],attempts:[],outcome:'pending'}:continuing?{results:[],effectivePlan:p,rawCount:0,provider:'电商详情续查',sourceTrace:[],attempts:[],outcome:'pending'}:await cloudSearch(p,{state,fetcher,wait,tavily,tavilyEligibleSites,reportDay,now:clock(),acceptListingSeed:marketSource(p),signal:AbortSignal.timeout(Math.max(1,Math.min(60000,deadline-clock())))});const effective=data.effectivePlan,rawCount=data.rawCount??data.results.length;const expanded=await expandMarket(market,state,effective,data,h.reportDay,clock());if(expanded.discovery.applied){recordHistoryDiscovery(state,p,expanded.discovery,now());data.results=expanded.results;}const at=now(),rawRows=p.watchUrl?data.results.filter(r=>canonical(r.url)===canonical(p.watchUrl)).map(r=>enrichLead({url:r.url,title:r.title,snippet:String(r.content||'').slice(0,900),platform:p.platform,country:p.country,query:p.query,searchUrl:p.searchUrl,keywords:p.aliases,source:'指定网址复查 · 公开索引',verification:'search-index',checkedAt:at})):expanded.discovery.applied?marketRows(data.results,effective,at):normalizeResults(data.results,effective,at);for(const row of rawRows){const proof=data.results.find(x=>x.url===row.url)?.marketEvidence;if(proof){const old=state.rows.find(x=>canonical(x.url)===canonical(row.url)||proof.identity&&x.marketEvidence?.identity===proof.identity);if(old&&proof.identity&&old.marketEvidence?.identity===proof.identity)row.url=old.url;row.marketEvidence={...proof,origins:[...new Set([...(old?.marketEvidence?.origins||[]),...proof.origins])]};}}const rows=p.watchUrl?rawRows:canonicalizeIncomingRows(rawRows,state.rows,state.monitor?.known,canonical);enrollNewImages(state,rows,at);const imageStarted=Date.now();await imageVerifier(rows,state,{maxDurationMs:Math.max(0,Math.min(20000,90000-imageTime,deadline-clock()-2000))});imageTime+=Date.now()-imageStarted;const changes=observe(state.monitor,rows,state.rows,{at,reportDay:h.reportDay,runId:h.id,query:effective.query,searchUrl:effective.searchUrl}),before=state.rows.length;
   for(const change of changes){const kind=change.isNew?'new':change.changed?'changed':'repeat',old=h.delta.find(x=>x.key===change.key);if(!old)h.delta.push({key:change.key,kind});else if(old.kind==='repeat'&&kind==='changed')old.kind='changed';}
   for(const row of rows){const old=state.rows.find(r=>canonical(r.url)===canonical(row.url));if(!urlStatusOf(old)||changes.some(c=>c.key===canonical(row.url)&&c.changed))queueUrlCheck(row,at)}
   for(const row of rows)row.source=data.provider+' · 云端执行';state.rows=mergeRows(state.rows,rows).map(enrichLead);for(const c of changes)if(c.changed)state.rows.find(r=>canonical(r.url)===c.key).needsRecheck=true;
   recordRotation(state,p,h.reportDay,expanded.discovery.applied&&!expanded.discovery.complete?'pending':'completed',at);h.added+=state.rows.length-before;if(expanded.discovery.applied&&!expanded.discovery.complete)h.pending++;
   else{h.success++;state.lastSuccess=at;}
   errors=0;
   if(p.watchUrl){recordCheck(state.monitor,{url:p.watchUrl,at,reportDay:h.reportDay,runId:h.id,result:rows.length?'indexed':expanded.discovery.applied&&!expanded.discovery.complete?'error':'not-found',query:p.query,searchUrl:p.searchUrl});state.watchCursor=(state.watchCursor||0)+1;}else if(!expanded.discovery.applied||expanded.discovery.complete)state.completed=[...new Set([...(state.completed||[]),p.id])];if(site){state.siteCursors||={};state.siteCursors[key]=plans.filter(x=>x.platform===site.platform&&(x.domain||'')===(site.domain||'')).findIndex(x=>x.id===p.id)+1;}
   h.items.push({at,reportDay:activityDay(state.monitor,at,h.reportDay),domain:p.domain||'',platform:p.platform,country:p.country,language:p.language,query:p.query,searchUrl:p.searchUrl,plan:p,provider:data.provider,
    ...(!continuing&&!p.historicalEntry&&!p.watchUrl?{queriedAliases:confirmedAliases(p,data)}:{}),
    status:expanded.discovery.applied&&!expanded.discovery.complete?'待续查':'成功',message:`索引返回 ${rawCount} 条，核验保留 ${rows.length} 条${expanded.discovery.applied?'；待续查 '+expanded.discovery.pending.length+' 条':''}`,detailVerified:(expanded.discovery.confirmedDetails||0)>0,marketDiscovery:{applied:expanded.discovery.applied,requests:expanded.discovery.requests||0,pendingCount:expanded.discovery.pending?.length||0,complete:expanded.discovery.complete},sourceTrace:data.sourceTrace,outcome:expanded.discovery.applied&&!expanded.discovery.complete?'pending':continuing||p.historicalEntry?(rows.length?'hit':'zero'):data.outcome,keywordCombination:p.keywordCombination,keywordCombinationCount:p.keywordCombinationCount,attempts:data.attempts,durationMs:Date.now()-start,rawCount,retainedCount:rows.length,resultDomains:[...new Set(rows.map(r=>new URL(r.url).hostname))]});
  }catch(e){
   // Quota and provider skips are not searches. Leave the combination open.
   if(e.noRequest){
    deferred=true;(h.deferredSites??=[]).push(siteKey(p));h.attempted--;h.deferred=(h.deferred||0)+1;
    if(e.stop){
     h.cancelled=true;h.stopReason='免费来源暂不可用，未发出请求的入口保留待查';
     state.searchCooldownUntil=clock()+Math.min(e.retryAfter||0,20*60000);
     break;
    }
    continue;
   }
   h.failed++;errors=e.code==='scope-unverified'?0:errors+1;const at=now();recordRotation(state,p,h.reportDay,'pending',at);h.items.push({at,reportDay:activityDay(state.monitor,at,h.reportDay),domain:p.domain||'',platform:p.platform,country:p.country,language:p.language,query:p.query,searchUrl:p.searchUrl,plan:p,status:'失败',message:e.message,errorCode:e.code||null,sourceTrace:e.sourceTrace||[],outcome:'pending',keywordCombination:p.keywordCombination,keywordCombinationCount:p.keywordCombinationCount,attempts:e.attempts||[]});if(p.watchUrl)recordCheck(state.monitor,{url:p.watchUrl,at,reportDay:h.reportDay,runId:h.id,result:'error',query:p.query,searchUrl:p.searchUrl});if(e.stop||errors>=8){h.cancelled=true;state.searchCooldownUntil=e.stop?clock()+Math.max(20*60000,e.retryAfter||0):clock()+5*60000;h.stopReason=e.code===429?'来源限流，已暂停并保存进度；稍后自动续查':e.stop?'来源拒绝请求，已保存进度供补查':'连续请求失败，已保留进度供下次续查';break;}}
  finally{
   const item=h.items.at(-1);
   if(tavily)state.searchQuota=tavily.summary();
   if(!deferred&&item?.plan===p){
    if(stage&&!stage.first&&!p.continuationKey&&!p.historicalEntry&&!p.watchUrl)item.retry=true;
    recordSite(state,item,reportDay);
   }
   if(!deferred&&!site&&!p.watchUrl&&!p.historicalEntry&&!p.continuationKey)state.cursor=(plans.findIndex(x=>x.id===p.id)+1)%plans.length;recordRun(state.monitor,h);if(!deferred&&h.attempted%Math.max(1,Number(checkpointInterval)||5)===0)await persist({progressOnly:true,incremental:true,caller:'scan-batch'});}
 }}catch(error){h.cancelled=true;h.stopReason='云端执行或保存中断，已完成查询保留，剩余查询待续查';throw error;}finally{h.running=false;h.endedAt=now();recordRun(state.monitor,h);const event=appendRun(state.monitor,h,state.rows);event.workspaceUrl=siteUrl;if(!saveFailed)await persist({progressOnly:true,incremental:true,caller:'scan-end'});}
 try{
  console.info('[search-diagnostics] '+JSON.stringify(searchDiagnostics(h.items)));
  if(tavily)console.info('[tavily-budget] '+JSON.stringify({...tavily.summary(),deferred:h.deferred||0}));
 }catch{}
 return h;
}

