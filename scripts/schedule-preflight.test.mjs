import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
 BACKUP_NIGHT_SCAN_CRONS,
 BACKUP_SEAL_WATCHDOG_CRONS,
 evaluateSchedulePreflight,
 runSchedulePreflight
} from '../cloud/schedule-preflight.mjs';
import {REPORT_POLICY} from '../report-cycle.js';
import {cycleCompletion,progressSnapshot,retryAfterAt} from '../cloud/automation.mjs';
import {continuationInfo} from '../execution-progress.js';
import {imageStatusProjection} from '../cloud/image-operation.mjs';
import {siteCoverage,siteKey} from '../coverage.js';

const SKIPPED=[{from:'2026-11-15',to:'2026-11-26'}];

function sampleStatus(overrides={}){
 return {
  runtime:{
   phase:'ready',
   operation:'auto',
   lastError:'',
   reportTiming:{dueAt:null},
   textExport:{status:'verified'},
   endedAt:'2026-11-26T22:47:02.000Z',
   ...(overrides.runtime||{})
  },
  automation:{
   policy:REPORT_POLICY,
   cooldownUntil:0,
   progress:{
    reportDay:'2026-11-27',
    startedAt:'2026-11-26T22:41:52.000Z',
    endedAt:'2026-11-26T22:45:23.000Z',
    running:false,
    ...(overrides.progress||{})
   },
   todayScheduled:overrides.todayScheduled||[
    {reportDay:'2026-11-27',startedAt:'2026-11-26T22:41:52.000Z',endedAt:'2026-11-26T22:45:23.000Z',attempted:60}
   ],
   continuation:{
    day:'2026-11-27',
    remainingBudget:605,
    status:'scheduled',
    ...(overrides.continuation||{})
   },
   archive:{
    formalReports:overrides.formalReports||[
     {day:'2026-11-14',status:'published'}
    ]
   }
  }
 };
}

function sampleDailyText(days=['2026-11-14']){
 return {
  format:'fjd-daily-text-index',
  version:1,
  reports:days.map(day=>({report_day:day,status:'complete',complete:true}))
 };
}

test('manual operations always enter; all primary crons exit after a complete daytime seal',()=>{
 const status=sampleStatus({formalReports:[{day:'2026-11-14',status:'published'},{day:'2026-11-27',status:'published'}]});
 const index=sampleDailyText(['2026-11-14','2026-11-27']);
 const now=Date.parse('2026-11-27T01:50:00Z');
 assert.equal(evaluateSchedulePreflight({eventName:'workflow_dispatch',schedule:'',now,status,dailyTextIndex:index,skippedRanges:SKIPPED}).skip,false);
 for(const primary of ['0,30 10-23 * * *','0,30 0 * * *','0,10 1 * * *','30,50 1 * * *','10,40 2 * * *','10 3-9 * * *']){
  const res=evaluateSchedulePreflight({eventName:'schedule',schedule:primary,now,status,dailyTextIndex:index,skippedRanges:SKIPPED});
  assert.equal(res.skip,true,primary);
  assert.equal(res.reason,'today-already-sealed-and-published');
 }
});

test('seal watchdog runs when today is unsealed, skips with 0 commits once sealed and text-exported',()=>{
 const now=Date.parse('2026-11-27T01:33:00Z'); // 09:33 Beijing
 const unsealed=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'33,41,53 1 * * *',
  now,
  status:sampleStatus(),
  dailyTextIndex:sampleDailyText(['2026-11-14']),
  skippedRanges:SKIPPED
 });
 assert.equal(unsealed.skip,false);
 assert.equal(unsealed.reason,'today-seal-pending');
 assert.equal(unsealed.day,'2026-11-27');

 const sealed=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'33,41,53 1 * * *',
  now:Date.parse('2026-11-27T01:41:00Z'),
  status:sampleStatus({
   runtime:{reportTiming:{dueAt:'2026-11-27T09:30:00+08:00',checkedAt:'2026-11-27T02:51:11.927Z',lateByMs:4871927}},
   formalReports:[{day:'2026-11-14',status:'published'},{day:'2026-11-27',status:'published'}]
  }),
  dailyTextIndex:sampleDailyText(['2026-11-14','2026-11-27']),
  skippedRanges:SKIPPED
 });
 assert.equal(sealed.skip,true);
 assert.equal(sealed.reason,'today-already-sealed-and-published');

 // Still pending if reportTiming.dueAt points to an unsealed day
 const pendingDue=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'33,41,53 1 * * *',
  now:Date.parse('2026-11-27T01:41:00Z'),
  status:sampleStatus({
   runtime:{reportTiming:{dueAt:'2026-11-27T09:30:00+08:00'}},
   formalReports:[{day:'2026-11-14',status:'published'}]
  }),
  dailyTextIndex:sampleDailyText(['2026-11-14']),
  skippedRanges:SKIPPED
 });
 assert.equal(pendingDue.skip,false);
 assert.equal(pendingDue.reason,'report-timing-due');
});

