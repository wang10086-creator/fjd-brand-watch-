import test from 'node:test';
import assert from 'node:assert/strict';
import {siteKey,tavilyPool,runnableBatch,stageQueue,repeatSlots} from '../coverage.js';
import {buildPlans,defaults} from '../model.js';
import {unattemptedCount} from '../cloud/automation.mjs';
import {cloudSearch} from '../cloud/search.mjs';
import {initialState,mergeState} from '../cloud/scan.mjs';
import {captureCheckpointBaseline,buildIncrementalCheckpoint,applyIncrementalCheckpoint} from '../cloud/incremental-checkpoint.mjs';
import {initSiteStats,recordSite} from '../site-stats.js';
import {failureReplay,assertFairRotation} from './coverage-failure-replay.mjs';
const plans=Array.from({length:414},(_,i)=>({platform:'p',domain:i+'.example',country:'US',aliases:['FJDynamics'],query:'FJDynamics'}));
test('20 full coverage for 15 days with no phase lock, independent of execution order',()=>{
 const stats={},seen=new Set();
 for(let d=1;d<=15;d++){
  const day='2027-01-'+String(d).padStart(2,'0');
  let slots=30;
  for(let i=0;i<414;i+=60){
   const pool=tavilyPool(plans.slice(i),stats,day,slots);
   for(const p of plans.slice(i,i+60)){
    const key=siteKey(p),row=stats[key]??={};
    row.lastAttemptAt=Date.parse(day)+i;
    if(!pool.has(key))continue;
    seen.add(key);slots--;row.lastTavilyAt=row.lastIndexConfirmedAt=Date.parse(day);row.lastTavilyCycleDay=day;
   }
  }
  assert.equal(slots,0);
  if(d===14)assert.ok(seen.size>=394);
 }
 assert.equal(seen.size,414);
});
test('selected sites use one basic query with ten results, others only use public indexes',async()=>{
 const now=Date.parse('2027-01-01T12:00Z');
 const posts=[];
 const tavily={search:(url,init,send)=>send(url,init)};
 const fetcher=async(url,init)=>{
  if(url.includes('bing.com'))return {ok:true,text:async()=>'<rss><channel></channel></rss>'};
  posts.push(JSON.parse(init.body));return {ok:true,json:async()=>({results:[]})};
 };
 const opts={tavily,fetcher,now,tavilyEligibleSites:new Set([siteKey(plans[1])])};
 const r=await cloudSearch(plans[0],opts);
 assert.equal(r.sourceTrace.find(t=>t.source==='primary').reason,'not-selected-for-tavily-slot');
 await cloudSearch(plans[1],opts);
 assert.equal(posts.length,1);assert.equal(posts[0].max_results,10);assert.equal(posts[0].search_depth,'basic');
 assert.deepEqual(posts[0].include_domains,[plans[1].domain]);
});
test('a selected site beyond 60 cooled domains can still use the sole available source',()=>{
 const list=[...plans.slice(0,60),{platform:'a',domain:'last.example'}];
 const stage=stageQueue(list,{monitor:{runs:[]}},'2027-01-01');
 const pool=tavilyPool(stage.candidates,{},'2027-01-01',1);
 assert.equal(stage.batch.length,60);
 assert.deepEqual(runnableBatch(stage,pool,()=>false),[list.at(-1)]);
 assert.deepEqual(runnableBatch(stage,new Set(),()=>false),list.slice(0,1));
 assert.deepEqual(runnableBatch(stage,pool,()=>true),list.slice(0,60));
});
test('continuation and history slots do not replace the first index request or escape repeat bounds',()=>{
 const day='2027-01-01',items=plans.slice(0,21).map((p,i)=>({...p,status:'待续查',
  provider:i%2?'电商详情续查':'历史电商入口详情核验',marketDiscovery:{requests:1}}));
 const state={siteStats:Object.fromEntries(plans.map(p=>[siteKey(p),{}])),monitor:{
  coverageScopes:{[day]:plans},runs:[{reportDay:day,items}]}};
 assert.equal(repeatSlots(state,day),0);
 assert.equal(unattemptedCount(state,day),414);
 assert.deepEqual(stageQueue(plans,state,day).batch,plans.slice(0,60));
 items.push(...plans.map(p=>({...p,status:'失败'})));
 assert.equal(stageQueue(plans,state,day).cycleComplete,true);
});
test('alias consolidation preserves listed markets and mandatory context of alternate case variants',()=>{
 const pp=buildPlans({...defaults,regions:['US','DE'],platforms:['amazon'],aliases:['EX','ex'],
  aliasTerritories:{EX:['US'],ex:['DE']},platformTerritory:'listed',
  termRules:[{text:'ex',requiresContext:true,contextTerms:['autosteer']}]});
 assert.equal(new Set(pp.map(p=>p.domain)).size,2);
 assert.ok(pp.every(p=>p.query.includes('autosteer')&&p.aliases.length===1&&p.termRules.find(r=>r.text==='EX').requiresContext));
});
for(const faults of [15,35])test('AC-01/20: 30 full passes with '+faults+' permanently failing Tavily sites leave all healthy sites in rotation',()=>{
 assertFairRotation(failureReplay(plans,faults,{tavilyPool,recordSite}));
});
test('AC-01/20: first chances precede repeat attempts, then oldest primary allocation wins regardless of success',()=>{
 const stats={},saved=(i,row)=>{stats[siteKey(plans[i])]=row;};
 saved(0,{lastIndexConfirmedAt:2,lastTavilyAt:1});
 saved(1,{lastTavilyAt:2,consecutiveIndexFailures:15});
 saved(2,{lastIndexConfirmedAt:3});
 saved(3,{lastTavilyAt:1,lastIndexConfirmedAt:1});
 saved(4,{lastTavilyAt:1,lastIndexConfirmedAt:1,consecutiveIndexFailures:2});
 saved(5,{lastTavilyAt:1,lastIndexConfirmedAt:1,consecutiveIndexFailures:2});
 saved(6,{lastTavilyCycleDay:'2027-01-01'});
 saved(7,{tavilyBackoffUntil:101});
 const selected=tavilyPool(plans.slice(0,9).reverse(),stats,'2027-01-01',9,100);
 assert.deepEqual([...selected],[8,2,4,5,3,0,1].map(i=>siteKey(plans[i])));
});
test('AC-01: third and fourth failures wait seven and fourteen days; an actual probe resets both fields',()=>{
 const p=plans[0],key=siteKey(p),state={monitor:{runs:[]}},dayMs=86400000;
 const row=initSiteStats(state,[p])[key];
 const start=Date.parse('2027-01-01T11:00Z');
 const probe=(at,day,outcome,called=true,free=false)=>{
  const sourceTrace=[{source:'primary',called,outcome}];
  if(free)sourceTrace.push({source:'rss',called:true,outcome:'zero'});
  recordSite(state,{...p,at:new Date(at).toISOString(),sourceTrace,
   status:outcome==='zero'||free?'成功':'失败'},day);
 };
 for(let n=1;n<=3;n++){
  probe(start+n*dayMs,'2027-01-0'+(n+2),'scope-unverified');
  assert.equal(row.consecutiveTavilyFailures,n);
  assert.equal(row.tavilyBackoffUntil,n===3?start+10*dayMs:0);
 }
 probe(start+4*dayMs,'2027-01-06','quota-skip',false,true);
 assert.equal(row.consecutiveTavilyFailures,3);
 assert.equal(row.lastTavilyCycleDay,'2027-01-05');
 const allowed=(day,t)=>tavilyPool([p,p],state.siteStats,day,2,t).size;
 const first=start+10*dayMs,second=first+14*dayMs;
 assert.equal(allowed('2027-01-12',first-1),0);
 assert.equal(allowed('2027-01-12',first),1);
 probe(first,'2027-01-12','source-unavailable');
 assert.equal(row.consecutiveTavilyFailures,4);
 assert.equal(row.tavilyBackoffUntil,second);
 assert.equal(allowed('2027-01-26',second-1),0);
 assert.equal(allowed('2027-01-26',second),1);
 probe(second,'2027-01-26','zero');
 assert.equal(row.consecutiveTavilyFailures,0);
 assert.equal(row.tavilyBackoffUntil,0);
 assert.equal(allowed('2027-01-26',second+1),0);
 assert.equal(allowed('2027-01-27',second+dayMs),1);
 // An actual primary attempt followed by successful fallback confirms this item.
 probe(second+dayMs,'2027-01-27','network-timeout');
 probe(second+2*dayMs,'2027-01-28','scope-unverified',true,true);
 assert.equal(row.consecutiveTavilyFailures,0);
});
test('AC-01: legacy site stats gain defaults; sparse checkpoint and device merge retain Tavily backoff',async()=>{
 const p=plans[0],key=siteKey(p),state=await initialState();
 state.rows=[];
 const vault={revision:1,state,delivery:{},runtime:{}},target=structuredClone(vault);
 const checkpoint=()=>{
  const baseline=captureCheckpointBaseline(target);
  vault.revision++;
  const delta=buildIncrementalCheckpoint(vault,{baseline,now:()=> '2027-01-05T11:05:00Z'});
  assert.equal(applyIncrementalCheckpoint(target,JSON.parse(JSON.stringify(delta))).applied,true);
  return delta;
 };
 state.siteStats={[key]:{lastTavilyCycleDay:'2026-12-30'}};
 checkpoint();
 const restored=target.state.siteStats[key];
 const merged=mergeState(structuredClone(state),structuredClone(state)).siteStats[key];
 const initialized=initSiteStats(structuredClone(state),[p])[key];
 for(const legacy of [restored,merged,initialized]){
  assert.equal(legacy.consecutiveTavilyFailures,0);
  assert.equal(legacy.tavilyBackoffUntil,0);
  assert.equal(legacy.lastTavilyCycleDay,'2026-12-30');
 }
 for(let n=1;n<=3;n++){
  recordSite(state,{...p,at:'2027-01-0'+n+'T11:00:00Z',status:'失败',
    sourceTrace:[{source:'primary',called:true,outcome:'scope-unverified'}]},'2027-01-0'+(n+1));
 }
 assert.equal(checkpoint().cursorMapDeltas.siteStats[key].consecutiveTavilyFailures,3);
 assert.equal(target.state.siteStats[key].tavilyBackoffUntil,Date.parse('2027-01-10T11:00Z'));
 const incoming=structuredClone(target.state);
 incoming.siteStats={[key]:{consecutiveTavilyFailures:0,tavilyBackoffUntil:0}};
 assert.deepEqual(mergeState(target.state,incoming).siteStats,state.siteStats);
});
