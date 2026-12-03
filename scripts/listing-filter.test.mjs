import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyListingUrl,isCatalogOrListingPage,detailScopeForDomain} from '../search-links.js';
import {buildPlans,defaults,normalizeResults} from '../model.js';
import {searchPlan} from '../search-engine.js';
import {cloudSearch} from '../cloud/search.mjs';

test('rejects confirmed multi-product menu, pic-grid, search, category, and directory URLs including 20261203-005',()=>{
 const catalogSamples=[
  ['http://tw.1688.com/pic/-CAD6C9A8C3E8D2C7.html','手掃描儀圖片 - 阿里巴巴商務搜索','1688-catalog-or-pic'],
  ['https://s.1688.com/kq/-BCA4B9E2C5CCC3BAD2C7.html','【激光盘煤仪】批发_阿里巴巴','1688-catalog-or-pic'],
  ['https://www.jd.com/hprm/670455e6da364574ce3.html','脉冲式三维激光扫描仪 - 京东','jd-aggregation-page'],
  ['https://www.jd.com/jiage/12473dc84b55909f3cc48.html','三维激光扫描仪价格报价行情 - 京东','jd-aggregation-page'],
  ['https://www.taobao.com/list/product/%E6%89%8B%E6%8C%81%E6%89%AB%E6%8F%8F%E4%BB%AAslam.htm','手持扫描仪slam - Top 100件','taobao-aggregation-page'],
  ['https://au.world.taobao.com/product/%E4%B8%89%E7%BB%B4%E9%9B%B7%E8%BE%BE.htm','three-dimensional radar laser scanner','taobao-aggregation-page'],
  ['https://b2b.baidu.com/m/clist/FAAD70150431?utype=11','3d管网-批发厂家-厂家比价','aicaigou-aggregation-page'],
  ['https://b2b.baidu.com/zhuanti/7e2874671f0e_1&utype=11','丰疆智能收割机怎么样-聚合专区','aicaigou-aggregation-page'],
  ['https://www.alibaba.com/showroom/handheld-lidar-mapping.html','Shop Online Handheld LiDAR Mapping','alibaba-catalog-or-guide'],
  ['https://www.alibaba.com/supplier/lidar-survey-supplier.html','Buy Lidar Survey Supplier','alibaba-catalog-or-guide'],
  ['https://dir.indiamart.com/impcat/lidar-sensor.html','LiDAR Sensor Wholesalers','indiamart-directory'],
  ['https://www.tractorhouse.com/listings/for-sale/fj-dynamics/farm-equipment','FJ DYNAMICS Farm Equipment For Sale - 16 Listings | TractorHouse.com','plural-listings-page'],
  ['https://www.auctiontime.com/listings/upcoming-auctions/precision-ag/1244','Precision Ag At Online Auctions','plural-listings-page'],
  ['https://www.emag.hu/brands/brand/fj-dynamics','FJ DYNAMICS termékek','emag-brand-or-filter-list'],
  ['https://www.emag.hu/funyiro-gepek/filter/kerekek-tipusa-f7480/c','Fűnyíró','emag-brand-or-filter-list'],
  ['https://item.rakuten.co.jp/iwasa472000/c/0000000498','カテゴリ一覧','rakuten-search-or-category'],
  ['https://search.rakuten.co.jp/search/mall/test/209401','楽天市場','rakuten-search-or-category'],
  ['https://www.ruten.com.tw/search/%E5%85%A7%E9%98%BB','人氣推薦','ruten-search'],
  ['https://www.douyin.com/search/%E4%B8%B0%E7%96%86%E6%99%BA%E8%83%BD','抖音搜索','douyin-search'],
  ['https://www.ebay.com/shop/lidar-mapping?_nkw=lidar+mapping','Lidar Mapping | eBay','ebay-search-or-category'],
  ['https://www.kleinanzeigen.de/s-traktor-gps/k0','Traktor Gps','kleinanzeigen-search-or-category'],
  ['https://www.kleinanzeigen.de/s-sport-camping/ballsport/c230l17015+sport_camping.art_s:ballsport','Ballsport','kleinanzeigen-search-or-category'],
  ['https://www.agriaffaires.net/pros/list/1-polonia_%C5%82odzkie/a-concesionario-distribuidor/sveaverken.html','Concesionario / Distribuidor Sveaverken','agriaffaires-list-or-directory'],
  ['https://www.agriaffaires.com/occasion/materiel-elevage-autre/1-france_bourgogne-franche-comte.html','Matériel occasion','agriaffaires-list-or-directory'],
  ['https://agroline.com/-/GPS-land-leveling-systems--c5329','GPS land leveling systems','agroline-category-or-shop'],
  ['https://www.landwirt.com/en/brand-fjdynamics','FJDynamics','landwirt-category-or-brand'],
  ['https://www.technikboerse.com/gebraucht/lenksystem-2897/fjdynamics-30380','FJDynamics Lenksystem','technikboerse-list-or-dealer'],
  ['https://www.blocket.se/mobility/search/b2b/agriculturetools?q=autostyrning','autostyrning','nordic-search-list'],
  ['https://www.finn.no/recommerce/forsale/search?product_category=2.90.82.344','GPS | FINN','nordic-search-list'],
  ['https://www.olx.pl/rolnictwo/q-nawigacja-rolnicza-rtk','OLX.pl','classifieds-search-query'],
  ['https://www.avito.ru/ivanovo/zapchasti_i_aksessuary/gps-navigatory-ASgBAgICAUQKKg?cd=1','Авито','avito-category-list'],
  ['https://stroje.bazos.sk/inzeraty/mini-traktor','Bazoš.sk','bazos-plural-listings'],
  ['https://www.agrofy.com.ar/pilotos-automaticos/fjdynamics','Agrofy','agrofy-category-list'],
  ['https://rippingitoutdoors.com/collections/sveaverken','Sveaverken – Ripping It Outdoors','shopify-collection-list']
 ];
 for(const [url,title,expected] of catalogSamples){
  assert.equal(classifyListingUrl(url,title),expected,`expected ${expected} for ${url}`);
  assert.equal(isCatalogOrListingPage({url,title}),true);
 }
});