test('seal watchdog fails open on missing remote state, runtime errors, unconfirmed textExport, or missing prior day',()=>{
 const now=Date.parse('2026-11-28T01:41:00Z');
 const sealed28Status=sampleStatus({
  formalReports:[{day:'2026-11-28',status:'published'}]
 });
 const sealed28Text=sampleDailyText(['2026-11-28']);

 assert.equal(evaluateSchedulePreflight({eventName:'schedule',schedule:'7,23,43 2 * * *',now,status:null,dailyTextIndex:sealed28Text,skippedRanges:SKIPPED}).skip,false);
 assert.equal(evaluateSchedulePreflight({eventName:'schedule',schedule:'7,23,43 2 * * *',now,status:sealed28Status,dailyTextIndex:null,skippedRanges:SKIPPED}).skip,false);

 // 2026-11-27 is NOT in skippedRanges and missing -> must NOT skip!
 const missingPrior=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'7,23,43 2 * * *',
  now,
  status:sealed28Status,
  dailyTextIndex:sealed28Text,
  skippedRanges:SKIPPED
 });
 assert.equal(missingPrior.skip,false);
 assert.equal(missingPrior.reason,'prior-day-seal-pending');
 assert.equal(missingPrior.day,'2026-11-27');

 // Recovery needed if textExport unconfirmed or lastError present
 const unconfirmed=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'17 3-9 * * *',
  now:Date.parse('2026-11-27T03:17:00Z'),
  status:sampleStatus({
   runtime:{textExport:{status:'unconfirmed'}},
   formalReports:[{day:'2026-11-27',status:'published'}]
  }),
  dailyTextIndex:sampleDailyText(['2026-11-27']),
  skippedRanges:SKIPPED
 });
 assert.equal(unconfirmed.skip,false);
 assert.equal(unconfirmed.reason,'recovery-needed');
});

test('night off-peak backup respects cooldown for same cycle, runs when primary cron dropped, and rescues delayed post-09:30 seal',()=>{
 // Primary ran at 22:45Z -> backup at 22:47Z (2 min later) skips
 const recent=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'17,47 10-23 * * *',
  now:Date.parse('2026-11-26T22:47:00Z'),
  status:sampleStatus(),
  dailyTextIndex:sampleDailyText(['2026-11-14']),
  skippedRanges:SKIPPED
 });
 assert.equal(recent.skip,true);
 assert.equal(recent.reason,'recent-scan-within-cooldown');

 // Primary at 23:00Z dropped -> backup at 23:17Z (32 min later) runs!
 const dropped=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'17,47 10-23 * * *',
  now:Date.parse('2026-11-26T23:17:00Z'),
  status:sampleStatus(),
  dailyTextIndex:sampleDailyText(['2026-11-14']),
  skippedRanges:SKIPPED
 });
 assert.equal(dropped.skip,false);
 assert.equal(dropped.reason,'backup-scan-needed');

 // New evening business cycle (10:17Z = 18:17 Beijing for 2026-11-28) is NOT blocked by 2026-11-27 progress
 const newCycle=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'17,47 10-23 * * *',
  now:Date.parse('2026-11-27T10:17:00Z'),
  status:sampleStatus({
   runtime:{endedAt:'2026-11-27T10:12:00.000Z'},
   progress:{reportDay:'2026-11-27',endedAt:'2026-11-27T01:12:00.000Z'}
  }),
  dailyTextIndex:sampleDailyText(['2026-11-27']),
  skippedRanges:SKIPPED
 });
 assert.equal(newCycle.skip,false);
 assert.equal(newCycle.day,'2026-11-28');

 // Post-cutoff pre-seal gap (09:24 Beijing) skips; delayed past 09:30 with unsealed today runs!
 const gap=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'4,14 1 * * *',
  now:Date.parse('2026-11-27T01:24:00Z'),
  status:sampleStatus(),
  dailyTextIndex:sampleDailyText(['2026-11-14']),
  skippedRanges:SKIPPED
 });
 assert.equal(gap.skip,true);
 assert.equal(gap.reason,'post-cutoff-pre-seal-window');

 const delayedSeal=evaluateSchedulePreflight({
  eventName:'schedule',
  schedule:'4,14 1 * * *',
  now:Date.parse('2026-11-27T01:35:00Z'),
  status:sampleStatus(),
  dailyTextIndex:sampleDailyText(['2026-11-14']),
  skippedRanges:SKIPPED
 });
 assert.equal(delayedSeal.skip,false);
 assert.equal(delayedSeal.reason,'delayed-night-cron-seal-needed');
});

