import test from 'node:test';
import assert from 'node:assert/strict';
import {createTavilyBudget,dailyQuota} from '../cloud/tavily-budget.mjs';

const day = '2027-01-01';
const base = Date.parse(day+'T19:00:00+08:00');
const first = {current_plan:'Researcher',plan_limit:1000,plan_usage:0,paygo_usage:0};
const endpoint = 'https://api.tavily.com/search';
const body = {method:'POST',body:'{"search_depth":"basic","max_results":10}'};
function fixture(entry=null) {
  const f = {now:base, entry, rev:0, writes:0, reads:0, checks:0, posts:0, conflicts:0,
    keyData:{limit:null}, account:{...first}, sent:[]};
  f.make = (opts={})=>createTavilyBudget({
    clock:()=>f.now,apiKey:'fixture-only-credential',branch:'isolated',capOverride:35,
    request:async(path,method='GET',options)=>{
      assert.ok(path.startsWith('/contents/tavily-daily.json'));
      const sha=f.entry?'rev-'+f.rev:undefined;
      if(method==='GET'){
        f.reads++;
        if(!f.entry) throw Object.assign(Error('missing'),{status:404});
        return {sha,encoding:'base64',content:Buffer.from(JSON.stringify(f.entry)).toString('base64')};
      }
      assert.equal(options.branch,'isolated');
      f.writes++;
      f.now+=f.putMs||0;
      assert.equal(method,'PUT');
      if (f.conflicts>0 || sha!==options.sha) {
        f.conflicts=Math.max(0,f.conflicts-1);
        throw Object.assign(Error('CAS'),{status:409});
      }
      const bytes=Buffer.from(options.content,'base64').toString('utf8');
      assert.doesNotMatch(bytes,/fixture-only|Bearer|Authorization/);
      f.entry=JSON.parse(bytes);
      f.rev++;
      f.afterPut?.();
      if(f.lost)throw Error('reply lost');
      return {content:{sha:'rev-'+f.rev},commit:{sha:'a'.repeat(40)}};
    },
    fetcher:async(url,options)=>{
      assert.equal(url,'https://api.tavily.com/usage');
      assert.equal(options.redirect,'error');
      f.checks++;
      f.onCheck?.(f.checks);
      if(f.timeout)throw new DOMException('time limit','TimeoutError');
      return {ok:true,json:async()=>({account:f.account,key:f.keyData})};
    },...opts
  });
  f.send = async(url,options)=>{
    assert.equal(f.entry.version,2);
    assert.equal(url,endpoint);
    assert.equal(options.redirect,'error');
    f.posts++;
    f.sent.push(f.entry.usedToday);
    return {ok:true,status:200};
  };
  f.use=(b=f.make())=>b.search(endpoint,body,f.send);
  return f;
}

