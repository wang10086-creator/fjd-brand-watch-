import {bjDay} from '../report-cycle.js';
import {retryAfterMs} from '../search-retry.js';
import {publicHtmlSearch} from './html-search.mjs';
import {searchPlan,simplifiedQuery} from '../search-engine.js';
import {normalizeResults} from '../model.js';
import {searchResultUrl,inTarget,isCatalogOrListingPage,detailScopeForDomain} from '../search-links.js';
import {sourceNames,healthState,cooling,recordHealth,networkKind,withSourceBudget} from './search-health.mjs';
const xmlDecode=s=>s.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/,'$1').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{const v=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return v<=0x10ffff?String.fromCodePoint(v):''}).replace(/&(amp|lt|gt|quot|apos);/g,(_,n)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[n]));
export function parseRss(text){
 // Validate the envelope and item boundaries before accepting an empty feed.
 // Attributes may contain >; comments and CDATA must not create fake items.
 const invalid=()=>{throw Error('备用来源没有返回可确认的 RSS 搜索结果')};
 const stack=[],items=[];let end=0,roots=0,channels=0,currentItem=null,field=null;
 const tokens=/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/?[A-Za-z_](?:[^<>"']|"[^"]*"|'[^']*')*>/g;
 for(const match of text.matchAll(tokens)){
  const gap=text.slice(end,match.index),token=match[0];if(gap.includes('<')||!stack.length&&gap.trim())invalid();end=match.index+token.length;
  if(field)field.parts.push(xmlDecode(gap));
  if(token.startsWith('<!--')||token.startsWith('<?'))continue;
  if(token.startsWith('<![CDATA[')){if(!stack.length)invalid();if(field)field.parts.push(token.slice(9,-3));continue;}
  if(token.startsWith('</')){
   const close=token.match(/^<\/([A-Za-z_][\w.:-]*)\s*>$/);if(!close||stack.at(-1)!==close[1].toLowerCase())invalid();
   if(field&&stack.length===field.depth){currentItem[field.name]=field.parts.join('').trim();field=null;}
   stack.pop();if(close[1].toLowerCase()==='item'){items.push(currentItem);currentItem=null;}continue;
  }
  const open=token.match(/^<([A-Za-z_][\w.:-]*)(?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"]*"|'[^']*'))*\s*(\/?)>$/);if(!open)invalid();
  const name=open[1].toLowerCase(),parent=stack.at(-1);
  if(!stack.length){if(name!=='rss'||++roots!==1)invalid();}
  if(name==='channel'){if(parent!=='rss'||++channels!==1)invalid();}
  if(name.split(':').at(-1)==='item'){
   if(name!=='item'||parent!=='channel'||currentItem!==null)invalid();
   if(open[2])items.push({});else currentItem={};
  }
  // Extract only direct item children. Never rescan raw XML for a link inside
  // a comment, description, extension, or CDATA payload.
  if(field){if(field.name==='link')invalid();field.parts.push(' ');}
  if(parent==='item'&&['link','title','description'].includes(name)){
   if(Object.hasOwn(currentItem,name))invalid();
   if(open[2])currentItem[name]='';else field={name,depth:stack.length+1,parts:[]};
  }
  if(!open[2])stack.push(name);
 }
 if(stack.length||roots!==1||channels!==1||text.slice(end).trim())invalid();
 const results=[];let rejected=0;
 for(const item of items){try{results.push({url:searchResultUrl(item.link||''),title:item.title||'',content:(item.description||'').replace(/<[^>]+>/g,' ')})}catch{rejected++}}
 if(rejected&&!results.length)throw Object.assign(Error('搜索结果链接未能安全还原，目标范围待核实'),{code:'scope-unverified',linkError:'wrapper-unverified'});
 return results;
}
export async function cloudSearch(plan,{state={},tavily,fetcher=fetch,wait,signal,now=Date.now(),totalMs=60000,sourceBudgets={primary:20000,rss:12000,web:15000},acceptListingSeed=false}={}){
 state.searchProviders||={};const providers=state.searchProviders,attempts=[],sourceTrace=[],began=Date.now();let first;
 const scopedQuery=q=>[plan.domain?'site:'+plan.domain:'',q].filter(Boolean).join(' ');
 const query=plan.watchUrl?plan.query:scopedQuery(simplifiedQuery(plan,now));
 // Simpler queries still retain the target, required brand context and exclusions.
 const compact=plan.watchUrl?plan.query:scopedQuery(simplifiedQuery({...plan,terms:[]},now,1));
 const shortPair=plan.watchUrl?plan.query:scopedQuery(simplifiedQuery({...plan,terms:[]},now));
 const day=bjDay(now),site=JSON.stringify([plan.platform,plan.domain||plan.country]);
 const seen=tavily&&providers.tavilySites?.day===day?providers.tavilySites.sites:[];
 const quotaSkip=(trace,reason)=>{trace.called=false;trace.outcome='quota-skip';trace.reason=reason;};
 // A healthy source with recent successful recovery may precede one repeatedly failing.
 const penalty=name=>{const h=healthState(providers,name,plan.domain).global;return now-Date.parse(h.lastFailureAt||'1970-01-01')<15*60000?(h.consecutive||0):0};
 // Prefer a free index that recently returned in-scope evidence for this
 // site. After repeated off-site feeds, try the independent HTML index first.
 const rank=name=>{
  if(!tavily||name==='primary')return 0;
  const h=healthState(providers,name,plan.domain).local;
  if(h.lastHitAt&&now-Date.parse(h.lastHitAt)<7*86400000&&!h.consecutive)return -2;
  return name==='rss'&&providers.rssMisses>=3?1:0;
 };
 const order=[...sourceNames].sort((a,b)=>Number(cooling(providers,a,plan.domain,now))-Number(cooling(providers,b,plan.domain,now))||rank(a)-rank(b)||penalty(a)-penalty(b));
 for(const name of order){
  const at=new Date(now).toISOString(),trace={source:name,at,called:false};sourceTrace.push(trace);
  if(name==='primary'&&((!tavily&&fetcher===fetch)||seen.includes(site))){
   quotaSkip(trace,tavily?'site-already-tried':'no-budget');continue;
  }
  if(cooling(providers,name,plan.domain,now)){trace.outcome='cooldown-skip';continue}
  if(signal?.aborted||Date.now()-began>=totalMs){trace.outcome='budget-skip';continue}
  trace.called=name!=='primary'||!tavily;const health=healthState(providers,name,plan.domain);for(const h of [health.global,health.local])if(h.consecutive){h.lastProbeAt=at;trace.recoveryProbe=true;}
  try{
   const data=await withSourceBudget(async child=>{
    if(name==='primary'){
     const guarded=tavily?(url,options)=>tavily.search(url,options,(target,init)=>{
      trace.called=true;
      providers.tavilySites={day,sites:[...seen,site]};
      return fetcher(target,init);
     }):fetcher;
     // One basic request per site. Tavily restricts the domain separately.
     const primaryPlan=tavily&&plan.domain&&!plan.watchUrl&&plan.aliases?.length
      ?{...plan,query:simplifiedQuery({...plan,terms:[]},now)}:plan;
     return {...await searchPlan(primaryPlan,{fetcher:guarded,singleRequest:!!tavily,wait,signal:child,retries:0,acceptListingSeed,now}),provider:'Tavily 公开索引'};
    }
    if(name==='web'){
     const {attempt,...rest}=await publicHtmlSearch(plan,{fetcher,signal:child,query:tavily?shortPair:query});
     return {...rest,rawCount:attempt.raw,attempts:[attempt]};
    }
    const fetchRss=async q=>{
     const url='https://www.bing.com/search?'+new URLSearchParams({q,format:'rss',count:'10'}),r=await fetcher(url,{signal:child,headers:{Accept:'application/rss+xml, application/xml;q=0.9'}});
     if(!r.ok)throw Object.assign(Error('备用公开索引 HTTP '+r.status),{code:r.status,retryAfter:retryAfterMs(r.headers?.get('Retry-After'))});
     return {results:parseRss(await r.text()),provider:'Bing 公开 RSS 索引',effectivePlan:{...plan,query:q,searchUrl:url.replace('format=rss','format=html')}};
    };
    const rssQuery=tavily&&providers.rssMisses>=3?shortPair:query;
    const firstRss=await fetchRss(rssQuery);
    if(plan.domain&&!plan.watchUrl&&(tavily||plan.terms?.length)&&firstRss.results.length&&!firstRss.results.some(r=>inTarget(r.url,plan.domain))){
     if(compact!==rssQuery){
      const retry=await fetchRss(compact);
      // An empty narrower retry cannot prove an off-domain first attempt.
      if(retry.results.length)return retry;
     }
    }
    if(!acceptListingSeed&&plan.domain&&firstRss.results.length){
     const rssScoped=firstRss.results.filter(r=>inTarget(r.url,plan.domain));
     const detailScope=detailScopeForDomain(plan.domain);
     if(detailScope&&rssScoped.length&&rssScoped.some(isCatalogOrListingPage)&&!normalizeResults(rssScoped,firstRss.effectivePlan,at).length){
      const detailQuery=['site:'+detailScope,simplifiedQuery({...plan,terms:[]},now)].filter(Boolean).join(' ');
      if(detailQuery!==rssQuery)return await fetchRss(detailQuery);
     }
    }
    return firstRss;
   },signal,Math.min(sourceBudgets[name],totalMs-(Date.now()-began)));
   const raw=data.results,scoped=raw.filter(r=>inTarget(r.url,plan.domain));
   if(raw.length&&!scoped.length)throw Object.assign(Error('索引仅返回域外结果，未确认目标站点检索'),{code:'scope-unverified',raw:raw.length});
   const retained=normalizeResults(scoped,data.effectivePlan||plan,at,{allowListingSeed:acceptListingSeed}).length;
   trace.outcome=retained?'hit':'zero';trace.raw=data.rawCount??raw.length;trace.retained=retained;
   recordHealth(providers,name,plan.domain,trace.outcome,now);
   if(tavily&&name==='rss')providers.rssMisses=0;
   if(tavily&&name!=='primary'&&retained)health.local.lastHitAt=at;
   attempts.push(...(data.attempts||[{query:data.effectivePlan?.query||plan.query,at,status:'成功',stage:data.provider,raw:trace.raw,retained,searchUrl:data.effectivePlan?.searchUrl}]));
   for(const n of sourceNames.filter(n=>!sourceTrace.some(t=>t.source===n)))sourceTrace.push({source:n,called:false,outcome:cooling(providers,n,plan.domain,now)?'cooldown-skip':'prior-source-completed'});
   return {...data,results:scoped,effectivePlan:data.effectivePlan||plan,attempts,sourceTrace,outcome:trace.outcome};
  }catch(e){
   if(e.code==='quota-skip'){
    quotaSkip(trace,e.reason);continue;
   }
   if(tavily&&name==='rss'&&e.code==='scope-unverified')providers.rssMisses=Math.min(3,(providers.rssMisses||0)+1);
   const kind=e.code==='scope-unverified'?'scope-unverified':/要求验证/.test(e.message)?'access-challenge':typeof e.code==='number'||/格式|RSS 搜索结果/.test(e.message)||e.name==='SyntaxError'?'source-unavailable':networkKind(e);
   trace.outcome=kind;trace.httpStatus=Number.isInteger(e.code)&&e.code>=400&&e.code<=599?([401,403,429,503].includes(e.code)?'http-'+e.code:'http-other'):'none';trace.code=e.code||kind;trace.raw=e.raw||0;trace.retained=0;
   const safeMessage=kind.startsWith('network-')?'搜索来源异常：'+kind:/^(备用|索引|公开|搜索结果|来源返回格式|HTTP )/.test(e.message)?e.message:'搜索响应格式未确认';
   recordHealth(providers,name,plan.domain,kind,now,e);
   attempts.push(...(e.attempts||[]).map(a=>({...a,...(a.status==='失败'?{message:safeMessage}:{})})),{query,at,status:'失败',message:safeMessage,code:e.code||kind,stage:name,raw:trace.raw,retained:0});
   if(!first||e.code==='scope-unverified')first=Object.assign(Error(safeMessage),{code:e.code||kind});
  }
 }
 const e=first||Object.assign(Error('搜索来源冷却或预算不足，任务待补查'),{code:'cooldown-skip'});e.attempts=attempts;e.sourceTrace=sourceTrace;e.outcome='pending';
 // Domain-specific failures never stop unrelated sites.
 const primary=sourceTrace.find(t=>t.source==='primary');
 const unavailable=primary?.outcome==='quota-skip'&&['daily-limit','monthly-limit','usage-unconfirmed','missing-key','ledger-unconfirmed','service-limit'].includes(primary.reason);
 const active=unavailable?sourceNames.filter(n=>n!=='primary'):sourceNames;
 e.noRequest=!!tavily&&!sourceTrace.some(t=>t.called);
 e.stop=active.every(n=>(providers[n+'Until']||0)>now);
 e.retryAfter=e.stop?Math.min(...active.map(n=>providers[n+'Until']))-now:0;
 throw e;
}

