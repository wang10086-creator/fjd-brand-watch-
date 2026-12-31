import test from 'node:test';
import assert from 'node:assert/strict';
import {marketBatch} from '../cloud/market-discovery.mjs';
import {expandMarket,selectContinuations} from '../cloud/detail-queue.mjs';
import {rotationPlan,recordRotation} from '../cloud/search-rotation.mjs';
import {siteKey} from '../coverage.js';

const hour=3600000,day=24*hour,start=Date.parse('2026-12-31T12:00:00Z');
const plan=(platform,domain=platform+'.com',id=platform)=>({id,platform,domain,country:'CN',aliases:['FJDynamics','Other','FJD Trion','Another','Final']});
const p=plan('pinduoduo'),s=plan('suning'),jd=plan('jd-cn','jd.com'),all=[p,s,jd];
const task=(p,n=0)=>({url:'https://'+p.domain+'/'+n,retryAt:0,attempts:0});
function seed(plans){
 return {marketDiscovery:Object.fromEntries(plans.map(p=>[p.id+':2',{pending:[task(p)]}]))};
}
function fixture(){
 let now=start;
 const calls=[],ok=new Set();
 const batch=(limits={})=>marketBatch({limits,clock:()=>now,wait:async ms=>{now+=ms},
  request:async url=>{calls.push(url);return {status:ok.has(url)?200:403,text:'local sample'}},
  detector:async({url},{request})=>({httpStatus:(await request(url,{})).status,finalUrl:url}),
  parser:async()=>({type:'detail',title:'FJDynamics AT2',content:'FJDynamics AT2',imageUrls:[]})
 });
 return {calls,ok,batch,time:()=>now,set:x=>{now=x}};
}
const at=n=>new Date(start+n*day).toISOString().slice(0,10);

test('C slots rotate by site and bind exact kc without consuming another primary position',async()=>{
 const f=fixture(),state=seed(all);
 state.marketDiscovery[p.id+':1']={pending:[{...task(p,1),retryAt:start+hour}]};
 state.marketDiscovery[p.id+'-extension:0']={pending:[task(p,3)]};
 const first=selectContinuations(state,all,at(0),start,99);
 assert.deepEqual(first.map(siteKey),[siteKey(jd),siteKey(p)]);
 assert.equal(first[1].keywordCombination,2);
 assert.equal(first[1].aliasOffset,4);
 const main=rotationPlan(state,p,at(0),start);
 recordRotation(state,main,at(0),'completed',new Date(start).toISOString());
 assert.equal(state.queryRotation[p.id].cursor,1);
 for(const chosen of first){
  assert.equal(rotationPlan(state,chosen,at(0),start),chosen);
  await expandMarket(f.batch(),state,chosen,{results:[]},at(0),start);
  recordRotation(state,chosen,at(0),'pending',new Date(start).toISOString());
 }
 assert.equal(state.queryRotation[p.id].cursor,1);
 await assert.rejects(expandMarket(f.batch(),state,first[1],{results:[]},at(0),start),{noRequest:true});
 assert.deepEqual(f.calls,[task(jd).url,task(p).url]);
 assert.deepEqual(selectContinuations(state,all,at(0),start+8*hour).map(siteKey),[siteKey(s)]);
 assert.equal(selectContinuations(structuredClone(state),all,at(1),start+day)[0].id,s.id);
 assert.equal(state.marketDiscovery[p.id+':1'].pending[0].attempts,0);
 assert.equal(state.marketDiscovery[p.id+'-extension:0'].pending[0].attempts,0);
});

test('URL failures wait 2h, 8h, 24h, 72h, 7d then one probe per 14d and recover',async()=>{
 const f=fixture(),url=task(p).url;
 let prev={},n=0;
 for(const delay of [2,8,24,72,168,336,336]){
  const now=f.time();
  prev=(await f.batch().expand([{url}],p,prev)).discovery;
  const t=prev.pending[0];
  assert.equal(t.retryAt,now+delay*hour);
  assert.equal(t.attempts,++n);
  assert.equal(t.quarantined,n>=6);
  f.set(t.retryAt-1);
  const waiting=(await f.batch().expand([{url}],p,prev)).discovery;
  assert.equal(f.calls.length,n);assert.equal(waiting.pending[0].retryAt,t.retryAt);
  f.set(t.retryAt);
 }
 f.ok.add(url);
 const d=(await f.batch().expand([],p,prev)).discovery;
 assert.equal(d.complete,true);assert.equal(d.confirmedDetails,1);assert.equal(f.calls.length,8);
});

