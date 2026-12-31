import {isColdReport} from './formal-cache.mjs';
import {urlCheckAt} from '../url-status.js';
// Fixed public-safe evidence snapshots. State remains the sole operational ledger.
import {createHash} from 'node:crypto';
import {REPORT_POLICY,cycleForDay,cycleAt,bjDay,addDay} from '../report-cycle.js';
import {publicFeed} from './public-feed.js';
import {reportModel} from '../report-model.js';
import {priorityCohort,priorityUrl} from '../priority.js';
import {reportOverviews} from './report-overviews.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function activateReportCycles(vault,at=new Date().toISOString()){
 if(vault.state.monitor.reportPolicy)return false;
 const day=bjDay(at),start=Date.parse(day+'T18:00:00+08:00'),firstDay=addDay(day,Date.parse(at)<start?1:2);
 vault.state.monitor.reportPolicy={...REPORT_POLICY,firstDay,activatedAt:at};
 vault.delivery.reportPolicy=structuredClone(vault.state.monitor.reportPolicy);return true;
}
export function snapshotPayload(r){return {version:r.version,day:r.day,cycle:r.cycle,generatedAt:r.generatedAt,...(r.sourceSavedAt?{sourceSavedAt:r.sourceSavedAt}:{}),report:r.report,overview:r.overview,chain:r.chain};}
export function verifyFormal(r){if(hash(snapshotPayload(r))!==r.checksum)throw Error('正式日报校验失败，停止发布');return true;}
const validTime=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)===value.slice(0,10);
function verifyDraft(d,day,cycle){
 if(!d||!d.checksum||hash(snapshotPayload(d))!==d.checksum)throw Error('已保存草稿完整性校验失败或旧副本缺少校验依据，保留原数据待核实');
 if(!/^[a-f0-9]{40}$/.test(d.checkpointSha||''))throw Error('草稿缺少 Git 保存确认依据，保留原数据待核实');
 if(d.day!==day||d.cycle?.id!==cycle.id||d.cycle?.cutoffAt!==cycle.cutoffAt)throw Error('草稿周期校验失败，保留原数据待核实');
 if(!validTime(d.generatedAt)||!validTime(d.savedAt)||Date.parse(d.savedAt)<Date.parse(d.generatedAt)||Date.parse(d.savedAt)>=Date.parse(cycle.cutoffAt)||Date.parse(d.generatedAt)<Date.parse(cycle.startAt))throw Error('截止前草稿保存确认时间无效，保留台账待核实');
 return d;
}
export function freezeReport(state,day,at){
 const m=state.monitor,policy=m.reportPolicy;if(!policy||day<policy.firstDay)throw Error('历史日报不适用新封版规则');
 if(m.formalReports?.[day]){verifyFormal(m.formalReports[day]);return m.formalReports[day]}
 if(!validTime(at))throw Error('正式日报封版时间无效或缺失');
 const cycle=cycleForDay(day,policy),cutoff=Date.parse(cycle.cutoffAt);if(!Number.isFinite(cutoff))throw Error('日报截止时间无效');if(Date.parse(at)<cutoff)throw Error('检索周期尚未截止');
 const pending=m.reportDrafts?.[day],draft=pending?.savedAt&&validTime(pending.savedAt)&&Date.parse(pending.savedAt)<cutoff?pending:pending?.confirmed;
 if(!draft)throw Error('没有截止前成功保存并确认的草稿，保留台账等待核实');
 verifyDraft(draft,day,cycle);
 const entry={...structuredClone(snapshotPayload(draft)),sourceSavedAt:draft.savedAt,generatedAt:at};entry.checksum=hash(snapshotPayload(entry));entry.status='pending';m.formalReports||={};m.formalReports[day]=entry;delete m.reportDrafts[day];return entry;
}
function buildReport(state,day,at){
 const m=state.monitor,cycle=cycleForDay(day,m.reportPolicy),cutoff=Math.min(Date.parse(cycle.cutoffAt),Date.parse(at));
 const {formalReports:_omitFormal,reportDrafts:_omitDrafts,...monitorWithoutFormal}=m||{};
 const safe=publicFeed(structuredClone({...state,monitor:monitorWithoutFormal})),sm=safe.monitor;
 // Use only confirmed saved evidence before the cutoff; original records remain intact.
 const before=e=>Date.parse(e.savedAt||e.at||e.endedAt||e.startedAt)<=cutoff;
 sm.reviews=sm.reviews.filter(before);sm.checks=(sm.checks||[]).filter(before);
 sm.observations=sm.observations.filter(e=>e.day!==day||before(e));
 sm.runs=sm.runs.map(r=>r.reportDay!==day?r:{...r,running:false,...(r.running?{cancelled:true,stopReason:'截止快照仅包含已保存查询，未完成部分后续续查'}:{}),items:r.items.filter(before)});
 sm.updateChain=sm.updateChain.filter(e=>e.day!==day||before(e));
 const urlByKey=new Map(safe.rows.map(r=>[priorityUrl(r.url),urlCheckAt(r.urlCheck,new Date(cutoff).toISOString())]));
 const report=reportModel(sm,day),frozen=priorityCohort(report.cohort,safe.rows),byKey=new Map(frozen.map(e=>[e.key,e.currentPriority]));
 for(const list of ['cohort','observations','fresh','changed','repeat'])report[list]=report[list].map(e=>({...e,frozenUrlCheck:urlByKey.get(priorityUrl(e.snapshot.url))||null,frozenPriority:byKey.get(e.key)||priorityCohort([e],safe.rows)[0].currentPriority}));
 if(!sm.updateChain.some(e=>e.day===day))sm.updateChain.push({id:'cycle-empty:'+day,day,at:cycle.cutoffAt,type:'schedule',summary:{},entries:[],queries:[]});
 const overview=reportOverviews({rows:safe.rows,monitor:sm}).find(e=>e.day===day);overview.at=cycle.cutoffAt;overview.priorityCurrent.label='封版时优先级 · 当期新增及变化线索';
 report.hasActivity=true;report.unknown=false;
 const entry={version:1,day,cycle,generatedAt:at,report,overview,chain:sm.updateChain.filter(e=>e.day===day)};entry.checksum=hash(snapshotPayload(entry));entry.status='pending';
 return entry;
}
export function syncFormalReceipts(vault){for(const [day,r] of Object.entries(vault.state.monitor.formalReports||{})){if(isColdReport(r))continue;verifyFormal(r);const paused=vault.delivery.notionPaused===true,d=paused?vault.delivery.publicationReceipts?.[day]:vault.delivery.formalReceipts?.[day],p=vault.delivery.pushes?.[day];if(r.status==='published')continue;
 const previousStatus=r.status;
 if(paused&&d?.status==='saved'&&d.checksum!==r.checksum)throw Error('本地正式快照保存回执缺少匹配校验值');
 if(d?.checksum&&d.checksum!==r.checksum||p?.checksum&&p.checksum!==r.checksum)throw Error('正式日报发布回执校验值不一致');
 const archiveOnly=vault.delivery.notificationsEnabled===false;
 r.status=d?.status===(paused?'saved':'archived')&&(archiveOnly||p?.status==='sent')?'published':d?.status==='failed'||!archiveOnly&&['failed','uncertain'].includes(p?.status)?'failed':!archiveOnly&&p?.status==='sending'?'publishing':'pending';
 if(r.status!==previousStatus)r.statusAt=new Date().toISOString();
 if(r.status==='published'){r.publishedAt=archiveOnly?d.at:p.sentAt||p.at;r.receipt={...(paused?{savedAt:d.at,archiveProvider:'feishu',archiveStatus:'awaiting-external-confirmation'}:{archiveAt:d.at}),...(archiveOnly?{notification:'disabled'}:{pushAt:r.publishedAt}),checksum:r.checksum};}
}}

