import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
 AUTHORIZED_SELLERS_FILE,
 getAuthorizedSellers,
 getActiveAuthorizedSellers,
 isAuthorizedRuleActive,
 setAuthorizedSellers,
 loadAuthorizedSellers,
 normalizeAuthorizedSellers,
 platformExcludedTerms,
 matchAuthorizedSeller,
 isAuthorizedSeller
} from '../authorized-sellers.js';
import {defaults,buildPlans,normalizeResults} from '../model.js';
import {simplifiedQuery,searchPlan} from '../search-engine.js';
import {cloudSearch} from '../cloud/search.mjs';
import {marketBatch,marketRows} from '../cloud/market-discovery.mjs';
import {initialState,scan} from '../cloud/scan.mjs';
import {configurationSections} from '../config-view.js';

const IN_2026='2026-12-23T10:00:00+08:00';
const START_2026='2026-01-01T00:00:00+08:00';
const END_2026='2026-12-31T23:59:59+08:00';
const BEFORE_2026='2025-12-31T23:59:59+08:00';
const AFTER_2026='2027-01-01T00:00:00+08:00';

test('authorized-sellers.json loads cleanly and defines Hongliang + 2026-valid Dingfeng authorized dealers',async()=>{
 const raw=JSON.parse(await readFile(new URL('../'+AUTHORIZED_SELLERS_FILE,import.meta.url),'utf8'));
 assert.equal(raw.version,1);
 assert.ok(Array.isArray(raw.sellers)&&raw.sellers.length>=5);
 const rules=getAuthorizedSellers();
 assert.ok(rules.some(r=>r.platform==='tmall'&&r.sellerNames.includes('泓量五金专营店')));
 assert.ok(rules.some(r=>r.platform==='jd-cn'&&r.sellerNames.includes('泓量测量工具专营店')));

 const jdDf=rules.find(r=>r.id==='jd-dingfeng-surveying');
 const tbDf=rules.find(r=>r.id==='taobao-dingfeng-surveying');
 const tmDf=rules.find(r=>r.id==='tmall-dingfeng-hardware');
 assert.ok(jdDf&&jdDf.platform==='jd-cn'&&jdDf.sellerNames.includes('鼎峰测绘仪器专营店')&&jdDf.validFrom==='2026-01-01'&&jdDf.validUntil==='2026-12-31');
 assert.ok(tbDf&&tbDf.platform==='taobao'&&tbDf.sellerNames.includes('鼎峰测绘仪器')&&tbDf.validFrom==='2026-01-01'&&tbDf.validUntil==='2026-12-31');
 assert.ok(tmDf&&tmDf.platform==='tmall'&&tmDf.sellerNames.includes('鼎峰五金专营店')&&tmDf.validFrom==='2026-01-01'&&tmDf.validUntil==='2026-12-31');

 // During 2026 (inclusive Beijing time bounds), all 5 entries are active
 assert.equal(getActiveAuthorizedSellers(START_2026).length,5);
 assert.equal(getActiveAuthorizedSellers(IN_2026).length,5);
 assert.equal(getActiveAuthorizedSellers(END_2026).length,5);
 assert.deepEqual(platformExcludedTerms('tmall','tmall.com',undefined,IN_2026),['泓量五金专营店','鼎峰五金专营店']);
 assert.deepEqual(platformExcludedTerms('jd-cn','jd.com',undefined,IN_2026),['泓量测量工具专营店','鼎峰测绘仪器专营店']);
 assert.deepEqual(platformExcludedTerms('taobao','taobao.com',undefined,IN_2026),['鼎峰测绘仪器']);
 assert.deepEqual(platformExcludedTerms('1688','1688.com',undefined,IN_2026),[]);
 assert.deepEqual(platformExcludedTerms('amazon','amazon.com',undefined,IN_2026),[]);

 // Before 2026 and starting 2027-01-01 00:00:00+08:00, Dingfeng rules are inactive while undated Hongliang rules stay active
 for(const outAt of [BEFORE_2026,AFTER_2026]){
  assert.equal(isAuthorizedRuleActive(jdDf,outAt),false);
  assert.equal(isAuthorizedRuleActive(tbDf,outAt),false);
  assert.equal(isAuthorizedRuleActive(tmDf,outAt),false);
  assert.equal(getActiveAuthorizedSellers(outAt).length,2);
  assert.deepEqual(platformExcludedTerms('tmall','tmall.com',undefined,outAt),['泓量五金专营店']);
  assert.deepEqual(platformExcludedTerms('jd-cn','jd.com',undefined,outAt),['泓量测量工具专营店']);
  assert.deepEqual(platformExcludedTerms('taobao','taobao.com',undefined,outAt),[]);
 }
});