test('preserves genuine single-product detail pages, dealer product pages, and posts with zero false positives',()=>{
 const detailSamples=[
  ['https://detail.1688.com/offer/812345678901.html','丰疆智能 FJD Trion P2 手持三维激光扫描仪'],
  ['https://item.jd.com/10230443820762.html','丰疆智能 P2 手持激光三维扫描仪'],
  ['https://item.m.jd.com/product/10211120060983.html','丰疆智能 P2 激光三维扫描仪'],
  ['https://www.taobao.com/list/item/RnlJR0ZhWVZ6U1Z3a2hHazRtVUNXUT09.htm','丰疆P2激光三维扫描仪'],
  ['https://b2b.baidu.com/land/32732c79a2739a523846f0aef92974ca','丰疆智能P1三维激光扫描仪'],
  ['https://www.alibaba.com/product-detail/FJD-Trion-P2-LiDAR-3D-Handheld_1601698914324.html','FJD Trion P2 LiDAR'],
  ['https://www.indiamart.com/proddetail/fjd-trion-p2-handheld-lidar-3d-scanner-2858267013991.html','FJD Trion P2'],
  ['https://www.indiamart.com/jastradingcorp/fjd-lidar-scanner.html','FJD Lidar Scanner'],
  ['https://www.tractorhouse.com/listing/for-sale/234567890/fjdynamics-at2','FJDynamics AT2'],
  ['https://www.emag.hu/fjdynamics-hordozhato-napelem-120w/pd/DQCJH5MBM','FJDynamics 120W'],
  ['https://item.rakuten.co.jp/iwasa472000/617001000/','FJDynamics FR4000'],
  ['https://www.kleinanzeigen.de/s-anzeige/fj-dynamics-at2-rtk-lenksystem/3025268448-276-6878','FJ Dynamics AT2'],
  ['https://www.agriaffaires.net/usado/agricultura-precision/46696660/autoguidage-sveaverken.html','Autoguidage Sveaverken'],
  ['https://agroline.com/-/sale/GPS-land-leveling-systems/FJDynamics-AT2--25082011265976937400','FJDynamics AT2'],
  ['https://www.landwirt.com/detail/fjdynamics-at2-max-7570228','FJDynamics AT2 MAX'],
  ['https://www.blocket.se/mobility/item/23939047','FJ Dynamics AG1'],
  ['https://www.finn.no/recommerce/forsale/item/470018348','FJDynamics AT2 Lite'],
  ['https://olx.pl/d/oferta/nawigacja-rolnicza-fjdynamics-at2-CID757-ID12YeJX.html','FJDynamics AT2'],
  ['https://stroje.bazos.sk/inzerat/194866812/autopilot-navigacia.php','Autopilot navigacia'],
  ['https://es.wallapop.com/item/robot-cortacesped-sveaverken-blix-nuevo-1265384509','Sveaverken BLIX'],
  ['https://harpersurveying.com/shop/fjd-trion-p1','FJD Trion P1'],
  ['https://rippingitoutdoors.com/products/fjdynamics-auto-steer-system-model-at2-lite','FJDynamics AT2 Lite'],
  ['https://www.sveaverken.com/products/robopusher-nimbo','RoboPusher Nimbo'],
  ['https://www.facebook.com/sveaverkenglobal/posts/1424417219469182','Sveaverken FIMA 2026'],
  ['https://a.nongjitong.com/product/fengjiangzhineng_fj2204_tractor.html','丰疆智能FJ2204轮式拖拉机']
 ];
 for(const [url,title] of detailSamples){
  assert.equal(classifyListingUrl(url,title),null,`unexpected catalog flag on ${url}`);
  assert.equal(isCatalogOrListingPage({url,title}),false);
 }
});