export function updateCycleDraft(state,at=new Date().toISOString()){
 const m=state.monitor;if(!m.reportPolicy)return;
 const c=cycleAt(at,m.reportPolicy);if(!c.active||m.formalReports?.[c.day])return;
 m.reportDrafts||={};const old=m.reportDrafts[c.day],confirmed=old?.savedAt?{...structuredClone(snapshotPayload(old)),checksum:old.checksum,savedAt:old.savedAt,...(old.checkpointSha?{checkpointSha:old.checkpointSha}:{})}:old?.confirmed;
 m.reportDrafts[c.day]={...buildReport(state,c.day,at),...(confirmed?{confirmed}: {})};
}

// Receipt contains no report body or private fields; persist it after the atomic checkpoint.
export function cycleDraftProofs(state,at,checkpointSha){
 if(!validTime(at)||!(/^[a-f0-9]{40}$/.test(checkpointSha||'')))throw Error('草稿保存回执时间或提交编号无效');
 const proofs={};for(const [day,d] of Object.entries(state.monitor.reportDrafts||{})){
  if(d.savedAt||Date.parse(at)>=Date.parse(d.cycle?.cutoffAt))continue;
  verifyDraft({...d,savedAt:at,checkpointSha},day,cycleForDay(day,state.monitor.reportPolicy));
  proofs[day]={checksum:d.checksum,savedAt:at,checkpointSha};
 }return proofs;
}
export function restoreCycleDrafts(state,proofs={}){
 for(const [day,d] of Object.entries(state.monitor.reportDrafts||{})){
  const proof=proofs[day];if(!proof||proof.checksum!==d.checksum||!(/^[a-f0-9]{40}$/.test(proof.checkpointSha||'')))continue;
  try{verifyDraft({...d,savedAt:proof.savedAt,checkpointSha:proof.checkpointSha},day,cycleForDay(day,state.monitor.reportPolicy));}catch{continue}
  d.savedAt=proof.savedAt;d.checkpointSha=proof.checkpointSha;
 }
}
// Compatibility helper: callers must supply an actual confirmed checkpoint receipt.
// Production uses persistDraftProofs so confirmation survives restart.
export function confirmCycleDraft(state,at=new Date().toISOString(),checkpointSha){
 restoreCycleDrafts(state,cycleDraftProofs(state,at,checkpointSha));
}

