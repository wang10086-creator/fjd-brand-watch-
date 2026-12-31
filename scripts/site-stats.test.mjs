import test from 'node:test';
import assert from 'node:assert/strict';
import {stageQueue,siteKey,siteCoverage} from '../coverage.js';
import {searchState,initSiteStats,SEARCH_STATES} from '../site-stats.js';
import {prioritizedAliases} from '../model.js';
import {initialState,configure,scan} from '../cloud/scan.mjs';
import {REPORT_POLICY} from '../report-cycle.js';
const day='2026-12-31',now=Date.parse('2026-12-30T11:00:00Z');
const plans=Array.from({length:50},(_,n)=>({platform:'p',domain:n+'.example',id:'p'+n,aliases:['FJDynamics']}));
const item=(n,status='失败')=>({...plans[n],plan:plans[n],at:new Date(now-3600000).toISOString(),status,keywordCombination:0});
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