test('runSchedulePreflight writes GITHUB_OUTPUT, fails open on HTTP 500, and never leaks token',async()=>{
 const outputs=[];
 const cfg={repository:'wang10086-creator/fjd-brand-watch-',branch:'data-cloud',skippedReportRanges:SKIPPED};
 const secretToken='ghs_SYNTHETIC_NEVER_LOG_TOKEN';

 const okRes=await runSchedulePreflight({
  env:{GITHUB_EVENT_NAME:'schedule',FJD_SCHEDULE:'33,41,53 1 * * *',GITHUB_TOKEN:secretToken,GITHUB_OUTPUT:'/fake/out'},
  config:cfg,
  now:Date.parse('2026-11-27T01:41:00Z'),
  fetcher:async url=>({
   ok:true,
   json:async()=>url.includes('daily-text/index.json')
    ?sampleDailyText(['2026-11-14','2026-11-27'])
    :sampleStatus({formalReports:[{day:'2026-11-14',status:'published'},{day:'2026-11-27',status:'published'}]})
  }),
  append:async(_path,line)=>{outputs.push(line);}
 });
 assert.equal(okRes.skip,true);
 assert.match(outputs[0],/skip_run=true/);
 assert.ok(!outputs.join('').includes(secretToken));

 const errRes=await runSchedulePreflight({
  env:{GITHUB_EVENT_NAME:'schedule',FJD_SCHEDULE:'33,41,53 1 * * *',GITHUB_TOKEN:secretToken,GITHUB_OUTPUT:'/fake/out'},
  config:cfg,
  now:Date.parse('2026-11-27T01:41:00Z'),
  fetcher:async()=>({ok:false,status:500}),
  append:async(_path,line)=>{outputs.push(line);}
 });
 assert.equal(errRes.skip,false);
 assert.match(outputs[1],/skip_run=false/);
});

test('fjd-cloud.yml wires all off-peak backup crons, preflight guard, and preserves upstream pause and mirror exclusions',async()=>{
 const yml=await readFile(new URL('../.github/workflows/fjd-cloud.yml',import.meta.url),'utf8');
 for(const cron of [...BACKUP_NIGHT_SCAN_CRONS,...BACKUP_SEAL_WATCHDOG_CRONS]){
  assert.ok(yml.includes(`'${cron}'`),`missing backup cron ${cron}`);
 }
 assert.match(yml,/id:\s*preflight/);
 assert.match(yml,/node cloud\/schedule-preflight\.mjs/);
 assert.match(yml,/FJD_UPSTREAM_BOT_PAUSED:\s*'true'/);
 for(const cron of ['4,14 1 * * *','33,41,53 1 * * *','7,23,43 2 * * *','17 3-9 * * *']){
  const matches=yml.match(new RegExp(`github\\.event\\.schedule != '${cron.replace(/\*/g,'\\*')}'`,'g'))||[];
  assert.equal(matches.length,2,`expected mirror steps to skip ${cron}`);
 }
});

test('a late day watchdog scans the new Beijing cycle even when both previous days are sealed',()=>{
 const day='2026-11-29',prev=['2026-11-27','2026-11-28'];
 const status=sampleStatus({formalReports:prev.map(day=>({day,status:'published'}))});
 const now=Date.parse('2026-11-28T18:18:00+08:00');
 const check=(at=now,schedule='17 3-9 * * *')=>evaluateSchedulePreflight({
  eventName:'schedule',schedule,now:at,status,dailyTextIndex:sampleDailyText(prev)
 });
 status.automation.coverage={day,total:414,unattempted:238};
 status.automation.progress={reportDay:day,endedAt:new Date(now-180000).toISOString()};
 assert.equal(check().skip,false);
 assert.equal(check().day,day);
 assert.equal(check(now-1).skip,true);
 for(const cron of [...BACKUP_NIGHT_SCAN_CRONS,...BACKUP_SEAL_WATCHDOG_CRONS,'0,30 10-23 * * *']){
  assert.equal(check(now,cron).skip,false,cron);
  assert.equal(check(Date.parse('2026-11-28T14:35:00+08:00'),cron).skip,true,cron);
 }
 status.automation.coverage.unattempted=0;
 assert.equal(check().skip,true);
 status.automation.coverage.unattempted=238;
 status.automation.cooldownUntil=new Date(now+1).toISOString();
 assert.equal(check().reason,'provider-cooldown-active');
 assert.equal(check(now+1).skip,false);
 status.automation.progress={reportDay:day,startedAt:new Date(now-300000).toISOString(),running:true};
 assert.equal(check(now+1).reason,'active-scan');
 assert.equal(check(now+24*60000).skip,false);
 status.automation.continuation={day,remainingBudget:0};
 assert.equal(check(now+24*60000).reason,'daily-budget-exhausted');
 assert.equal(check(Date.parse(day+'T09:18:00+08:00')).reason,'too-close-to-cutoff');
});

