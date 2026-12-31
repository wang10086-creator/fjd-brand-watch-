import {siteKey} from '../coverage.js';
import {marketSource} from './market-discovery.mjs';

const WEEK=7*86400000;
const deferSlot=()=>Object.assign(Error('详情续查尚未实际请求'),{noRequest:true,stop:false});
// A different keyword may rediscover a URL that is cooling down. Share only
// its request deadline and failure count, never evidence or keyword outcomes.
const holdCache=new WeakMap();
function remember(map,pending){
 for(const t of pending||[]){
  if(!t.url||map.has(t.url)&&map.get(t.url).retryAt>=(t.retryAt||0))continue;
  map.set(t.url,{retryAt:t.retryAt||0,attempts:t.attempts||0});
 }
}
function holds(entries){
 const map=new Map();
 for(const d of Object.values(entries||{}))remember(map,d?.pending);
 return map;
}
const normalize=value=>String(value).trim().toLowerCase();

// Brand regrouping can change plan IDs. Only recover work witnessed in a run,
// for an active site and country whose current rules still cover every alias.
function recoverPlans(state,plans,missing,byId){
 if(!missing.size)return;
 const regions=new Map();
 for(const p of plans){
  for(const country of p.countries||[p.country]){
   const k=siteKey(p)+'|'+country;
   if(!regions.has(k))regions.set(k,{plan:p,aliases:new Map()});
   const group=regions.get(k);
   for(const alias of p.aliases||[])group.aliases.set(normalize(alias),alias);
  }
 }
 const runs=state.monitor?.runs||[];
 for(let i=runs.length-1;i>=0&&missing.size;i--){
  for(const item of runs[i].items||[]){
   const old=item.plan;
   if(!old||!missing.has(old.id)||old.historicalEntry||old.watchUrl)continue;
   const group=regions.get(siteKey(old)+'|'+old.country);
   if(!group)continue;
   // Compact runs omit aliases. The private discovery signature keeps them.
   let aliases=old.aliases;
   if(!aliases?.length){
    try{aliases=JSON.parse(state.marketDiscovery[missing.get(old.id)].signature).at(-2)}
    catch{continue}
   }
   if(!Array.isArray(aliases)||!aliases.length||!aliases.every(a=>group.aliases.has(normalize(a))))continue;
   byId.set(old.id,{...group.plan,id:old.id,country:old.country,language:old.language,
    query:old.query,searchUrl:old.searchUrl,aliases:aliases.map(a=>group.aliases.get(normalize(a)))});
   missing.delete(old.id);
  }
 }
}

// Resolve a single exact combination per site, never all buckets of an ID.
// The saved cursor names the next site, so shrinking a queue cannot starve it.
export function selectContinuations(state,plans,reportDay,now=Date.now(),limit=2){
 if(limit<=0)return [];
 const candidates=[],held=holds(state.marketDiscovery);
 for(const [key,d] of Object.entries(state.marketDiscovery||{})){
  if(!d?.pending?.length)continue;
  let due=Infinity;
  for(const t of d.pending)due=Math.min(due,held.get(t.url)?.retryAt||t.retryAt||0);
  if(!(due<=now))continue;
  const suffix=key.match(/:(\d+)$/);
  const id=suffix?key.slice(0,-suffix[0].length):key;
  if(id.startsWith('market-history-')||id.startsWith('watch:'))continue;
  if(!suffix&&(key.endsWith(':watch')||state.marketDiscovery[id+':0']))continue;
  candidates.push({id,key,kc:suffix?Number(suffix[1]):0,due});
 }
 if(!candidates.length)return [];
 const byId=new Map(plans.map(p=>[p.id,p]));
 const missing=new Map(candidates.filter(c=>!byId.has(c.id)).map(c=>[c.id,c.key]));
 recoverPlans(state,plans,missing,byId);
 const dueSites=new Map();
 for(const c of candidates.sort((a,b)=>a.due-b.due||a.key.localeCompare(b.key))){
  const p=byId.get(c.id);if(!p||!marketSource(p))continue;
  const key=siteKey(p),stats=state.siteStats?.[key];
  const n=Math.max(1,Math.ceil((p.aliases||[]).length/2));
  if(c.kc>=n||dueSites.has(key)||stats?.lastContinuationCycleDay===reportDay||stats?.detailQuarantineUntil>now)continue;
  dueSites.set(key,{...p,continuationKey:c.key,keywordCombination:c.kc,keywordCombinationCount:n,aliasOffset:2*c.kc});
 }
 const keys=[...dueSites.keys()].sort();
 const cursor=Math.max(0,keys.findIndex(k=>k>=(state.continuationCursor||'')));
 const result=[];
 for(let n=0;n<Math.min(keys.length,2,limit);n++){
  const pos=(cursor+n)%keys.length;
  result.push({...dueSites.get(keys[pos]),continuationNext:keys[(pos+1)%keys.length]});
 }
 return result;
}

export async function expandMarket(market,state,p,data,reportDay,now=Date.now()){
 if(!marketSource(p))return market.expand(data.results,p,{});
 const key=siteKey(p),stats=(state.siteStats??={})[key]??={};
 const resume=!!p.continuationKey;
 if(resume&&(stats.lastContinuationCycleDay===reportDay||stats.detailQuarantineUntil>now))throw deferSlot();
 const bucket=p.continuationKey||p.id+':'+(p.keywordCombination??'watch');
 const entries=state.marketDiscovery??={};
 const previous=entries[bucket]||(!p.keywordCombination?entries[p.id]:null)||{};
 const until=stats.detailQuarantineUntil||0;
 const probe=until>0&&until<=now;
 let cache=holdCache.get(market);
 if(cache?.entries!==entries){cache={entries,map:holds(entries)};holdCache.set(market,cache)}
 const expanded=await market.expand(data.results,p,previous,{
  resume:resume||!!p.historicalEntry||!!p.watchUrl,blockedUntil:until,probe,heldUrls:cache.map
 });
 const d=expanded.discovery;
 if(!d.applied)return expanded;
 entries[bucket]=d;
 remember(cache.map,d.pending);
 if(bucket!==p.id&&previous===entries[p.id])delete entries[p.id];
 if(resume){
  stats.lastContinuationCycleDay=reportDay;
  state.continuationCursor=p.continuationNext;
  if(!d.requests)throw deferSlot();
 }
 if(probe&&d.requests)stats.lastDetailProbeAt=new Date(now).toISOString();
 if(d.confirmedDetails>0){
  stats.consecutiveDetailFailures=0;
  stats.detailQuarantineUntil=0;
 }else if((resume&&d.allFailed)||(probe&&d.requests)){
  stats.consecutiveDetailFailures=(stats.consecutiveDetailFailures||0)+1;
  if(stats.consecutiveDetailFailures>=5||probe)stats.detailQuarantineUntil=now+WEEK;
 }else if(resume&&d.requests){
  // A partially successful expansion breaks a run of all-failed attempts.
  stats.consecutiveDetailFailures=0;
 }
 return expanded;
}