export async function persistDraftProofs(state,checkpointResult,prior,write,at=new Date().toISOString(),submittedState=state){
 const proofs=cycleDraftProofs(submittedState,at,checkpointResult?.sha);
 if(!Object.keys(proofs).length)return prior;
 const next={...prior,...proofs},receipt=await write(next);
 if(!/^[a-f0-9]{40}$/.test(receipt?.sha||''))throw Error('草稿确认回执持久化结果未确认，保留原草稿待核实');
 restoreCycleDrafts(state,next);return next;
}

export async function recoverMissingConfirmedDrafts(state,proofs={},{loadDraftAt,skipDay}={}){
 const m=state?.monitor,policy=m?.reportPolicy;
 if(!policy||typeof loadDraftAt!=='function')return [];
 const recovered=[];
 for(const [day,proof]of Object.entries(proofs||{})){
  if(!day||day<policy.firstDay||m.formalReports?.[day])continue;
  if(typeof skipDay==='function'&&skipDay(day))continue;
  if(!proof||!(/^[a-f0-9]{64}$/.test(proof.checksum||''))||!(/^[a-f0-9]{40}$/.test(proof.checkpointSha||''))||!validTime(proof.savedAt))continue;
  const cycle=cycleForDay(day,policy),cutoff=Date.parse(cycle.cutoffAt);
  if(!Number.isFinite(cutoff)||Date.parse(proof.savedAt)>=cutoff)continue;
  const existing=m.reportDrafts?.[day];
  const hasValidExisting=Boolean(
   (existing?.savedAt&&validTime(existing.savedAt)&&Date.parse(existing.savedAt)<cutoff&&existing.checksum===proof.checksum)
   ||(existing?.confirmed?.savedAt&&validTime(existing.confirmed.savedAt)&&Date.parse(existing.confirmed.savedAt)<cutoff&&existing.confirmed.checksum===proof.checksum)
  );
  if(hasValidExisting)continue;
  let candidate=null;
  try{candidate=await loadDraftAt(day,proof.checkpointSha);}catch{continue;}
  if(!candidate||typeof candidate!=='object')continue;
  const target=candidate.checksum===proof.checksum?candidate:candidate.confirmed?.checksum===proof.checksum?candidate.confirmed:null;
  if(!target)continue;
  const hydrated={...structuredClone(snapshotPayload(target)),checksum:target.checksum,savedAt:proof.savedAt,checkpointSha:proof.checkpointSha};
  try{verifyDraft(hydrated,day,cycle);}catch{continue;}
  m.reportDrafts||={};
  m.reportDrafts[day]=existing&&!existing.savedAt?{...existing,confirmed:hydrated}:hydrated;
  recovered.push({day,checksum:proof.checksum,savedAt:proof.savedAt,checkpointSha:proof.checkpointSha});
 }
 return recovered;
}

// Strictly reconstruct a pre-cutoff cycle draft from an authenticated Git commit
// whose commit timestamp and saved activity occurred strictly before cycle.cutoffAt.
export function reconstructPreCutoffDraftFromCommit({state,day,commitSha,committedAt}){
 const m=state?.monitor,policy=m?.reportPolicy;
 if(!policy||!day||day<policy.firstDay)throw Error('该日期不适用受控截止前草稿重建');
 if(!/^[a-f0-9]{40}$/.test(commitSha||''))throw Error('截止前提交编号无效');
 if(!validTime(committedAt))throw Error('截止前提交时间无效');
 const cycle=cycleForDay(day,policy),start=Date.parse(cycle.startAt),cutoff=Date.parse(cycle.cutoffAt),atMs=Date.parse(committedAt);
 if(!Number.isFinite(start)||!Number.isFinite(cutoff)||atMs<start||atMs>=cutoff)throw Error('提交时间不在该期检索截止前窗口内');
 if(!(m.runs||[]).some(r=>r?.reportDay===day))throw Error('截止前提交中不包含当期检索记录');
 const built=buildReport(state,day,committedAt);
 const draft={...built,savedAt:committedAt,checkpointSha:commitSha};
 verifyDraft(draft,day,cycle);
 return {draft,proof:{checksum:draft.checksum,savedAt:committedAt,checkpointSha:commitSha}};
}