test('custom entries added to authorized-sellers.json format work dynamically with minimal fields, sellerUrls, validity bounds, and enabled toggle',async()=>{
 const original=JSON.parse(await readFile(new URL('../'+AUTHORIZED_SELLERS_FILE,import.meta.url),'utf8'));
 try{
  const custom={
   version:1,
   sellers:[
    {platform:'jd-cn',sellerNames:['测试授权专营店']},
    {platform:'tmall',sellerNames:['停用店铺专营店'],enabled:false},
    {platform:'pinduoduo',sellerNames:['拼多多授权店'],sellerUrls:['mobile.yangkeduo.com/mall_page.html?mall_id=9988']},
    {platform:'jd-cn',sellerNames:['非法日期专营店'],validFrom:'2026-01-01',validUntil:'2026-02-30'},
    {platform:'jd-cn',sellerNames:['倒挂日期专营店'],validFrom:'2026-12-31',validUntil:'2026-01-01'}
   ]
  };
  const rules=normalizeAuthorizedSellers(custom);
  assert.equal(rules.length,4);
  assert.deepEqual(rules[0].domains,['jd.com','jd.hk']);
  assert.deepEqual(rules[0].queryExclude,['测试授权专营店']);
  assert.equal(isAuthorizedSeller({url:'https://item.jd.com/100.html',title:'丰疆智能P2 测试授权专营店'},{platform:'jd-cn',domain:'jd.com'},rules,IN_2026),true);
  assert.equal(isAuthorizedSeller({url:'https://detail.tmall.com/item.htm?id=1',title:'丰疆智能P2 停用店铺专营店'},{platform:'tmall',domain:'tmall.com'},rules,IN_2026),false);
  // Invalid or inverted validity windows fail closed (never accidentally active forever)
  assert.equal(isAuthorizedSeller({url:'https://item.jd.com/101.html',title:'丰疆智能P2 非法日期专营店'},{platform:'jd-cn',domain:'jd.com'},rules,IN_2026),false);
  assert.equal(isAuthorizedSeller({url:'https://item.jd.com/102.html',title:'丰疆智能P2 倒挂日期专营店'},{platform:'jd-cn',domain:'jd.com'},rules,IN_2026),false);

  // Verify browser-style fetcher loading via loadAuthorizedSellers
  await loadAuthorizedSellers({
   url:'https://example.test/authorized-sellers.json',
   fetcher:async()=>({ok:true,json:async()=>custom})
  });
  assert.equal(getAuthorizedSellers().length,4);
  assert.deepEqual(platformExcludedTerms('jd-cn','jd.com',undefined,IN_2026),['测试授权专营店']);
 }finally{
  setAuthorizedSellers(original);
 }
});

