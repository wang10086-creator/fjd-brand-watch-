// High-precision cross-variant listing identity helper shared by browser manual
// search, cloud scheduled search, and downstream Feishu table deduplication.
//
// Design invariants:
// 1. Never replaces canonical(url) for already-persisted historical keys, so
//    historic observations, reviews, checksums, and source_id remain byte-stable.
// 2. Only extracts verified platform-unique listing IDs (never fuzzy title matching),
//    and preserves country/variant boundaries (e.g. OLX country TLDs, Amazon/eBay
//    regional domains, Taobao/Tmall skuId, JD ?sku= variants).
// 3. Resolves cross-locale (/en/ vs /fr/ vs /cs/), mobile (m. vs www.), tracking
//    query noise, and Landwirt static PDF brochures back to the original listing.

function safeParsedUrl(rawUrl){
 if(typeof rawUrl!=='string'||!rawUrl.trim())return null;
 try{
  const u=new URL(rawUrl.trim());
  return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u:null;
 }catch{return null;}
}

const stripSubdomain=host=>host.replace(/^(?:www|m|mobile)\./i,'');
const isPdfAttachmentUrl=rawUrl=>{
 const u=safeParsedUrl(rawUrl);
 return Boolean(u&&/\.pdf$/i.test(u.pathname||''));
};

