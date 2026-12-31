import test from 'node:test';
import assert from 'node:assert/strict';
import {stageQueue,siteKey,siteCoverage} from '../coverage.js';
import {searchState,initSiteStats,noRequestItem,recordSite,SEARCH_STATES} from '../site-stats.js';
import {prioritizedAliases} from '../model.js';
import {initialState,configure,scan} from '../cloud/scan.mjs';
import {REPORT_POLICY} from '../report-cycle.js';
const day='2026-12-31',now=Date.parse('2026-12-30T11:00:00Z');
const plans=Array.from({length:50},(_,n)=>({platform:'p',domain:n+'.example',id:'p'+n,aliases:['FJDynamics']}));
const item=(n,status='失败')=>({...plans[n],plan:plans[n],at:new Date(now-3600000).toISOString(),status,keywordCombination:0});
test('13 sealed report rows fill missing site-days without replaying private runs or touching checksums',()=>{
 const d='2026-12-30',at='2026-12-29T11:00:00Z';
 const row=n=>({...plans[n],at,attempted:1,success:1,pending:0,failed:0});
 const state={siteStats:{},monitor:{
  runs:[{reportDay:d,items:[{...item(1),at}]}],
  formalReports:{
   [d]:{checksum:'untouched',report:{coverage:{rows:[{...row(0),provider:'Tavily 公开索引'},row(1)]}}},
   '2026-12-26':{coverage:{rows:[{...row(2),at:'2026-12-26T00:00:00Z'}]}},
   '2026-12-11':{overview:{coverage:{rows:[{...row(3),at:'2026-12-11T00:00:00Z'}]}}},
   '2026-12-15':{status:'published',checksum:'metadata-only'}
  }
 }};
 const before=JSON.stringify(state.monitor);
 const stats=initSiteStats(state,plans);
 assert.equal(stats[siteKey(plans[0])].lastIndexConfirmedAt,at);
 assert.equal(stats[siteKey(plans[0])].lastTavilyCycleDay,d);
 assert.equal(stats[siteKey(plans[1])].lastCleanSuccessAt,null);
 assert.equal(stats[siteKey(plans[1])].consecutiveIndexFailures,1);
 const c=siteCoverage(plans,state.monitor,day,{...state,now});
 assert.deepEqual(c.rollingMetrics.periods.map(w=>[w.attempted,w.confirmed,w.success]),[[2,1,1],[3,2,2],[4,3,3]]);
 assert.equal(JSON.stringify(state.monitor),before);
});
test('one success plus one unresolved detail is not a clean day; a separate earlier clean day counts once',()=>{
 const state={monitor:{runs:[
  {reportDay:day,items:[item(0,'成功'),item(1,'待续查'),item(2,'成功')]},
  {reportDay:day,items:[item(0,'待续查'),item(1,'成功')]},
  {reportDay:'2026-12-26',items:[{...item(1,'成功'),at:'2026-12-26T00:00:00Z'}]}
 ]}};
 initSiteStats(state,plans);
 const c=siteCoverage(plans,state.monitor,day,{...state,now});
 assert.equal(c.rollingMetrics.cleanSites,1);
 assert.equal(c.rollingMetrics.cleanRate,c.rollingMetrics.periods[0].successRate);
 assert.deepEqual(c.rollingMetrics.periods.map(w=>w.success),[1,2,2]);
 assert.equal(c.searched,3);
});
test('historical and continuation detail budgets with zero requests never refresh attempt or success time',()=>{
 const historical={...item(0,'待续查'),plan:{...plans[0],historicalEntry:'https://0.example/fixture'},marketDiscovery:{requests:0}};
 const continuation={...item(1,'成功'),provider:'电商详情续查',marketDiscovery:{requests:0}};
 const index={...item(2,'待续查'),provider:'Bing 公开 RSS 索引',marketDiscovery:{requests:0}};
 const state={monitor:{runs:[{reportDay:day,items:[historical,continuation,index]}]}};
 const stats=initSiteStats(state,plans);
 for(const i of [historical,continuation]){
  assert.equal(noRequestItem(i),true);
  recordSite(state,i,day);
  assert.equal(stats[siteKey(i)].lastAttemptAt,null);
  assert.equal(stats[siteKey(i)].lastCleanSuccessAt,null);
  assert.equal(searchState(i),'deferred_no_request');
 }
 assert.equal(stats[siteKey(index)].lastIndexConfirmedAt,index.at);
 const c=siteCoverage(plans,state.monitor,day,{...state,now});
 assert.equal(c.rollingMetrics.executionRate,1/plans.length);
 assert.equal(c.rollingMetrics.periods[0].attempted,1);
 assert.equal(c.rollingMetrics.cleanSites,0);
 assert.equal(c.rollingMetrics.repeatRatio,0);
 assert.equal(c.rows[0].searchState,'deferred_no_request');
});
test('01/02 case folding and fair first pass by domain before bounded retries',()=>{
 assert.deepEqual(prioritizedAliases(['X ','丰疆智能','FJ Dynamics','FJD Trion','FJDynamics','fjdynamics','x']),['FJDynamics','FJ Dynamics','丰疆智能','FJD Trion','X']);
 const items=plans.slice(0,-1).map((_,i)=>item(i)),state={monitor:{runs:[{reportDay:day,items}]}};
 initSiteStats(state,plans);
 const q=()=>stageQueue(plans,state,day,{now,limit:60});
 assert.deepEqual(q().batch,[plans.at(-1)]);
 items.push(item(49));assert.equal(q().batch.length,2);
 items.push(item(0),item(1));assert.equal(q().cycleComplete,true);
});
test('13 old state backfill is idempotent, no history mutation, four partitions plus separate index evidence',()=>{
 const trace=[{called:true,source:'primary',outcome:'hit'}];
 const data=[{...item(0,'待续查'),sourceTrace:trace},{...item(1,'待续查'),provider:'电商详情续查'},item(2,'成功'),item(3)];
 const state={monitor:{runs:[{reportDay:day,items:data,deferredSites:[siteKey(plans[4])]}]}};
 const before=JSON.stringify(state.monitor);initSiteStats(state,plans);initSiteStats(state,plans);
 const c=siteCoverage(plans,state.monitor,day,{...state,now});
 assert.equal(c.searched+c.failedOnly+c.unattempted+c.rows.filter(r=>r.pending&&!r.failed&&!r.success).length,50);
 assert.ok(c.rows.every(r=>r.attempted===r.success+r.failed+r.pending));
 assert.equal(c.indexConfirmed,2);assert.equal(c.rollingMetrics.cleanSites,1);
 assert.equal(c.rows[4].searchState,'deferred_no_request');
 assert.equal(c.rollingMetrics.periods[2].attempted,4);assert.equal(c.rollingMetrics.sources.primary.rate,1);
 assert.equal(state.siteStats[siteKey(plans[3])].consecutiveIndexFailures,1);
 assert.equal(JSON.stringify(state.monitor),before);assert.equal(SEARCH_STATES.length,10);
 assert.equal(searchState({...item(0),errorCode:429}),'rate_limited');
});
test('04 scheduled no-request leaves saved cursor intact and pending counts do not become success',async()=>{
 const s=await initialState();s.monitor.reportPolicy=REPORT_POLICY;s.rows=[];s.selectedBrandIds=[];s.customAliases=['FJDynamics'];
 s.config={...s.config,regions:['US','DE'],platforms:['amazon']};s.cursor=5;
 const options={trigger:'schedule',budget:1,now:()=>new Date(now).toISOString(),clock:()=>now,wait:async()=>{},imageVerifier:async()=>{},
 fetcher:async()=>{throw Error('no traffic expected')}};
 s.searchProviders={primaryUntil:now+90000,rssUntil:now+90000,webUntil:now+90000};
 const p=await configure(s);assert.equal(p,await configure(s));
 const h=await scan(s,{...options,tavily:{summary:()=>({}),remaining:async()=>0}});
 assert.equal(h.attempted,0);assert.equal(s.cursor,5);assert.ok(Object.values(s.siteStats).every(r=>!r.lastAttemptAt));
 s.searchProviders={};
 const run=await scan(s,{...options,fetcher:async()=>({ok:true,json:async()=>({results:[]})}),
 marketProcessor:{expand:async()=>({results:[],discovery:{applied:true,complete:false,pending:[{}]}})}});
 assert.equal(run.pending,1);assert.equal(run.success,0);assert.equal(run.attempted,run.success+run.failed+run.pending);
 assert.ok(Object.values(s.siteStats).some(r=>r.lastIndexConfirmedAt&&!r.lastCleanSuccessAt));
});