test('buildPlans and simplifiedQuery append platform-scoped exclusions with 2026 validity enforcement',()=>{
 const plans2026=buildPlans({...defaults,aliases:['丰疆智能','FJDynamics'],regions:['CN'],platforms:['tmall','jd-cn','taobao','1688']},{entries:[]},IN_2026);
 const tmall2026=plans2026.filter(p=>p.platform==='tmall');
 const jd2026=plans2026.filter(p=>p.platform==='jd-cn');
 const taobao2026=plans2026.filter(p=>p.platform==='taobao');
 const b2b2026=plans2026.filter(p=>p.platform==='1688');
 assert.ok(tmall2026.length>0&&jd2026.length>0&&taobao2026.length>0);
 for(const p of tmall2026){
  assert.match(p.query,/-"泓量五金专营店"/);
  assert.match(p.query,/-"鼎峰五金专营店"/);
  assert.doesNotMatch(p.query,/泓量测量工具专营店|鼎峰测绘仪器/);
  assert.match(simplifiedQuery(p,IN_2026),/-"泓量五金专营店"/);
  assert.match(simplifiedQuery(p,IN_2026),/-"鼎峰五金专营店"/);
 }
 for(const p of jd2026){
  assert.match(p.query,/-"泓量测量工具专营店"/);
  assert.match(p.query,/-"鼎峰测绘仪器专营店"/);
  assert.doesNotMatch(p.query,/泓量五金专营店|鼎峰五金专营店/);
  assert.match(simplifiedQuery(p,IN_2026),/-"泓量测量工具专营店"/);
  assert.match(simplifiedQuery(p,IN_2026),/-"鼎峰测绘仪器专营店"/);
 }
 for(const p of taobao2026){
  assert.match(p.query,/-"鼎峰测绘仪器"/);
  assert.doesNotMatch(p.query,/泓量|鼎峰五金专营店|鼎峰测绘仪器专营店/);
  assert.match(simplifiedQuery(p,IN_2026),/-"鼎峰测绘仪器"/);
 }
 for(const p of b2b2026){
  assert.doesNotMatch(p.query,/泓量|鼎峰/);
  assert.doesNotMatch(simplifiedQuery(p,IN_2026),/泓量|鼎峰/);
 }

 // Starting 2027-01-01 00:00:00+08:00, Dingfeng exclusions drop automatically while Hongliang stays
 const plans2027=buildPlans({...defaults,aliases:['丰疆智能','FJDynamics'],regions:['CN'],platforms:['tmall','jd-cn','taobao','1688']},{entries:[]},AFTER_2026);
 for(const p of plans2027.filter(x=>x.platform==='tmall')){
  assert.match(p.query,/-"泓量五金专营店"/);
  assert.doesNotMatch(p.query,/鼎峰五金专营店/);
  assert.doesNotMatch(simplifiedQuery(p,AFTER_2026),/鼎峰五金专营店/);
 }
 for(const p of plans2027.filter(x=>x.platform==='jd-cn')){
  assert.match(p.query,/-"泓量测量工具专营店"/);
  assert.doesNotMatch(p.query,/鼎峰测绘仪器专营店/);
  assert.doesNotMatch(simplifiedQuery(p,AFTER_2026),/鼎峰测绘仪器专营店/);
 }
 for(const p of plans2027.filter(x=>x.platform==='taobao')){
  assert.doesNotMatch(p.query,/鼎峰/);
  assert.doesNotMatch(simplifiedQuery(p,AFTER_2026),/鼎峰/);
 }

 // Even a legacy/cached plan missing p.excluded still gets active platform exclusions in simplifiedQuery
 assert.match(simplifiedQuery({platform:'tmall',domain:'tmall.com',country:'CN',aliases:['丰疆智能']},IN_2026),/-"鼎峰五金专营店"/);
 assert.match(simplifiedQuery({platform:'jd-cn',domain:'jd.com',country:'CN',aliases:['丰疆智能']},IN_2026),/-"鼎峰测绘仪器专营店"/);
 assert.match(simplifiedQuery({platform:'taobao',domain:'taobao.com',country:'CN',aliases:['丰疆智能']},IN_2026),/-"鼎峰测绘仪器"/);
 assert.doesNotMatch(simplifiedQuery({platform:'taobao',domain:'taobao.com',country:'CN',aliases:['丰疆智能']},AFTER_2026),/鼎峰测绘仪器/);
});