export function listingIdentity(rawUrl){
 const u=safeParsedUrl(rawUrl);
 if(!u)return null;
 const host=u.hostname.toLowerCase();
 const baseHost=stripSubdomain(host);
 const path=u.pathname||'';
 const pl=path.toLowerCase();
 const matchHost=domain=>host===domain||host.endsWith('.'+domain);

 // 1. Landwirt: HTML detail across all locale prefixes (/en/, /fr/, /cs/, /it/, /sr/, /sl/, none)
 //    AND static.landwirt.com auto-generated PDF brochures for the same listing ID.
 if(matchHost('landwirt.com')){
  const detail=pl.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?detail\/[^/]+-(\d{4,})\/?$/);
  if(detail)return `landwirt.com:${detail[1]}`;
  if(host==='static.landwirt.com'){
   const pdf=pl.match(/^\/\d+\/(\d{4,})\/lw\1(?:_[a-z]{2})?\.pdf$/)||pl.match(/\/(\d{5,})\/[^/]*\1[^/]*\.pdf$/);
   if(pdf)return `landwirt.com:${pdf[1]}`;
  }
  return null;
 }

 // 2. OLX regional sites (olx.ua, olx.pl, olx.ro, olx.bg, olx.pt, olx.kz, olx.uz, olx.ba, olx.com.br, ...):
 //    preserve exact country domain and case-sensitive base62 ad ID (IDxxxxx).
 if(/^olx\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(baseHost)){
  const olxAd=path.match(/^\/d\/(?:[a-z]{2}\/)?(?:obyavlenie|oferta|anuncio|ad)\/[^/]+-(ID[A-Za-z0-9]{4,})\.html\/?$/);
  if(olxAd)return `${baseHost}:${olxAd[1]}`;
  return null;
 }

 // 3. IndiaMART product detail (www. vs m.)
 if(matchHost('indiamart.com')){
  const prod=pl.match(/^\/proddetail\/[^/]+-(\d{6,})\.html\/?$/);
  if(prod)return `indiamart.com:${prod[1]}`;
  return null;
 }

 // 4. Agroline / Machineryline single-item sale pages (strip locale subdomain/prefix & UI modal query params)
 if(matchHost('agroline.com')||/(?:^|\.)machineryline\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(host)){
  const sale=pl.match(/^\/(?:[a-z]{2}\/)?-\/sale\/.+--(\d{10,})\/?$/);
  if(sale){
   const root=matchHost('agroline.com')?'agroline.com':host.replace(/^(?:[a-z]{2,3}\.)*(machineryline\.[a-z]{2,3}(?:\.[a-z]{2})?)$/,'$1');
   return `${root}:${sale[1]}`;
  }
  return null;
 }

 // 5. Technikboerse single-machine detail pages across locale prefixes
 if(matchHost('technikboerse.com')){
  const m=pl.match(/^\/(?:[a-z]{2}\/)?(?:view\/gebrauchtmaschine\/[^/]+\/|detail\/[^/]*?-)(\d{5,})(?:\/|\.html)?$/);
  if(m)return `technikboerse.com:${m[1]}`;
  return null;
 }

 // 6. Tradera item pages across locale prefixes (/da/, /en/, /fi/, /de/, /no/, none):
 //    path is /item/<categoryId>/<itemId>/<slug>; identity is strictly <itemId>.
 if(matchHost('tradera.com')){
  const item=pl.match(/^\/(?:[a-z]{2}\/)?item\/\d+\/(\d{5,})(?:\/|$)/);
  if(item)return `tradera.com:${item[1]}`;
  return null;
 }

 // 7. Kleinanzeigen single ad (www. vs m. & slug changes)
 if(matchHost('kleinanzeigen.de')){
  const ad=pl.match(/^\/s-anzeige\/[^/]+\/(\d{7,})-\d+-\d+\/?$/);
  if(ad)return `kleinanzeigen.de:${ad[1]}`;
  return null;
 }

 // 8. eBay regional single item (scoped per regional ebay.<tld>)
 if(/^ebay\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(baseHost)){
  const itm=pl.match(/^\/itm\/(?:[^/]+\/)?(\d{9,14})(?:\/|$)/);
  if(itm)return `${baseHost}:${itm[1]}`;
  return null;
 }

 // 9. Amazon regional single ASIN (scoped per regional amazon.<tld>)
 if(/^amazon\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(baseHost)){
  const asin=path.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/i);
  if(asin)return `${baseHost}:${asin[1].toUpperCase()}`;
  return null;
 }

 // 10. 1688 single offer (detail.1688.com vs m.1688.com)
 if(matchHost('1688.com')){
  const offer=pl.match(/^\/offer\/(\d{8,})\.html\/?$/);
  if(offer)return `1688.com:${offer[1]}`;
  return null;
 }

 // 11. Alibaba international product detail across language subdomains (www., m., german., french., ...)
 if(matchHost('alibaba.com')){
  const prod=pl.match(/^\/product-detail\/[^/]*?_(\d{8,})\.html\/?$/);
  if(prod)return `alibaba.com:${prod[1]}`;
  return null;
 }

 // 12. Tmall / Taobao item detail (preserve skuId variant if specified)
 if((host==='detail.tmall.com'||host==='detail.m.tmall.com')&&pl==='/item.htm'){
  const id=u.searchParams.get('id'),sku=u.searchParams.get('skuId')||u.searchParams.get('skuid');
  if(/^\d{6,}$/.test(id||''))return `tmall.com:${id}${sku?':sku='+sku:''}`;
  return null;
 }
 if((host==='item.taobao.com'&&pl==='/item.htm')||(host==='h5.m.taobao.com'&&pl==='/awp/core/detail.htm')){
  const id=u.searchParams.get('id'),sku=u.searchParams.get('skuId')||u.searchParams.get('skuid');
  if(/^\d{6,}$/.test(id||''))return `taobao.com:${id}${sku?':sku='+sku:''}`;
  return null;
 }

 // 13. Wallapop single item across country subdomains (es., it., uk., fr., www.)
 if(matchHost('wallapop.com')){
  const item=pl.match(/^\/item\/[^/]+-(\d{7,})\/?$/);
  if(item)return `wallapop.com:${item[1]}`;
  return null;
 }

 // 14. Avito single item detail (strictly excludes -ASgBAg category pages)
 if(matchHost('avito.ru')&&!pl.includes('-asgbag')){
  const item=pl.match(/^\/[^/]+\/[^/]+\/[^/]+_(\d{8,})\/?$/);
  if(item)return `avito.ru:${item[1]}`;
  return null;
 }

 // 15. TractorHouse / AuctionTime single listing
 if(matchHost('tractorhouse.com')||matchHost('auctiontime.com')){
  const listing=pl.match(/^\/listing\/(?:for-sale|upcoming-auctions)\/(\d{6,})(?:\/|$)/);
  if(listing)return `${baseHost}:${listing[1]}`;
  return null;
 }

 // 16. Bazar.bg single listing (not plural /obiavi/ category pages)
 if(matchHost('bazar.bg')){
  const ad=pl.match(/^\/obiava-(\d{6,})(?:\/|$)/);
  if(ad)return `bazar.bg:${ad[1]}`;
  return null;
 }

 // 17. SS.lv single item message across m./www. and /ru/ vs /lv/
 if(matchHost('ss.lv')){
  const msg=path.match(/^\/msg\/(?:[a-z]{2}\/)?.+\/([A-Za-z0-9]{6,})\.html\/?$/);
  if(msg)return `ss.lv:${msg[1]}`;
  return null;
 }

 // 18. Apple App Store app page across ?platform=watch/ipad/iphone and ?l= locale params
 if(host==='apps.apple.com'){
  const app=pl.match(/^\/(?:[a-z]{2}\/)?app\/[^/]+\/id(\d{6,})\/?$/);
  if(app)return `apps.apple.com:${app[1]}`;
  return null;
 }

 return null;
}

function rowAnchorRank(entry){
 const hasReview=Boolean(
  entry.reviewedAt||
  (entry.status&&entry.status!=='pending')||
  (entry.reviewWorkflow?.rounds?.length>0)||
  (entry.reviewWorkflow?.stage&&entry.reviewWorkflow.stage!=='initial')
 );
 const pdf=isPdfAttachmentUrl(entry.url);
 const host=safeParsedUrl(entry.url)?.hostname?.toLowerCase()||'';
 const mobile=/^(?:m|mobile)\./.test(host);
 const ts=Date.parse(entry.firstSeen||entry.firstKnownAt||entry.checkedAt||entry.at||'')||Number.MAX_SAFE_INTEGER;
 return {pdf:pdf?1:0,noReview:hasReview?0:1,ts,mobile:mobile?1:0,url:entry.url||''};
}

