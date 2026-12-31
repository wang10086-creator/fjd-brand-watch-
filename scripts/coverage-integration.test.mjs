import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState,configure,scan} from '../cloud/scan.mjs';
import {createTavilyBudget} from '../cloud/tavily-budget.mjs';
import {runScheduledBatches} from '../cloud/chain-dispatch.mjs';
import {createRunBudget} from '../cloud/run-budget.mjs';
import {dueActions,unattemptedCount} from '../cloud/automation.mjs';
import {buildIncrementalCheckpoint,captureCheckpointBaseline,applyIncrementalCheckpoint} from '../cloud/incremental-checkpoint.mjs';
import {REPORT_POLICY} from '../report-cycle.js';
import {siteKey,siteCoverage} from '../coverage.js';

test('11/17: actual 414-site scan continues past timeout and replays a mid-second-batch delta exactly once',async ctx=>{
  ctx.mock.method(console,'info',()=>{});
  let t=Date.parse('2026-12-31T18:08:00+08:00');
  const day='2027-01-01',clock=()=>t,now=()=>new Date(t).toISOString(),wait=async ms=>{t+=ms};
  // Keep the complete market/platform registry. One term makes this a small CI fixture.
  const state=await initialState();
  Object.assign(state,{selectedBrandIds:[],customAliases:['FJDynamics'],includeWatch:false,rows:[]});
  state.monitor.reportPolicy=REPORT_POLICY;
  const plans=await configure(state);
  assert.equal(await configure(state),plans);
  const keys=new Set(plans.map(siteKey));
  assert.equal(keys.size,414);
  const vault={revision:1,state,delivery:{notificationsEnabled:false,pushes:{}},runtime:{}};
  let snapshot,baseline,delta;
  const visited=[],calls=[];
  const fixture={
    trigger:'schedule',now,clock,wait,checkpointInterval:5,
    tavily:createTavilyBudget({apiKey:'',branch:'mock',clock}),
    imageVerifier:async()=>{},
    marketProcessor:{expand:async results=>({results,discovery:{applied:false}})},
    onSite:p=>visited.push(siteKey(p)),
    fetcher:async(url,{signal})=>{
      const host=new URL(url).hostname;
      calls.push({site:visited.at(-1),host,bounded:!!signal});
      if(visited.length===70)throw Object.assign(Error('fixture timeout'),{name:'TimeoutError'});
      return {ok:true,text:async()=>host==='www.bing.com'
        ?'<rss><channel></channel></rss>':'<div class="no-results">No results found for</div>'};
    }
  };
  const crash=Error('simulated worker exit immediately after saving item 85');
  const checkpoint=async({caller})=>{
    if(caller==='scan-end'&&state.monitor.runs.length===1){
      snapshot=structuredClone(vault);
      baseline=captureCheckpointBaseline(vault);
    }
    if(caller==='scan-batch'&&visited.length===85){
      vault.revision++;
      delta=JSON.stringify(buildIncrementalCheckpoint(vault,{baseline,caller,now}));
      throw crash; // Prevent the unwinding scan from saving any more state.
    }
  };
  await assert.rejects(runScheduledBatches({
    vault,due:dueActions(vault,new Date(t)),budget:createRunBudget({clock,jobTimeoutMinutes:23}),
    scanBatch:({limit,maxDurationMs})=>scan(state,{...fixture,budget:limit,maxDurationMs,checkpoint}),
    clock,sleep:wait,checkpoint
  }),e=>e===crash);
  assert.equal(visited.length,85);
  assert.equal(snapshot.state.monitor.runs.length,1);
  assert.equal(applyIncrementalCheckpoint(snapshot,JSON.parse(delta)).applied,true);
  assert.equal(applyIncrementalCheckpoint(snapshot,JSON.parse(delta)).applied,false);
  const restored=snapshot.state;
  assert.deepEqual(restored.monitor.runs.map(r=>r.attempted),[60,25]);
  assert.equal(unattemptedCount(restored,day),414-85);
  assert.equal(restored.cursor,state.cursor);
  assert.deepEqual(restored.siteStats,state.siteStats);
  const partial=restored.monitor.runs[1];
  const timedOut=partial.items[9];
  assert.equal(timedOut.status,'失败');
  assert.ok(timedOut.sourceTrace.some(t=>t.outcome==='network-timeout'));
  assert.equal(partial.items[10].status,'成功');
  assert.equal(partial.failed,1);
  assert.equal(partial.success,24);
  assert.equal(dueActions(snapshot,new Date(t)).scan,false); // live-worker exclusion
  t+=24*60000;
  assert.equal(dueActions(snapshot,new Date(t)).scan,true);
  for(let batch=0;batch<6;batch++){
    const result=await scan(restored,{...fixture,budget:60});
    assert.ok(!result.cancelled);
    assert.equal(result.attempted,Math.min(60,414-85-batch*60));
  }
  assert.equal(visited.length,414);
  assert.deepEqual(new Set(visited),keys);
  assert.equal(calls.length,415); // one failed site tried both free providers
  assert.ok(calls.every(c=>c.bounded&&['www.bing.com','html.duckduckgo.com'].includes(c.host)));
  assert.equal(unattemptedCount(restored,day),0);
  const coverage=siteCoverage(plans,restored.monitor,day);
  assert.equal(coverage.total,414);
  assert.equal(coverage.searched,413);
  assert.equal(coverage.failedOnly,1);
  assert.equal(coverage.unattempted,0);
  assert.ok(coverage.rows.every(r=>r.attempted===1));
});
