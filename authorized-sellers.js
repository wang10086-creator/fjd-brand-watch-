// Platform-scoped authorized dealer filter loaded from ./authorized-sellers.json.
// Shared by browser manual search, cloud scheduled search, and direct e-commerce
// detail discovery. Only suppresses verified authorized stores on their authorized
// platform; never filters unrelated platforms, cross-platform misuse, or partial names.

const DEFAULT_PLATFORM_META=Object.freeze({
 tmall:{label:'天猫',domains:['tmall.com','tmall.hk'],mirrorDomains:['taobao.com'],mirrorMarkers:['天猫','tmall']},
 'jd-cn':{label:'京东',domains:['jd.com','jd.hk'],mirrorDomains:[],mirrorMarkers:[]},
 taobao:{label:'淘宝',domains:['taobao.com'],mirrorDomains:[],mirrorMarkers:[]},
 '1688':{label:'1688 批发',domains:['1688.com'],mirrorDomains:[],mirrorMarkers:[]},
 pinduoduo:{label:'拼多多',domains:['pinduoduo.com'],mirrorDomains:[],mirrorMarkers:[]},
 'douyin-cn':{label:'抖音公开商品与商家',domains:['douyin.com'],mirrorDomains:[],mirrorMarkers:[]},
 'xiaohongshu-cn':{label:'小红书公开商家线索',domains:['xiaohongshu.com'],mirrorDomains:[],mirrorMarkers:[]},
 amazon:{label:'Amazon',domains:['amazon.com'],mirrorDomains:[],mirrorMarkers:[]},
 ebay:{label:'eBay',domains:['ebay.com'],mirrorDomains:[],mirrorMarkers:[]}
});

export const AUTHORIZED_SELLERS_FILE='authorized-sellers.json';

const compact=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff]+/g,'');
const cleanList=values=>[...new Set((Array.isArray(values)?values:[]).map(x=>String(x||'').trim()).filter(Boolean))];

function hostMatches(hostname,domain){
 const h=String(hostname||'').trim().toLowerCase().replace(/\.$/,'');
 const d=String(domain||'').trim().toLowerCase().replace(/\.$/,'');
 return Boolean(h&&d&&(h===d||h.endsWith('.'+d)));
}

function safeHost(rawUrl){
 if(typeof rawUrl!=='string'||!rawUrl.trim())return '';
 try{
  const u=new URL(rawUrl.trim());
  return ['http:','https:'].includes(u.protocol)?u.hostname.toLowerCase():'';
 }catch{return '';}
}

function safeDecode(raw){
 if(typeof raw!=='string'||!raw)return '';
 try{return decodeURIComponent(raw);}catch{return raw;}
}

