// Decode only documented search result wrappers, without following redirects.
export function searchResultUrl(raw){
 const u=new URL(raw);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('unsafe-link');
 let target=null;
 if(['bing.com','www.bing.com'].includes(u.hostname)&&u.pathname==='/ck/a'){
  const encoded=u.searchParams.get('u');if(!encoded?.startsWith('a1')||!/^a1[A-Za-z0-9_-]+={0,2}$/.test(encoded))throw Error('wrapper-unverified');
  try{target=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(encoded.slice(2).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)))}catch{throw Error('wrapper-unverified')}
 }else if(['duckduckgo.com','www.duckduckgo.com'].includes(u.hostname)&&u.pathname==='/l/')target=u.searchParams.get('uddg');
 else if(['bing.com','www.bing.com','duckduckgo.com','www.duckduckgo.com'].includes(u.hostname))throw Error('wrapper-unverified');
 const v=target?new URL(target):u;if(!['http:','https:'].includes(v.protocol)||v.username||v.password||['bing.com','www.bing.com','duckduckgo.com','www.duckduckgo.com'].includes(v.hostname))throw Error('unsafe-link');
 return v.href;
}
export function inTarget(url,domain){try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&(!domain||u.hostname===domain.toLowerCase()||u.hostname.endsWith('.'+domain.toLowerCase()))}catch{return false}}

const AGGREGATION_TITLE_RE=/(?:阿里巴巴商[務务]搜索|Top\s+\d+件.*(?:淘宝|天猫)|-\s*\d+\s+Listings\s*\||商品信息聚合专区|批发厂家-厂家比价|海量高清.*圖片)/i;