test('primary cron reads both public summaries and fails open on an incomplete read or outstanding delivery',async()=>{
 const day='2026-11-27';
 const status=sampleStatus({formalReports:[{day,status:'published'}]});
 const env={GITHUB_EVENT_NAME:'schedule',FJD_SCHEDULE:'0,30 10-23 * * *'};
 const config={repository:'fixture/repo',skippedReportRanges:SKIPPED};
 const run=(fetcher)=>runSchedulePreflight({env,config,now:Date.parse(day+'T12:00:00+08:00'),fetcher});
 const calls=[];
 const fetcher=async(url,options)=>{
  calls.push(url);
  assert.equal(options.method||'GET','GET');
  return {ok:true,json:async()=>url.includes('daily-text')?sampleDailyText([day]):status};
 };
 assert.equal((await run(fetcher)).skip,true);
 assert.equal(calls.length,2);
 assert.equal((await run(async()=>{throw Error('offline')})).skip,false);
 status.runtime.deferredStage='delivery';
 assert.equal((await run(fetcher)).reason,'recovery-needed');
});

const night='2027-01-01',priorDays=['2026-12-30','2026-12-31'];
const evening=Date.parse('2026-12-31T19:30:00+08:00'),midnight=Date.parse(night+'T00:00:00+08:00');
function finishedNight(count=414){
 const scope=Array.from({length:count},(_,i)=>({platform:'p',domain:i+'.example'}));
 const items=[...scope,...scope.slice(0,Math.floor(count/19))].map(p=>({...p,plan:p,status:'失败',at:new Date(evening-60000).toISOString()}));
 return {runtime:{phase:'ready'},delivery:{pushes:{},receipts:{}},state:{
  config:{regions:[],platforms:[]},siteStats:Object.fromEntries(scope.map(p=>[siteKey(p),{}])),
  searchQuota:{day:priorDays[1],cycleDay:night,remaining:0,usedToday:32,dailyCap:32,cycleLimit:32,usedInCycle:32,reason:'daily-limit'},
  monitor:{reportPolicy:REPORT_POLICY,coverageScopes:{[night]:scope},
   formalReports:Object.fromEntries(priorDays.map(day=>[day,{status:'published'}])),
   runs:[{trigger:'schedule',reportDay:night,attempted:items.length,items,endedAt:new Date(evening-60000).toISOString()}]}
 }};
}
const preflight=(status,now=evening,schedule='0,30 10-23 * * *')=>evaluateSchedulePreflight({
 eventName:'schedule',schedule,now,status,dailyTextIndex:sampleDailyText(priorDays)
});

