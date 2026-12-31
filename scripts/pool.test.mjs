import test from 'node:test';
import assert from 'node:assert/strict';
import {siteKey,tavilyPool,runnableBatch,stageQueue,repeatSlots} from '../coverage.js';
import {buildPlans,defaults} from '../model.js';
import {unattemptedCount} from '../cloud/automation.mjs';
import {cloudSearch} from '../cloud/search.mjs';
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