// Conservative classifier for confirmed multi-product menu, search, pic-grid,
// category, brand-aggregation, or directory URLs (e.g. tw.1688.com/pic/...).
// Returns a short reason code if the URL/title is unambiguously a listing page,
// or null for single-product detail pages, dealer product pages, and uncertain URLs.
export function classifyListingUrl(rawUrl,title=''){
 if(typeof rawUrl!=='string'||!rawUrl.trim())return null;
 let u;
 try{u=new URL(rawUrl.trim());}catch{return null;}
 if(!['http:','https:'].includes(u.protocol))return null;
 const host=u.hostname.toLowerCase();
 const pl=(u.pathname||'/').toLowerCase();
 const text=String(title||'').trim();
 const matchHost=base=>host===base||host.endsWith('.'+base);

 if(matchHost('1688.com')){
  if(host.startsWith('s.')||/^\/(?:pic|pics|kq|selloffer|offer_search|page\/offerlist|winport)(?:\/|$)/.test(pl))return '1688-catalog-or-pic';
 }
 if(matchHost('jd.com')){
  if(host.startsWith('search.')||host.startsWith('list.')||/^\/(?:hprm|jiage|hotitem|cppf|pinpai|phb|tuijian|paiming|search|list)(?:\/|$)/.test(pl))return 'jd-aggregation-page';
 }
 if(matchHost('taobao.com')||matchHost('tmall.com')){
  if(host.startsWith('s.')||host.startsWith('list.')||host.startsWith('guangtao.')||/^\/list\/product(?:\/|$)/.test(pl)||(host.endsWith('.world.taobao.com')&&pl.startsWith('/product/')))return 'taobao-aggregation-page';
 }
 if(host==='b2b.baidu.com'){
  if(/^\/(?:m\/)?(?:clist|zhuanti|s|search)(?:\/|$)/.test(pl))return 'aicaigou-aggregation-page';
 }
 if(matchHost('alibaba.com')){
  if(/^\/(?:showroom|supplier|suppliers|buyingguides|trade\/search|products)(?:\/|$)/.test(pl)||(host==='electronics.alibaba.com'&&pl.startsWith('/product/'))||(host.endsWith('.en.alibaba.com')&&(pl===''||pl==='/')))return 'alibaba-catalog-or-guide';
 }
 if(matchHost('indiamart.com')){
  if(host.startsWith('dir.')||/^\/(?:impcat|search\.mp)(?:\/|$)/.test(pl))return 'indiamart-directory';
 }
 if(matchHost('tractorhouse.com')||matchHost('auctiontime.com')){
  if(pl.startsWith('/listings/'))return 'plural-listings-page';
 }
 if(host.startsWith('emag.')||host.includes('.emag.')){
  if(/^\/(?:brands|search)(?:\/|$)/.test(pl)||pl.includes('/filter/')||pl.endsWith('/c'))return 'emag-brand-or-filter-list';
 }
 if(matchHost('rakuten.co.jp')||matchHost('rakuten.com')){
  if(host.startsWith('search.')||/^\/[^/]+\/c(?:\/|$)/.test(pl))return 'rakuten-search-or-category';
 }
 if(matchHost('ruten.com.tw')&&pl.startsWith('/search/'))return 'ruten-search';
 if(matchHost('douyin.com')&&pl.startsWith('/search/'))return 'douyin-search';
 if(host.startsWith('ebay.')||host.includes('.ebay.')){
  if(/^\/(?:shop|sch|b)(?:\/|$)/.test(pl))return 'ebay-search-or-category';
 }
 if(matchHost('kleinanzeigen.de')){
  if(pl.startsWith('/s-')&&!pl.startsWith('/s-anzeige/'))return 'kleinanzeigen-search-or-category';
 }
 if(host.startsWith('agriaffaires.')||host.includes('.agriaffaires.')){
  if(pl.startsWith('/pros/list/')||/^\/(?:occasion|neuf|usado|nuevo|used|gebraucht)\/[^/]+\/\d+-[^/]+\.html$/.test(pl))return 'agriaffaires-list-or-directory';
 }
 if(matchHost('agroline.com')||host.includes('.machineryline.')||host.startsWith('machineryline.')){
  if(/--c\d+/.test(pl)||(/^\/[a-z0-9_-]+\/?$/.test(pl)&&!pl.startsWith('/-/')))return 'agroline-category-or-shop';
 }
 if(matchHost('landwirt.com')){
  if(host==='static.landwirt.com'&&pl.endsWith('.pdf'))return 'landwirt-static-pdf-brochure';
  if(!pl.includes('/detail/')&&/^\/(?:[a-z]{2}\/)?(?:brand-|kategorie-|traktorzubehoer\/|dodatna-oprema-|direktvermarktung\/|accesorii-tractoare\/|gebrauchtmaschinen\/)/.test(pl))return 'landwirt-category-or-brand';
 }
 if(matchHost('bazar.bg')&&pl.startsWith('/obiavi/'))return 'bazar-category-list';
 if(matchHost('ss.lv')&&!pl.startsWith('/msg/')&&(/(?:^|\/)today-\d+(?:\/|$)/.test(pl)||/\/page\d+\.html$/.test(pl)))return 'ss-category-list';
 if(matchHost('technikboerse.com')){
  if(/^\/(?:[a-z]{2}\/)?(?:gebraucht|marke|haendler)(?:\/|$)/.test(pl))return 'technikboerse-list-or-dealer';
 }
 if(matchHost('blocket.se')||matchHost('finn.no')){
  if(/(?:^|\/)search(?:\/|$)/.test(pl)||pl.startsWith('/annonser/'))return 'nordic-search-list';
 }
 if(host.startsWith('olx.')||host.includes('.olx.')||host.startsWith('lalafo.')||host.includes('.lalafo.')){
  if(/\/q-[^/]+/.test(pl))return 'classifieds-search-query';
 }
 if(matchHost('avito.ru')&&pl.includes('-asgbag'))return 'avito-category-list';
 if((host.startsWith('bazos.')||host.includes('.bazos.'))&&pl.startsWith('/inzeraty/'))return 'bazos-plural-listings';
 if(matchHost('wallapop.com')&&!pl.startsWith('/item/')&&/^\/(?:muebles-deco-y-jardin|motor-y-accesorios|tecnologia-electronica|search|app\/search)(?:\/|$)/.test(pl))return 'wallapop-category-list';
 if((host.startsWith('agrofy.')||host.includes('.agrofy.'))&&!/(?:-\d{5,}(?:\/|$)|\/p\/)/.test(pl)&&/^\/(?:banderilleros-satelitales|pilotos-automaticos|tractores|cosechadoras|sembradoras|pulverizadoras|maquinaria-agricola|agricultura-de-precision)(?:\/|$)/.test(pl))return 'agrofy-category-list';
 if(matchHost('imexbb.com')&&pl.startsWith('/sell-leads/'))return 'imexbb-category-list';
 if(matchHost('kompass.com')&&pl.startsWith('/z/'))return 'kompass-directory';
 if(matchHost('agroads.com.ar')&&pl.startsWith('/seccion.asp'))return 'agroads-category';
 if(matchHost('mascus.com')&&/^\/[^/]+\/[^/]+\/[a-z]{2,4}\/?$/.test(pl))return 'mascus-category-list';
 if(matchHost('nongjitong.com')&&/^\/company\/[^/]+(?:\/product\.html|\/?)$/.test(pl))return 'nongjitong-company-catalog';
 if(matchHost('nongjx.com')&&/^\/st\d+\/?$/.test(pl))return 'nongjx-shop-home';

 // Generic e-commerce collection/category/search pages (preserves /product/<slug>, /products/<slug>, /shop/<slug>).
 if(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?collections\/[^/]+\/?$/.test(pl))return 'shopify-collection-list';
 if(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:product-category|categories|search-results|search_result)(?:\/|$)/.test(pl))return 'generic-search-or-category-page';
 if(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?search\/?$/.test(pl))return 'generic-search-page';

 // Title fallback only when the URL has no explicit single-item detail segment.
 const hasDetailSegment=/\/(?:detail|proddetail|product-detail|offer|land|s-anzeige|itm|dp|ip|item|produkt|termek|pd)\//i.test(pl);
 if(!hasDetailSegment&&text&&AGGREGATION_TITLE_RE.test(text))return 'aggregation-title';
 return null;
}

export function isCatalogOrListingPage(item){
 if(typeof item==='string')return Boolean(classifyListingUrl(item,''));
 return Boolean(classifyListingUrl(item?.url,item?.title));
}

const DETAIL_SCOPES=Object.freeze({
 '1688.com':'detail.1688.com',
 'jd.com':'item.jd.com',
 'alibaba.com':'alibaba.com/product-detail',
 'indiamart.com':'indiamart.com/proddetail',
 'b2b.baidu.com':'b2b.baidu.com/land',
 'tractorhouse.com':'tractorhouse.com/listing',
 'auctiontime.com':'auctiontime.com/listing',
 'kleinanzeigen.de':'kleinanzeigen.de/s-anzeige',
 'landwirt.com':'landwirt.com/detail',
 'wallapop.com':'wallapop.com/item',
 'olx.pl':'olx.pl/d/oferta',
 'olx.ua':'olx.ua/d/obyavlenie',
 'blocket.se':'blocket.se/mobility/item',
 'finn.no':'finn.no/recommerce/forsale/item',
 'bazos.sk':'bazos.sk/inzerat',
 'bazos.cz':'bazos.cz/inzerat'
});

export function detailScopeForDomain(domain){
 const d=String(domain||'').trim().toLowerCase().replace(/^www\./,'');
 if(!d)return '';
 if(DETAIL_SCOPES[d])return DETAIL_SCOPES[d];
 if(d.startsWith('ebay.'))return `${d}/itm`;
 return '';
}
