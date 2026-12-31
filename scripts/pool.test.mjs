import test from 'node:test';
import assert from 'node:assert/strict';
import {siteKey,tavilyPool} from '../coverage.js';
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
