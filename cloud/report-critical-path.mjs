import {isColdReport} from './formal-cache.mjs';
import {freezeReport} from './formal-reports.mjs';
// No second ledger or writer: callbacks use the runner's original atomic store.
// A failed checkpoint MUST escape before export or any further business effect.
export async function runReportCriticalPath({vault,day,checkpoint,deliver,publish,now=()=>new Date().toISOString()}){
 if(day){
  freezeReport(vault.state,day,now());vault.delivery.digestDay=day;
  await checkpoint({caller:'report-before-delivery'});
  await deliver();
  await checkpoint({caller:'report-after-delivery'}); // synchronize receipt state and durably save published status
 }
 return publish(); // may repair text only; never replays a successful/uncertain send
}
// Frozen reports already passed the public projection when built; retain exact
// checksum bytes, omit the live rows, images and unrelated operational state.
// Shallow-copy each immutable formal report (cloning only mutable receipt metadata)
// to avoid multi-GiB V8 heap spikes across frequent checkpoints.
export function formalTextFeed(state){
 const formalReports={};
 for(const [day,r]of Object.entries(state.monitor?.formalReports||{})){
  if(!r||typeof r!=='object'||isColdReport(r))continue;
  formalReports[day]={...r,...(r.receipt?{receipt:structuredClone(r.receipt)}:{})};
 }
 return {version:1,rows:[],monitor:{version:1,formalReports}};
}