test('normalizeResults filters authorized stores strictly by platform and validity window while preserving cross-platform, partial, and third-party leads',()=>{
 const tmallPlan={platform:'tmall',domain:'tmall.com',country:'CN',language:'zh',query:'site:tmall.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=tmall'};
 const jdPlan={platform:'jd-cn',domain:'jd.com',country:'CN',language:'zh',query:'site:jd.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=jd'};
 const taobaoPlan={platform:'taobao',domain:'taobao.com',country:'CN',language:'zh',query:'site:taobao.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=taobao'};
 const b2bPlan={platform:'1688',domain:'1688.com',country:'CN',language:'zh',query:'site:1688.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=1688'};

 // Tmall: Hongliang + Dingfeng Hardware filtered in 2026; wrong-platform Dingfeng names, partial names, and third-party retained
 const tmallItems=[
  {url:'https://detail.tmall.com/item.htm?id=1',title:'丰疆智能 P2 手持扫描仪 - 泓量五金专营店',content:'丰疆智能 P2'},
  {url:'https://detail.m.tmall.com/item.htm?id=2',title:'丰疆智能 P2',content:'店铺：泓量 五金專營店 发货'},
  {url:'https://detail.tmall.com/item.htm?id=3',title:'丰疆智能 P2 - 泓量测量工具专营店',content:'错平台名称不能误滤'},
  {url:'https://detail.tmall.com/item.htm?id=4',title:'丰疆智能 P2 - 泓量五金店',content:'非完整授权店名不能误滤'},
  {url:'https://detail.tmall.com/item.htm?id=5',title:'丰疆智能 P2 - 某第三方测绘专营店',content:'丰疆智能 P2 现货'},
  {url:'https://detail.tmall.com/item.htm?id=6',title:'丰疆智能 P2 - 鼎峰五金专营店',content:'丰疆智能 P2'},
  {url:'https://detail.m.tmall.com/item.htm?id=7',title:'丰疆智能 P2',content:'店铺：鼎峰 五金專營店'},
  {url:'https://detail.tmall.com/item.htm?id=8',title:'丰疆智能 P2 - 鼎峰测绘仪器专营店',content:'京东授权名不能在天猫误滤'},
  {url:'https://detail.tmall.com/item.htm?id=9',title:'丰疆智能 P2 - 鼎峰测绘仪器',content:'淘宝授权名不能在天猫误滤'},
  {url:'https://detail.tmall.com/item.htm?id=10',title:'丰疆智能 P2 - 鼎峰五金店',content:'不完整店名不能误滤'}
 ];
 assert.deepEqual(normalizeResults(tmallItems,tmallPlan,IN_2026).map(r=>r.url),[
  'https://detail.tmall.com/item.htm?id=3',
  'https://detail.tmall.com/item.htm?id=4',
  'https://detail.tmall.com/item.htm?id=5',
  'https://detail.tmall.com/item.htm?id=8',
  'https://detail.tmall.com/item.htm?id=9',
  'https://detail.tmall.com/item.htm?id=10'
 ]);
 // In 2027, Dingfeng Tmall items (id=6, id=7) are NO LONGER filtered while Hongliang (id=1, id=2) remains filtered
 const tmall2027=normalizeResults(tmallItems,tmallPlan,AFTER_2026).map(r=>r.url);
 assert.ok(tmall2027.includes('https://detail.tmall.com/item.htm?id=6'));
 assert.ok(tmall2027.includes('https://detail.m.tmall.com/item.htm?id=7'));
 assert.ok(!tmall2027.includes('https://detail.tmall.com/item.htm?id=1'));

 // JD: Hongliang + Dingfeng Surveying filtered in 2026; Tmall/Taobao Dingfeng names, partial names, and third-party retained
 const jdItems=[
  {url:'https://item.jd.com/10001.html',title:'丰疆智能 P2 激光扫描仪 - 泓量测量工具专营店 - 京东',content:'丰疆智能 P2'},
  {url:'https://item.m.jd.com/product/10002.html',title:'丰疆智能 P2',content:'卖家：泓量測量工具專營店'},
  {url:'https://item.jd.com/10003.html',title:'丰疆智能 P2 - 泓量五金专营店',content:'错平台名称不能误滤'},
  {url:'https://item.jd.com/10004.html',title:'丰疆智能 P2 - 泓量测绘专营店',content:'近似名称不能误滤'},
  {url:'https://item.jd.com/10005.html',title:'丰疆智能 P2 - 某普通京东店',content:'丰疆智能 P2'},
  {url:'https://item.jd.com/10006.html',title:'丰疆智能 P2 - 鼎峰测绘仪器专营店 - 京东',content:'丰疆智能 P2'},
  {url:'https://item.m.jd.com/product/10007.html',title:'丰疆智能 P2',content:'卖家：鼎峰測繪儀器專營店'},
  {url:'https://item.jd.com/10008.html',title:'丰疆智能 P2 - 鼎峰五金专营店',content:'天猫授权名不能在京东误滤'},
  {url:'https://item.jd.com/10009.html',title:'丰疆智能 P2 - 鼎峰测绘仪器',content:'淘宝授权名不能在京东误滤'}
 ];
 assert.deepEqual(normalizeResults(jdItems,jdPlan,IN_2026).map(r=>r.url),[
  'https://item.jd.com/10003.html',
  'https://item.jd.com/10004.html',
  'https://item.jd.com/10005.html',
  'https://item.jd.com/10008.html',
  'https://item.jd.com/10009.html'
 ]);
 // In 2027, Dingfeng JD items (10006, 10007) are NO LONGER filtered
 const jd2027=normalizeResults(jdItems,jdPlan,AFTER_2026).map(r=>r.url);
 assert.ok(jd2027.includes('https://item.jd.com/10006.html'));
 assert.ok(jd2027.includes('https://item.m.jd.com/product/10007.html'));
 assert.ok(!jd2027.includes('https://item.jd.com/10001.html'));

 // Taobao: Dingfeng Surveying filtered directly in 2026; Tmall mirror of Hongliang/Dingfeng Hardware filtered only with 天猫/Tmall or sellerName
 const taobaoItems=[
  {url:'https://www.taobao.com/list/item/abc.htm',title:'丰疆智能 P2 - 淘宝Taobao | 天猫Tmall',content:'泓量五金专营店 丰疆智能 P2'},
  {url:'https://item.taobao.com/item.htm?id=22',title:'丰疆智能 P2 个人卖家',content:'比泓量五金专营店便宜'},
  {url:'https://item.taobao.com/item.htm?id=23',title:'丰疆智能 P2',content:'丰疆智能 P2 现货',sellerName:'泓量五金专营店'},
  {url:'https://item.taobao.com/item.htm?id=24',title:'丰疆智能 P2 - 鼎峰测绘仪器 - 淘宝网',content:'丰疆智能 P2'},
  {url:'https://item.taobao.com/item.htm?id=25',title:'丰疆智能 P2',content:'店铺：鼎峰測繪儀器'},
  {url:'https://www.taobao.com/list/item/def.htm',title:'丰疆智能 P2 - 天猫Tmall',content:'鼎峰五金专营店 丰疆智能 P2'},
  {url:'https://item.taobao.com/item.htm?id=26',title:'丰疆智能 P2 个人卖家',content:'比鼎峰五金专营店便宜'},
  {url:'https://item.taobao.com/item.htm?id=27',title:'丰疆智能 P2 - 鼎峰测绘',content:'不完整店名不能误滤'}
 ];
 assert.deepEqual(normalizeResults(taobaoItems,taobaoPlan,IN_2026).map(r=>r.url),[
  'https://item.taobao.com/item.htm?id=22',
  'https://item.taobao.com/item.htm?id=26',
  'https://item.taobao.com/item.htm?id=27'
 ]);
 // In 2027, all 2026 Dingfeng Taobao & Tmall-mirror items are retained while Hongliang stays filtered
 const taobao2027=normalizeResults(taobaoItems,taobaoPlan,AFTER_2026).map(r=>r.url);
 assert.ok(taobao2027.includes('https://item.taobao.com/item.htm?id=24'));
 assert.ok(taobao2027.includes('https://item.taobao.com/item.htm?id=25'));
 assert.ok(taobao2027.includes('https://www.taobao.com/list/item/def.htm'));
 assert.ok(!taobao2027.includes('https://www.taobao.com/list/item/abc.htm'));

 // Unrelated platform (1688) never filters any Hongliang or Dingfeng store name
 const b2bOut=normalizeResults([
  {url:'https://detail.1688.com/offer/1.html',title:'丰疆智能 P2 泓量五金专营店',content:'丰疆智能'},
  {url:'https://detail.1688.com/offer/2.html',title:'丰疆智能 P2 泓量测量工具专营店',content:'丰疆智能'},
  {url:'https://detail.1688.com/offer/3.html',title:'丰疆智能 P2 鼎峰测绘仪器专营店',content:'丰疆智能'},
  {url:'https://detail.1688.com/offer/4.html',title:'丰疆智能 P2 鼎峰测绘仪器',content:'丰疆智能'},
  {url:'https://detail.1688.com/offer/5.html',title:'丰疆智能 P2 鼎峰五金专营店',content:'丰疆智能'}
 ],b2bPlan,IN_2026);
 assert.equal(b2bOut.length,5);
});