test('AC-10 actual publicStatus skips 56 completed night wakes with 285 unused slots; 09:33 still seals',async ctx=>{
 ctx.mock.timers.enable({apis:['Date'],now:evening});
 const source=await readFile(new URL('../cloud/runner.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('function publicStatus()'),source.indexOf('function baseDeliveryOptions()'));
 const vault=finishedNight(),noop=()=>({});
 const deps={vault,env:{},config:{},operation:()=>'auto',continuationInfo,cycleCompletion,retryAfterAt,
  historySummary:noop,siteCoverage,progressSnapshot,baseStatusSummary:noop,cycleAt:noop,nextDailyTime:noop,
  baseReviewStatus:noop,workflowBridge:{state:noop},baseAppCredentials:noop,baseReviewReceipts:noop};
 const project=new Function(...Object.keys(deps),body+';return publicStatus;')(...Object.values(deps));
 const before=JSON.stringify(vault);
 const status=JSON.parse(JSON.stringify(project()));
 assert.equal(JSON.stringify(vault),before);
 assert.equal(status.automation.continuation.remainingBudget,285);
 assert.equal(status.automation.coverage.unattempted,0);
 assert.equal(status.automation.continuation.cycleComplete,true);
 assert.equal(status.automation.continuation.recheckAt,undefined);
 for(let i=0;i<56;i++){
  const at=evening+i*900000;
  assert.deepEqual(preflight(status,at,i%2?'17,47 10-23 * * *':'0,30 10-23 * * *'),
   {skip:true,reason:'cycle-scan-complete',day:night});
 }
 const calls=[];
 const decision=await runSchedulePreflight({
  now:evening,config:{repository:'fixture/repo'},env:{GITHUB_EVENT_NAME:'schedule'},
  fetcher:async(url,opts)=>{
   calls.push(opts.method||'GET');
   return {ok:true,json:async()=>url.includes('daily-text')?sampleDailyText(priorDays):status};
  }
 });
 assert.deepEqual(calls,['GET','GET']);assert.equal(decision.reason,'cycle-scan-complete');
 assert.equal(imageStatusProjection(vault,status,evening).automation.continuation.cycleComplete,true);
 assert.deepEqual(preflight(status,Date.parse(night+'T09:33:00+08:00'),'33,41,53 1 * * *'),
  {skip:false,reason:'today-seal-pending',day:night});
 assert.equal(preflight(status,Date.parse(night+'T19:30:00+08:00')).skip,false);
});

test('AC-10 stale completion never blocks outstanding scans, report repair or a midnight recheck',()=>{
 const make=()=>sampleStatus({continuation:{day:night,remainingBudget:285,cycleComplete:true},
  formalReports:priorDays.map(day=>({day,status:'published'}))});
 for(const runtime of [{lastError:'pending'},{deferredStage:'delivery'},{phase:'partial'},
  {persistence:'unconfirmed'},{textExport:{status:'unconfirmed'}}]){
  const s=make();Object.assign(s.runtime,runtime);
  assert.equal(preflight(s).reason,'recovery-needed');
 }
 const status=make();
 status.automation.archive.formalReports.shift();
 assert.equal(preflight(status).reason,'prior-day-seal-pending');
 const s=make();
 s.automation.coverage={day:night,total:414,unattempted:1};
 s.automation.progress={reportDay:night,endedAt:new Date(evening-1000).toISOString()};
 assert.equal(preflight(s).skip,false);
 s.automation.coverage.unattempted=0;
 s.automation.continuation.recheckAt=midnight;
 assert.equal(preflight(s,midnight-1).reason,'cycle-scan-complete');
 assert.equal(preflight(s,midnight).skip,false);
 s.automation.continuation.recheckAt=new Date(midnight).toISOString();
 assert.equal(preflight(s,midnight+1).skip,false);
 s.automation.continuation.recheckAt='malformed';
 assert.equal(preflight(s).skip,false);
});

test('AC-01 cycle completion requires current confirmed quota, exhausted retries and no eligible auxiliary work',()=>{
 const done=v=>cycleCompletion(v,night,evening).cycleComplete;
 for(const update of [{cycleDay:'2026-12-31'},{day:'2026-12-30'},{remaining:1},
   {reason:'ledger-unconfirmed'},{reason:'usage-unconfirmed'},{reason:'service-limit'}]){
  const v=finishedNight();Object.assign(v.state.searchQuota,update);assert.equal(done(v),false);
 }
 const v=finishedNight(),quota=v.state.searchQuota;
 quota.usedInCycle=6;
 const result=cycleCompletion(v,night,evening);
 assert.deepEqual(result,{cycleComplete:true,recheckAt:midnight});
 const confirmed=sampleStatus({continuation:{...result,day:night},formalReports:priorDays.map(day=>({day,status:'published'}))});
 const image=imageStatusProjection(v,confirmed,evening);
 assert.equal(image.automation.continuation.recheckAt,midnight);
 assert.equal(preflight(image,midnight).skip,false);
 assert.equal(cycleCompletion(v,night,midnight).cycleComplete,false);
 quota.usedInCycle=32;
 v.runtime.lastError='pending';assert.equal(done(v),false);
 delete v.runtime.lastError;
 v.delivery.archiveError='pending';assert.equal(done(v),false);
 delete v.delivery.archiveError;
 const items=v.state.monitor.runs[0].items;
 items.pop();assert.equal(done(v),false);
 items.push(items[1]);items.splice(100,1);assert.equal(done(v),false);
 const small=finishedNight(2);
 small.state.marketHistory={day:night,plans:[{id:'available'}]};assert.equal(done(small),false);
 delete small.state.marketHistory;
 small.state.marketDiscovery={entry:{pending:[{retryAt:evening-1}]}};assert.equal(done(small),false);
});
