import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTavilyBudget,DAILY_LIMIT} from '../cloud/tavily-budget.mjs';
import {cloudSearch} from '../cloud/search.mjs';
import {searchDiagnostics} from '../cloud/search-diagnostics.mjs';
import {coverageQueue} from '../coverage.js';
import {scan,initialState} from '../cloud/scan.mjs';

const secret='test-fixture-not-a-credential';
const start=Date.parse('2026-12-31T10:00:00Z');
const host='https://api.tavily.com/search';
const example=(i=1)=>({id:'p'+i,platform:'shop',domain:'shop'+i+'.example',country:'US',
 aliases:['FJDynamics','Sveaverken'],query:'FJDynamics OR Sveaverken',terms:['for sale'],language:'en'});
const rss=url=>({ok:true,text:async()=>'<rss><channel><item><title>FJDynamics</title><link>'+url+'</link></item></channel></rss>'});
const reply=(results=[])=>({ok:true,status:200,json:async()=>({results})});
const off=()=>rss('https://elsewhere.example/a');
const hitHtml=domain=>({ok:true,text:async()=>'<a class="result__a" href="https://'+domain+'/a">FJDynamics AT2</a>'});
const basic={method:'POST',body:'{"search_depth":"basic"}'};
const allowed={current_plan:'Researcher',plan_usage:0,plan_limit:1000,paygo_usage:0};
function ledger(day='2026-12-31',used=0) {
 let value=used?{version:1,day,used}:null,sha=used?'base':null,writes=0;
 const request=async(path,method,body)=>{
  assert.ok(path.startsWith('/contents/tavily-daily.json'));
  if(method!=='PUT'){
   if(!value)throw Object.assign(Error('missing'),{status:404});
   return {sha,encoding:'base64',content:Buffer.from(JSON.stringify(value)).toString('base64')};
  }
  assert.equal(body.branch,'data-cloud');
  if((body.sha??null)!==sha)throw Object.assign(Error('conflict'),{status:409});
  value=JSON.parse(Buffer.from(body.content,'base64'));
  assert.equal(value.version,2);
  assert.ok(value.usedToday > 0 && value.usedToday <= value.dailyCap);
  assert.ok(value.usedInCycle > 0 && value.usedInCycle <= value.cycleLimit);
  assert.ok(value.monthUsed <= 1000);
  assert.equal(JSON.stringify(body).includes(secret),false);
  sha='revision-'+(++writes);
  return {content:{sha},commit:{sha}};
 };
 return {request,read:()=>value,writes:()=>writes};
}
function meter(db,extra={}) {
 return createTavilyBudget({apiKey:secret,branch:'data-cloud',clock:()=>start,request:db.request,capOverride:30,
  fetcher:async(url,opts)=>{
   assert.equal(url,'https://api.tavily.com/usage');
   assert.equal(opts.headers.Authorization,'Bearer '+secret);
   return {ok:true,json:async()=>({account:allowed,key:{usage:0,limit:null}})};
  },...extra});
}
test('two independent jobs share a reduced 30-call limit, then use free search across remaining sites',async()=>{
 const db=ledger(),state={},items=[];let primary=0,backup=0;
 for(let batch=0;batch<2;batch++){
  const tavily=meter(db);
  for(let i=0;i<20;i++){
   const p=example(20*batch+i);
   const found=await cloudSearch(p,{state,now:start,tavily,fetcher:async(url,init)=>{
    if(url===host){
     primary++;
     assert.equal(db.read().usedToday,primary);
     assert.equal(init.headers.Authorization,'Bearer '+secret);
     assert.equal(init.headers['X-Tavily-Access-Mode'],undefined);
     const body=JSON.parse(init.body);
     assert.equal(body.search_depth,'basic');
     assert.deepEqual(body.include_domains,[p.domain]);
     return reply(); // no automatic second paid query
    }
    assert.equal(init.headers.Authorization,undefined);
    assert.ok(url.startsWith('https://www.bing.com/'));
    backup++;return rss('https://'+p.domain+'/a');
   }});
   items.push(found);
  }
 }
 assert.equal(primary,30);assert.equal(backup,10);
 assert.equal(db.writes(),30);assert.equal(DAILY_LIMIT,35);
 assert.equal(db.read().dailyCap,30);
 assert.equal(searchDiagnostics(items).primary.outcomes['quota-skip'],10);
 assert.equal(items.filter(r=>r.outcome==='hit').length,10);
 assert.ok(!JSON.stringify({items,state}).includes(secret));
});
test('a booking before 18:00 binds the same calendar day but not the next overnight cycle after midnight',async()=>{
 const db=ledger('2026-12-31',29);let now=start-1000,called=0;
 const b=meter(db,{clock:()=>now});
 const take=()=>b.search(host,basic,async()=>{called++;return reply()});
 await take();now=start;
 await assert.rejects(take(),{reason:'daily-limit'});
 now=Date.parse('2026-12-31T15:59:59Z');
 await assert.rejects(take(),{reason:'daily-limit'});
 now+=1000;await take();
 assert.equal(db.read().day,'2027-01-01');assert.equal(db.read().usedToday,1);
 assert.equal(db.read().usedInCycle,1);assert.equal(called,2);
});
test('two workers racing for the last slot cannot both send, nor can a restarted job reuse it',async()=>{
 const db=ledger('2026-12-31',29);let calls=0;
 const make=()=>meter(db).search(host,basic,async()=>{calls++;throw Error('response lost')});
 await Promise.allSettled([make(),make()]);
 await assert.rejects(make(),{reason:'daily-limit'});
 assert.equal(calls,1);assert.equal(db.read().usedToday,30);
});
test('low account and key balances bind before the daily limit',async()=>{
 for(const [plan_usage,limit] of [[999,null],[50,6]]){
  const db=ledger(),b=meter(db,{fetcher:async()=>({ok:true,json:async()=>({account:{...allowed,plan_usage},key:{limit,usage:5}})})});
  await b.search(host,basic,async()=>reply());
  await assert.rejects(b.search(host,basic,async()=>reply()),{reason:'monthly-limit'});
  assert.equal(db.writes(),1);
 }
});
test('missing key, malformed usage, paid plan, exhausted account and failed persistence all bypass Tavily',async()=>{
 for(const opts of [{apiKey:''},{fetcher:async()=>({ok:false})},{fetcher:async()=>({ok:true,json:async()=>({})})},
  ...[{current_plan:'Bootstrap'},{paygo_usage:1},{plan_usage:1000}].map(changes=>({fetcher:async()=>({ok:true,json:async()=>({account:{...allowed,...changes},key:{}})})})),
  {request:async()=>({encoding:'base64',sha:'s',content:'not-valid'})},
  {request:async(path,method)=>{throw Object.assign(Error('error'),{status:method==='PUT'?503:404})}}]){
  const db=ledger(),b=meter(db,opts),seen=[];
  const d=await cloudSearch(example(),{tavily:b,now:start,fetcher:async(url,init)=>{seen.push(url);assert.ok(!init.headers.Authorization);return rss('https://shop1.example/x')}});
  assert.equal(d.sourceTrace[0].outcome,'quota-skip');assert.equal(d.sourceTrace[0].called,false);
  assert.equal(d.outcome,'hit');assert.equal(seen.length,1);assert.ok(seen[0].includes('bing.com'));
 }
});
test('a slow reservation cannot dispatch after abort or after day rollover',async()=>{
 for(const mode of ['cancel','midnight']){
  const db=ledger(),controller=new AbortController();let now=start,sent=0;
  const b=meter(db,{clock:()=>now,request:async(...args)=>{
   const result=await db.request(...args);
   if(mode==='cancel')controller.abort();else now+=86400000;
   return result;
  }});
  await assert.rejects(b.search(host,{...basic,signal:controller.signal},async()=>{sent++}),{code:'quota-skip'});
  assert.equal(sent,0);assert.equal(db.writes(),1);
 }
});
test('same site uses free search on repeat, known free hits get priority, 429 switches immediately',async()=>{
 const db=ledger(),tavily=meter(db),state={};let called=0;
 const fetcher=async url=>{
  if(url===host){called++;return called===1?reply():{ok:false,status:429}}
  return rss('https://'+(called===1?'shop1':'shop2')+'.example/x');
 };
 await cloudSearch(example(),{now:start,tavily,state,fetcher});
 const repeat=await cloudSearch(example(),{now:start,tavily,state,fetcher});
 assert.equal(repeat.sourceTrace[0].reason,'site-already-tried');
 const next=await cloudSearch(example(),{now:start,tavily,state,fetcher});
 assert.equal(next.sourceTrace[0].source,'rss');
 const limited=await cloudSearch(example(2),{now:start,tavily,state,fetcher});
 assert.equal(limited.sourceTrace[0].httpStatus,'http-429');assert.equal(limited.outcome,'hit');
 assert.equal(called,2);assert.equal(db.writes(),2);
});
test('off-site RSS immediately tries independent HTML. No wrong-domain or verification-page successes',async()=>{
 const tavily=meter(ledger('2026-12-31',30)),state={};const queries=[];
 for(let i=0;i<3;i++){
  const p=example(i);
  const r=await cloudSearch(p,{state,now:start,tavily,fetcher:async url=>{
   if(url.includes('duckduckgo'))return hitHtml(p.domain);
   queries.push(new URL(url).searchParams.get('q'));return off();
  }});
  assert.equal(r.outcome,'hit');assert.match(r.provider,/DuckDuckGo/);
  assert.ok(queries.at(-1).includes('site:'+p.domain));assert.equal(queries.length,i+1);
 }
 const calls=[];
 await assert.rejects(cloudSearch(example(4),{tavily,state,now:start,fetcher:async url=>{
  calls.push(url);return url.includes('duckduckgo')?{ok:true,text:async()=>'<form id="challenge-form"></form>'}:off();
 }}),e=>e.outcome==='pending'&&e.code==='scope-unverified');
 assert.match(calls[0],/duckduckgo/);assert.ok(!calls.some(u=>u===host));
});
test('unseen sites and longest waiting sites go first, recent failures still wait 20 minutes',()=>{
 const plans=[1,2,3,4].map(example);
 const item=(p,t)=>({platform:p.platform,domain:p.domain,plan:p,status:'失败',at:new Date(t).toISOString()});
 const monitor={runs:[{reportDay:'2026-12-30',items:[item(plans[0],start-86400000),item(plans[1],start-2*86400000)]},
 {reportDay:'2026-12-31',items:[item(plans[3],start-60000)]}]};
 assert.deepEqual(coverageQueue(plans,monitor,'2026-12-31',{now:start}).map(p=>p.id),['p3','p2','p1']);
});
test('scheduled and historical runner paths pass the same gate. Real scan continues on public RSS when depleted',async()=>{
 const code=await readFile(new URL('../cloud/runner.mjs',import.meta.url),'utf8');
 assert.equal(code.match(/await scan\(vault\.state,\{tavily,/g)?.length,2);
 const state=await initialState();
 state.config={...state.config,regions:['US','DE'],platforms:['amazon']};
 state.selectedBrandIds=[];state.customAliases=['FJDynamics'];state.includeWatch=false;
 const db=ledger('2026-12-31',30);const calls=[];
 const h=await scan(state,{budget:2,tavily:meter(db),wait:async()=>{},imageVerifier:async()=>{},
  marketProcessor:{expand:async results=>({results,discovery:{applied:false}})},
  fetcher:async url=>{calls.push(url);const domain=new URL(url).searchParams.get('q').match(/site:([^ ]+)/)[1];return rss('https://'+domain+'/a')}});
 assert.equal(h.success,2);assert.equal(calls.length,2);assert.ok(calls.every(url=>url.includes('bing.com')));
 assert.equal(db.writes(),0);
});
test('quota and both public sources cooling do not create phantom searches, failures or keyword completions',async()=>{
 const state=await initialState();
 state.config={...state.config,regions:['US','DE'],platforms:['amazon']};
 state.selectedBrandIds=[];state.customAliases=['FJDynamics'];state.includeWatch=false;
 const until=Date.now()+600000;
 state.searchProviders={rssUntil:until,webUntil:until};
 let requests=0;
 const h=await scan(state,{budget:2,tavily:meter(ledger('2026-12-31',30)),wait:async()=>{},
  imageVerifier:async()=>{},fetcher:async()=>{requests++;throw Error('unexpected request')}});
 assert.equal(requests,0);assert.equal(h.attempted,0);assert.equal(h.failed,0);assert.equal(h.success,0);
 assert.equal(h.deferred,1);assert.equal(h.items.length,0);assert.equal(h.cancelled,true);
 assert.ok(Object.values(state.queryRotation).every(r=>!Object.keys(r.combinations).length));
});
