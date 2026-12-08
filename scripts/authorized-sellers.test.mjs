import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
 AUTHORIZED_SELLERS_FILE,
 getAuthorizedSellers,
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

test('authorized-sellers.json loads cleanly and defines Tmall & JD authorized dealers',async()=>{
 const raw=JSON.parse(await readFile(new URL('../'+AUTHORIZED_SELLERS_FILE,import.meta.url),'utf8'));
 assert.equal(raw.version,1);
 assert.ok(Array.isArray(raw.sellers)&&raw.sellers.length>=2);
 const rules=getAuthorizedSellers();
 assert.ok(rules.some(r=>r.platform==='tmall'&&r.sellerNames.includes('泓量五金专营店')));
 assert.ok(rules.some(r=>r.platform==='jd-cn'&&r.sellerNames.includes('泓量测量工具专营店')));
 assert.deepEqual(platformExcludedTerms('tmall','tmall.com'),['泓量五金专营店']);
 assert.deepEqual(platformExcludedTerms('jd-cn','jd.com'),['泓量测量工具专营店']);
 assert.deepEqual(platformExcludedTerms('1688','1688.com'),[]);
 assert.deepEqual(platformExcludedTerms('amazon','amazon.com'),[]);
});

test('custom entries added to authorized-sellers.json format work dynamically with minimal fields, sellerUrls, and enabled toggle',async()=>{
 const original=JSON.parse(await readFile(new URL('../'+AUTHORIZED_SELLERS_FILE,import.meta.url),'utf8'));
 try{
  const custom={
   version:1,
   sellers:[
    {platform:'jd-cn',sellerNames:['测试授权专营店']},
    {platform:'tmall',sellerNames:['停用店铺专营店'],enabled:false},
    {platform:'pinduoduo',sellerNames:['拼多多授权店'],sellerUrls:['mobile.yangkeduo.com/mall_page.html?mall_id=9988']}
   ]
  };
  const rules=normalizeAuthorizedSellers(custom);
  assert.equal(rules.length,2);
  assert.deepEqual(rules[0].domains,['jd.com','jd.hk']);
  assert.deepEqual(rules[0].queryExclude,['测试授权专营店']);
  assert.equal(isAuthorizedSeller({url:'https://item.jd.com/100.html',title:'丰疆智能P2 测试授权专营店'},{platform:'jd-cn',domain:'jd.com'},rules),true);
  assert.equal(isAuthorizedSeller({url:'https://detail.tmall.com/item.htm?id=1',title:'丰疆智能P2 停用店铺专营店'},{platform:'tmall',domain:'tmall.com'},rules),false);

  // Verify browser-style fetcher loading via loadAuthorizedSellers
  await loadAuthorizedSellers({
   url:'https://example.test/authorized-sellers.json',
   fetcher:async()=>({ok:true,json:async()=>custom})
  });
  assert.equal(getAuthorizedSellers().length,2);
  assert.deepEqual(platformExcludedTerms('jd-cn','jd.com'),['测试授权专营店']);
 }finally{
  setAuthorizedSellers(original);
 }
});

test('buildPlans and simplifiedQuery append platform-scoped exclusions only on authorized platforms',()=>{
 const plans=buildPlans({...defaults,aliases:['丰疆智能','FJDynamics'],regions:['CN'],platforms:['tmall','jd-cn','taobao','1688']},{entries:[]});
 const tmallPlans=plans.filter(p=>p.platform==='tmall');
 const jdPlans=plans.filter(p=>p.platform==='jd-cn');
 const taobaoPlans=plans.filter(p=>p.platform==='taobao');
 const b2bPlans=plans.filter(p=>p.platform==='1688');
 assert.ok(tmallPlans.length>0&&jdPlans.length>0);
 for(const p of tmallPlans){
  assert.match(p.query,/-"泓量五金专营店"/);
  assert.doesNotMatch(p.query,/泓量测量工具专营店/);
  assert.match(simplifiedQuery(p),/-"泓量五金专营店"/);
 }
 for(const p of jdPlans){
  assert.match(p.query,/-"泓量测量工具专营店"/);
  assert.doesNotMatch(p.query,/泓量五金专营店/);
  assert.match(simplifiedQuery(p),/-"泓量测量工具专营店"/);
 }
 for(const p of [...taobaoPlans,...b2bPlans]){
  assert.doesNotMatch(p.query,/泓量/);
  assert.doesNotMatch(simplifiedQuery(p),/泓量/);
 }
 // Even a legacy/cached plan missing p.excluded still gets platform exclusion in simplifiedQuery
 assert.match(simplifiedQuery({platform:'tmall',domain:'tmall.com',country:'CN',aliases:['丰疆智能']}),/-"泓量五金专营店"/);
 assert.match(simplifiedQuery({platform:'jd-cn',domain:'jd.com',country:'CN',aliases:['丰疆智能']}),/-"泓量测量工具专营店"/);
});