test('AC-19 reports only the two confirmed query aliases while keeping the original five-term plan',async()=>{
 const state=await initialState();
 const terms=['FJDynamics','FJ Dynamics','丰疆智能','FJD Trion','Other Brand'];
 Object.assign(state,{selectedBrandIds:[],customAliases:terms,rows:[],includeWatch:false});
 state.config={...state.config,regions:['US'],platforms:['amazon']};
 state.monitor.reportPolicy=REPORT_POLICY;
 let sent;
 const run=await scan(state,{
  trigger:'schedule',budget:1,clock:()=>now,now:()=>new Date(now).toISOString(),
  wait:async()=>{},imageVerifier:async()=>{},
  marketProcessor:{expand:async results=>({results,discovery:{applied:false}})},
  tavily:{remaining:async()=>1,summary:()=>({remaining:1}),search:(url,options,send)=>send(url,options)},
  fetcher:async(url,options)=>{
   assert.equal(url,'https://api.tavily.com/search');
   sent=JSON.parse(options.body).query;
   return {ok:true,json:async()=>({results:[]})};
  }
 });
 const [i]=run.items;
 assert.equal(run.success,1);
 assert.deepEqual(i.plan.aliases,terms);
 assert.equal(i.query,i.plan.query);
 assert.ok(terms.every(a=>i.query.includes('"'+a+'"')));
 assert.deepEqual(terms.filter(a=>sent.includes('"'+a+'"')),terms.slice(0,2));
 assert.deepEqual(i.queriedAliases,terms.slice(0,2));
 assert.equal(siteCoverage(await configure(state),state.monitor,day,{...state,now}).rollingMetrics.combinations.distinctConfirmedAliases,2);
});
test('AC-19 long-unattempted is strictly beyond 48h including millisecond precision and missing evidence',()=>{
 const scope=plans.slice(0,6);
 const ages=[47*3600000,48*3600000,48*3600000+1,49*3600000,75*3600000,null];
 const siteStats=Object.fromEntries(scope.map((p,i)=>[siteKey(p),{
  lastAttemptAt:ages[i]===null?null:new Date(now-ages[i]).toISOString()
 }]));
 const c=siteCoverage(scope,{runs:[]},day,{siteStats,now});
 assert.deepEqual(c.rollingMetrics.longUnattempted,scope.slice(2).map(siteKey));
});
