import {retryAfterMs} from './search-retry.js';
import {normalizeResults,canonical} from './model.js?v=20261023-url-r1';
import {isCatalogOrListingPage,detailScopeForDomain} from './search-links.js';
import {platformExcludedTerms} from './authorized-sellers.js';
const endpoint='https://api.tavily.com/search';
const quote=s=>'"'+String(s).replaceAll('"','')+'"';
export function simplifiedQuery(p,at=Date.now(),maxAliases=2){const seen=new Set(),aliases=[...(p.aliases||[])].filter(a=>{const k=String(a||'').trim().toLowerCase();if(!k||seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>(p.country==='CN'?Number(/[\u4e00-\u9fff]/.test(b))-Number(/[\u4e00-\u9fff]/.test(a)):0));const offset=Math.max(0,Number(p.aliasOffset)||0)%Math.max(1,aliases.length);const selected=Array.from({length:Math.min(maxAliases,aliases.length)},(_,i)=>aliases[(offset+i)%aliases.length]);const excluded=[...new Set([...(p.excluded||[]),...platformExcludedTerms(p.platform,p.domain,undefined,at)])];return ['('+selected.map(a=>{const rule=p.termRules?.find(r=>r.text===a);return rule?.requiresContext?quote(a)+' ('+rule.contextTerms.slice(0,5).map(quote).join(' OR ')+')':quote(a)}).join(' OR ')+')',...((p.terms||[]).length?['('+p.terms.map(quote).join(' OR ')+')']:[]),...(p.models||[]).map(quote),...excluded.map(x=>'-'+quote(x))].join(' ');}
export const pacedWait=(ms,signal)=>new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(t);reject(Error('请求已停止'))};const t=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve()},ms);if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true})});
export async function searchPlan(plan,{signal,fetcher=fetch,onStage=()=>{},wait=pacedWait,retries=2,apiKey,acceptListingSeed=false,singleRequest=false,now}={}){
 const attempts=[];let final;
 const key=String(apiKey??(typeof process==='object'?process?.env?.TAVILY_API_KEY||'':'')).trim();
 const headers={'Content-Type':'application/json','X-Client-Source':'fjd-brand-watch',...(key?{Authorization:'Bearer '+key}:{'X-Tavily-Access-Mode':'keyless'})};
 const evalAt=now??Date.now();
 const queries=[{query:plan.query,stage:'域名定向检索'},...(!singleRequest&&!plan.watchUrl?[{query:simplifiedQuery(plan,evalAt),stage:'简化品牌词补查'}]:[])];
 const detailScope=!plan.watchUrl&&!acceptListingSeed?detailScopeForDomain(plan.domain):'';
 let detailQueued=false;
 for(let qi=0;qi<queries.length;qi++){
  const q=queries[qi];
  const effective={...plan,query:q.query,searchUrl:'https://www.google.com/search?'+new URLSearchParams({q:[plan.domain&&!q.query.includes('site:'+plan.domain)&&!q.query.includes('site:')?'site:'+plan.domain:'',q.query].filter(Boolean).join(' '),hl:plan.language,gl:plan.country.toLowerCase()})};
  for(let retry=0;retry<=retries;retry++){
   if(signal?.aborted)throw Error('请求已停止');onStage(q.stage+(retry?' · 自动重试 '+retry:''));const at=now!==undefined?new Date(now).toISOString():new Date().toISOString();
   try{const response=await fetcher(endpoint,{method:'POST',headers,body:JSON.stringify({query:q.query,max_results:singleRequest?10:5,search_depth:'basic',...(plan.domain?{include_domains:[plan.domain],include_domains_mode:'restrict'}:{})}),signal});
    if(!response.ok){const e=Error('HTTP '+response.status+(response.status===429?' · 共享来源限流，稍后重试':response.status===401||response.status===403?' · 来源访问受限':' · 来源暂时异常'));e.code=response.status;const ra=response.headers?.get('Retry-After');e.retryAfter=ra?retryAfterMs(ra):null;e.stop=[401,403,429].includes(response.status);throw e;}
    const data=await response.json();if(!Array.isArray(data.results))throw Error('来源返回格式无效');const rows=plan.watchUrl?data.results.filter(x=>canonical(x.url)===canonical(plan.watchUrl)):normalizeResults(data.results,effective,at,{allowListingSeed:acceptListingSeed});
    attempts.push({query:q.query,stage:q.stage,at,status:'成功',raw:data.results.length,retained:rows.length,searchUrl:effective.searchUrl});
    final={...data,effectivePlan:effective,attempts};if(rows.length||plan.watchUrl||singleRequest)return final;
    if(detailScope&&!detailQueued&&data.results.length&&data.results.some(isCatalogOrListingPage)){
     detailQueued=true;
     queries.push({query:`site:${detailScope} ${simplifiedQuery({...plan,terms:[]},evalAt)}`.trim(),stage:'商品详情页定向补查'});
    }
    break;
   }catch(e){attempts.push({query:q.query,stage:q.stage,at,status:'失败',message:e.message,code:e.code||null,searchUrl:effective.searchUrl});e.attempts=attempts;if(e.code===429&&retry<retries&&!signal?.aborted){const delay=e.retryAfter??(10000*(retry+1));if(delay<=30000){onStage('来源限流 · 冷却 '+Math.ceil(delay/1000)+' 秒后自动重试');await wait(delay,signal);continue;}e.message+='；来源要求较长冷却，已保存进度，请稍后继续';}if(e.stop||signal?.aborted||retry>=Math.min(1,retries))throw e;await wait(1200,signal);}
  }
 }
 return final;
}

