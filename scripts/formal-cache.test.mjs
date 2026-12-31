import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadFormalCache} from '../cloud/formal-cache.mjs';
import {snapshotPayload,verifyFormal,syncFormalReceipts} from '../cloud/formal-reports.mjs';
import {formalTextFeed} from '../cloud/report-critical-path.mjs';
import {formalReportRefs,compactVaultForStorage} from '../cloud/incremental-checkpoint.mjs';
import {addDay} from '../report-cycle.js';
const day='2027-01-01';
function data(){
 const reports={},paths=[];
 for(let i=1;i<=60;i++){
  const d=addDay(day,-i);
  const r={day:d,status:'published',publishedAt:d+'T01:40:00Z',report:{day:d},chain:[{id:d}]};
  r.checksum=createHash('sha256').update(JSON.stringify(snapshotPayload(r))).digest('hex');
  reports[d]=r;paths.push('formal-reports/'+d+'.json');
 }
 const load=async path=>structuredClone(reports[path.slice(-15,-5)]);
 const refs=formalReportRefs(reports);
 return {reports,paths,load,refs,day,light:true,verify:verifyFormal};
}
test('13/18/19 only trusted published bodies may be lazy; rehydration preserves every checksum and receipt',async()=>{
 const fixture=data(),cache=await loadFormalCache(fixture);
 assert.equal(cache.pending,57);
 const state={monitor:{formalReports:cache.reports,updateChain:[{id:'preserve'}],runs:[]},rows:[]};
 const vault={state,delivery:{}};
 syncFormalReceipts(vault);
 assert.equal(Object.keys(formalTextFeed(state).monitor.formalReports).length,3);
 const saved=compactVaultForStorage(vault,new Set(Object.keys(cache.reports)));
 assert.deepEqual(saved.state.monitor.externalFormalRefs,fixture.refs);
 assert.deepEqual(saved.state.monitor.updateChain,[{id:'preserve'}]);
 await cache.hydrate();
 assert.equal(cache.pending,0);
 assert.deepEqual(formalTextFeed(state).monitor.formalReports,fixture.reports);
 for(const r of Object.values(cache.reports))assert.equal(verifyFormal(r),true);
});
test('old pending, unindexed or repair dates load eagerly and corrupt cold bodies block export',async()=>{
 const fixture=data(),d=addDay(day,-13),other=addDay(day,-19);
 fixture.refs[d].status='pending';fixture.required=new Set([other]);
 const cache=await loadFormalCache(fixture);
 assert.equal(cache.pending,55);
 assert.ok(cache.reports[d].report&&cache.reports[other].report);
 fixture.reports[addDay(day,-10)].report.day='corrupt';
 await assert.rejects(cache.hydrate(),/校验/);
 await assert.rejects(loadFormalCache({...fixture,light:false}),/校验/);
});