test('normalizeResults filters authorized stores strictly by platform and preserves cross-platform, partial, and third-party leads',()=>{
 const tmallPlan={platform:'tmall',domain:'tmall.com',country:'CN',language:'zh',query:'site:tmall.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=tmall'};
 const jdPlan={platform:'jd-cn',domain:'jd.com',country:'CN',language:'zh',query:'site:jd.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=jd'};
 const taobaoPlan={platform:'taobao',domain:'taobao.com',country:'CN',language:'zh',query:'site:taobao.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=taobao'};
 const b2bPlan={platform:'1688',domain:'1688.com',country:'CN',language:'zh',query:'site:1688.com 丰疆智能',aliases:['丰疆智能'],searchUrl:'https://www.google.com/search?q=1688'};

 // Tmall authorized store (simplified, traditional, spaced) filtered; unrelated & JD store name on Tmall retained
 const tmallOut=normalizeResults([
  {url:'https://detail.tmall.com/item.htm?id=1',title:'丰疆智能 P2 手持扫描仪 - 泓量五金专营店',content:'丰疆智能 P2'},
  {url:'https://detail.m.tmall.com/item.htm?id=2',title:'丰疆智能 P2',content:'店铺：泓量 五金專營店 发货'},
  {url:'https://detail.tmall.com/item.htm?id=3',title:'丰疆智能 P2 - 泓量测量工具专营店',content:'错平台名称不能误滤'},
  {url:'https://detail.tmall.com/item.htm?id=4',title:'丰疆智能 P2 - 泓量五金店',content:'非完整授权店名不能误滤'},
  {url:'https://detail.tmall.com/item.htm?id=5',title:'丰疆智能 P2 - 某第三方测绘专营店',content:'丰疆智能 P2 现货'}
 ],tmallPlan);
 assert.deepEqual(tmallOut.map(r=>r.url),[
  'https://detail.tmall.com/item.htm?id=3',
  'https://detail.tmall.com/item.htm?id=4',
  'https://detail.tmall.com/item.htm?id=5'
 ]);

 // JD authorized store (desktop & mobile) filtered; Tmall store name on JD, partial name, and third-party retained
 const jdOut=normalizeResults([
  {url:'https://item.jd.com/10001.html',title:'丰疆智能 P2 激光扫描仪 - 泓量测量工具专营店 - 京东',content:'丰疆智能 P2'},
  {url:'https://item.m.jd.com/product/10002.html',title:'丰疆智能 P2',content:'卖家：泓量測量工具專營店'},
  {url:'https://item.jd.com/10003.html',title:'丰疆智能 P2 - 泓量五金专营店',content:'错平台名称不能误滤'},
  {url:'https://item.jd.com/10004.html',title:'丰疆智能 P2 - 泓量测绘专营店',content:'近似名称不能误滤'},
  {url:'https://item.jd.com/10005.html',title:'丰疆智能 P2 - 某普通京东店',content:'丰疆智能 P2'}
 ],jdPlan);
 assert.deepEqual(jdOut.map(r=>r.url),[
  'https://item.jd.com/10003.html',
  'https://item.jd.com/10004.html',
  'https://item.jd.com/10005.html'
 ]);

 // Taobao mirror of Tmall store filtered ONLY when explicitly marked 天猫/Tmall or sellerName; ordinary Taobao mention kept
 const taobaoOut=normalizeResults([
  {url:'https://www.taobao.com/list/item/abc.htm',title:'丰疆智能 P2 - 淘宝Taobao | 天猫Tmall',content:'泓量五金专营店 丰疆智能 P2'},
  {url:'https://item.taobao.com/item.htm?id=22',title:'丰疆智能 P2 个人卖家',content:'比泓量五金专营店便宜'},
  {url:'https://item.taobao.com/item.htm?id=23',title:'丰疆智能 P2',content:'丰疆智能 P2 现货',sellerName:'泓量五金专营店'}
 ],taobaoPlan);
 assert.deepEqual(taobaoOut.map(r=>r.url),['https://item.taobao.com/item.htm?id=22']);

 // Unrelated platform (1688) never filters either name
 const b2bOut=normalizeResults([
  {url:'https://detail.1688.com/offer/1.html',title:'丰疆智能 P2 泓量五金专营店',content:'丰疆智能'},
  {url:'https://detail.1688.com/offer/2.html',title:'丰疆智能 P2 泓量测量工具专营店',content:'丰疆智能'}
 ],b2bPlan);
 assert.equal(b2bOut.length,2);
});

