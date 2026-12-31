import {projectCoverage,noRequestItem} from './site-stats.js';
// A site is platform + domain. An index response is not proof of direct page access.
export const siteKey=p=>p.platform+'|'+(p.domain||p.plan?.domain||'');
export function failureKind(item){const code=item.errorCode||item.attempts?.findLast(a=>a.code)?.code;if(code===429)return 'source-rate-limit';if(code===401||code===403)return 'source-access';if(code>=500)return 'source-outage';if(code==='scope-unverified'||item.message?.includes('域外'))return 'scope-unverified';if(code?.startsWith?.('network-'))return code==='network-timeout'?'source-timeout':'source-error';if(/超时|timeout|aborted/i.test(item.message||''))return 'source-timeout';return 'source-error';}
export const failureLabels={'source-rate-limit':'搜索来源限流','source-access':'搜索来源访问受限','source-outage':'搜索来源服务异常','source-timeout':'搜索请求超时','scope-unverified':'返回结果未确认目标站点','source-error':'搜索请求异常'};
export function siteCoverage(plans,monitor,day,live){
 const sites=new Map();for(const p of plans)if(!p.watchUrl&&!sites.has(siteKey(p)))sites.set(siteKey(p),{key:siteKey(p),platform:p.platform,domain:p.domain||'',keywordTotal:0,keywordCompleted:0,keywordTracking:false,status:'未执行',attempted:0,success:0,failed:0,pending:0,retainedCount:0,at:null,directStatus:'未核实原网页'});
 for(const p of plans){const s=sites.get(siteKey(p));if(s&&(p.keywordTotal||p.aliases?.length)){s.keywordTracking=true;s.keywordTotal+=p.keywordTotal||Math.ceil(p.aliases.length/2);}}
 const combinations=new Map();const outcomes=new Map();const items=(monitor.runs||[]).flatMap(r=>(r.items||[]).filter(i=>(r.reportDay||new Date(Date.parse(i.at||r.startedAt)+8*3600000).toISOString().slice(0,10))===day)).sort((a,b)=>String(a.at).localeCompare(String(b.at)));
 for(const i of items){const s=sites.get(siteKey(i));if(!s||i.plan?.watchUrl)continue;const q=siteKey(i)+'|'+(i.plan?.id||i.query||'default')+'|'+(i.keywordCombination??'legacy');outcomes.set(q,{key:siteKey(i),status:i.status});if(i.keywordCombination!==undefined){s.keywordTracking=true;const ck=q+'|'+i.keywordCombination;combinations.set(ck,{key:siteKey(i),status:i.status});s.keywordTotal=Math.max(s.keywordTotal,i.keywordCombinationCount||0);}s.attempted++;s.at=i.at;s.provider=i.provider||'公开索引';if(i.status==='成功'){s.success++;s.retainedCount+=i.retainedCount||0;s.lastSuccessAt=i.at}else if(i.status==='待续查'){s.pending++;s.retainedCount+=i.retainedCount||0;}else if(i.status==='失败'){s.failed++;s.failureKind=failureKind(i);s.reason=failureLabels[s.failureKind];s.message=i.message;}}
 for(const s of sites.values()){s.keywordCompleted=[...combinations.values()].filter(c=>c.key===s.key&&c.status==='成功').length;s.keywordRemaining=Math.max(0,s.keywordTotal-s.keywordCompleted);s.keywordNote=s.keywordTracking?'关键词组合已确认 '+s.keywordCompleted+'/'+s.keywordTotal+'；其余尚未覆盖或待补查':'历史记录未细分关键词覆盖，不代表全部品牌均已检索';s.pendingFailed=[...outcomes.values()].filter(o=>o.key===s.key&&o.status==='失败').length;s.status=s.pending?'待续查':s.success?'成功':s.failed?'失败':'未执行';s.display=s.pending?'商品详情待核验（未完成覆盖）':s.success?(s.retainedCount?'命中待核查':'已查 · 未命中'):s.failed?s.reason:'尚未轮到';}
 const rows=[...sites.values()],searched=rows.filter(s=>s.success),failedOnly=rows.filter(s=>!s.success&&s.failed),untouched=rows.filter(s=>!s.attempted);
 const cov={day,total:rows.length,searched:searched.length,hit:searched.filter(s=>s.retainedCount).length,noMatch:searched.filter(s=>!s.retainedCount&&!s.pending).length,failedOnly:failedOnly.length,unattempted:untouched.length,pendingFailure:rows.filter(s=>s.pendingFailed).length,rows};
 return live?projectCoverage(cov,monitor,live):cov;
}
export function coverageQueue(plans,monitor,day,{limit=60,cursor=0,now=Date.now()}={}){
 const finished=new Set((monitor.runs||[]).filter(r=>r.reportDay===day).flatMap(r=>(r.items||[]).filter(i=>i.status==='成功'&&i.keywordCombination===undefined).map(i=>i.plan?.id).filter(Boolean)));const rotated=Array.from({length:plans.length},(_,i)=>plans[(cursor+i)%plans.length]).filter(p=>!finished.has(p.id));const cov=siteCoverage(plans,monitor,day),byKey=new Map(cov.rows.map(s=>[s.key,s])),groups=new Map();for(const p of rotated){const k=siteKey(p);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)}
 const rank=k=>{const s=byKey.get(k);return !s?.attempted?0:!s.success&&now-Date.parse(s.at||0)>=20*60000?1:s.success?2:3};
 // Never-seen sites first, then the longest wait. Keep the rotating cursor
 // for ties, and leave the same-day retry delay and successful sites intact.
 const lastAttempt=new Map();
 for(const run of monitor.runs||[])for(const item of run.items||[]){
  if(item.plan?.watchUrl||item.plan?.historicalEntry)continue;
  const key=siteKey(item),at=Date.parse(item.at||run.startedAt);
  if(Number.isFinite(at)&&at<=now&&at>(lastAttempt.get(key)||0))lastAttempt.set(key,at);
 }
 const keys=[...groups.keys()].sort((a,b)=>rank(a)-rank(b)||
  (rank(a)===0?(lastAttempt.get(a)||0)-(lastAttempt.get(b)||0):0)),result=[];let depth=0;
 while(result.length<limit){let any=false;for(const k of keys){if(rank(k)===3)continue;const p=groups.get(k)[depth];if(p){result.push(p);any=true;if(result.length>=limit)break;}}if(!any)break;depth++;}
 return result;
}