test('searchPlan, cloudSearch, marketBatch, marketRows, and scan filter authorized sellers and automatically stop filtering on 2027 rollover',async()=>{
 const jdPlan2026=buildPlans({...defaults,aliases:['丰疆智能'],regions:['CN'],platforms:['jd-cn']},{entries:[]},IN_2026)[0];

 // 1. cloudSearch filters Dingfeng JD in 2026, and retains it in 2027
 const res2026=await cloudSearch(jdPlan2026,{
  state:{},
  now:Date.parse(IN_2026),
  fetcher:async()=>({
   ok:true,
   json:async()=>({
    results:[
     {url:'https://item.jd.com/111.html',title:'丰疆智能 P2 - 泓量测量工具专营店',content:'丰疆智能 P2'},
     {url:'https://item.jd.com/112.html',title:'丰疆智能 P2 - 鼎峰测绘仪器专营店',content:'丰疆智能 P2'},
     {url:'https://item.jd.com/222.html',title:'丰疆智能 P2 - 第三方测绘店',content:'丰疆智能 P2'}
    ]
   })
  })
 });
 assert.equal(res2026.outcome,'hit');
 assert.equal(res2026.sourceTrace.find(t=>t.source==='primary').retained,1);

 const jdPlan2027=buildPlans({...defaults,aliases:['丰疆智能'],regions:['CN'],platforms:['jd-cn']},{entries:[]},AFTER_2026)[0];
 const res2027=await cloudSearch(jdPlan2027,{
  state:{},
  now:Date.parse(AFTER_2026),
  fetcher:async()=>({
   ok:true,
   json:async()=>({
    results:[
     {url:'https://item.jd.com/111.html',title:'丰疆智能 P2 - 泓量测量工具专营店',content:'丰疆智能 P2'},
     {url:'https://item.jd.com/112.html',title:'丰疆智能 P2 - 鼎峰测绘仪器专营店',content:'丰疆智能 P2'},
     {url:'https://item.jd.com/222.html',title:'丰疆智能 P2 - 第三方测绘店',content:'丰疆智能 P2'}
    ]
   })
  })
 });
 assert.equal(res2027.sourceTrace.find(t=>t.source==='primary').retained,2);

 // 2. marketBatch filters detail page whose sellerName is only on fetched HTML in 2026,
 //    and automatically invalidates the 6h negative cache signature after crossing into 2027.
 const fetched2026=[];
 const pages={
  'https://item.jd.com/111.html':{type:'detail',title:'丰疆智能 P2',pageTitle:'丰疆智能 P2 - 京东',content:'丰疆智能 P2 手持扫描仪',imageUrls:['https://jd.com/a.jpg'],sku:'111',sellerUrl:'',sellerName:'泓量测量工具专营店',candidates:[],signals:{},parserVersion:1},
  'https://item.jd.com/112.html':{type:'detail',title:'丰疆智能 P2',pageTitle:'丰疆智能 P2 - 京东',content:'丰疆智能 P2 手持扫描仪',imageUrls:['https://jd.com/d.jpg'],sku:'112',sellerUrl:'',sellerName:'鼎峰测绘仪器专营店',candidates:[],signals:{},parserVersion:1},
  'https://item.jd.com/222.html':{type:'detail',title:'丰疆智能 P2',pageTitle:'丰疆智能 P2 - 第三方店 - 京东',content:'丰疆智能 P2 手持扫描仪',imageUrls:['https://jd.com/b.jpg'],sku:'222',sellerUrl:'',sellerName:'某第三方测绘店',candidates:[],signals:{},parserVersion:1},
  'https://search.jd.com/s':{type:'list',title:'Search',pageTitle:'Search',content:'Search',imageUrls:[],sku:'',sellerUrl:'',sellerName:'',candidates:[
   {url:'https://item.jd.com/333.html',text:'丰疆智能 P2 泓量测量工具专营店',path:'product-card/a'},
   {url:'https://item.jd.com/334.html',text:'丰疆智能 P2 鼎峰测绘仪器专营店',path:'product-card/a'},
   {url:'https://item.jd.com/222.html',text:'丰疆智能 P2 某第三方测绘店',path:'product-card/a'}
  ],signals:{},parserVersion:1}
 };
 const batch2026=marketBatch({
  clock:()=>Date.parse(END_2026),
  detector:async(row,opts)=>{fetched2026.push(row.url);await opts.request(row.url,{});return {httpStatus:200,finalUrl:row.url,at:END_2026}},
  request:async()=>({status:200,text:'<html></html>'}),
  parser:async(_html,url)=>pages[url]
 });
 const expanded2026=await batch2026.expand([
  {url:'https://item.jd.com/111.html',title:'丰疆智能 P2'},
  {url:'https://item.jd.com/112.html',title:'丰疆智能 P2'},
  {url:'https://search.jd.com/s',title:'丰疆智能'}
 ],jdPlan2026);
 assert.deepEqual(expanded2026.results.map(r=>r.url),['https://item.jd.com/222.html']);
 assert.equal(expanded2026.discovery.pending.length,0);
 assert.ok(!fetched2026.includes('https://item.jd.com/333.html'));
 assert.ok(!fetched2026.includes('https://item.jd.com/334.html'));
 assert.ok(expanded2026.discovery.observations.some(o=>o.url==='https://item.jd.com/112.html'&&o.reason==='authorized-seller-filtered'&&o.authorizedSeller==='jd-dingfeng-surveying'));

 // 1 second later at 2027-01-01T00:00:00+08:00, signature changes -> previous negative cache is invalidated -> 112.html is now retained!
 const batch2027=marketBatch({
  clock:()=>Date.parse(AFTER_2026),
  detector:async(row,opts)=>{await opts.request(row.url,{});return {httpStatus:200,finalUrl:row.url,at:AFTER_2026}},
  request:async()=>({status:200,text:'<html></html>'}),
  parser:async(_html,url)=>pages[url]
 });
 const expanded2027=await batch2027.expand([
  {url:'https://item.jd.com/112.html',title:'丰疆智能 P2'}
 ],jdPlan2027,expanded2026.discovery);
 assert.notEqual(expanded2027.discovery.signature,expanded2026.discovery.signature);
 assert.deepEqual(expanded2027.results.map(r=>r.url),['https://item.jd.com/112.html']);

 // 3. marketRows respects validity window even on primary-image-only matches
 const tmallImgRow={
  url:'https://detail.tmall.com/item.htm?id=999',
  title:'手持扫描仪',
  content:'高精度测绘仪',
  sellerName:'鼎峰五金专营店',
  imageUrls:['https://tmall.com/p.jpg'],
  marketEvidence:{sellerName:'鼎峰五金专营店',imageMatches:[{method:'sha256',exact:true}]}
 };
 const tmallPlanMeta={platform:'tmall',domain:'tmall.com',country:'CN',language:'zh',aliases:['丰疆智能']};
 assert.equal(marketRows([tmallImgRow],tmallPlanMeta,IN_2026).length,0);
 assert.equal(marketRows([tmallImgRow],tmallPlanMeta,AFTER_2026).length,1);

 // 4. End-to-end scan ingests only non-authorized seller (using undated Hongliang so test never flakes by wall clock)
 const state=await initialState();
 state.rows=[];
 state.config={...state.config,regions:['CN'],platforms:['jd-cn']};
 state.selectedBrandIds=[];
 state.customAliases=['丰疆智能'];
 const run=await scan(state,{
  budget:1,
  wait:async()=>{},
  imageVerifier:async()=>{},
  marketProcessor:{expand:async results=>({results,discovery:{applied:false}})},
  fetcher:async()=>({
   ok:true,
   json:async()=>({
    results:[
     {url:'https://item.jd.com/111.html',title:'丰疆智能 P2 泓量测量工具专营店',content:'丰疆智能 P2'},
     {url:'https://item.jd.com/222.html',title:'丰疆智能 P2 其他商家',content:'丰疆智能 P2'}
    ]
   })
  })
 });
 assert.equal(run.added,1);
 assert.deepEqual(state.rows.map(r=>r.url),['https://item.jd.com/222.html']);
});

