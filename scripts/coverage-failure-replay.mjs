import assert from 'node:assert/strict';
import {addDay,cycleForDay} from '../report-cycle.js';
import {siteKey} from '../coverage.js';

// Isolate allocation fairness from variable quotas and source availability.
// Every site receives a real or simulated index attempt in every round.
// The primary index confirms all healthy sites. Other sources never confirm.
export function failureReplay(plans,faults,{tavilyPool,recordSite}){
 const keys=plans.map(siteKey).sort();
 assert.equal(keys.length,414);
 assert.equal(new Set(keys).size,414);
 const failed=new Set(keys.slice(0,faults));
 const counts=new Map(keys.map(k=>[k,{total:0,late:0}]));
 const state={siteStats:{}},daily=[];
 for(let d=1;d<=30;d++){
  const day=addDay('2027-01-02',d-1);
  let now=Date.parse(cycleForDay(day).startAt),faultCalls=0;
  const selected=new Set();
  for(let i=0;i<plans.length;i+=60){
   const pool=tavilyPool(plans.slice(i),state.siteStats,day,32-selected.size,now);
   for(const p of plans.slice(i,i+60)){
    const k=siteKey(p),primary=pool.has(k),ok=primary&&!failed.has(k);
    if(primary){
     assert.ok(!selected.has(k));
     selected.add(k);
     counts.get(k).total++;
     if(d>=15)counts.get(k).late++;
     if(!ok)faultCalls++;
    }
    now+=4000;
    const sourceTrace=[{source:'primary',called:primary,outcome:!primary?'quota-skip':ok?'zero':'scope-unverified'}];
    if(!ok)sourceTrace.push({source:'rss',called:true,outcome:'scope-unverified'});
    recordSite(state,{platform:p.platform,domain:p.domain,plan:p,at:new Date(now).toISOString(),
      status:ok?'成功':'失败',sourceTrace},day);
   }
  }
  assert.equal(selected.size,32);
  daily.push({day,attempted:plans.length,tavily:selected.size,faultCalls,healthyCalls:selected.size-faultCalls});
 }
 const healthy=keys.filter(k=>!failed.has(k)).map(k=>counts.get(k));
 const late=daily.slice(14),lateCalls=late.reduce((sum,d)=>sum+d.tavily,0);
 const lateFaultCalls=late.reduce((sum,d)=>sum+d.faultCalls,0);
 const summary={faults,healthy:healthy.length,lateCalls,lateFaultCalls,lateFaultShare:lateFaultCalls/lateCalls,
  lateHealthySites:healthy.filter(c=>c.late>0).length,
  healthyMin:Math.min(...healthy.map(c=>c.total)),healthyMax:Math.max(...healthy.map(c=>c.total)),
  faultMax:Math.max(...[...failed].map(k=>counts.get(k).total))};
 return {summary,daily};
}

export function assertFairRotation({summary:s}){
 assert.equal(s.lateCalls,512);
 assert.ok(s.lateFaultShare<0.10);
 assert.equal(s.lateHealthySites,414-s.faults);
 assert.ok(s.healthyMin>=2&&s.healthyMax-s.healthyMin<=1);
 assert.ok(s.faultMax<=5);
}