test('05/07: sole monthly credit is CAS-protected even across cold starts and stale usage',async()=>{
  const f=fixture();
  f.account.plan_usage=999;
  const workers=[f.make(),f.make()];
  assert.deepEqual(await Promise.all(workers.map(b=>b.remaining())),[1,1]);
  assert.equal(f.writes,0);
  const results=await Promise.allSettled(workers.map(b=>f.use(b)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(f.posts,1);
  assert.equal(f.entry.monthlyAvailable,0);
  f.now+=86400000;
  await assert.rejects(f.use(),{reason:'monthly-limit'});
  assert.equal(f.posts,1);
});
test('06: exhausted, unsafe, malformed and timed out accounts never send POST',async()=>{
  for(const account of [{plan_usage:1000},{plan_limit:1001},{plan_usage:-1},{paygo_usage:1},
    {paygo_enabled:true},{paygo_usage:null},{paygo_usage:'0'},{current_plan:'Team'},{current_plan:null}]){
    const f=fixture();Object.assign(f.account,account);
    assert.equal(await f.make().remaining(),0);
    await assert.rejects(f.use(),{code:'quota-skip'});
    assert.equal(f.posts+f.writes,0);
  }
  for(const config of [{timeout:true},{keyData:{limit:10,usage:10}},{keyData:{limit:1}}]){
    const f=Object.assign(fixture(),config);
    await assert.rejects(f.use(),{code:'quota-skip'});
    assert.equal(f.posts+f.writes,0);
  }
  const f=fixture();
  const b=f.make();
  for(const invalid of ['not-json','{"search_depth":"advanced"}',
    '{"search_depth":"basic","auto_parameters":true}','{"search_depth":"basic","max_results":11}'])
    await assert.rejects(b.search(endpoint,{...body,body:invalid},f.send),{reason:'invalid-request'});
  assert.equal(f.posts+f.writes+f.checks,0);
});
test('06: positive /usage survives restarts until its 2-minute refresh window, key change invalidates immediately',async()=>{
  const f=fixture();
  const b=f.make();
  await f.use(b);
  f.now+=13*60000-1;
  await f.use();
  assert.equal(f.checks,1);
  f.now++;f.account.paygo_usage=1;
  await assert.rejects(f.use(),{reason:'usage-unconfirmed'});
  assert.equal(f.checks,2);
  assert.equal(f.posts,2);
  const other=fixture();
  await other.use();
  other.account.paygo_usage=1;
  await assert.rejects(other.use(other.make({apiKey:'other-fixture'})),{reason:'usage-unconfirmed'});
  assert.equal(other.checks,2);
  assert.equal(other.posts,1);
});
test('AC-05: a new worker at 14m58s refreshes before a 5s PUT and can reserve again',async()=>{
  const f=fixture();
  await f.use();
  f.now+=14*60000+58000;
  f.putMs=5000;
  const worker=f.make();
  const outcomes=[];
  for(let n=0;n<2;n++)outcomes.push(await f.use(worker).then(()=> 'sent',e=>e.reason));
  assert.deepEqual({writes:f.writes,posts:f.posts,burned:f.writes-f.posts,outcomes},
    {writes:3,posts:3,burned:0,outcomes:['sent','sent']});
  assert.equal(f.checks,2);
  assert.equal(f.entry.usageAt,base+898000);
  assert.equal(worker.summary().reason,undefined);
});
test('AC-05: in-process reuse and a 409 reread respect the 13-minute refresh boundary',async()=>{
  for(const conflict of [false,true]){
    const f=fixture(),worker=f.make();
    await f.use(worker);
    f.now+=13*60000-1;
    if(conflict){f.putMs=1;f.conflicts=1;}
    else f.now++;
    f.account.paygo_usage=1;
    await assert.rejects(f.use(worker),{reason:'usage-unconfirmed'});
    assert.equal(f.checks,2);
    assert.equal(f.posts,1);
    assert.equal(f.rev,1);
    assert.equal(f.writes,conflict?2:1);
  }
});
test('AC-05: if /usage ages out before PUT, refresh once and verify the fresh balance',async()=>{
  for(const free of [true,false]){
    const f=fixture(),worker=f.make();
    f.onCheck=n=>{
      if(n===1)f.now+=15*60000;
      if(n===2&&!free)f.account.plan_usage=1000;
    };
    if(free){
      await f.use(worker);
      await f.use(worker);
      assert.equal(f.entry.usageAt,base+15*60000);
    }else await assert.rejects(f.use(worker),{reason:'monthly-limit'});
    assert.equal(f.checks,2);
    assert.equal(f.posts,free?2:0);
    assert.equal(f.writes,f.posts);
  }
});
test('AC-05: a second pre-write expiry refuses only that request, not the next one',async()=>{
  const f=fixture(),worker=f.make();
  f.onCheck=n=>{if(n<=2)f.now+=15*60000};
  await assert.rejects(f.use(worker),{reason:'expired'});
  assert.equal(f.checks,2);
  assert.equal(f.writes,0);
  await f.use(worker);
  assert.equal(f.checks,3);
  assert.equal(f.posts,1);
});
test('AC-05: a confirmed reservation that outlives the cache is sent once, next request revalidates',async()=>{
  const f=fixture(),worker=f.make();
  await f.use(worker);
  f.now+=13*60000-1;
  f.putMs=2*60000+2;
  await f.use(worker);
  assert.equal(f.checks,1);
  assert.equal(f.posts,2);
  f.account.paygo_usage=1;
  await assert.rejects(f.use(worker),{reason:'usage-unconfirmed'});
  assert.equal(f.checks,2);
  assert.equal(f.posts,f.writes);
  assert.equal(f.posts,2);
});
test('AC-05: a confirmed PUT cannot override an abort, midnight, or 18:00 cycle change',async()=>{
  for(const at of ['17:59:59','23:59:59','19:00:00']){
    const f=fixture(),controller=new AbortController();
    f.now=Date.parse(day+'T'+at+'+08:00');
    f.putMs=5000;
    if(at==='19:00:00')f.afterPut=()=>controller.abort();
    const worker=f.make();
    await assert.rejects(worker.search(endpoint,{...body,signal:controller.signal},f.send),{reason:'expired'});
    assert.equal(f.rev,1);
    assert.equal(f.posts,0);
  }
});
test('07: two stale writes re-read and succeed, a third conflict or ambiguous response blocks POST',async()=>{
  for(const conflicts of [1,2,3]){
    const f=fixture();f.conflicts=conflicts;
    if(conflicts===3)await assert.rejects(f.use(),{reason:'ledger-unconfirmed'});
    else await f.use();
    assert.equal(f.writes,Math.min(3,conflicts+1));
    assert.equal(f.reads,f.writes);
    assert.equal(f.posts,conflicts===3?0:1);
    assert.equal(f.checks,1);
  }
  const f=fixture();f.lost=true;f.account.plan_usage=999;
  await assert.rejects(f.use(),{reason:'ledger-unconfirmed'});
  f.lost=false;
  await assert.rejects(f.use(),{reason:'monthly-limit'});
  assert.equal(f.writes,1);assert.equal(f.posts,0);
});
test('08: 28, 29, 30 and 31 days smooth across restarts without exceeding 1,000 reservations',async()=>{
  for(const [month,days,sum] of [['2027-02',28,980],['2028-02',29,1000],['2027-04',30,1000],['2027-01',31,1000]]){
    const f=fixture();
    f.now=Date.parse(month+'-01T18:01:00+08:00');
    for(let i=0;i<days;i++){
      f.account.plan_usage=f.posts;
      const b=f.make();
      const cap=Math.min(35,Math.floor((1000-f.posts)/(days-i)));
      assert.equal(await b.remaining(),cap);
      for(let k=0;k<cap;k++)await f.use(b);
      assert.equal(await b.remaining(),0);
      assert.equal(f.entry.usedToday,cap);
      assert.equal(f.entry.usedInCycle,cap);
      assert.equal(f.entry.monthUsed,f.posts);
      f.now+=86400000;
    }
    assert.equal(f.posts,sum);
    assert.equal(f.checks,days);
  }
  assert.equal(dailyQuota('2027-01-01',5),1);
  assert.equal(dailyQuota('2027-01-01',0),0);
  assert.equal(dailyQuota('2027-01-01',1000,60),32);
  assert.equal(dailyQuota('2027-01-31',1000,99),35);
  assert.equal(dailyQuota('2027-01-01',1000,'4'),4);
  assert.equal(dailyQuota('2027-01-01',1000,'0'),0);
});
test('08: a single overnight cycle cannot spend both years’ daily budgets',async()=>{
  const f=fixture();
  f.now=Date.parse('2026-12-31T23:59:59+08:00');
  const b=f.make();
  for(let i=0;i<30;i++)await f.use(b);
  f.now+=2000;
  assert.equal(await b.remaining(),2);
  assert.equal(f.checks,2);
  await f.use(b);await f.use();
  await assert.rejects(f.use(),{reason:'daily-limit'});
  assert.equal(f.entry.month,'2027-01');
  assert.equal(f.entry.cycleDay,'2027-01-01');
  assert.equal(f.entry.usedInCycle,32);assert.equal(f.entry.usedToday,2);
  f.now=base;
  assert.equal(await b.remaining(),30);
});
test('13: conservative v1 start, no day/cycle slot reset, lower-only cap override',async()=>{
  const f=fixture({version:1,day,used:29});
  const b=f.make({capOverride:'30'});
  assert.equal(await b.remaining(),1);
  await f.use(b);
  assert.equal(f.entry.version,2);
  assert.equal(f.entry.usedToday,30);
  assert.equal(f.entry.usedInCycle,30);
  assert.equal(f.entry.monthUsed,30);
  assert.equal(await f.make({capOverride:35}).remaining(),0);
  assert.equal(await fixture().make({capOverride:'0'}).remaining(),0);
  const other=fixture({version:1,day:'2026-12-31',used:29});
  other.now=Date.parse('2027-01-01T00:00:01+08:00');
  assert.equal(await other.make().remaining(),3);
  const corrupt=fixture({...f.entry,usedInCycle:36});
  await assert.rejects(corrupt.use(),{reason:'ledger-unconfirmed'});
  assert.equal(corrupt.posts,0);
});