// Detail checks do not substitute for a site's daily index request.
// Older compact records may retain the provider but omit its plan flags.
export const auxiliaryItem=i=>!!(i.plan?.continuationKey||i.plan?.historicalEntry||
 i.provider==='电商详情续查'||i.provider==='历史电商入口详情核验');
// Detail and history checks share the repeat budget. Very small scopes
// would otherwise always round down to zero and starve auxiliary checks.
export function auxiliarySlots(state,day,budget){
 return Object.keys(state.siteStats||{}).length>=19?Math.min(budget,repeatSlots(state,day)):budget;
}
export function repeatSlots(state,day){
 const keys=Object.keys(state.siteStats||{});
 const seen=new Set();let used=0;
 for(const r of state.monitor.runs||[]){
  if(r.reportDay!==day)continue;
  for(const i of r.items||[]){
   if(i.plan?.watchUrl||noRequestItem(i))continue;
   if(auxiliaryItem(i)||seen.has(siteKey(i)))used++;
   else seen.add(siteKey(i));
  }
 }
 return Math.max(0,Math.floor(keys.length/19)-used);
}

export function stageQueue(plans,state,day,{limit=60,now=Date.now(),excluded=[],ready=()=>true,available=()=>true}={}){
 const stats=state.siteStats||{},selected=new Set(excluded.map(siteKey));
 const groups=new Map(),today=new Map(),repeats=new Map();
 let repeatCount=0;
 for(const r of state.monitor.runs||[]){
  for(const i of r.items||[]){
   if(i.plan?.watchUrl||noRequestItem(i))continue;
   const k=siteKey(i);
   if(i.retry)repeats.set(k,(repeats.get(k)||0)+1);
   if(r.reportDay!==day)continue;
   if(auxiliaryItem(i)){repeatCount++;continue;}
   const entry=today.get(k)||{attempts:0,success:false};
   if(entry.attempts++)repeatCount++;
   if(i.status==='成功'||i.status==='待续查')entry.success=true;
   today.set(k,entry);
  }
 }
 // Rotate over the original plan sequence. Filtering it first changes cursor meaning.
 for(let n=0;n<plans.length;n++){
  const p=plans[((state.cursor||0)+n)%plans.length],k=siteKey(p);
  if(!groups.has(k))groups.set(k,null);
  if(!groups.get(k)&&ready(p))groups.set(k,p);
 }
 const first=[...groups.keys()].some(k=>!today.has(k));
 const candidates=[];
 for(const [k,p] of groups){
  const prior=today.get(k),row=stats[k]||{};
  if(!p||selected.has(k))continue;
  if(first){if(prior)continue;}
  else if(prior.success||prior.attempts>=2||now-Date.parse(row.lastAttemptAt)<1200000||
          row.detailQuarantineUntil>now||!available(p))continue;
  candidates.push(p);
 }
 const last=k=>Date.parse(stats[k]?.lastAttemptAt)||0;
 candidates.sort((a,b)=>{
  const x=siteKey(a),y=siteKey(b);
  return (!first&&((repeats.get(x)||0)-(repeats.get(y)||0)))||last(x)-last(y);
 });
 // Keep repeat traffic under 5% of executions, including continuation slots.
 const cap=first?limit:Math.min(limit,Math.max(0,Math.floor(groups.size/19)-repeatCount-excluded.length));
 const batch=candidates.slice(0,cap);
 return {first,candidates,batch,cycleComplete:!first&&!batch.length&&!excluded.length};
}

// First assign the independent primary pool, then fill slots in FIFO order
// among sites that have a usable source. Keep one explicit deferral if all
// sources are unavailable, so callers can persist the provider pause.
export function runnableBatch(stage,eligible,free){
 const usable=stage.candidates.filter(p=>eligible.has(siteKey(p))||free(p));
 return usable.length?usable.slice(0,stage.batch.length):stage.batch.slice(0,1);
}

// Rank the remaining sites before slicing the batch. Never use lastAttemptAt here.
export function tavilyPool(candidates,stats,day,slots,now=Date.now()){
 if(!(slots>0))return new Set();
 const keys=[...new Set(candidates.filter(p=>!p.watchUrl&&!p.historicalEntry&&!p.continuationKey).map(siteKey))]
  .filter(k=>stats[k]?.lastTavilyCycleDay!==day&&!(stats[k]?.tavilyBackoffUntil>now));
 const date=v=>typeof v==='number'?v:Date.parse(v)||0;
 // After a first chance, rank by the last actual allocation even if it failed.
 const neverTried=r=>!r.lastTavilyAt&&!r.lastIndexConfirmedAt;
 keys.sort((a,b)=>{
  const x=stats[a]||{},y=stats[b]||{};
  return Number(neverTried(y))-Number(neverTried(x))||date(x.lastTavilyAt)-date(y.lastTavilyAt)||
    date(x.lastIndexConfirmedAt)-date(y.lastIndexConfirmedAt)||
    (y.consecutiveIndexFailures||0)-(x.consecutiveIndexFailures||0)||a.localeCompare(b);
 });
 return new Set(keys.slice(0,slots));
}