test('normalizeResults filters out 1688 pic/search pages by default while keeping detail offers and optional market seeds',()=>{
 const plan=buildPlans({...defaults,regions:['CN'],platforms:['1688']},{entries:[]})[0];
 const items=[
  {url:'http://tw.1688.com/pic/-CAD6C9A8C3E8D2C7.html',title:'手掃描儀圖片 - 阿里巴巴商務搜索',content:'丰疆FJD Trion手持三维激光扫描仪'},
  {url:'https://s.1688.com/kq/-C9A8C3E8D2C7.html?beginPage=49',title:'扫描仪批发_阿里巴巴',content:'丰疆智能 FJD Trion'},
  {url:'https://detail.1688.com/offer/812345678901.html',title:'丰疆智能 FJD Trion P2 手持激光扫描仪',content:'丰疆智能现货'}
 ];
 const filtered=normalizeResults(items,plan);
 assert.equal(filtered.length,1);
 assert.equal(filtered[0].url,'https://detail.1688.com/offer/812345678901.html');
 const seeded=normalizeResults(items,plan,undefined,{allowListingSeed:true});
 assert.equal(seeded.length,3);
});

test('searchPlan and cloudSearch actively retry with detail-page scope when raw hits are exclusively catalog/menu pages',async()=>{
 assert.equal(detailScopeForDomain('1688.com'),'detail.1688.com');
 assert.equal(detailScopeForDomain('alibaba.com'),'alibaba.com/product-detail');
 assert.equal(detailScopeForDomain('ebay.de'),'ebay.de/itm');

 const plan=buildPlans({...defaults,regions:['CN'],platforms:['1688']},{entries:[]})[0];
 const queries=[];
 const tavily=await searchPlan(plan,{
  retries:0,
  wait:async()=>{},
  fetcher:async(_url,opts)=>{
   const body=JSON.parse(opts.body);
   queries.push(body.query);
   if(body.query.includes('site:detail.1688.com')){
    return {ok:true,json:async()=>({results:[{url:'https://detail.1688.com/offer/9988776655.html',title:'丰疆智能 FJD Trion P2',content:'丰疆智能扫描仪'}]})};
   }
   return {ok:true,json:async()=>({results:[{url:'http://tw.1688.com/pic/-CAD6C9A8C3E8D2C7.html',title:'手掃描儀圖片 - 阿里巴巴商務搜索',content:'丰疆智能 FJD Trion'}]})};
  }
 });
 assert.ok(queries.some(q=>q.includes('site:detail.1688.com')),'expected detail-page scoped follow-up query');
 assert.equal(tavily.results[0].url,'https://detail.1688.com/offer/9988776655.html');

 // Verify Bing RSS detail-page retry when primary is cooling down
 const rssQueries=[];
 const now=Date.parse('2026-12-03T02:00:00Z');
 const rssRes=await cloudSearch(plan,{
  state:{searchProviders:{primaryUntil:now+60000}},
  now,
  fetcher:async url=>{
   const q=new URL(url).searchParams.get('q')||'';
   rssQueries.push(q);
   if(q.includes('site:detail.1688.com')){
    return {ok:true,text:async()=>'<rss><channel><item><link>https://detail.1688.com/offer/11223344.html</link><title>丰疆智能 FJD Trion P1</title></item></channel></rss>'};
   }
   return {ok:true,text:async()=>'<rss><channel><item><link>http://tw.1688.com/pic/-CAD6C9A8C3E8D2C7.html</link><title>手掃描儀圖片 - 阿里巴巴商務搜索</title><description>丰疆智能 FJD Trion</description></item></channel></rss>'};
  }
 });
 assert.ok(rssQueries.some(q=>q.includes('site:detail.1688.com')),'expected Bing RSS detail-page retry');
 assert.equal(rssRes.outcome,'hit');
 assert.equal(rssRes.results[0].url,'https://detail.1688.com/offer/11223344.html');
});