function isBetterAnchor(candidate,current){
 if(!current)return true;
 const a=rowAnchorRank(candidate),b=rowAnchorRank(current);
 if(a.pdf!==b.pdf)return a.pdf<b.pdf;
 if(a.noReview!==b.noReview)return a.noReview<b.noReview;
 if(a.ts!==b.ts)return a.ts<b.ts;
 if(a.mobile!==b.mobile)return a.mobile<b.mobile;
 return a.url.localeCompare(b.url)<0;
}

// Build a deterministic map: listingIdentity -> primary anchor {key, url, row, known}
// Prefer non-PDF HTML detail > reviewed > earliest firstSeen > desktop URL.
export function buildListingIdentityIndex(existingRows=[],knownMap={},canonicalFn=x=>x){
 const index=new Map();
 const consider=(url,meta)=>{
  const lid=listingIdentity(url);
  if(!lid)return;
  const key=canonicalFn(url);
  if(!key)return;
  const entry={...meta,key,url,listingIdentity:lid};
  if(isBetterAnchor(entry,index.get(lid)))index.set(lid,entry);
 };
 for(const row of existingRows||[]){
  if(!row?.url)continue;
  consider(row.url,{
   row,
   reviewedAt:row.reviewedAt||null,
   status:row.status||null,
   reviewWorkflow:row.reviewWorkflow||null,
   firstSeen:row.firstSeen||row.checkedAt||null,
   checkedAt:row.checkedAt||null
  });
 }
 for(const [key,known] of Object.entries(knownMap||{})){
  const url=known?.snapshot?.url||key;
  if(!url)continue;
  consider(url,{
   known,
   firstKnownAt:known?.firstKnownAt||known?.at||null,
   at:known?.at||null
  });
 }
 return index;
}

// Collapse incoming search/discovery rows that represent the same listingIdentity
// as an existing lead (preserving the existing lead's canonical URL) or another
// incoming row in the same batch (preferring HTML desktop URLs over mobile/PDFs).
export function canonicalizeIncomingRows(incomingRows=[],existingRows=[],knownMap={},canonicalFn=x=>x){
 const exactKnown=new Set();
 for(const r of existingRows||[]){const k=r?.url?canonicalFn(r.url):'';if(k)exactKnown.add(k);}
 for(const k of Object.keys(knownMap||{}))if(k)exactKnown.add(k);

 const existingById=buildListingIdentityIndex(existingRows,knownMap,canonicalFn);
 const batchByKey=new Map();
 const batchById=new Map();
 const out=[];

 for(const raw of incomingRows||[]){
  if(!raw?.url)continue;
  const exactKey=canonicalFn(raw.url);
  if(!exactKey)continue;
  const lid=listingIdentity(raw.url);
  let targetUrl=raw.url;
  let targetKey=exactKey;
  let variantUrl=null;

  if(!exactKnown.has(exactKey)&&lid){
   const anchor=existingById.get(lid);
   if(anchor){
    targetUrl=anchor.url;
    targetKey=anchor.key;
    variantUrl=raw.url!==anchor.url?raw.url:null;
   }else if(batchById.has(lid)){
    const prev=batchById.get(lid);
    if(isBetterAnchor(raw,prev)){
     // Upgrade batch representative to cleaner URL (e.g. desktop HTML over mobile/PDF)
     const oldUrl=prev.url;
     prev.url=raw.url;
     prev.alternateUrls=[...new Set([...(prev.alternateUrls||[]),oldUrl])].filter(u=>u!==prev.url).slice(0,20);
     prev.keywords=[...new Set([...(prev.keywords||[]),...(raw.keywords||[])])];
    }else{
     prev.alternateUrls=[...new Set([...(prev.alternateUrls||[]),raw.url])].filter(u=>u!==prev.url).slice(0,20);
     prev.keywords=[...new Set([...(prev.keywords||[]),...(raw.keywords||[])])];
    }
    continue;
   }
  }

  const existingInBatch=batchByKey.get(targetKey);
  if(existingInBatch){
   if(variantUrl)existingInBatch.alternateUrls=[...new Set([...(existingInBatch.alternateUrls||[]),variantUrl])].filter(u=>u!==existingInBatch.url).slice(0,20);
   existingInBatch.keywords=[...new Set([...(existingInBatch.keywords||[]),...(raw.keywords||[])])];
   continue;
  }

  const normalized={
   ...raw,
   url:targetUrl,
   ...(variantUrl?{alternateUrls:[...new Set([...(raw.alternateUrls||[]),variantUrl])].filter(u=>u!==targetUrl).slice(0,20)}:{})
  };
  batchByKey.set(targetKey,normalized);
  if(lid&&!batchById.has(lid))batchById.set(lid,normalized);
  out.push(normalized);
 }
 return out;
}
