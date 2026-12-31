import {runScheduledBatches,maybeDispatchChain} from './chain-dispatch.mjs';
import {loadFormalCache} from './formal-cache.mjs';
import {LIGHT_HISTORY_THROUGH,LIGHT_INDEX} from './publish-light-reports.mjs';
let formalCache;
import {checkpointDiagnostic} from './checkpoint-diagnostic.mjs';
import {activateImagePolicy} from './image-policy.js';
import {imageNotesOverlay} from './image-notes.mjs';
import {adoptMonitorStatus,imageStatusProjection,runImageOperation} from './image-operation.mjs';
import {createRunBudget} from './run-budget.mjs';
import {runReportCriticalPath,formalTextFeed} from './report-critical-path.mjs';
import {historyWriterMode,historyIntegrationPolicy,assertHistoryOperation} from './history-writer-policy.mjs';
import {prepareHistoryCampaign,historyPlansForCycle,historyCampaignSummary} from './market-history.mjs';
import {resolveOperation} from './operation.mjs';
import {validateSingleHistoryCommand} from '../gateway/history-country-pilot.mjs';
import {nativeProbeBridge,runNativeProbe} from './history-native-probe.mjs';
import {publishLightReports} from './publish-light-reports.mjs';
import {lightExportDiagnostic} from './formal-report-light.mjs';
import {queueHistory,deliverHistory,historySummary,historyBridge} from './history-sync.mjs';
import {singleHistoryTask} from './history-only.mjs';
import {archiveScreenshotBatch} from './notion-evidence.mjs';
import {notionEvidenceApi} from './notion-evidence-api.mjs';
import {evidenceStore,supplementBaseEvidence} from './base-evidence-worker.mjs';
import {feishuBaseApi,baseAppCredentials} from './feishu-base-api.mjs';
import {checkUrlBatch} from './url-check.mjs';
import {pendingBaseUrlChecks} from './base-url-queue.mjs';
import {enqueueBaseStatus,deliverBaseStatus,baseStatusSummary} from './base-status.mjs';
import {mergePublicBusinessState} from './public-business.mjs';
import {activateReportCycles,updateCycleDraft,persistDraftProofs,restoreCycleDrafts,recoverMissingConfirmedDrafts,reconstructPreCutoffDraftFromCommit,freezeReport,verifyFormal,syncFormalReceipts} from './formal-reports.mjs';
import {cycleAt,cycleForDay,bjDay,addDay} from '../report-cycle.js';
import {applyImageUpdates} from './image-updates.js';
import {refreshPriorities,applyPriorityUpdates,priorityContext} from '../priority.js';
import {publishWebSnapshot} from './web-snapshot.mjs';
import {publicStorageEntries} from './public-storage.mjs';
import {enrichPictures} from './visual-enrichment.mjs';
import {continuationInfo} from '../execution-progress.js';
import {publicFeed} from './public-feed.js';
import {reportOverviews} from './report-overviews.mjs';
import {applyRecordPolicy,deletedReportDays} from '../record-policy.js';
import {siteCoverage} from '../coverage.js';
import {mergeOwnership} from '../brand-ownership.js';
import {dueActions,isSkippedReportDay,progressSnapshot,retryAfterAt,cycleCompletion} from './automation.mjs';
import {createHash} from 'node:crypto';
import {upgradeGlobalScope,nextDailyTime} from '../monitor-policy.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {seal,unseal,migrationState} from './crypto.js';
import {initialState,configure,scan,mergeState} from './scan.mjs';
import {createTavilyBudget} from './tavily-budget.mjs';
import {dayOf,recordRun} from '../monitor.js';
import {appendRun} from '../report-chain.js';
import {createGithubStore} from './github-store.mjs';
import {verifyRecovery} from './controlled-recovery.mjs';
import {enqueueBaseReviews,deliverBaseReviews,baseReviewStatus,baseReviewReceipts} from './base-review.mjs';
import {submitReviewCommand} from './review-command.mjs';
import {checkpointAndDispatchBaseEvidence} from './base-evidence-dispatch.mjs';
import {workflowPayload,validatePublicWorkflowPayload} from './workflow-input.mjs';
import {createWorkflowBridge,workflowTaskIndex} from './workflow-bridge.mjs';
import {INCREMENTAL_CHECKPOINT_PATH,SNAPSHOT_POINTER_PATH,FORMAL_REPORT_PREFIX,DELTA_REBASELINE_BYTES,formalReportPath,parseFormalReportDay,canonicalDigest,captureCheckpointBaseline,buildIncrementalCheckpoint,sealIncrementalCheckpoint,unsealIncrementalCheckpoint,incrementalDeltaBusinessDigest,sealExternalFormalReport,unsealExternalFormalReport,reconcileFormalReportRefs,pruneSealedReportDrafts,compactVaultForStorage,applyIncrementalCheckpoint} from './incremental-checkpoint.mjs';
import {compactRowsForStorage} from './lead-retention.mjs';
import {createUnconfiguredSnapshotStore} from './snapshot-store.mjs';
const config=JSON.parse(await readFile(new URL('./config.json',import.meta.url),'utf8'));
const brandCatalog=JSON.parse(await readFile(new URL('../brand-catalog.json',import.meta.url),'utf8'));
const env={...process.env},password=env.MONITOR_CLOUD_PASSWORD,appSecret=env.FEISHU_APP_SECRET;
// Notion integration paused by owner; preserve credentials in Secrets, never pass to tasks.
env.FJD_NOTION_PAUSED='true';
delete env.NOTION_TOKEN;
env.FJD_NOTION_EVIDENCE_ENABLED='false';
const budget=createRunBudget({startedAt:env.FJD_JOB_STARTED_AT,jobTimeoutMinutes:env.FJD_JOB_TIMEOUT_MINUTES});
console.log('云端作业预算 '+JSON.stringify(budget.diagnostic()));
const workflowBridge=createWorkflowBridge({password});
const historyTransport=historyBridge({password,origin:new URL(JSON.parse(await readFile(new URL('./service-config.json',import.meta.url))).endpoint).origin});
const probeTransport=nativeProbeBridge({password,origin:new URL(JSON.parse(await readFile(new URL('./service-config.json',import.meta.url))).endpoint).origin});
const snapshotStore=createUnconfiguredSnapshotStore();
const WEB_SNAPSHOT_BACKGROUND_INTERVAL_MS=12*3600*1000;
let vault,draftReceipts={},saveBlocked=null,lastConfirmedStatus=null,revision=0,child,checkpointChain=Promise.resolve(),confirmedFormalFeed=null,lastTextSignature=null,textAttempts=new Map(),vaultBaseline=null,lastVaultDigest=null,lastTaskIndexDigest=null,lastPublicDigest=null,lastDeltaBusinessDigest=null,lastDeltaCipherBytes=0,externalFormalDays=new Set(),vaultHadStaleDrafts=false;
const store=createGithubStore({repository:config.repository,branch:config.branch,token:env.GITHUB_TOKEN,deadline:budget.deadline,onDiagnostic:info=>console.warn('GitHub 安全诊断 '+JSON.stringify(info)),onRetry:({stage,status,attempt})=>console.warn(`GitHub ${stage}重试 ${attempt}/4（${status||'网络响应未确认'}），重新核对云端版本`)});
const github=store.request,file=store.readJSON,put=store.putJSON;
const tavily=createTavilyBudget({request:github,branch:config.branch,apiKey:env.TAVILY_API_KEY});
async function branch(){try{await github('/git/ref/heads/'+config.branch)}catch(e){if(e.status!==404)throw e;const main=await github('/git/ref/heads/main');await github('/git/refs','POST',{ref:'refs/heads/'+config.branch,sha:main.object.sha})}}
function publicStatus(){const runs=vault.state.monitor.runs||[],last=runs.filter(r=>!r.running).at(-1),push=Object.entries(vault.delivery.pushes||{}).sort((a,b)=>b[0].localeCompare(a[0]))[0];const continuation=continuationInfo({enabled:true,policy:vault.state.monitor.reportPolicy,queryBudget:720,cooldownUntil:retryAfterAt(vault.state)?new Date(retryAfterAt(vault.state)).toISOString():null,todayScheduled:runs.filter(r=>r.trigger==='schedule')},vault.runtime);
 const completion=vault.state.searchQuota?cycleCompletion(vault,continuation.day):{cycleComplete:false};
 Object.assign(continuation,completion);
 return {version:3,configured:true,browserPermissionCheck:vault.browserPermissionCheck||null,runtime:{...vault.runtime,chain:undefined},updatedAt:new Date().toISOString(),runId:operation()==='images'?(vault.runtime?.runId||null):(env.GITHUB_RUN_ID||null),operations:vault.operationStatus||{},automation:{history:historySummary(vault),sourceHealth:['primary','rss','web'].map(source=>{const h=vault.state.searchProviders?.health?.[source]||{};return {source,lastSuccessAt:h.global?.lastSuccessAt||null,consecutive:h.global?.consecutive||0,errorKind:h.global?.kind||null,cooldownUntil:vault.state.searchProviders?.[source+'Until']||0,scopeCooling:Object.values(h.domains||{}).filter(d=>d.until>Date.now()).length}}),coverage:siteCoverage(vault.state.monitor.coverageScopes?.[continuation.day]||[],vault.state.monitor,continuation.day,{siteStats:vault.state.siteStats,quota:vault.state.searchQuota}),cooldownUntil:retryAfterAt(vault.state)?new Date(retryAfterAt(vault.state)).toISOString():null,progress:progressSnapshot(vault.state),visual:vault.state.visualSummary||null,urlChecks:vault.state.urlCheckSummary||null,baseUpdates:baseStatusSummary(vault,env.FEISHU_BASE_STATUS_WEBHOOK),lastSuccessAt:vault.state.lastSuccess||null,todayScheduled:(vault.state.monitor.runs||[]).filter(r=>r.trigger==='schedule'&&r.reportDay===continuation.day).map(r=>({reportDay:r.reportDay,startedAt:r.startedAt,endedAt:r.endedAt,attempted:r.attempted,planned:r.planned,cancelled:!!r.cancelled})),enabled:true,engine:'github-actions',timezone:'Asia/Shanghai',policy:vault.state.monitor.reportPolicy,cycle:cycleAt(),searchTime:'18:00',cutoffTime:'09:20',pushTime:'09:30',nextSearchAt:continuation.nextAttemptAt,continuation,nextPushAt:nextDailyTime(9.5),queryBudget:720,batchBudget:60,platformCount:vault.state.config.platforms.length,marketCount:vault.state.config.regions.length,lastRun:last?{at:last.startedAt,trigger:last.trigger,success:last.success,pending:last.pending||0,failed:last.failed,attempted:last.attempted}:null,archive:{paused:true,provider:'feishu',removedDays:Object.keys(vault.delivery.removedReportPages||{}),configured:false,checkedAt:vault.delivery.notionCheckedAt,lastSyncedAt:vault.delivery.lastSyncedAt,error:vault.delivery.archiveError||'',synced:Object.values(vault.delivery.receipts||{}).filter(r=>r.status==='synced').length,formalReports:Object.entries(vault.state.monitor.formalReports||{}).map(([day,r])=>({day,status:r.status,checksum:r.checksum,publishedAt:r.publishedAt,generatedAt:r.generatedAt}))},base:{...baseReviewStatus(vault,env.FEISHU_BASE_REVIEW_WEBHOOK||false),nativeWorkflow:{protocol:'fjd-workflow-v1',enabled:workflowBridge.state()},attachmentConfigured:!!(baseAppCredentials(env).appId&&baseAppCredentials(env).appSecret),previewMode:env.FEISHU_BASE_PREVIEW_MODE==='url'?'url':null,receipts:baseReviewReceipts(vault)},bot:{enabled:config.feishuNotifications!==false&&!(typeof env==='object'&&env?.FJD_UPSTREAM_BOT_PAUSED==='true'),kind:'custom-webhook',canReceive:false,canReply:false,configured:!!vault.delivery.botConfigured,error:vault.delivery.botError||'',lastPush:push?{day:push[0],...push[1]}:null,lastTest:vault.delivery.lastTest||null}}};}