test('searchPlan, cloudSearch, marketBatch, marketRows, and scan filter authorized sellers without deferring as pending errors',async()=>{
 const jdPlan=buildPlans({...defaults,aliases:['丰疆智能'],regions:['CN'],platforms:['jd-cn']},{entries:[]})[0];

 // 1. searchPlan + cloudSearch keep non-authorized result and drop authorized seller
 const res=await cloudSearch(jdPlan,{
  state:{},
  fetcher:async()=>({
   ok:true,
   json:async()=>({
    results:[
     {url:'https://item.jd.com/111.html',title:'丰疆智能 P2 - 泓量测量工具专营店',content:'丰疆智能 P2'},
     {url:'https://item.jd.com/222.html',title:'丰疆智能 P2 - 第三方测绘店',content:'丰疆智能 P2'}
    ]
   })
  })
 });
 assert.equal(res.outcome,'hit');
 assert.equal(res.sourceTrace.find(t=>t.source==='primary').retained,1);

 // 2. marketBatch filters detail page whose sellerName is only on the fetched HTML (not snippet),
 //    does NOT defer to pending, and skips authorized list cards without fetching them.
 const fetched=[];
 const pages={
  'https://item.jd.com/111.html':{type:'detail',title:'丰疆智能 P2',pageTitle:'丰疆智能 P2 - 京东',content:'丰疆智能 P2 手持扫描仪',imageUrls:['https://jd.com/a.jpg'],sku:'111',sellerUrl:'',sellerName:'泓量测量工具专营店',candidates:[],signals:{},parserVersion:1},
  'https://item.jd.com/222.html':{type:'detail',title:'丰疆智能 P2',pageTitle:'丰疆智能 P2 - 第三方店 - 京东',content:'丰疆智能 P2 手持扫描仪',imageUrls:['https://jd.com/b.jpg'],sku:'222',sellerUrl:'',sellerName:'某第三方测绘店',candidates:[],signals:{},parserVersion:1},
  'https://search.jd.com/s':{type:'list',title:'Search',pageTitle:'Search',content:'Search',imageUrls:[],sku:'',sellerUrl:'',sellerName:'',candidates:[
   {url:'https://item.jd.com/333.html',text:'丰疆智能 P2 泓量测量工具专营店',path:'product-card/a'},
   {url:'https://item.jd.com/222.html',text:'丰疆智能 P2 某第三方测绘店',path:'product-card/a'}
  ],signals:{},parserVersion:1}
 };
 const batch=marketBatch({
  detector:async(row,opts)=>{fetched.push(row.url);await opts.request(row.url,{});return {httpStatus:200,finalUrl:row.url,at:'2026-12-08T08:00:00Z'}},
  request:async()=>({status:200,text:'<html></html>'}),
  parser:async(_html,url)=>pages[url]
 });
 const expanded=await batch.expand([
  {url:'https://item.jd.com/111.html',title:'丰疆智能 P2'},
  {url:'https://search.jd.com/s',title:'丰疆智能'}
 ],jdPlan);
 assert.deepEqual(expanded.results.map(r=>r.url),['https://item.jd.com/222.html']);
 assert.equal(expanded.discovery.pending.length,0);
 assert.ok(!fetched.includes('https://item.jd.com/333.html'),'authorized card on listing should not even be fetched');
 assert.ok(expanded.discovery.observations.some(o=>o.url==='https://item.jd.com/111.html'&&o.reason==='authorized-seller-filtered'&&o.retained===false));

 // 3. marketRows also blocks primary-image-only matches from an authorized seller
 const imgRows=marketRows([{
  url:'https://detail.tmall.com/item.htm?id=999',
  title:'手持扫描仪',
  content:'高精度测绘仪',
  sellerName:'泓量五金专营店',
  imageUrls:['https://tmall.com/p.jpg'],
  marketEvidence:{sellerName:'泓量五金专营店',imageMatches:[{method:'sha256',exact:true}]}
 }],{platform:'tmall',domain:'tmall.com',country:'CN',language:'zh',aliases:['丰疆智能']},'2026-12-08T08:00:00Z');
 assert.equal(imgRows.length,0);

 // 4. End-to-end scan ingests only non-authorized seller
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

test('config-view displays active authorized-sellers.json filter summary in 检索规则',async()=>{
 const catalog=JSON.parse(await readFile(new URL('../brand-catalog.json',import.meta.url),'utf8'));
 const html=configurationSections({config:structuredClone(defaults),selectedBrandIds:[],customAliases:[]},catalog);
 assert.ok(html.includes('authorized-sellers.json'));
 assert.ok(html.includes('泓量五金专营店'));
 assert.ok(html.includes('泓量测量工具专营店'));
});