test('five failed continuations quarantine only their sites for seven days and one successful probe reopens each',async()=>{
 const f=fixture(),state=seed([p,s]);
 for(const n of [0,1,2,3,6]){
  f.set(start+n*day);
  const picks=selectContinuations(state,[p,s],at(n),f.time());
  assert.equal(picks.length,2);
  for(const plan of picks)await expandMarket(f.batch(),state,plan,{results:[]},at(n),f.time());
  assert.equal(selectContinuations(state,[p,s],at(n),f.time()+22*hour).length,0);
 }
 assert.equal(f.calls.length,10);
 for(const plan of [p,s]){
  const stats=state.siteStats[siteKey(plan)];
  assert.equal(stats.consecutiveDetailFailures,5);assert.equal(stats.detailQuarantineUntil,start+13*day);
  f.set(start+7*day);
  const d=await expandMarket(f.batch(),state,{...plan,keywordCombination:0},{results:[task(plan,1),task(plan,2)]},at(7),f.time());
  assert.equal(d.discovery.complete,false);assert.equal(d.discovery.requests,0);
  for(const n of [0,1,2])f.ok.add(task(plan,n).url);
 }
 assert.equal(selectContinuations(state,[p,s],at(13),start+13*day-1).length,0);
 f.set(start+13*day);
 const probes=selectContinuations(state,[p,s],at(13),f.time());
 assert.equal(probes.length,2);
 for(const plan of probes){
  const {discovery:d}=await expandMarket(f.batch(),state,plan,{results:[]},at(13),f.time());
  const stats=state.siteStats[siteKey(plan)];
  assert.equal(d.requests,1);assert.equal(d.confirmedDetails,1);
  assert.equal(stats.consecutiveDetailFailures,0);assert.equal(stats.detailQuarantineUntil,0);
  assert.equal(Date.parse(stats.lastDetailProbeAt),start+13*day);
 }
 assert.equal(f.calls.length,12);
});

test('unvisited sixth URL waits 30 minutes and a budget-only continuation makes no false request',async()=>{
 const f=fixture(),state={};
 const seeds=Array.from({length:6},(_,n)=>task(p,n));
 for(const t of seeds)f.ok.add(t.url);
 const result=await expandMarket(f.batch(),state,{...p,keywordCombination:0},{results:seeds},at(0),f.time());
 const t=result.discovery.pending[0];
 assert.equal(f.calls.length,5);assert.equal(t.attempts,0);
 assert.equal(t.retryAt,f.time()+hour/2);
 f.set(t.retryAt-1);assert.equal(selectContinuations(state,[p],at(0),f.time()).length,0);
 f.set(t.retryAt);
 const [picked]=selectContinuations(state,[p],at(0),f.time());
 await assert.rejects(expandMarket(f.batch({requests:0}),state,picked,{results:[]},at(0),f.time()),{noRequest:true});
 assert.equal(f.calls.length,5);assert.equal(state.siteStats[siteKey(p)].consecutiveDetailFailures,0);
 assert.equal(state.marketDiscovery[p.id+':0'].pending[0].retryAt,f.time()+hour/2);
});

test('new index and sibling keyword cannot bypass an existing URL cooldown or consume a continuation',async()=>{
 const f=fixture(),state=seed([p]);
 const [chosen]=selectContinuations(state,[p],at(0),start);
 await expandMarket(f.batch(),state,chosen,{results:[]},at(0),start);
 f.set(start+hour);
 for(const kc of [0,2]){
  const d=await expandMarket(f.batch(),state,{...p,keywordCombination:kc},{results:[task(p)]},at(0),f.time());
  assert.equal(d.discovery.pending[0].attempts,1);
  assert.equal(d.discovery.pending[0].retryAt,start+2*hour);
 }
 f.set(start+3*hour);
 await expandMarket(f.batch(),state,{...p,keywordCombination:1},{results:[task(p)]},at(0),f.time());
 assert.equal(f.calls.length,1);
 assert.equal(selectContinuations(state,[p],at(0),f.time()).length,0);
});

test('regrouped compact historical pending work is retained only for active scope and exact bucket',()=>{
 const old={id:'old-combination',country:p.country,domain:p.domain,platform:p.platform};
 const state={monitor:{runs:[{items:[{plan:old}]}]},marketDiscovery:{'old-combination:0':{
  signature:JSON.stringify([p.platform,p.domain,['fjdynamics'],[]]),pending:[task(p)]
 }}};
 const before=JSON.stringify(state);
 const [x]=selectContinuations(state,[p],at(0),start);
 assert.equal(x.continuationKey,'old-combination:0');
 assert.deepEqual(x.aliases,['FJDynamics']);
 assert.equal(selectContinuations(state,[{...p,country:'GB'}],at(0),start).length,0);
 assert.equal(selectContinuations(state,[{...p,aliases:['Other']}],at(0),start).length,0);
 assert.equal(JSON.stringify(state),before);
});