function normalizeSellerUrlPattern(raw){
 const s=String(raw||'').trim().toLowerCase();
 if(!s)return '';
 try{
  const u=new URL(/^https?:\/\//.test(s)?s:'https://'+s);
  return (u.hostname+(u.pathname==='/'?'':u.pathname)).replace(/\/+$/,'');
 }catch{return s.replace(/^https?:\/\//,'').replace(/\/+$/,'');}
}

export function normalizeAuthorizedSellers(data){
 const rawList=Array.isArray(data)?data:Array.isArray(data?.sellers)?data.sellers:[];
 const rules=[];
 for(const entry of rawList){
  if(!entry||typeof entry!=='object'||entry.enabled===false)continue;
  const platform=String(entry.platform||'').trim().toLowerCase();
  const meta=DEFAULT_PLATFORM_META[platform]||{label:platform||'指定平台',domains:[],mirrorDomains:[],mirrorMarkers:[]};
  const sellerNames=cleanList(entry.sellerNames??(entry.sellerName?[entry.sellerName]:[]));
  const sellerUrls=cleanList(entry.sellerUrls).map(normalizeSellerUrlPattern).filter(Boolean);
  if(!sellerNames.length&&!sellerUrls.length)continue;
  const domains=cleanList(entry.domains?.length?entry.domains:meta.domains).map(d=>d.toLowerCase());
  if(!platform&&!domains.length)continue;
  const mirrorDomains=cleanList(entry.mirrorDomains!==undefined?entry.mirrorDomains:meta.mirrorDomains).map(d=>d.toLowerCase());
  const mirrorMarkers=cleanList(entry.mirrorMarkers!==undefined?entry.mirrorMarkers:meta.mirrorMarkers);
  const queryExclude=cleanList(entry.queryExclude!==undefined?entry.queryExclude:sellerNames.slice(0,1));
  const platformLabel=String(entry.platformLabel||meta.label||platform||domains[0]||'').trim();
  const primaryName=sellerNames[0]||sellerUrls[0];
  const id=String(entry.id||`${platform||domains[0]}-${primaryName}`).trim();
  const reason=String(entry.reason||`${platformLabel}平台授权经销商（${primaryName}）`).trim();
  rules.push(Object.freeze({
   id,
   platform,
   platformLabel,
   domains:Object.freeze(domains),
   mirrorDomains:Object.freeze(mirrorDomains),
   mirrorMarkers:Object.freeze(mirrorMarkers),
   sellerNames:Object.freeze(sellerNames),
   sellerUrls:Object.freeze(sellerUrls),
   queryExclude:Object.freeze(queryExclude),
   reason,
   note:String(entry.note||'').trim()
  }));
 }
 return Object.freeze(rules);
}

let activeRules=Object.freeze([]);

export function getAuthorizedSellers(){return activeRules;}

export function setAuthorizedSellers(data){
 activeRules=normalizeAuthorizedSellers(data);
 return activeRules;
}

export async function loadAuthorizedSellers({fetcher=typeof fetch==='function'?fetch:null,url=null}={}){
 if(typeof process!=='undefined'&&process.versions?.node&&!url){
  const {readFileSync}=await import('node:fs');
  const raw=JSON.parse(readFileSync(new URL('./'+AUTHORIZED_SELLERS_FILE,import.meta.url),'utf8'));
  return setAuthorizedSellers(raw);
 }
 if(typeof fetcher==='function'){
  const target=url||new URL('./'+AUTHORIZED_SELLERS_FILE,import.meta.url).href;
  const res=await fetcher(target,{cache:'no-cache'});
  if(!res?.ok)throw Error('授权经销商过滤文件加载失败 HTTP '+(res?.status||'unknown'));
  return setAuthorizedSellers(await res.json());
 }
 return activeRules;
}

// Synchronously load authorized-sellers.json on startup in Node.js (cloud/tests/CLI).
// Browser pages call loadAuthorizedSellers() during init() before building plans.
if(typeof process!=='undefined'&&process.versions?.node){
 const {readFileSync}=await import('node:fs');
 activeRules=normalizeAuthorizedSellers(JSON.parse(readFileSync(new URL('./'+AUTHORIZED_SELLERS_FILE,import.meta.url),'utf8')));
}

export function platformExcludedTerms(platformId,domain='',rules=activeRules){
 const terms=[];
 const p=String(platformId||'').trim().toLowerCase();
 for(const rule of rules||[]){
  const matchPlatform=Boolean(p&&rule.platform&&rule.platform===p);
  const matchDomain=Boolean(domain&&rule.domains.some(d=>hostMatches(domain,d)));
  if(matchPlatform||matchDomain){
   for(const term of rule.queryExclude)if(!terms.includes(term))terms.push(term);
  }
 }
 return terms;
}

function urlMatchesPattern(rawUrl,pattern){
 if(!rawUrl||!pattern)return false;
 try{
  const u=new URL(rawUrl.trim());
  if(!['http:','https:'].includes(u.protocol))return false;
  const target=(u.hostname.toLowerCase()+(u.pathname==='/'?'':u.pathname.toLowerCase())).replace(/\/+$/,'');
  return target===pattern||target.startsWith(pattern+'/')||target.startsWith(pattern+'?')||u.hostname.toLowerCase()===pattern||u.hostname.toLowerCase().endsWith('.'+pattern);
 }catch{return false;}
}

export function matchAuthorizedSeller(item,plan={},rules=activeRules){
 if(!item||typeof item!=='object'||!(rules||[]).length)return null;
 const host=safeHost(item.finalUrl||item.url)||String(plan?.domain||'').trim().toLowerCase();
 const platform=String(item.platform||plan?.platform||'').trim().toLowerCase();
 const urlFields=[item.finalUrl,item.url,item.sellerUrl,item.marketEvidence?.sellerUrl].filter(u=>typeof u==='string'&&u.trim());
 const sellerFields=[
  item.sellerName,
  item.seller,
  item.shop,
  item.merchant,
  item.marketEvidence?.sellerName,
  safeDecode(item.sellerUrl||''),
  safeDecode(item.marketEvidence?.sellerUrl||'')
 ].filter(Boolean);
 const textFields=[
  ...sellerFields,
  item.title,
  item.pageTitle,
  item.content,
  item.snippet,
  item.marketEvidence?.excerpt,
  safeDecode(item.finalUrl||''),
  safeDecode(item.url||'')
 ].filter(Boolean);
 if(!textFields.length&&!urlFields.length)return null;
 const sellerJoined=compact(sellerFields.join(' '));
 const textJoined=compact(textFields.join(' '));

 for(const rule of rules){
  const directDomain=Boolean(host&&rule.domains.some(d=>hostMatches(host,d)));
  const directPlatform=Boolean(platform&&rule.platform&&platform===rule.platform&&(!host||directDomain));
  const mirrorDomain=Boolean(host&&rule.mirrorDomains.some(d=>hostMatches(host,d)));
  if(!directDomain&&!directPlatform&&!mirrorDomain)continue;

  const matchedByUrl=Boolean(rule.sellerUrls.length&&urlFields.some(u=>rule.sellerUrls.some(pat=>urlMatchesPattern(u,pat))));
  const names=rule.sellerNames.map(compact);
  const matchedInSeller=Boolean(sellerJoined&&names.some(n=>sellerJoined.includes(n)));
  const matchedInText=names.some(n=>textJoined.includes(n));
  if(!matchedByUrl&&!matchedInSeller&&!matchedInText)continue;

  if(mirrorDomain&&!directDomain&&!directPlatform){
   const hasMirrorMarker=rule.mirrorMarkers.some(m=>textJoined.includes(compact(m)));
   if(!matchedByUrl&&!matchedInSeller&&!hasMirrorMarker)continue;
  }

  return {
   id:rule.id,
   platform:rule.platform,
   platformLabel:rule.platformLabel,
   sellerName:rule.sellerNames[0]||rule.sellerUrls[0],
   reason:rule.reason
  };
 }
 return null;
}

export function isAuthorizedSeller(item,plan={},rules=activeRules){
 return Boolean(matchAuthorizedSeller(item,plan,rules));
}