test('config-view displays active authorized sellers in 2026 and marks expired ones separately in 2027',async()=>{
 const catalog=JSON.parse(await readFile(new URL('../brand-catalog.json',import.meta.url),'utf8'));
 const html2026=configurationSections({config:structuredClone(defaults),selectedBrandIds:[],customAliases:[]},catalog,IN_2026);
 assert.ok(html2026.includes('authorized-sellers.json'));
 assert.ok(html2026.includes('泓量五金专营店'));
 assert.ok(html2026.includes('泓量测量工具专营店'));
 assert.ok(html2026.includes('鼎峰测绘仪器专营店（有效期 2026-01-01 至 2026-12-31）'));
 assert.ok(html2026.includes('鼎峰测绘仪器（有效期 2026-01-01 至 2026-12-31）'));
 assert.ok(html2026.includes('鼎峰五金专营店（有效期 2026-01-01 至 2026-12-31）'));
 assert.ok(!html2026.includes('已不在有效期内'));

 const html2027=configurationSections({config:structuredClone(defaults),selectedBrandIds:[],customAliases:[]},catalog,AFTER_2026);
 assert.ok(html2027.includes('泓量五金专营店'));
 assert.ok(html2027.includes('已不在有效期内（当前不过滤）'));
 const expiredSection=html2027.split('已不在有效期内（当前不过滤）')[1]||'';
 assert.ok(expiredSection.includes('鼎峰测绘仪器专营店'));
 assert.ok(expiredSection.includes('鼎峰测绘仪器'));
 assert.ok(expiredSection.includes('鼎峰五金专营店'));
});