function baseDeliveryOptions(){return {workflowBridge,baseApi:feishuBaseApi(baseAppCredentials(env)),evidenceLoader:evidenceStore(vault,{password,read:file,write:put}).load,previewMode:'url',displayPolicy:'single-image-link',deferUpload:false}}
function dashboard(){return {version:2,baseReviewReceipts:baseReviewReceipts(vault),state:migrationState(vault.state),ready:true,publicUrl:config.notionPublicUrl,lastError:vault.lastError||'',archiveError:vault.delivery.archiveError||'',notionConfigured:vault.delivery.notionConfigured,notionCheckedAt:vault.delivery.notionCheckedAt,lastSyncedAt:vault.delivery.lastSyncedAt,botConfigured:vault.delivery.botConfigured,botError:vault.delivery.botError||'',pushes:vault.delivery.pushes||{},pushStatus:vault.delivery.pushStatus||'',runtime:{...vault.runtime,chain:undefined},revision:vault.revision}}
async function checkpoint({imagesOnly=false,progressOnly=false,incremental=false,verify=false,historyOnly=false,pageEvidence=false,independent=false,caller='other'}={}){
 if(saveBlocked)throw saveBlocked;
 let stage='prepare',primarySave='not-attempted';
 try{
 const useIncremental=(incremental===true||(imagesOnly&&!verify)||(progressOnly&&(caller==='python-ack'||caller==='report-before-delivery'||caller==='report-after-delivery')))&&typeof buildIncrementalCheckpoint==='function';
 const skipDraftRefresh=useIncremental&&['startup','scan-start','scan-batch','stage-batch','python-ack','report-after-delivery','chain-dispatch'].includes(caller);
 if(!imagesOnly){applyRecordPolicy(vault.state);refreshPriorities(vault.state);syncFormalReceipts(vault);if(!skipDraftRefresh)updateCycleDraft(vault.state);}
 if(imagesOnly&&pageEvidence)updateCycleDraft(vault.state);
 if(vault.integrationPolicy?.historyNative&&historyWriterMode(config)==='native'&&!historyOnly)queueHistory(vault);
 const retainedIds=new Set(vault.state.monitor.updateChain.map(e=>e.id));
 if(!imagesOnly)vault.delivery.receipts=Object.fromEntries(Object.entries(vault.delivery.receipts||{}).filter(([id])=>retainedIds.has(id)));
 vault.revision=Math.max(Date.now(),++revision);vault.state.cloudRevision=vault.revision;vault.state.archive={receipts:vault.delivery.receipts||{},publicUrl:config.notionPublicUrl};
 stage='draft-copy';
 const pendingDrafts=skipDraftRefresh?null:Object.fromEntries(Object.entries(vault.state.monitor.reportDrafts||{}).filter(([day,d])=>d&&!d.savedAt&&!vault.state.monitor.formalReports?.[day]).map(([day,d])=>{const {confirmed:_omitConfirmed,...compact}=d;return [day,compact];}));
 const submittedDrafts=skipDraftRefresh?null:{monitor:structuredClone({reportPolicy:vault.state.monitor.reportPolicy,reportDrafts:pendingDrafts})};
 const includeDrafts=(!imagesOnly||pageEvidence)&&!skipDraftRefresh;
 const hasDigest=typeof canonicalDigest==='function';
 const entries=[...(vault.state.imagePolicy?[{path:'image-policy.json',value:{id:vault.state.imagePolicy.id,activatedAt:vault.state.imagePolicy.activatedAt,runId:vault.state.imagePolicy.runId,commit:vault.state.imagePolicy.commit,pausedIdentities:vault.state.imagePolicy.blocked.length}}]:[])];
 let nextVaultDigest=null,nextTaskIndexDigest=null,nextPublicDigest=null,nextDeltaBusinessDigest=null,nextDeltaCipherBytes=null,wroteFullVault=false,wroteDelta=false;
 const pendingExternalFormalDays=[];
 if(useIncremental){
  stage='delta-seal';
  for(const [day,report]of Object.entries(vault.state.monitor?.formalReports||{})){
   if(!report||typeof report!=='object'||externalFormalDays.has(day))continue;
   const key=report.checksum||canonicalDigest(report);
   if(vaultBaseline?.formalReportChecksums?.get(day)===key)continue;
   verifyFormal(report);
   entries.push({path:formalReportPath(day),value:await sealExternalFormalReport(report,password)});
   pendingExternalFormalDays.push(day);
  }
  const allExternalFormalDays=new Set([...externalFormalDays,...pendingExternalFormalDays]);
  const delta=buildIncrementalCheckpoint(vault,{baseline:typeof vaultBaseline==='undefined'?null:vaultBaseline,caller,stage:vault.runtime?.stage||null,includeDrafts,externalFormalDays:allExternalFormalDays});
  nextDeltaBusinessDigest=incrementalDeltaBusinessDigest(delta);
  const skipNoOpDelta=['startup','stage-batch'].includes(caller)&&!pendingExternalFormalDays.length&&lastDeltaBusinessDigest!==null&&nextDeltaBusinessDigest===lastDeltaBusinessDigest;
  if(!skipNoOpDelta){
   const deltaCipher=await sealIncrementalCheckpoint(delta,password);
   nextDeltaCipherBytes=Buffer.byteLength(JSON.stringify(deltaCipher));
   entries.push({path:INCREMENTAL_CHECKPOINT_PATH,value:deltaCipher});
   wroteDelta=true;
  }
 }else{
  stage='vault-seal';
  // Persist canonical bodies once; leave live delivery and every receipt intact.
  const extDays=typeof externalFormalDays!=='undefined'?externalFormalDays:null;
  let persistedState,persistedDelivery;
  if(typeof compactVaultForStorage==='function'){
   ({state:persistedState,delivery:persistedDelivery}=compactVaultForStorage(vault,extDays));
  }else{
   persistedDelivery={...vault.delivery};
   for(const key of ['formalReports','events','reportOverviews','testOverviews'])delete persistedDelivery[key];
   persistedState=typeof compactRowsForStorage==='function'?{...vault.state,rows:compactRowsForStorage(vault.state.rows)}:vault.state;
  }
  nextVaultDigest=hasDigest?canonicalDigest({state:persistedState,delivery:persistedDelivery}):null;
  const unchangedFullVault=hasDigest&&typeof lastVaultDigest!=='undefined'&&lastVaultDigest!==null&&nextVaultDigest===lastVaultDigest&&typeof buildIncrementalCheckpoint==='function';
  if(unchangedFullVault){
   stage='delta-seal';
   const delta=buildIncrementalCheckpoint(vault,{baseline:typeof vaultBaseline==='undefined'?null:vaultBaseline,caller,stage:vault.runtime?.stage||null,includeDrafts,externalFormalDays:extDays});
   nextDeltaBusinessDigest=incrementalDeltaBusinessDigest(delta);
   const deltaCipher=await sealIncrementalCheckpoint(delta,password);
   nextDeltaCipherBytes=Buffer.byteLength(JSON.stringify(deltaCipher));
   entries.push({path:INCREMENTAL_CHECKPOINT_PATH,value:deltaCipher});
   wroteDelta=true;
  }else{
   const cipher=await seal({...vault,state:persistedState,delivery:persistedDelivery},password,'vault');cipher.keyScheme='data-password-v2';
   if(typeof snapshotStore!=='undefined'&&snapshotStore?.configured){
    stage='snapshot-offload';
    const receipt=await snapshotStore.putSnapshot({snapshotId:`vault-${vault.revision}`,revision:vault.revision,ciphertext:cipher,expectedRevision:typeof vaultBaseline!=='undefined'&&vaultBaseline?.baseRevision?vaultBaseline.baseRevision:null,metadata:{caller}});
    const pointerCipher=await seal({format:'fjd-snapshot-pointer',version:1,...receipt},password,'snapshot-pointer');pointerCipher.keyScheme='data-password-v2';
    entries.push({path:SNAPSHOT_POINTER_PATH,value:pointerCipher});
    const delta=buildIncrementalCheckpoint(vault,{baseline:typeof vaultBaseline==='undefined'?null:vaultBaseline,caller,stage:vault.runtime?.stage||null,includeDrafts,externalFormalDays:extDays});
    nextDeltaBusinessDigest=incrementalDeltaBusinessDigest(delta);
    const deltaCipher=await sealIncrementalCheckpoint(delta,password);
    nextDeltaCipherBytes=Buffer.byteLength(JSON.stringify(deltaCipher));
    entries.push({path:INCREMENTAL_CHECKPOINT_PATH,value:deltaCipher});
    wroteFullVault=true;
    wroteDelta=true;
   }else{
    entries.push({path:'vault.json',value:cipher});
    wroteFullVault=true;
   }
  }
 }
 stage='status-project';
 entries.push({path:'status.json',value:publicStatus()});
 stage='task-index-seal';
 const taskIndexValue=workflowTaskIndex(vault);
 nextTaskIndexDigest=hasDigest?canonicalDigest({version:taskIndexValue.version,acknowledged:taskIndexValue.acknowledged,tasks:taskIndexValue.tasks}):null;
 if(!hasDigest||typeof lastTaskIndexDigest==='undefined'||lastTaskIndexDigest===null||nextTaskIndexDigest!==lastTaskIndexDigest){
  entries.push({path:'workflow-task-index.json',value:await seal(taskIndexValue,password,'workflow-task-index')});
 }
 stage='public-project';
 if(!progressOnly&&!useIncremental){
  if(typeof formalCache!=='undefined'&&formalCache?.pending)await formalCache.hydrate();
  const publicSnapshot=publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts,refresh:!imagesOnly});
  const publicStablePayload=hasDigest?{...publicSnapshot,revision:0,updatedAt:''}:null;
  nextPublicDigest=hasDigest?canonicalDigest(publicStablePayload):null;
  const unchangedPublic=hasDigest&&typeof lastPublicDigest!=='undefined'&&lastPublicDigest!==null&&nextPublicDigest===lastPublicDigest;
  if(!unchangedPublic){
   entries.push({path:'image-notes/latest.json',value:imageNotesOverlay(vault.state,{revision:vault.revision})});
   const existingParts=typeof store.listFiles==='function'?await store.listFiles('public-parts/'):null;
   entries.push(...publicStorageEntries(publicSnapshot,existingParts?{existingParts}:undefined),{path:'dashboard.json',value:await seal(dashboard(),password,'dashboard')});
  }
 }
 stage='primary-write';primarySave='unconfirmed';
 const checkpointResult=await store.write(entries);primarySave='confirmed';
 for(const day of pendingExternalFormalDays)externalFormalDays.add(day);
 if(wroteDelta&&nextDeltaBusinessDigest)lastDeltaBusinessDigest=nextDeltaBusinessDigest;
 if(wroteDelta&&typeof nextDeltaCipherBytes==='number'&&typeof lastDeltaCipherBytes==='number')lastDeltaCipherBytes=nextDeltaCipherBytes;
 if(hasDigest){
  if(nextTaskIndexDigest)lastTaskIndexDigest=nextTaskIndexDigest;
  if(nextPublicDigest)lastPublicDigest=nextPublicDigest;
  if(wroteFullVault&&nextVaultDigest){lastVaultDigest=nextVaultDigest;if(typeof captureCheckpointBaseline==='function')vaultBaseline=captureCheckpointBaseline(vault);}
 }
 stage='confirmed-status';lastConfirmedStatus=structuredClone(publicStatus());
 stage='draft-proof';
 if((!imagesOnly||pageEvidence)&&!skipDraftRefresh)draftReceipts=await persistDraftProofs(vault.state,checkpointResult,draftReceipts,next=>put('cycle-draft-receipts.json',next),new Date().toISOString(),submittedDrafts);
 stage='verify';
 const shouldVerify=verify||(useIncremental&&(caller==='report-before-delivery'||caller==='report-after-delivery'));
 const result=shouldVerify&&typeof store.verifyWrite==='function'?await store.verifyWrite(entries,checkpointResult.sha):checkpointResult;
 stage='formal-copy';
 confirmedFormalFeed=formalTextFeed(vault.state);
 return result;
 }catch(e){
  saveBlocked=e;
  let diag=null;
  try{diag=checkpointDiagnostic({caller,stage,primarySave,error:e});console.error('Checkpoint diagnostic '+JSON.stringify(diag))}catch{}
  // Independent operations own their confirmed-only status projection. Never
  // replace an existing monitor/receipt status with the generic empty fallback.
  if(!independent){
   vault.runtime={...vault.runtime,phase:'failed',persistence:'unconfirmed',...(diag?{checkpointDiagnostic:diag}:{}),lastError:'保存未确认，停止后续查询；下次从远端确认版本恢复'};
   try{await put('status.json',{...(lastConfirmedStatus||{version:3,configured:true}),updatedAt:new Date().toISOString(),runtime:{...vault.runtime,chain:undefined}})}catch{}
  }
  throw e;
 }

}
async function publishConfirmedText(){
 if(!confirmedFormalFeed)throw Error('正式快照保存尚未确认');
 const signature=JSON.stringify(Object.entries(confirmedFormalFeed.monitor?.formalReports||{}).sort(([a],[b])=>a.localeCompare(b)).map(([day,r])=>[day,r?.checksum||null,r?.status||null,r?.publishedAt||null,r?.receipt||null]));if(signature===lastTextSignature)return {status:vault.runtime.textExport?.status||'unchanged'};
 const attempts=textAttempts.get(signature)||0;if(attempts>=2)return {status:'unconfirmed'};
 textAttempts.set(signature,attempts+1);
 try{const result=await publishLightReports({feed:confirmedFormalFeed,store,repository:config.repository,branch:config.branch,archiveReceipts:{},archiveIndexUrl:null,fetcher:(url,options)=>{budget.require('text-read',1000);return fetch(url,{...options,signal:AbortSignal.timeout(Math.max(1,Math.min(20000,budget.remaining())))})}});lastTextSignature=signature;vault.runtime.textExport={status:result.status,at:new Date().toISOString()};console.log('轻量日报公开输入：'+result.status);return result;}
 catch(error){vault.runtime.textExport={status:'unconfirmed',reason:lightExportDiagnostic(error),at:new Date().toISOString()};console.warn('轻量日报公开输入未确认；原因 '+lightExportDiagnostic(error)+'；保留原索引等待补齐，Notion 与群回执不变');return {status:'unconfirmed'};}
}
async function maybeAutoRebaseline(op){
 if(op!=='auto'||vault.lastError||saveBlocked)return {skipped:true,reason:'guard'};
 if(typeof snapshotStore!=='undefined'&&snapshotStore?.configured)return {skipped:true,reason:'snapshot-store'};
 const localMinute=(new Date().getUTCHours()*60+new Date().getUTCMinutes()+480)%1440;
 if(localMinute>=545&&localMinute<590)return {skipped:true,reason:'seal-window'};
 if(!(lastDeltaCipherBytes>DELTA_REBASELINE_BYTES||vaultHadStaleDrafts)||!budget.allow(5*60000))return {skipped:true,reason:'below-threshold-or-budget'};
 let stage='prepare',primarySave='not-attempted';
 try{
  stage='delta-seal';
  const pendingFormalEntries=[],pendingFormalDays=[];
  for(const [day,report]of Object.entries(vault.state.monitor?.formalReports||{})){
   if(!report||typeof report!=='object'||externalFormalDays.has(day))continue;
   verifyFormal(report);
   pendingFormalEntries.push({path:formalReportPath(day),value:await sealExternalFormalReport(report,password)});
   pendingFormalDays.push(day);
  }
  const allExternalFormalDays=new Set([...externalFormalDays,...pendingFormalDays]);
  stage='vault-seal';
  const {state:persistedState,delivery:persistedDelivery}=compactVaultForStorage(vault,allExternalFormalDays);
  const nextVaultDigest=canonicalDigest({state:persistedState,delivery:persistedDelivery});
  const fullCipher=await seal({...vault,state:persistedState,delivery:persistedDelivery},password,'vault');fullCipher.keyScheme='data-password-v2';
  const fullCipherBytes=Buffer.byteLength(JSON.stringify(fullCipher));
  const baselineView={...vault,state:{...persistedState,monitor:{...persistedState.monitor,formalReports:vault.state.monitor?.formalReports||{}}},delivery:persistedDelivery};
  const compactedBaseline=captureCheckpointBaseline(baselineView);
  stage='delta-seal';
  const freshDelta=buildIncrementalCheckpoint(vault,{baseline:compactedBaseline,caller:'rebaseline',stage:vault.runtime?.stage||null,includeDrafts:true,externalFormalDays:allExternalFormalDays});
  const freshDeltaCipher=await sealIncrementalCheckpoint(freshDelta,password);
  const freshDeltaBytes=Buffer.byteLength(JSON.stringify(freshDeltaCipher));
  stage='status-project';
  delete vault.runtime.rebaselineWarning;
  const entries=[...pendingFormalEntries,{path:'vault.json',value:fullCipher},{path:INCREMENTAL_CHECKPOINT_PATH,value:freshDeltaCipher},{path:'status.json',value:publicStatus()}];
  stage='primary-write';primarySave='unconfirmed';
  const savedRebase=await store.write(entries);primarySave='confirmed';
  stage='verify';
  if(typeof store.verifyWrite==='function')await store.verifyWrite(entries,savedRebase.sha);
  for(const day of pendingFormalDays)externalFormalDays.add(day);
  vaultHadStaleDrafts=false;
  lastVaultDigest=nextVaultDigest;
  vaultBaseline=compactedBaseline;
  lastDeltaBusinessDigest=incrementalDeltaBusinessDigest(freshDelta);
  lastDeltaCipherBytes=freshDeltaBytes;
  lastConfirmedStatus=structuredClone(publicStatus());
  console.log('基线压缩合并完成 '+JSON.stringify({externalized:pendingFormalDays.length,vaultBytes:fullCipherBytes,deltaBytes:freshDeltaBytes}));
  return {skipped:false,externalized:pendingFormalDays.length,vaultBytes:fullCipherBytes,deltaBytes:freshDeltaBytes};
 }catch(error){
  let diag=null;
  try{diag=checkpointDiagnostic({caller:'rebaseline',stage,primarySave,error});console.warn('基线压缩合并跳过（原增量检查点与草稿已确认保留） '+JSON.stringify(diag));}catch{}
  if(diag)vault.runtime.rebaselineWarning=diag;
  return {skipped:true,reason:'failed',diagnostic:diag};
 }
}
async function delivery(operation,{onlyDay=null,save=checkpoint}={}){
 const root=join(tmpdir(),'fjd-cloud-'+(env.GITHUB_RUN_ID||crypto.randomUUID()));await mkdir(root,{recursive:true,mode:0o700});const path=join(root,'delivery.json');
 vault.delivery.reportPolicy=vault.state.monitor.reportPolicy;
 vault.delivery.notificationsEnabled=config.feishuNotifications!==false&&!(typeof env==='object'&&env?.FJD_UPSTREAM_BOT_PAUSED==='true');
 vault.delivery.formalReports=Object.fromEntries(Object.entries(vault.state.monitor.formalReports||{}).filter(([day,r])=>r&&typeof r==='object'&&(r.status!=='published'||day===onlyDay)).map(([day,r])=>[day,structuredClone(r)]));
 vault.delivery.events=vault.delivery.reportPolicy&&operation!=='test-digest'?[]:vault.state.monitor.updateChain.map(({chartPng,...event})=>({...event,reportLayoutVersion:2}));
 vault.delivery.reportOverviews=vault.delivery.reportPolicy?Object.values(vault.delivery.formalReports).filter(r=>r.status!=='published').map(r=>({...structuredClone(r.overview),formalChecksum:r.checksum})):reportOverviews(vault.state);
 if(operation==='test-digest')vault.delivery.testOverviews=reportOverviews(vault.state);
 vault.delivery.deletedReportDays=onlyDay?[]:deletedReportDays;
 vault.delivery.removedReportCharts||={};
 for(const day of onlyDay?[]:deletedReportDays)if(!vault.delivery.removedReportCharts[day]){
  let files=[];try{files=await github('/contents/reports/'+day+'?ref='+config.branch)}catch(e){if(e.status!==404)throw e}
  for(const file of files)if(file.type==='file')await store.remove(file.path);
  vault.delivery.removedReportCharts[day]=true;
 }
 // Recover the immutable checksum used by old partially archived records.
 for(const e of vault.delivery.events)if(e.cumulative&&e.at<='2026-10-14T01:25:00.000Z'){const d=createHash('sha256').update(JSON.stringify({day:e.day,at:e.at,cumulative:e.cumulative})).digest('hex').slice(0,24);e.chartUrl='https://raw.githubusercontent.com/'+config.repository+'/'+config.branch+'/reports/'+e.day+'/'+d+'.png';}vault.delivery.publicUrl=config.notionPublicUrl;vault.delivery.parentId=config.notionParentId;
 // Notion is the only consumer of these archived charts; the bot card is text.
 if(operation!=='check'&&env.FJD_NOTION_PAUSED!=='true'){
 for(const event of vault.delivery.reportOverviews)try{
  if(event.formalChecksum&&vault.delivery.formalCharts?.[event.day]){event.reportCharts=vault.delivery.formalCharts[event.day];continue;}
  if(!event.formalChecksum&&vault.delivery.reportLayouts?.[event.day]===event.reportVersion)continue;
  const digest=createHash('sha256').update(JSON.stringify({version:5,day:event.day,at:event.at,cumulative:event.cumulative,priorityCurrent:event.priorityCurrent})).digest('hex').slice(0,24),prefix='reports/'+event.day+'/'+digest;
  const input=join(root,'sections.json'),output=join(root,'sections');await writeFile(input,JSON.stringify({day:event.day,cumulative:event.cumulative,priorityCurrent:event.priorityCurrent}));
  await new Promise((resolve,reject)=>{const p=spawn('python3',[new URL('./report_sections.py',import.meta.url).pathname,input,output],{stdio:'ignore'});p.on('error',reject);p.on('exit',n=>n===0?resolve():reject(Error('图表生成失败')))});
  event.reportCharts={};for(const kind of ['discovery','review','trend',...(event.priorityCurrent?['priority']:[]),...(event.cumulative.coverage?['coverage']:[])]){const name=prefix+'-'+kind+'.png';let existing;try{existing=await github('/contents/'+name+'?ref='+config.branch)}catch(e){if(e.status!==404)throw e}
   if(!existing)await store.putBytes(name,await readFile(join(output,kind+'.png')));
   event.reportCharts[kind]='https://raw.githubusercontent.com/'+config.repository+'/'+config.branch+'/'+name;
  }
  if(event.formalChecksum){vault.delivery.formalCharts||={};vault.delivery.formalCharts[event.day]=event.reportCharts;await save();}
 }catch(error){if(event.formalChecksum)throw Error('正式日报图表生成尚未完成，保留同版等待补同步');console.warn('部分日报图表生成失败，保留文字概括和原始明细'+(error.message?.startsWith('GitHub')?'；'+error.message:''));}
 }
 await writeFile(path,JSON.stringify(vault.delivery),{mode:0o600});
 const processDone=new Promise((resolve,reject)=>{
  child=spawn('python3',[new URL('./delivery.py',import.meta.url).pathname,path,operation],{stdio:['pipe','pipe','pipe'],env});let buffer='';
  child.stdout.on('data',bytes=>{buffer+=bytes;const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines)if(line.trim()==='CHECKPOINT')checkpointChain=checkpointChain.then(async()=>{vault.delivery=JSON.parse(await readFile(path,'utf8'));await save({caller:'python-ack'});child.stdin.write('ACK\n')}).catch(error=>{child.kill('SIGTERM');reject(error)})});
  child.stderr.on('data',()=>{});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('归档执行端中断，已确认的记录保留')));
 });
 await processDone;await checkpointChain;vault.delivery=JSON.parse(await readFile(path,'utf8'));delete vault.delivery.events;delete vault.delivery.formalReports;
}
function operation(){return resolveOperation(env)}
function acknowledgeWorkflow(payload){if(/^[a-f0-9]{64}$/.test(payload.workflowFenceId||'')){vault.workflowAcknowledged||={};vault.workflowAcknowledged[payload.workflowFenceId]=new Date().toISOString()}}
async function main(){
 env.FJD_PAYLOAD=await workflowPayload(env);
 const configurationErrors=[];
 if(!password)configurationErrors.push('MONITOR_CLOUD_PASSWORD 未传入');
 else if(password.length<12)configurationErrors.push('MONITOR_CLOUD_PASSWORD 少于 12 个字符');
 if(configurationErrors.length){
  const error='云端配置检查失败：'+configurationErrors.join('；')+'。请检查本仓库的 Settings → Secrets and variables → Actions → Repository secrets。';
  console.error(error);
  if(env.GITHUB_TOKEN){try{await branch();await put('status.json',{version:1,configured:false,authorized:false,runtime:{phase:'configuration-required'},configurationError:error,updatedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null})}catch(e){console.error('配置检查结果暂未写入状态页，请查看本次工作流日志。')}}
  process.exitCode=1;return;
 }
 if(!env.GITHUB_TOKEN)throw Error('缺少云端仓库写入身份');
 const op=operation();if(!['auto','check','verify','authorize','schedule','scan','site-retry','sync','digest','test-digest','migrate','review','images','market-history','save-only','recover-digest','url-check','base-evidence','history-sync'].includes(op))throw Error('不支持的云端操作');
 assertHistoryOperation(config,op);
 await branch();const saved=await file('vault.json');
 if(saved){
  if(saved.value.keyScheme==='data-password-v2')vault=await unseal(saved.value,password,'vault');
  else{
   try{vault=await unseal(saved.value,appSecret+'|'+password,'vault')}
   catch(error){const snapshot=await file('dashboard.json');if(!snapshot)throw error;const old=await unseal(snapshot.value,password,'dashboard');if(!old.state?.monitor)throw error;vault={state:old.state,feishu:{pushes:old.pushes||{}}};}
   await put('credential-backups/'+Date.now()+'-before-notion.json',{format:'fjd-cloud-credential-backup',version:1,vault:saved.value});
   vault.delivery={receipts:{},pages:{},pushes:vault.feishu?.pushes||{}};delete vault.feishu;
  }
 }else vault={version:2,state:await initialState(),delivery:{receipts:{},pages:{},pushes:{}},runtime:{phase:'ready'}};
 if(snapshotStore.configured){
  const savedPointer=await file(SNAPSHOT_POINTER_PATH);
  if(savedPointer){
   const pointer=await unseal(savedPointer.value,password,'snapshot-pointer');
   if(pointer?.format==='fjd-snapshot-pointer'&&pointer.snapshotId&&(pointer.revision||0)>(vault.revision||0)){
    const external=await snapshotStore.getSnapshot(pointer.snapshotId);
    if(!external||external.sha256!==pointer.sha256)throw Error('私有持久存储快照指针校验失败，停止加载');
    vault=await unseal(external.cipher,password,'vault');
   }
  }
 }
 if(typeof store.listFiles==='function'){
  const formalFiles=(await store.listFiles(FORMAL_REPORT_PREFIX)).filter(p=>parseFormalReportDay(p)).sort();
  vault.state.monitor||={observations:[],reviews:[],runs:[],checks:[],updateChain:[],known:{}};
  vault.state.monitor.formalReports||={};
  // The native history writer verifies the whole sealed cohort on every checkpoint.
  const needsHistoryBodies=historyWriterMode(config)==='native'&&config.feishuHistoryNative===true;
  const m=vault.state.monitor,light=['auto','schedule'].includes(op)&&cycleAt().active&&!env.FJD_PAYLOAD&&!needsHistoryBodies;
  const required=new Set(Object.keys(m.reportDrafts||{}).filter(d=>!m.externalFormalRefs?.[d]));
  const indexed=new Map();
  if(light){
   const index=(await file(LIGHT_INDEX))?.value;
   for(const r of index?.reports||[])if(r.complete&&r.status==='complete')indexed.set(r.report_day,r.formalChecksum);
   for(const path of formalFiles){
    const d=parseFormalReportDay(path);
    if(d>LIGHT_HISTORY_THROUGH&&indexed.get(d)!==m.externalFormalRefs?.[d]?.checksum)required.add(d);
   }
  }
  formalCache=await loadFormalCache({paths:formalFiles,day:bjDay(),light,required,refs:m.externalFormalRefs,
   load:async path=>{
    const savedFormal=await file(path);
    if(!savedFormal?.value)throw Error('外部正式日报缺失');
    return unsealExternalFormalReport(savedFormal.value,password);
   },verify:verifyFormal});
  for(const day of Object.keys(formalCache.reports))externalFormalDays.add(day);
  Object.assign(formalCache.reports,m.formalReports);
  m.formalReports=formalCache.reports;
  reconcileFormalReportRefs(vault.state.monitor.formalReports,vault.state.monitor.externalFormalRefs);
 }
 const skipDraftDay=day=>deletedReportDays.includes(day)||isSkippedReportDay(day,config.skippedReportRanges||[]);
 const prunedBaseDrafts=pruneSealedReportDrafts(vault.state.monitor,{externalFormalDays,skipDay:skipDraftDay});
 if(prunedBaseDrafts.length){
  vaultHadStaleDrafts=true;
  console.log('已清理已封版历史草稿残留 '+JSON.stringify({count:prunedBaseDrafts.length,days:prunedBaseDrafts.slice(-10)}));
 }
 const pendingCommitBackfills=Object.entries(config.preCutoffDraftCommits||{}).filter(([day,sha])=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&/^[a-f0-9]{40}$/.test(sha||'')&&!vault.state.monitor?.formalReports?.[day]&&!deletedReportDays.includes(day)&&!isSkippedReportDay(day,config.skippedReportRanges||[]));
 let preDeltaBase=null;
 if(pendingCommitBackfills.length){
  const {formalReports:_omitF,reportDrafts:_omitD,...baseMonitor}=vault.state.monitor||{};
  preDeltaBase=structuredClone({...vault,state:{...vault.state,monitor:baseMonitor}});
 }
 {
  const {state:baseState,delivery:baseDelivery}=compactVaultForStorage(vault,externalFormalDays);
  lastVaultDigest=saved||snapshotStore.configured?canonicalDigest({state:baseState,delivery:baseDelivery}):null;
  vaultBaseline=captureCheckpointBaseline(vault);
 }
 const savedDelta=await file(INCREMENTAL_CHECKPOINT_PATH);
 if(savedDelta){
  lastDeltaCipherBytes=Buffer.byteLength(JSON.stringify(savedDelta.value));
  const delta=await unsealIncrementalCheckpoint(savedDelta.value,password);
  const replayed=applyIncrementalCheckpoint(vault,delta);
  if(replayed.applied){
   revision=Math.max(revision,vault.revision||0);
   lastDeltaBusinessDigest=incrementalDeltaBusinessDigest(delta);
  }
  pruneSealedReportDrafts(vault.state.monitor,{externalFormalDays,skipDay:skipDraftDay});
 }
 const savedImagePolicy=(await file('image-policy.json'))?.value;
 if(savedImagePolicy&&(savedImagePolicy.id!==vault.state.imagePolicy?.id||savedImagePolicy.activatedAt!==vault.state.imagePolicy?.activatedAt))throw Error('图片资格切换边界与持久台账不一致，停止执行');
 const imagePolicyActivated=activateImagePolicy(vault.state,{runId:env.GITHUB_RUN_ID||null,commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()});
 const publicRunStatus=(await file('status.json'))?.value;
 vault.operationStatus={...(vault.operationStatus||{}),...(publicRunStatus?.operations||{})};
 vault.integrationPolicy=historyIntegrationPolicy(config,vault.integrationPolicy);
 vault.version=2;if(!['images','url-check','history-sync','market-history'].includes(op))upgradeGlobalScope(vault.state);vault.state.monitor.updateChain||=[];vault.delivery||={receipts:{},pages:{},pushes:{}};vault.delivery.notificationsEnabled=config.feishuNotifications!==false&&!(typeof env==='object'&&env?.FJD_UPSTREAM_BOT_PAUSED==='true');
 // One-time policy activation starts the next complete evening cycle; no historical rebucketing.
 if(op!=='history-sync'){
  activateReportCycles(vault);
  draftReceipts=(await file('cycle-draft-receipts.json'))?.value||{};
  restoreCycleDrafts(vault.state,draftReceipts);
  const recoveredDrafts=await recoverMissingConfirmedDrafts(vault.state,draftReceipts,{
   skipDay:day=>deletedReportDays.includes(day)||isSkippedReportDay(day,config.skippedReportRanges||[]),
   loadDraftAt:async(day,sha)=>{
    if(typeof store.readJSONAt!=='function')return null;
    try{
     const atDelta=await store.readJSONAt(INCREMENTAL_CHECKPOINT_PATH,sha);
     if(atDelta?.value){
      const historicDelta=await unsealIncrementalCheckpoint(atDelta.value,password);
      if(historicDelta?.reportDrafts?.[day])return historicDelta.reportDrafts[day];
     }
    }catch{}
    try{
     const atVault=await store.readJSONAt('vault.json',sha);
     if(atVault?.value?.keyScheme==='data-password-v2'){
      const historicVault=await unseal(atVault.value,password,'vault');
      if(historicVault?.state?.monitor?.reportDrafts?.[day])return historicVault.state.monitor.reportDrafts[day];
     }
    }catch{}
    return null;
   }
  });
  if(recoveredDrafts.length)console.log('已按确认回执自动恢复截止前草稿 '+JSON.stringify(recoveredDrafts));
  for(const [day,commitSha]of pendingCommitBackfills){
   if(vault.state.monitor?.formalReports?.[day])continue;
   const cycle=cycleForDay(day,vault.state.monitor.reportPolicy),cutoff=Date.parse(cycle.cutoffAt);
   const existing=vault.state.monitor?.reportDrafts?.[day];
   if((existing?.savedAt&&Date.parse(existing.savedAt)<cutoff)||(existing?.confirmed?.savedAt&&Date.parse(existing.confirmed.savedAt)<cutoff))continue;
   let step='commit-meta';
   try{
    const commitMeta=typeof store.readCommitAt==='function'?await store.readCommitAt(commitSha):null;
    const committedAt=commitMeta?.committedAt||null;
    if(!committedAt){vault.operationStatus.commitBackfill={day,step,outcome:'missing-commit-date'};continue;}
    step='read-delta';
    const atDelta=typeof store.readJSONAt==='function'?await store.readJSONAt(INCREMENTAL_CHECKPOINT_PATH,commitSha):null;
    if(!atDelta?.value){vault.operationStatus.commitBackfill={day,step,outcome:'missing-delta'};continue;}
    step='load-base';
    let historicVault=null;
    const vaultBlobSha=commitMeta.files?.get('vault.json')||null;
    if(vaultBlobSha&&saved?.sha&&vaultBlobSha===saved.sha&&preDeltaBase){
     historicVault=preDeltaBase;
     preDeltaBase=null;
    }else if(typeof store.readJSONAt==='function'){
     const atVault=await store.readJSONAt('vault.json',commitSha);
     if(atVault?.value?.keyScheme==='data-password-v2')historicVault=await unseal(atVault.value,password,'vault');
    }
    if(!historicVault){vault.operationStatus.commitBackfill={day,step,outcome:'missing-base-vault'};continue;}
    step='unseal-delta';
    const historicDelta=await unsealIncrementalCheckpoint(atDelta.value,password);
    step='apply-delta';
    const replayed=applyIncrementalCheckpoint(historicVault,historicDelta);
    if(!replayed.applied){vault.operationStatus.commitBackfill={day,step,outcome:replayed.reason||'not-applied'};continue;}
    step='policy';
    applyRecordPolicy(historicVault.state);refreshPriorities(historicVault.state);
    step='reconstruct';
    const {draft,proof}=reconstructPreCutoffDraftFromCommit({state:historicVault.state,day,commitSha,committedAt});
    vault.state.monitor.reportDrafts||={};
    vault.state.monitor.reportDrafts[day]=draft;
    draftReceipts={...draftReceipts,[day]:proof};
    step='save-receipt';
    await put('cycle-draft-receipts.json',draftReceipts);
    vault.operationStatus.commitBackfill={day,step:'ok',outcome:'reconstructed',committedAt};
    console.log('已按截止前真实提交重建并确认草稿 '+JSON.stringify({day,commitSha,committedAt,checksum:proof.checksum}));
   }catch(e){
    vault.operationStatus.commitBackfill={day,step,outcome:'error',errorClass:e?.name||'Error',httpStatus:Number.isInteger(e?.status)?e.status:null};
    console.warn('截止前提交草稿重建未通过 '+JSON.stringify(vault.operationStatus.commitBackfill));
   }
  }
  preDeltaBase=null;
 }
 if(imagePolicyActivated&&op==='images')adoptMonitorStatus(vault,publicRunStatus);
 if(imagePolicyActivated)await checkpoint({imagesOnly:true,progressOnly:true,verify:true});
 if(['save-only','recover-digest'].includes(op)){
  const request=JSON.parse(await readFile(new URL('./recovery-request.json',import.meta.url),'utf8'));
  const source=await store.readJSONAt('vault.json',request.checkpointSha);
  if(!source||source.value.keyScheme!=='data-password-v2')throw Error('受控恢复原提交加密台账不可用');
  const sourceVault=await unseal(source.value,password,'vault');
  const proof=verifyRecovery({vault,sourceVault,proofs:draftReceipts,request});
  if(Object.entries(vault.state.monitor.formalReports||{}).some(([day,r])=>day!==request.day&&r.status!=='published'))throw Error('受控恢复存在其他待发布日报，停止扩大范围');
  console.log('受控恢复草稿核验 '+JSON.stringify(proof));
  if(op==='save-only'){
   vault.runtime={...vault.runtime,phase:'ready',operation:op,persistence:'confirmed',runId:env.GITHUB_RUN_ID||null};
   const saved=await checkpoint({imagesOnly:true,verify:true});
   const receipt={...proof,checkpoint:saved,runId:env.GITHUB_RUN_ID||null,sourceSha:env.GITHUB_SHA||null,confirmedAt:new Date().toISOString()};
   await put('recovery-save-receipt.json',receipt);console.log('受控恢复生产保存确认 '+JSON.stringify(receipt));return;
  }
  const receipt=(await file('recovery-save-receipt.json'))?.value;
  if(!receipt?.checkpoint?.confirmed||receipt.runId!==env.GITHUB_RUN_ID||receipt.sourceSha!==env.GITHUB_SHA||['day','checksum','savedAt','checkpointSha'].some(k=>receipt[k]!==request[k]))throw Error('受控恢复缺少同次生产完整保存确认');
  freezeReport(vault.state,request.day,new Date().toISOString());vault.delivery.digestDay=request.day;
  vault.lastError='';vault.runtime={phase:'running',operation:op,runId:env.GITHUB_RUN_ID||null};
  const sealed=await checkpoint({imagesOnly:true,verify:true});console.log('受控恢复封版保存确认 '+JSON.stringify(sealed));
  await delivery('digest',{onlyDay:request.day});syncFormalReceipts(vault);
  vault.runtime={...vault.runtime,phase:vault.delivery.pushes?.[request.day]?.status==='sent'?'ready':'partial',endedAt:new Date().toISOString()};
  const confirmed=await checkpoint({imagesOnly:true,verify:true}),push=vault.delivery.pushes?.[request.day];
  console.log('受控恢复发送回执 '+JSON.stringify({day:request.day,status:push?.status||'absent',attempts:push?.attempts,at:push?.at,sentAt:push?.sentAt,checksum:push?.checksum,archiveStatus:vault.delivery.formalReceipts?.[request.day]?.status,checkpoint:confirmed.sha}));
  if(push?.status!=='sent'){process.exitCode=1;return;}
  try{await publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed:publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts}),status:publicStatus()});console.log('受控恢复网站快照已提交');}catch{console.warn('受控恢复网站快照发布未确认，原发送回执已保存');process.exitCode=1;}
  return;
 }
 let payload={},uploadName=null;if(env.FJD_PAYLOAD){let source=JSON.parse(env.FJD_PAYLOAD);if(source.uploadId){if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(source.uploadId))throw Error('云端传输编号不合法');uploadName='inbox/'+source.uploadId+'.json';const uploaded=await file(uploadName);if(!uploaded)throw Error('尚未找到已上传的加密台账');source=uploaded.value;}if(source.publicRequest){if(!['scan','site-retry'].includes(op))throw Error('不支持的公开执行请求');const p=source.publicRequest;if(p.site&&(!/^[a-z0-9-]+$/.test(p.site.platform||'')||!/^[a-z0-9.-]*$/.test(p.site.domain||'')))throw Error('目标网站格式不正确');payload={...(p.site?{site:p.site}:{}),watchOnly:!!p.watchOnly};}else payload=await unseal(source,password,'payload');}
 validatePublicWorkflowPayload(op,payload);
 if(op==='history-sync'){
  validateSingleHistoryCommand(payload);
  vault.runtime={phase:'running',operation:op,stage:'history-only',startedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null};
  const save=()=>checkpoint({imagesOnly:true,progressOnly:true,incremental:true,historyOnly:true,verify:true,caller:'stage-batch'});
  try{if(payload.mode==='native-probe')await runNativeProbe(vault,payload,{bridge:probeTransport,checkpoint:save,webhook:env.FEISHU_HISTORY_WEBHOOK});else await singleHistoryTask(vault,payload,{bridge:historyTransport,checkpoint:save,webhook:env.FEISHU_HISTORY_WEBHOOK});}
  catch(error){
   if(saveBlocked)throw error;
   const reason=/^(single-history-|invalid-single-history-|native-probe-|invalid-native-probe-)/.test(error.message||'')?error.message:'history-task-unconfirmed';
   if(vault.historySync)vault.historySync.singleCheck={mode:payload.mode,state:'blocked',reason,at:Date.now()};
   vault.runtime={...vault.runtime,phase:'partial',lastError:reason,endedAt:new Date().toISOString()};await save();console.error('受控历史核验暂停：'+reason);process.exitCode=1;return;
  }
  vault.runtime={...vault.runtime,phase:'ready',endedAt:new Date().toISOString()};await save();return;
 }
 if(op==='base-evidence'){
  const minute=(new Date().getUTCHours()*60+new Date().getUTCMinutes()+480)%1440;
  if(minute>=550&&minute<585){console.log('日报截止及发布保护时段，飞书补传稍后继续');return}
  vault.runtime={phase:'running',operation:op,stage:'base-evidence',startedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null};
  const save=()=>checkpoint({imagesOnly:true,progressOnly:true,incremental:true,caller:'stage-batch'});
  const evidence=evidenceStore(vault,{password,read:file,write:put});
  // Capture private evidence for current live first-entry events independently
  // of Notion and Feishu read permissions. Sharing still needs its own grant.
  const captureResult=await supplementBaseEvidence(vault,{store:evidence,checkpoint:save,policies:['initial-entry'],limit:2});
  console.log('原生整窗证据准备：'+JSON.stringify({attempted:captureResult.attempted,ready:captureResult.ready,waiting:captureResult.waiting}));
  // Notion remains disabled; it only reuses already saved evidence.
  const result=await archiveScreenshotBatch(vault,{enabled:env.FJD_NOTION_EVIDENCE_ENABLED==='true',store:evidence,
   api:env.FJD_NOTION_EVIDENCE_ENABLED==='true'?notionEvidenceApi({token:env.NOTION_TOKEN}):null,
   checkpoint:save,approval:vault.notionEvidenceApproval});
  await deliverBaseReviews(vault,{workflowBridge,checkpoint:save,baseApi:feishuBaseApi(baseAppCredentials(env)),evidenceLoader:evidence.load,previewMode:'url',displayPolicy:'single-image-link',webhook:env.FEISHU_BASE_REVIEW_WEBHOOK});
  vault.runtime={...vault.runtime,phase:'ready',endedAt:new Date().toISOString()};await checkpoint({imagesOnly:true,progressOnly:true,incremental:true,verify:true,caller:'finalize'});
  await publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed:publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts,refresh:false}),status:publicStatus(),minIntervalMs:WEB_SNAPSHOT_BACKGROUND_INTERVAL_MS});
  console.log('飞书证据补传：'+JSON.stringify(result));return;
 }
 if(op==='market-history'){
  const day=env.FJD_MARKET_REPORT_DAY;
  await configure(vault.state);prepareHistoryCampaign(vault.state,day);
  vault.runtime={phase:'running',operation:op,stage:'market-history',startedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null};
  const deadline=Date.now()+6*60000;
  await checkpoint({progressOnly:true,incremental:true,verify:true,caller:'startup'});
  for(let batch=0;batch<6&&Date.now()<deadline-15000;batch++){
   const c=cycleAt();if(!c.active||c.day!==day||vault.state.monitor.formalReports?.[day])break;
   const plans=historyPlansForCycle(vault.state,day).slice(0,6),due=dueActions(vault);
   if(!plans.length||!due.budget)break;
   await scan(vault.state,{tavily,discoveryPlans:plans,budget:Math.min(6,due.budget),trigger:'schedule',maxDurationMs:Math.min(90000,deadline-Date.now()),checkpoint:options=>checkpoint({...options,progressOnly:true,incremental:true,caller:options?.caller||'scan-batch'}),siteUrl:config.siteUrl});
   const summary=historyCampaignSummary(vault.state);await put('market-history/'+day+'.json',summary);
   console.log('历史入口实际核验 '+JSON.stringify({day,checked:summary.checked,targeted:summary.targeted,confirmedLists:summary.confirmedLists,newDetails:summary.newDetails.length,requests:summary.requests}));
  }
  vault.runtime={...vault.runtime,phase:'ready',endedAt:new Date().toISOString()};
  const saved=await checkpoint({progressOnly:true,incremental:true,verify:true,caller:'finalize'});const summary={...historyCampaignSummary(vault.state),checkpointSha:saved.sha,codeSha:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID};
  await put('market-history/'+day+'.json',summary);
  await publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed:publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts}),status:publicStatus()});
  console.log('历史入口核验已保存 '+JSON.stringify({day,checkpointSha:saved.sha,newDetails:summary.newDetails.length,unattempted:summary.unattempted}));return;
 }
 if(op==='url-check'){
  const localMinute=(new Date().getUTCHours()*60+new Date().getUTCMinutes()+480)%1440;
  if(localMinute>=550&&localMinute<585){console.log('日报截止与发布保护时段，网址队列稍后续查');return}
  vault.runtime={phase:'running',operation:op,stage:'url-check',startedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null};
  const summary=await checkUrlBatch(vault.state,{priorityUrls:pendingBaseUrlChecks(vault),limit:8,deadline:Date.now()+40000,priorityContext:priorityContext(brandCatalog,vault.state.config||{})});refreshPriorities(vault.state,brandCatalog);enqueueBaseStatus(vault);
  vault.runtime={...vault.runtime,phase:'ready',endedAt:new Date().toISOString()};await checkpoint({imagesOnly:true,pageEvidence:summary.pageChanges>0});
  try{await deliverBaseStatus(vault,{webhook:env.FEISHU_BASE_STATUS_WEBHOOK,checkpoint:()=>checkpoint({imagesOnly:true,progressOnly:true,incremental:true,caller:'stage-batch'})})}catch(error){if(saveBlocked)throw error;vault.runtime.urlUpdateWarning='飞书状态更新未完成，网址核查和原业务记录保留'}
  await checkpoint({imagesOnly:true,progressOnly:true,incremental:true,verify:true,caller:'finalize'});await publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed:publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts}),status:publicStatus(),minIntervalMs:WEB_SNAPSHOT_BACKGROUND_INTERVAL_MS});
  console.log('网址核查批次：'+JSON.stringify(summary));return;
 }
 if(op==='images'){
  const protectedState=()=>JSON.stringify({rows:vault.state.rows.map(r=>Object.fromEntries(['id','url','imageUrl','imageAnalysis','reviewWorkflow','priorityV2','reviewOutcome','status','decision','confirmedIssue','note','reviewedAt','imageMatch','evidence','watch','needsRecheck','firstSeen','lastSeen'].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]))),monitor:vault.state.monitor,history:vault.state.history,config:vault.state.config,schedule:vault.state.schedule});
  const localMinute=(new Date().getUTCHours()*60+new Date().getUTCMinutes()+480)%1440;
  if(localMinute>=530&&localMinute<585){console.log('日报截止与发布保护时段，独立图片队列稍后续查');return;}
  const target=vault.state.rows.some(r=>r.url===env.FJD_IMAGE_URL)?env.FJD_IMAGE_URL:null;
  const latest=publicRunStatus;
  adoptMonitorStatus(vault,latest);
  const before=protectedState();
  const writeStatus=()=>put('status.json',imageStatusProjection(vault,lastConfirmedStatus||latest));
  const result=await runImageOperation({budget,runId:env.GITHUB_RUN_ID||null,operationStatus:vault.operationStatus,target,
   enrich:options=>enrichPictures(vault.state,options),
   protect:()=>{if(before!==protectedState())throw Error('独立图片任务检测到非图片业务数据变动，停止写入以保护原台账')},
   refreshSummary:()=>{vault.state.visualSummary.backfill={version:1,total:vault.state.rows.length,processed:vault.state.rows.filter(r=>r.imageEvidence?.at).length,unprocessed:vault.state.rows.filter(r=>!r.imageEvidence?.at).length,restricted:vault.state.rows.filter(r=>r.imageEvidence?.pageError||r.imageEvidence?.failures?.length).length}},
   save:()=>checkpoint({imagesOnly:true,independent:true}),writeStatus,
   publish:()=>publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed:publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts,refresh:false}),status:publicStatus(),deadline:budget.deadline,minIntervalMs:WEB_SNAPSHOT_BACKGROUND_INTERVAL_MS}),
   onBatch:result=>console.log('独立图片批次：'+JSON.stringify(result))});
  console.log('独立图片运行状态：'+JSON.stringify(result));
  if(result.phase!=='ready')process.exitCode=1;
  return;
 }
 if(op==='review'){
  vault.lastError='';vault.runtime={phase:'running',operation:op,startedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null};
  const priorBaseReviewIds=new Set(Object.keys(vault.baseReview?.items||{}));
  try{const result=await submitReviewCommand(vault,payload,{...baseDeliveryOptions(),webhook:env.FEISHU_BASE_REVIEW_WEBHOOK,checkpoint});vault.runtime.reviewResult=result;if(result.conflicts)vault.lastError='有 '+result.conflicts+' 次复核版本冲突，原处理已保留，请先核对三方记录'}
  catch(error){if(saveBlocked)throw error;vault.lastError=error.message||'复核同步未完成，原记录保留'}
  vault.runtime={...vault.runtime,phase:vault.lastError?'failed':'ready',endedAt:new Date().toISOString(),lastError:vault.lastError};
  const wake=await checkpointAndDispatchBaseEvidence({beforeIds:priorBaseReviewIds,vault,checkpoint,request:github});
  if(wake.requested)console.log('飞书证据补传工作流已请求；整窗截图及实际入表仍待核验');
  else if(wake.reason==='dispatch-unconfirmed')console.warn('飞书证据补传即时启动未确认，保留每小时定时续查'+(wake.status?'（HTTP '+wake.status+'）':''));
  try{await publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed:publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts}),status:publicStatus()})}catch{console.warn('本次复核状态已保留，网站公开快照发布待重试')}
  if(uploadName&&!vault.lastError)await store.remove(uploadName);
  console.log('本次复核同步结束；飞书工作流受理不等于实际入表完成。');if(vault.lastError)process.exitCode=1;return;
 }
 for(const run of vault.state.history.filter(r=>r.running)){run.running=false;run.cancelled=true;run.endedAt=new Date().toISOString();recordRun(vault.state.monitor,run);appendRun(vault.state.monitor,run,vault.state.rows);}
 if(op==='migrate'){const priorReviews=new Set(vault.state.monitor.reviews.map(r=>r.id));vault.state=payload.publicAccess===true?mergePublicBusinessState(vault.state,payload.state):mergeState(vault.state,payload.state);enqueueBaseReviews(vault,vault.state.monitor.reviews.filter(r=>!priorReviews.has(r.id)));vault.lastError='';acknowledgeWorkflow(payload);await checkpoint();}
 if(op==='sync'&&payload.imageUpdates){applyImageUpdates(vault.state,payload.imageUpdates);await checkpoint();}
 if(op==='sync'&&payload.priorityUpdates){applyPriorityUpdates(vault.state,payload.priorityUpdates);await checkpoint();}
 if(op==='check'&&/^[a-f0-9-]{36}$/.test(payload.permissionProbe||''))vault.browserPermissionCheck={id:payload.permissionProbe,at:new Date().toISOString(),repositoryWrite:true,payloadDecrypted:true,workflowTriggered:true};
 if(payload.config){const scope=value=>JSON.stringify({config:Object.fromEntries(['regions','platforms','intent','models','exclude','broad','languageTerms','platformTerritory'].map(k=>[k,value.config?.[k]])),selectedBrandIds:value.selectedBrandIds,customAliases:value.customAliases});if(scope(vault.state)!==scope(payload)){vault.state.cursor=0;vault.state.completed=[];}vault.state.config={...payload.config,platformTerritory:payload.config.platformTerritory??vault.state.config.platformTerritory??'all',brandOwnership:mergeOwnership(vault.state.config.brandOwnership,payload.config.brandOwnership)};vault.state.selectedBrandIds=payload.selectedBrandIds;vault.state.customAliases=payload.customAliases;}
 upgradeGlobalScope(vault.state);await configure(vault.state);
 vault.lastError='';
 vault.runtime={phase:'running',operation:op,currentSite:payload.site||null,startedAt:new Date().toISOString(),runId:env.GITHUB_RUN_ID||null,budget:budget.diagnostic()};
 if(vault.state.searchChain)vault.runtime.chain=vault.state.searchChain;
 let scanSummary;
 await checkpoint({progressOnly:true,incremental:true,verify:true,caller:'startup'});
 try{
   const due=dueActions(vault,new Date(),{skippedRanges:config.skippedReportRanges||[],chainEvent:op==='auto'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&!/^(true|1|yes)$/i.test(env.FJD_CHAIN_DISPATCH_DISABLED||'')}),publishDay=due.digestDay;
   const reportSave=({caller='other'}={})=>checkpoint({progressOnly:true,caller});
   // Existing sent reports can repair only their text index on natural re-entry.
   // This precedes all unrelated business delivery and public bulk snapshots.
   if(['auto','digest','sync'].includes(op)){
    budget.require('formal-report',4*60000);
    vault.runtime.reportTiming={dueAt:publishDay?cycleForDay(publishDay,vault.state.monitor.reportPolicy).pushAt:null,checkedAt:new Date().toISOString(),lateByMs:publishDay?Math.max(0,Date.now()-Date.parse(cycleForDay(publishDay,vault.state.monitor.reportPolicy).pushAt)):0};
    try{await runReportCriticalPath({vault,day:publishDay,checkpoint:reportSave,deliver:()=>delivery('digest',{save:reportSave}),publish:publishConfirmedText});}
    catch(e){if(saveBlocked)throw e;vault.runtime.reportWarning=e.message;vault.lastError='日报待核实：'+e.message;}
   }
   // Preserve the original business-stage eligibility after the report path.
   // Only the remaining job budget may defer an otherwise eligible stage.
   budget.require('base-reviews');
   const incrementalSave=({caller='stage-batch'}={})=>checkpoint({progressOnly:true,incremental:true,verify:caller==='python-ack',caller});
   await deliverBaseReviews(vault,{...baseDeliveryOptions(),webhook:env.FEISHU_BASE_REVIEW_WEBHOOK,checkpoint:()=>incrementalSave({caller:'stage-batch'})});
   if(['scan','site-retry','verify'].includes(op)||(['auto','schedule'].includes(op)&&due.scan)){
    const automatic=['auto','schedule'].includes(op);
    let lastSiteStatusAt=0;
    const scanBatch=async({limit,maxDurationMs})=>{
     budget.require('scan',4*60000);
     const run=await scan(vault.state,{tavily,budget:limit,trigger:automatic?'schedule':op==='site-retry'?'site-retry':payload.watchOnly?'watch':'manual',
      site:op==='site-retry'?payload.site:null,watchOnly:!!payload.watchOnly,maxDurationMs,checkpoint,checkpointInterval:15,siteUrl:config.siteUrl,
      onSite:async site=>{
       vault.runtime.currentSite=site;
       const nowMs=Date.now();vault.runtime.siteUpdatedAt=new Date(nowMs).toISOString();
       if(nowMs-lastSiteStatusAt>=90000){lastSiteStatusAt=nowMs;await put('status.json',publicStatus());}
      }});
     console.log('实际检索：'+run.attempted+' 条查询；成功 '+run.success+'；待续查 '+(run.pending||0)+'；失败 '+run.failed+'；新增 '+run.added);
     if(run.failed)vault.runtime.warning='部分查询失败，原因已保留在日报和检索日志。';
     return run;
    };
    if(automatic)scanSummary=await runScheduledBatches({vault,due,budget,scanBatch,checkpoint,saveBlocked:()=>saveBlocked});
    else await scanBatch({limit:op==='verify'?8:60,maxDurationMs:budget.slice(10*60000)});
   }
   if(!['check','authorize','digest','test-digest'].includes(op)&&!(op==='auto'&&(!due.scan||Date.now()>Date.parse(due.cycle.cutoffAt)-4*60000))){
    budget.require('images',5*60000);vault.runtime.currentSite=null;vault.runtime.stage='images';await checkpoint({progressOnly:true,incremental:true,caller:'stage-batch'});
    const visual=await enrichPictures(vault.state,{maxDurationMs:budget.slice(90000)});console.log('图形核查：'+visual.attempted+' 个页面；已比对 '+visual.compared+' 页；相似候选 '+visual.matched+' 页；访问受限 '+visual.unavailable+' 页');
   }
   const minute=(new Date().getUTCHours()*60+new Date().getUTCMinutes()+480)%1440;
   const urlDeadline=op==='auto'&&due.scan?Math.min(Date.now()+30000,Date.parse(due.cycle.cutoffAt)-60000):Date.now()+30000;
   if(!['check','authorize','digest','test-digest','verify'].includes(op)&&!(minute>=550&&minute<585)&&urlDeadline>Date.now()+1000){
    budget.require('url-check');vault.runtime.stage='url-check';const result=await checkUrlBatch(vault.state,{priorityUrls:pendingBaseUrlChecks(vault),deadline:urlDeadline,limit:8,priorityContext:priorityContext(brandCatalog,vault.state.config||{})});enqueueBaseStatus(vault);await checkpoint({progressOnly:true,incremental:true,caller:'stage-batch'});
    console.log('网址核查：'+JSON.stringify(result));
    try{await deliverBaseStatus(vault,{webhook:env.FEISHU_BASE_STATUS_WEBHOOK,checkpoint:()=>incrementalSave({caller:'stage-batch'}),deadline:urlDeadline})}catch(error){if(saveBlocked)throw error;vault.runtime.urlUpdateWarning='飞书状态更新未完成，原归档与推送流程保留'}
   }
   budget.require('delivery',4*60000);vault.runtime.currentSite=null;vault.runtime.stage='delivery';await checkpoint({progressOnly:true,incremental:true,caller:'stage-batch'});
   await delivery(['test-digest','verify'].includes(op)?'test-digest':['check','authorize'].includes(op)?'check':'sync',{save:incrementalSave});
   if(vault.integrationPolicy.historyNative&&historyWriterMode(config)==='native'&&['auto','scan','site-retry','sync','migrate'].includes(op)){try{await deliverHistory(vault,{checkpoint:()=>incrementalSave({caller:'stage-batch'}),bridge:historyTransport,webhook:env.FEISHU_HISTORY_WEBHOOK,limit:5,deadline:Date.now()+45000})}catch(error){if(saveBlocked)throw error;vault.historySync.lastError='history-sync-unconfirmed'}}
 }catch(error){
   if(error.code==='FJD_BUDGET_DEFERRED'){process.exitCode=1;vault.runtime.deferredStage=error.stage;console.warn('作业预算不足，阶段留待自然续查：'+error.stage);return;}
   vault.lastError=error.message||'云端操作失败，原记录保留';
   // Saved results can still be archived after a search failure. Atomic checkpoints
   // retain the conflict guards if another ledger writer has intervened.
   try{if(!saveBlocked&&budget.allow(4*60000))await delivery('sync',{save:({caller='other'}={})=>checkpoint({progressOnly:true,incremental:true,verify:caller==='python-ack',caller})})}catch(deliveryError){vault.runtime.deliveryError=deliveryError.message||'补同步未确认'}
 }
 finally{
  vault.runtime={...vault.runtime,currentSite:null,budget:budget.diagnostic(),lastError:vault.lastError||'',phase:vault.lastError?'failed':(vault.runtime.deferredStage||vault.runtime.textExport?.status==='unconfirmed'||vault.delivery.archiveError||vault.delivery.botError)?'partial':'ready',endedAt:new Date().toISOString()};
  await checkpoint({progressOnly:true,incremental:true,verify:true,caller:'finalize'});
  if(['auto','digest','sync','scan','site-retry'].includes(op)&&budget.allow(60000)){
   await publishConfirmedText(); // at most two text-only attempts per confirmed version
   if(vault.runtime.textExport?.status==='unconfirmed'){process.exitCode=1;if(vault.runtime.phase!=='failed')vault.runtime.phase='partial';}
   else if(!vault.lastError&&!vault.runtime.deferredStage&&!vault.delivery.archiveError&&!vault.delivery.botError)vault.runtime.phase='ready';
   await put('status.json',publicStatus());
  }else if(vault.runtime.textExport?.status==='unconfirmed')process.exitCode=1;
  if(scanSummary&&!saveBlocked&&vault.runtime.textExport?.status!=='unconfirmed'){
   const result=await maybeDispatchChain({vault,op,env,budget,summary:scanSummary,tavilyRemaining:tavily.summary().remaining||0,
    saveBlocked:()=>saveBlocked,checkpoint,request:github});
   console.info('[search-chain]',result.reason);
  }
 }
 // Bulk public/dashboard snapshot is secondary; no external delivery in this tail.
 if(!budget.allow(3*60000)){
  process.exitCode=1;
  vault.runtime={...vault.runtime,phase:vault.runtime.phase==='failed'?'failed':'partial',deferredStage:vault.runtime.deferredStage||'public-snapshot',deferredStages:[...new Set([...(vault.runtime.deferredStages||[]),...(vault.runtime.deferredStage?[vault.runtime.deferredStage]:[]),'public-snapshot'])],budget:budget.diagnostic()};
  await put('status.json',publicStatus());
  console.warn('完整公开快照留待自然续查；已确认正式文字索引保留');return;
 }
 if(typeof snapshotStore!=='undefined'&&snapshotStore?.configured)await checkpoint({caller:'finalize'});
 if(typeof maybeAutoRebaseline==='function')await maybeAutoRebaseline(op);
 if(op==='auto'&&vault.lastError){
  console.log('本次自动运行存在未完成错误，跳过网站公开快照提交以节省仓库容量');
 }else{
  try{
   const feed=publicFeed(vault.state,{revision:vault.revision,receipts:vault.delivery.receipts});
   const published=await publishWebSnapshot({repository:config.repository,token:env.GITHUB_TOKEN,feed,status:publicStatus(),minIntervalMs:op==='auto'?12*3600*1000:0,
     prepareFull:typeof formalCache!=='undefined'&&formalCache?.pending?async target=>{
      await formalCache.hydrate();
      target.monitor.formalReports=formalTextFeed(vault.state).monitor.formalReports;
     }:undefined});
   console.log(published?.skipped?('网站公开快照已跳过（'+published.reason+'）'):'网站公开快照已发布；等待 Pages 更新生效');
  }catch(error){console.warn('网站快照发布待重试；云端原台账与 Notion 归档保留：'+(error.status?'HTTP '+error.status:'网络或版本响应未确认'));}
 }
 if(uploadName&&!vault.lastError)await store.remove(uploadName);
 console.log('监控范围：'+vault.state.config.platforms.length+' 类平台 / '+vault.state.config.regions.length+' 个市场');
 console.log('归档状态：'+(vault.delivery.archiveError||('已确认 '+Object.values(vault.delivery.receipts||{}).filter(r=>r.status==='synced').length+' 次更新')));
 console.log('群发送状态：'+(vault.delivery.botError||vault.delivery.pushStatus||'尚无发送'));
 if(['test-digest','verify'].includes(op))console.log('机器人测试：'+JSON.stringify(vault.delivery.lastTest||{}));
 if(op==='check'){const failed=vault.state.monitor.runs.flatMap(r=>r.items||[]).filter(i=>i.status==='失败').slice(-5);console.log('最近失败诊断：'+JSON.stringify(failed.map(i=>({at:i.at,platform:i.platform,domain:i.domain,code:i.errorCode,message:i.message,attempts:(i.attempts||[]).map(a=>({code:a.code,status:a.status}))}))));console.log('Notion 自动归档：'+(vault.delivery.archiveError||'连接检查通过'));console.log('飞书机器人：'+(vault.delivery.botConfigured?'已配置，等待发送回执':'尚未配置 FEISHU_BOT_WEBHOOK'));}
 if(vault.lastError)console.error('运行诊断：'+(/^(GitHub|归档|云端|目标|未找到)/.test(vault.lastError)?vault.lastError:'执行流程中断，需核对状态记录'));
 console.log(vault.lastError?'云端运行未全部成功，请在归档与推送设置查看详情。':'云端操作完成；Notion 归档与飞书推送状态分别显示，以实际回执为准。');
 if(vault.lastError||vault.delivery.archiveError||vault.delivery.botError)process.exitCode=1;
}
main().catch(error=>{console.error(saveBlocked?'检查点失败，已停止后续执行；请查看安全诊断':error.message&&/^(GitHub|缺少|不支持|云端|目标|尚未|受控)/.test(error.message)?error.message:'云端持久化或数据校验失败，未继续执行；请核对密码和受保护配置');process.exitCode=1});

