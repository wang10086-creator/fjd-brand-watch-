import {publicUrlCheck,mergeUrlChecks} from '../url-status.js?v=20261023-url-r1';
import {imageCategories,publicImageResult,publicImageEvidence,mergeImageResult,mergeImageEvidence} from '../image-evidence.js?v=20261021-first-pass';
import {publicPriority,mergePriority,refreshPriorities,priorityEvidenceHash} from '../priority.js?v=20261023-url-r1';
import {publicWorkflow} from '../review.js?v=20261020-review';
// Only fields already suitable for the public Notion report are published here.
import {mergeMonitors} from '../monitor.js?v=20261023-url-r1';
import {mergeRows,enrichLead,canonical} from '../model.js?v=20261023-url-r1';
import {applyRecordPolicy} from '../record-policy.js?v=20261023-url-r1';
import {mergeOwnership} from '../brand-ownership.js?v=20261023-url-r1';
const cloneValue=v=>v&&typeof v==='object'?structuredClone(v):v;
const pick=(v,keys)=>Object.fromEntries(keys.split(' ').filter(k=>v?.[k]!==undefined).map(k=>[k,cloneValue(v[k])]));
const shallowFormalReports=reports=>Object.fromEntries(Object.entries(reports||{}).filter(([,r])=>r&&typeof r==='object').map(([day,r])=>[day,{...r,...(r.receipt?{receipt:structuredClone(r.receipt)}:{})}]));
const visual=v=>({...pick(v,'version method at status checkedImages failedImages referenceCount message'),...(v.match?{match:pick(v.match,'score referenceFile brandIds candidateUrl')}:{})});
const withImageEvidence=v=>({...v,...Object.fromEntries(imageCategories.filter(k=>v[k]).map(k=>[k,publicImageResult(v[k])])),...(v.imageEvidence?{imageEvidence:publicImageEvidence(v.imageEvidence)}:{})});
const withVisual=v=>v?({...v,...(v.urlCheck?{urlCheck:publicUrlCheck(v.urlCheck)}:{}),...(v.imageAnalysis?{imageAnalysis:visual(v.imageAnalysis)}:{})}):null;
const snapshot=v=>v?withVisual({...pick(v,'url title snippet platform country language query searchUrl source verification level status reviewOutcome imageMatch imageAnalysis checkedAt'),...(v.verification==='page-fetched'&&v.source==='direct-http'?pick(v,'body at httpStatus targetPresent truncated errorKind'):{}),...(v.reviewWorkflow?{reviewWorkflow:publicWorkflow(v.reviewWorkflow)}:{})}):null;
const review=v=>({...pick(v,'reviewOutcome status imageMatch confirmedIssue decision watch pageState needsRecheck'),...(v?.reviewWorkflow?{reviewWorkflow:publicWorkflow(v.reviewWorkflow)}:{})});
const plan=v=>pick(v,'id platform domain country countries language languages query searchUrl bingUrl aliases models excluded termRules watchUrl combinations');
const item=v=>({...pick(v,'reportDay domain resultDomains durationMs query searchUrl platform country language status message rawCount retainedCount added at failureKind errorCode outcome keywordCombination keywordCombinationCount'),...(v.plan?{plan:plan(v.plan)}:{})});
const marked=v=>({...withVisual(v),publicOnly:true});
export function publicFeed(state,{revision,at=new Date().toISOString(),receipts={},refresh=true}={}){
 if(refresh){applyRecordPolicy(state);refreshPriorities(state);}
 const m=state.monitor;
 const observations=m.observations.map(e=>marked({...pick(e,'id key day at lastAt kind method hits changedAt'),...(e.changeReview?{changeReview:pick(e.changeReview,'status reason')}:{}),before:e.before?withVisual(snapshot(e.before)):null,snapshot:withVisual(snapshot(e.snapshot)),...(Array.isArray(e.contentChanges)?{contentChanges:e.contentChanges.map(c=>marked({...pick(c,'id at legacy'),before:snapshot(c.before),snapshot:snapshot(c.snapshot)}))}:{}),queries:(e.queries||[]).map(q=>pick(q,'query searchUrl runId at method'))}));
 const runs=m.runs.map(r=>marked({...pick(r,'id startedAt endedAt trigger reportDay planned attempted success failed pending deferred added running cancelled executionMode persistence'),items:(r.items||[]).map(item),delta:(r.delta||[]).map(d=>pick(d,'key kind'))}));
 const reviews=m.reviews.map(r=>marked({...pick(r,'id key url title day at levelBefore levelAfter'),before:review(r.before),after:review(r.after)}));
 const updateChain=(m.updateChain||[]).map(e=>marked({...pick(e,'id day at startedAt type historical summary cumulative'),entries:(e.entries||[]).map(r=>({...pick(r,'key kind title url query searchUrl platform snippet priority status'),...(r.reviewWorkflow?{reviewWorkflow:publicWorkflow(r.reviewWorkflow)}:{})})),queries:(e.queries||[]).map(q=>pick(q,'query searchUrl status platform domain at'))}));
 const known=Object.fromEntries(Object.entries(m.known||{}).map(([key,v])=>[key,{...pick(v,'firstKnownAt at baseline'),snapshot:snapshot(v.snapshot),variants:Object.fromEntries(Object.entries(v.variants||{}).map(([q,s])=>[q,snapshot(s)]))}]));
 return {version:1,revision,updatedAt:at,brandOwnership:mergeOwnership({},state.config?.brandOwnership),removedRecordKeys:state.removedRecordKeys||[],rows:state.rows.map(r=>withImageEvidence(marked({...pick(r,'id url title snippet platform country language query searchUrl keywords queryProvenance source verification seller imageUrl imageUrls imageAnalysis trademarkImageMatch productImageMatch imageEvidence checkedAt firstSeen lastSeen status reviewOutcome reviewedAt decision confirmedIssue imageMatch needsRecheck pageKind pageState urlCheck'),...(r.priorityV2?{priorityV2:publicPriority(r.priorityV2)}:{}),...(r.reviewWorkflow?{reviewWorkflow:publicWorkflow(r.reviewWorkflow)}:{})}))),monitor:{version:1,...pick(m,'startedAt baselineCount coverageScopes coverageScopeAt reportPolicy'),...(m.formalReports!==undefined?{formalReports:shallowFormalReports(m.formalReports)}:{}),known,observations,reviews,runs,checks:[],legacyRuns:[],updateChain},receipts:Object.fromEntries(Object.entries(receipts).map(([id,r])=>[id,pick(r,'id status provider url publicUrl at')]))};
}
export function applyPublicFeed(state,feed){
 if(feed?.version!==1||!Array.isArray(feed.rows)||feed.monitor?.version!==1)throw Error('云端公开日报格式无效');
 if((state.publicRevision||0)>(feed.revision||0))return false;
 if(state.publicRevision===feed.revision){const rowKeys=new Set((state.rows||[]).map(r=>canonical(r.url))),removed=new Set(state.removedRecordKeys||[]);const missingRows=feed.rows.some(r=>!rowKeys.has(canonical(r.url))&&!removed.has(canonical(r.url)));const missingHistory=['observations','reviews','runs','updateChain'].some(field=>{const ids=new Set((state.monitor?.[field]||[]).map(e=>e.id));return (feed.monitor[field]||[]).some(e=>!ids.has(e.id))});const localImages=new Map((state.rows||[]).map(r=>[canonical(r.url),r]));const newerImages=feed.rows.some(r=>{const old=localImages.get(canonical(r.url));return ['imageEvidence',...imageCategories].some(k=>Date.parse(r[k]?.at||'')>Date.parse(old?.[k]?.at||'1970-01-01'))});const newerUrls=feed.rows.some(r=>{const old=localImages.get(canonical(r.url));return Date.parse(r.urlCheck?.current?.at||'')>Date.parse(old?.urlCheck?.current?.at||'1970-01-01')||(r.urlCheck?.history||[]).some(e=>!(old?.urlCheck?.history||[]).some(v=>v.id===e.id))});const missingFormal=Object.entries(feed.monitor.formalReports||{}).some(([day,r])=>state.monitor?.formalReports?.[day]?.checksum!==r.checksum||state.monitor?.formalReports?.[day]?.status!==r.status);if(!newerUrls&&!newerImages&&!missingRows&&!missingHistory&&!missingFormal&&(!feed.monitor.reportPolicy||state.monitor?.reportPolicy))return false;}
 const acceptedPriority=new Set(feed.rows.flatMap(r=>(r.priorityV2?.history||[]).map(e=>e.id)));state.priorityPendingIds=(state.priorityPendingIds||[]).filter(id=>!acceptedPriority.has(id));
 state.rows||=[];
 const locals=new Map(state.rows.filter(r=>!r.publicOnly).map(r=>[canonical(r.url),r])),remote=new Map(feed.rows.map(r=>[canonical(r.url),r]));
 state.rows=mergeRows(state.rows,feed.rows).map(r=>{const local=locals.get(canonical(r.url)),incoming=remote.get(canonical(r.url));
  const priority=mergePriority(r.priorityV2,incoming?.priorityV2),useCloud=!!incoming?.priorityV2?.auto&&!(local?.reviewedAt&&local.reviewedAt>(incoming?.reviewedAt||''));
  if(useCloud)priority.auto=structuredClone(incoming.priorityV2.auto);
  const finish=value=>{if(useCloud){value.priorityV2=priority;value.priorityV2.cloudEvidenceHash=priorityEvidenceHash(value)}return enrichLead(value)};
  if(local?.reviewedAt&&local.reviewedAt>=(incoming?.reviewedAt||''))return finish({...r,...pick(local,'status reviewOutcome reviewedAt note evidence decision confirmedIssue imageMatch needsRecheck watch pageState reviewWorkflow'),publicOnly:false});
  return finish(incoming?{...r,...pick(incoming,'status reviewOutcome reviewedAt decision confirmedIssue imageMatch needsRecheck reviewWorkflow'),priorityV2:priority,publicOnly:true}:r);
 });
 const history=new Map((state.history||[]).map(r=>[r.id,r]));for(const r of feed.monitor.runs||[]){const old=history.get(r.id);if(!old||old.publicOnly)history.set(r.id,structuredClone(r));}state.history=[...history.values()].sort((a,b)=>b.startedAt.localeCompare(a.startedAt)).slice(0,100);
 state.monitor=mergeMonitors(state.monitor,feed.monitor,state.rows);
 state.archive={...state.archive,receipts:{...state.archive?.receipts,...feed.receipts}};
 state.config||={};state.config.brandOwnership=mergeOwnership(state.config.brandOwnership,feed.brandOwnership);
 state.publicRevision=feed.revision;state.publicUpdatedAt=feed.updatedAt;
 state.publicEventIds=(feed.monitor.updateChain||[]).map(e=>e.id);state.removedRecordKeys=[...new Set([...(state.removedRecordKeys||[]),...(feed.removedRecordKeys||[])])];applyRecordPolicy(state);
 return true;
}
export function hydratePublicRecords(local,remote){
 const out=structuredClone(local),remoteRows=new Map((remote.rows||[]).map(r=>[canonical(r.url),r]));
 out.rows=(out.rows||[]).map(r=>r.publicOnly&&remoteRows.has(canonical(r.url))?{...structuredClone(remoteRows.get(canonical(r.url))),...(r.urlCheck||remoteRows.get(canonical(r.url)).urlCheck?{urlCheck:mergeUrlChecks(r.urlCheck,remoteRows.get(canonical(r.url)).urlCheck)}:{}),priorityV2:mergePriority(r.priorityV2,remoteRows.get(canonical(r.url)).priorityV2),...Object.fromEntries(imageCategories.filter(k=>r[k]||remoteRows.get(canonical(r.url))[k]).map(k=>[k,mergeImageResult(r[k],remoteRows.get(canonical(r.url))[k])])),...(r.imageEvidence||remoteRows.get(canonical(r.url)).imageEvidence?{imageEvidence:mergeImageEvidence(r.imageEvidence,remoteRows.get(canonical(r.url)).imageEvidence)}:{})}:r);
 for(const field of ['observations','reviews','runs','checks','updateChain']){
  const incoming=new Map((remote.monitor?.[field]||[]).map(r=>[r.id,r]));
  if(out.monitor?.[field])out.monitor[field]=out.monitor[field].map(r=>r.publicOnly&&incoming.has(r.id)?structuredClone(incoming.get(r.id)):r);
 }
 return out;
}
export function pendingLocalEvents(state){const remote=new Set(state.publicEventIds||[]);return (state.monitor?.updateChain||[]).filter(e=>!e.publicOnly&&!remote.has(e.id)&&state.archive?.receipts?.[e.id]?.status!=='synced');}
