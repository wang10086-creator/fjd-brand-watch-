import {bitable,FieldType} from '@lark-base-open/js-sdk';
import {
 DEFAULT_TABLE_ID,
 FIELD_NAMES,
 buildAttachmentFileName,
 buildNextAttachmentList,
 detectAllowedImageType,
 extractCellText,
 extractCellUrl,
 hasExistingAttachment,
 matchRowsToScreenshots,
 normalizeExistingAttachments,
 resolveExistingPolicy,
 resolveTableFields,
 uploadMatchedAttachments
} from './matcher.mjs';

const INDEX_RELATIVE_URL='../lead-screenshots/index.json';
const MAX_LOCAL_FILE_BYTES=15*1024*1024;
const DEMO_MODE=new URLSearchParams(window.location.search).get('demo')==='1';

const $=id=>document.getElementById(id);

const ui={
 envBadge:$('env-badge'),
 standaloneBanner:$('standalone-banner'),
 demoBanner:$('demo-banner'),
 pluginUrlInput:$('plugin-url-input'),
 copyUrlBtn:$('copy-url-btn'),
 retryConnectBtn:$('retry-connect-btn'),
 mainPanel:$('main-panel'),
 tableSelect:$('table-select'),
 refreshBtn:$('refresh-btn'),
 fieldStatus:$('field-status'),
 indexStatus:$('index-status'),
 scanSummary:$('scan-summary'),
 scanBtn:$('scan-btn'),
 uploadBtn:$('upload-btn'),
 cancelBtn:$('cancel-btn'),
 overwriteToggle:$('overwrite-toggle'),
 existingPolicyBox:$('existing-policy-box'),
 progressWrap:$('progress-wrap'),
 progressBar:$('progress-bar'),
 progressText:$('progress-text'),
 matchList:$('match-list'),
 manualRowLabel:$('manual-row-label'),
 manualRowSelect:$('manual-row-select'),
 manualFileInput:$('manual-file-input'),
 manualUploadBtn:$('manual-upload-btn'),
 manualStatus:$('manual-status'),
 copyReceiptBtn:$('copy-receipt-btn'),
 receiptBox:$('receipt-box')
};

const state={
 mode:'connecting',
 backend:null,
 tables:[],
 activeTableId:'',
 fieldsInfo:null,
 manifest:{version:1,generatedAt:null,count:0,items:[]},
 rows:[],
 scanResult:null,
 selectedIds:new Set(),
 uploading:false,
 cancelRequested:false,
 receipt:{}
};

function setBadge(text,kind='muted'){
 ui.envBadge.textContent=text;
 ui.envBadge.className=`badge badge-${kind}`;
}

function updateReceipt(obj){
 state.receipt=obj;
 ui.receiptBox.textContent=JSON.stringify(obj,null,2);
}

function withTimeout(promise,ms,code){
 return Promise.race([
  promise,
  new Promise((_,reject)=>setTimeout(()=>reject(new Error(code)),ms))
 ]);
}

async function computeSha256Hex(bytes){
 if(!window.crypto?.subtle?.digest)return null;
 const digest=await window.crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}

function buildSyntheticDemoPngBytes(){
 // Valid 1x1 PNG + padding > 1024 bytes so strict isPngBytes passes in offline ?demo=1 mode.
 const header=new Uint8Array([
  0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,
  0x00,0x00,0x00,0x0d,0x49,0x48,0x44,0x52,
  0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x01,
  0x08,0x02,0x00,0x00,0x00,0x90,0x77,0x53,0xde
 ]);
 const buf=new Uint8Array(1280);
 buf.set(header,0);
 return buf;
}

function createDemoBackend(){
 const demoPng=buildSyntheticDemoPngBytes();
 const demoBlobUrl=URL.createObjectURL(new Blob([demoPng],{type:'image/png'}));
 const fields=[
  {id:'fld_att',name:FIELD_NAMES.attachment,type:FieldType.Attachment??17},
  {id:'fld_id',name:FIELD_NAMES.historyId,type:1},
  {id:'fld_src',name:FIELD_NAMES.sourceId,type:1},
  {id:'fld_url',name:FIELD_NAMES.url,type:15}
 ];
 const records=new Map([
  ['rec_demo_1',{recordId:'rec_demo_1',fields:{fld_att:null,fld_id:[{type:'text',text:'20261129-001'}],fld_src:[{type:'text',text:'lead-'+'a'.repeat(64)}],fld_url:[{type:'url',link:'https://dealer.example/fjd-ag1',text:'https://dealer.example/fjd-ag1'}]}}],
  ['rec_demo_2',{recordId:'rec_demo_2',fields:{fld_att:[{token:'tok_existing',name:'old.png',size:2048,type:'image/png',timeStamp:1700000000000}],fld_id:[{type:'text',text:'20261128-001'}],fld_src:[{type:'text',text:'lead-'+'b'.repeat(64)}],fld_url:[{type:'url',link:'https://existing.example/item',text:'https://existing.example/item'}]}}],
  ['rec_demo_3',{recordId:'rec_demo_3',fields:{fld_att:null,fld_id:[{type:'text',text:'20261129-002'}],fld_src:[{type:'text',text:'lead-'+'c'.repeat(64)}],fld_url:[{type:'url',link:'https://blocked.example/item',text:'https://blocked.example/item'}]}}]
 ]);
 return {
  async listTables(){return [{id:DEFAULT_TABLE_ID,name:'历史监控线索表（离线演示）'}];},
  async getSelection(){return {tableId:DEFAULT_TABLE_ID};},
  async getFields(){return fields;},
  async fetchAllRecords(){return [...records.values()];},
  async getManifest(){
   return {
    version:1,
    generatedAt:'2026-11-29T02:02:00.000Z',
    count:1,
    items:[{
     historyId:'20261129-001',
     sourceId:'lead-'+'a'.repeat(64),
     reportDay:'2026-11-29',
     url:'https://dealer.example/fjd-ag1',
     assetName:'20261129-001-deadbeef.png',
     path:demoBlobUrl,
     sha256:'',
     bytes:demoPng.length,
     capturedAt:'2026-11-29T02:00:15.000Z',
     capturedAtBeijing:'2026-11-29 10:00:15（北京时间 UTC+8）'
    }]
   };
  },
  async fetchPngBytes(){return demoPng;},
  resolveThumbUrl(path){return path;},
  async uploadFile(){return `demo_token_${Date.now()}`;},
  async setAttachmentCell(_tableId,_fieldId,recordId,val){
   const rec=records.get(recordId);
   if(rec)rec.fields.fld_att=val;
  },
  async getAttachmentCell(_tableId,_fieldId,recordId){
   return records.get(recordId)?.fields?.fld_att||null;
  }
 };
}

function createLiveFeishuBackend(){
 const resolveSameOriginScreenshotUrl=relPath=>{
  if(typeof relPath!=='string'||!/^\.\/files\/[A-Za-z0-9_-]{4,80}\.png$/.test(relPath)){
   throw new Error('unsafe-screenshot-path');
  }
  return new URL(`../lead-screenshots/${relPath.slice(2)}`,window.location.href).href;
 };

 return {
  async listTables(){
   const list=await bitable.base.getTableMetaList();
   return Array.isArray(list)?list:[];
  },
  async getSelection(){
   try{return (await bitable.base.getSelection())||{};}catch{return {};}
  },
  async getFields(tableId){
   const table=await bitable.base.getTableById(tableId);
   return table.getFieldMetaList();
  },
  async fetchAllRecords(tableId){
   const table=await bitable.base.getTableById(tableId);
   const records=[];
   const seenTokens=new Set();
   let pageToken;
   for(let page=0;page<200;page++){
    const res=await table.getRecordsByPage({
     pageSize:200,
     ...(pageToken!==undefined?{pageToken}:{})
    });
    if(Array.isArray(res?.records))records.push(...res.records);
    if(!res?.hasMore||res.pageToken===undefined||res.pageToken===null)break;
    const tokKey=String(res.pageToken);
    if(seenTokens.has(tokKey))break;
    seenTokens.add(tokKey);
    pageToken=res.pageToken;
   }
   return records;
  },
  async getManifest(){
   const url=new URL(INDEX_RELATIVE_URL,window.location.href);
   url.searchParams.set('t',String(Date.now()));
   const res=await fetch(url.href,{cache:'no-store'});
   if(!res.ok)throw new Error(`manifest-http-${res.status}`);
   const data=await res.json();
   return {
    version:data?.version||1,
    generatedAt:data?.generatedAt||null,
    count:Array.isArray(data?.items)?data.items.length:0,
    items:Array.isArray(data?.items)?data.items:[]
   };
  },
  async fetchPngBytes(relPath){
   const url=resolveSameOriginScreenshotUrl(relPath);
   const res=await fetch(url,{cache:'no-store'});
   if(!res.ok)throw new Error(`png-http-${res.status}`);
   return new Uint8Array(await res.arrayBuffer());
  },
  resolveThumbUrl(relPath){
   try{return resolveSameOriginScreenshotUrl(relPath);}catch{return '';}
  },
  async uploadFile(file){
   const tokens=await bitable.base.batchUploadFile([file]);
   if(!Array.isArray(tokens)||!tokens[0])throw new Error('batch-upload-empty-token');
   return tokens[0];
  },
  async setAttachmentCell(tableId,fieldId,recordId,val){
   const table=await bitable.base.getTableById(tableId);
   await table.setCellValue(fieldId,recordId,val);
  },
  async getAttachmentCell(tableId,fieldId,recordId){
   const table=await bitable.base.getTableById(tableId);
   return table.getCellValue(fieldId,recordId);
  }
 };
}

function renderFieldStatus(info){
 ui.fieldStatus.innerHTML='';
 const chips=[
  {label:`${FIELD_NAMES.attachment}（附件列）`,ok:Boolean(info?.attachmentFieldId)},
  {label:FIELD_NAMES.historyId,ok:Boolean(info?.historyIdFieldId)},
  {label:FIELD_NAMES.sourceId,ok:Boolean(info?.sourceIdFieldId)},
  {label:FIELD_NAMES.url,ok:Boolean(info?.urlFieldId)}
 ];
 for(const c of chips){
  const el=document.createElement('span');
  el.className=`badge ${c.ok?'badge-ok':'badge-warn'}`;
  el.textContent=`${c.label} ${c.ok?'✓':'未找到'}`;
  ui.fieldStatus.appendChild(el);
 }
}

function getSelectedExistingPolicy(){
 const includeNonEmpty=Boolean(ui.overwriteToggle.checked);
 if(!includeNonEmpty)return 'skip';
 const checked=document.querySelector('input[name="existing-policy"]:checked');
 return resolveExistingPolicy({includeNonEmpty:true,existingPolicy:checked?.value||'append'});
}

function syncPolicyUi(){
 const includeNonEmpty=Boolean(ui.overwriteToggle.checked);
 ui.existingPolicyBox.classList.toggle('hidden',!includeNonEmpty);
 const policy=getSelectedExistingPolicy();
 ui.manualRowLabel.textContent=policy==='append'
  ?'选择目标记录（已有附件行将保留原附件并新增）'
  :policy==='replace'
   ?'选择目标记录（已有附件行将替换原附件）'
   :'选择待补传记录（简要展示为空）';
}

function updateUploadButton(){
 const count=state.selectedIds.size;
 const canWrite=Boolean(state.fieldsInfo?.valid&&count>0&&!state.uploading);
 ui.uploadBtn.disabled=!canWrite;
 ui.uploadBtn.textContent=count>0?`一键上传选中截图（${count}）`:'一键上传选中截图';
}

function renderManualRowSelector(){
 ui.manualRowSelect.innerHTML='';
 const includeNonEmpty=Boolean(ui.overwriteToggle.checked);
 const candidates=includeNonEmpty?state.rows:state.rows.filter(r=>!r.hasAttachment);
 if(!candidates.length){
  const opt=document.createElement('option');
  opt.value='';
  opt.textContent=includeNonEmpty?'当前表暂无可操作记录':'当前表没有「简要展示」为空的记录';
  ui.manualRowSelect.appendChild(opt);
  ui.manualUploadBtn.disabled=true;
  return;
 }
 for(const r of candidates.slice(0,200)){
  const opt=document.createElement('option');
  opt.value=r.recordId;
  const tag=r.hasAttachment?'[已有附件]':'';
  const label=[r.historyId||r.recordId,tag,r.url?r.url.slice(0,44):''].filter(Boolean).join(' · ');
  opt.textContent=label;
  ui.manualRowSelect.appendChild(opt);
 }
 syncManualUploadBtn();
}

function syncManualUploadBtn(){
 const hasRow=Boolean(ui.manualRowSelect.value);
 const hasFile=Boolean(ui.manualFileInput.files&&ui.manualFileInput.files.length===1);
 ui.manualUploadBtn.disabled=!(state.fieldsInfo?.valid&&hasRow&&hasFile&&!state.uploading);
}

function renderMatchList(resultByRecord=new Map()){
 ui.matchList.innerHTML='';
 const scan=state.scanResult;
 if(!scan){
  const box=document.createElement('div');
  box.className='empty-box';
  box.textContent='点击「扫描待补传行」匹配云端留证截图（只读，不修改表格）。';
  ui.matchList.appendChild(box);
  return;
 }
 if(!scan.matched.length){
  const box=document.createElement('div');
  box.className='empty-box';
  box.textContent=state.manifest.count===0
   ?'云端截图清单目前为 0 条（将在下次新线索入表并自动同步 Pages 后出现）；如需立即测试附件上传，可使用下方「手动补传本地图片」。'
   :`未找到可补传的匹配行（已有附件跳过 ${scan.alreadyFilled.length} 行，暂无匹配截图 ${scan.unmatched.length} 行）。`;
  ui.matchList.appendChild(box);
  return;
 }

 const policy=getSelectedExistingPolicy();
 const matchLabelMap={sourceId:'按云端线索键',historyId:'按 ID',url:'按 URL'};
 for(const item of scan.matched){
  const rowEl=document.createElement('div');
  rowEl.className='match-item';

  const chk=document.createElement('input');
  chk.type='checkbox';
  chk.checked=state.selectedIds.has(item.recordId);
  chk.disabled=state.uploading;
  chk.addEventListener('change',()=>{
   if(chk.checked)state.selectedIds.add(item.recordId);
   else state.selectedIds.delete(item.recordId);
   updateUploadButton();
  });

  const thumbUrl=state.backend.resolveThumbUrl(item.screenshot.path);
  const img=document.createElement('img');
  img.className='match-thumb';
  img.alt=item.historyId||'screenshot';
  if(thumbUrl)img.src=thumbUrl;

  const info=document.createElement('div');
  info.className='match-info';

  const title=document.createElement('div');
  title.className='match-title';
  const idSpan=document.createElement('span');
  idSpan.textContent=item.historyId||item.recordId;
  title.appendChild(idSpan);

  const matchBadge=document.createElement('span');
  matchBadge.className='badge badge-muted';
  matchBadge.textContent=matchLabelMap[item.matchedBy]||item.matchedBy;
  title.appendChild(matchBadge);

  if(item.hasAttachment){
   const existingBadge=document.createElement('span');
   existingBadge.className=`badge ${policy==='replace'?'badge-err':'badge-warn'}`;
   existingBadge.textContent=policy==='replace'?'已有附件 · 将替换':'已有附件 · 将保留并新增';
   title.appendChild(existingBadge);
  }

  const outcome=resultByRecord.get(item.recordId);
  if(outcome){
   const st=document.createElement('span');
   st.className=`badge ${outcome.status==='verified'?'badge-ok':outcome.status==='skipped-existing-attachment'?'badge-warn':'badge-err'}`;
   st.textContent=outcome.status==='verified'
    ?(outcome.existingPolicy==='append'&&outcome.preservedCount>0
     ?`已保留原 ${outcome.preservedCount} 个并新增确认`
     :'已上传并回读确认')
    :outcome.status==='skipped-existing-attachment'
     ?'已有附件已跳过'
     :outcome.status==='unconfirmed'
      ?`回读未确认(${outcome.errorCode||'err'})`
      :`失败(${outcome.errorCode||'err'})`;
   title.appendChild(st);
  }

  const timeLine=document.createElement('div');
  timeLine.className='meta-line';
  timeLine.textContent=item.screenshot.capturedAtBeijing||item.screenshot.capturedAt||'';

  const urlLine=document.createElement('div');
  urlLine.className='match-url';
  urlLine.textContent=item.url||'';
  urlLine.title=item.url||'';

  info.appendChild(title);
  info.appendChild(timeLine);
  info.appendChild(urlLine);

  rowEl.appendChild(chk);
  rowEl.appendChild(img);
  rowEl.appendChild(info);
  ui.matchList.appendChild(rowEl);
 }
}

async function loadTableAndManifest(tableId){
 state.activeTableId=tableId;
 const fields=await state.backend.getFields(tableId);
 state.fieldsInfo=resolveTableFields(fields);
 renderFieldStatus(state.fieldsInfo);

 try{
  state.manifest=await state.backend.getManifest();
  const timeText=state.manifest.generatedAt?`更新于 ${state.manifest.generatedAt.slice(0,19).replace('T',' ')} UTC`:'已就绪';
  ui.indexStatus.textContent=`云端截图清单：${state.manifest.count} 张可用（${timeText}）`;
 }catch(err){
  state.manifest={version:1,generatedAt:null,count:0,items:[]};
  ui.indexStatus.textContent=`云端截图清单读取失败：${err.message}`;
 }

 ui.scanBtn.disabled=!state.fieldsInfo.valid||state.uploading;
 state.scanResult=null;
 state.selectedIds.clear();
 ui.scanSummary.textContent='未扫描';
 syncPolicyUi();
 updateUploadButton();
 renderMatchList();

 updateReceipt({
  mode:state.mode,
  tableId:state.activeTableId,
  existingPolicy:getSelectedExistingPolicy(),
  fieldsValid:state.fieldsInfo.valid,
  fieldErrors:state.fieldsInfo.errors,
  attachmentFieldId:state.fieldsInfo.attachmentFieldId,
  manifestCount:state.manifest.count,
  manifestGeneratedAt:state.manifest.generatedAt
 });
}

async function runScan(){
 if(!state.fieldsInfo?.valid)return;
 ui.scanBtn.disabled=true;
 ui.scanSummary.textContent='扫描中…';
 try{
  const rawRecords=await state.backend.fetchAllRecords(state.activeTableId);
  const f=state.fieldsInfo;
  state.rows=rawRecords.map(rec=>({
   recordId:rec.recordId,
   historyId:f.historyIdFieldId?extractCellText(rec.fields?.[f.historyIdFieldId]):'',
   sourceId:f.sourceIdFieldId?extractCellText(rec.fields?.[f.sourceIdFieldId]):'',
   url:f.urlFieldId?extractCellUrl(rec.fields?.[f.urlFieldId]):'',
   hasAttachment:hasExistingAttachment(rec.fields?.[f.attachmentFieldId])
  }));
  const includeNonEmpty=Boolean(ui.overwriteToggle.checked);
  const policy=getSelectedExistingPolicy();
  const scan=matchRowsToScreenshots({
   rows:state.rows,
   manifestItems:state.manifest.items,
   includeNonEmpty
  });
  state.scanResult=scan;
  state.selectedIds=new Set(scan.matched.map(m=>m.recordId));
  ui.scanSummary.textContent=`共 ${state.rows.length} 行 · 可上传 ${scan.matched.length} · 跳过已有 ${scan.alreadyFilled.length} · 无匹配 ${scan.unmatched.length}`;
  syncPolicyUi();
  renderMatchList();
  renderManualRowSelector();
  updateUploadButton();
  updateReceipt({
   action:'scan',
   mode:state.mode,
   tableId:state.activeTableId,
   existingPolicy:policy,
   totalRows:state.rows.length,
   matchedCount:scan.matched.length,
   alreadyFilledCount:scan.alreadyFilled.length,
   unmatchedCount:scan.unmatched.length,
   manifestCount:state.manifest.count
  });
 }catch(err){
  ui.scanSummary.textContent=`扫描失败：${err.message}`;
  updateReceipt({action:'scan-error',error:err.message});
 }finally{
  ui.scanBtn.disabled=!state.fieldsInfo?.valid||state.uploading;
 }
}

async function runBatchUpload(){
 if(!state.scanResult||!state.fieldsInfo?.valid)return;
 const targets=state.scanResult.matched.filter(m=>state.selectedIds.has(m.recordId));
 if(!targets.length)return;

 const policy=getSelectedExistingPolicy();
 state.uploading=true;
 state.cancelRequested=false;
 ui.scanBtn.disabled=true;
 ui.refreshBtn.disabled=true;
 ui.tableSelect.disabled=true;
 ui.overwriteToggle.disabled=true;
 for(const r of document.querySelectorAll('input[name="existing-policy"]'))r.disabled=true;
 ui.cancelBtn.classList.remove('hidden');
 ui.progressWrap.classList.remove('hidden');
 ui.progressBar.style.width='0%';
 ui.progressText.textContent=`准备上传 0 / ${targets.length}…`;
 updateUploadButton();
 syncManualUploadBtn();

 const outcomeByRecord=new Map();
 const tableId=state.activeTableId;
 const attFieldId=state.fieldsInfo.attachmentFieldId;

 const summary=await uploadMatchedAttachments({
  items:targets,
  includeNonEmpty:Boolean(ui.overwriteToggle.checked),
  existingPolicy:policy,
  fetchPng:relPath=>state.backend.fetchPngBytes(relPath),
  sha256Hex:computeSha256Hex,
  uploadFile:file=>state.backend.uploadFile(file),
  setCellValue:(recordId,val)=>state.backend.setAttachmentCell(tableId,attFieldId,recordId,val),
  verifyCellValue:recordId=>state.backend.getAttachmentCell(tableId,attFieldId,recordId),
  isCancelled:()=>state.cancelRequested,
  onProgress:({index,total,entry})=>{
   outcomeByRecord.set(entry.recordId,entry);
   const pct=Math.round((index/total)*100);
   ui.progressBar.style.width=`${pct}%`;
   ui.progressText.textContent=`进度 ${index} / ${total}（已确认 ${[...outcomeByRecord.values()].filter(x=>x.status==='verified').length}）`;
   renderMatchList(outcomeByRecord);
  }
 });

 state.uploading=false;
 ui.cancelBtn.classList.add('hidden');
 ui.refreshBtn.disabled=false;
 ui.tableSelect.disabled=false;
 ui.overwriteToggle.disabled=false;
 for(const r of document.querySelectorAll('input[name="existing-policy"]'))r.disabled=false;
 ui.scanBtn.disabled=false;
 for(const res of summary.results){
  if(res.status==='verified'||res.status==='skipped-existing-attachment'){
   state.selectedIds.delete(res.recordId);
  }
 }
 renderMatchList(outcomeByRecord);
 updateUploadButton();
 syncManualUploadBtn();
 ui.progressText.textContent=`完成：已上传并回读确认 ${summary.verified}，跳过 ${summary.skipped}，未确认 ${summary.unconfirmed}，失败 ${summary.failed}${summary.cancelled?'（已取消）':''}`;

 updateReceipt({
  action:'batch-upload',
  mode:state.mode,
  tableId,
  attachmentField:FIELD_NAMES.attachment,
  ...summary
 });
}

async function runManualLocalUpload(){
 const recordId=ui.manualRowSelect.value;
 const file=ui.manualFileInput.files?.[0];
 if(!recordId||!file||!state.fieldsInfo?.valid)return;
 if(file.size>MAX_LOCAL_FILE_BYTES){
  ui.manualStatus.textContent='文件超过 15 MB 限制，已拦截。';
  return;
 }

 const policy=getSelectedExistingPolicy();
 state.uploading=true;
 ui.manualUploadBtn.disabled=true;
 ui.manualStatus.textContent='正在校验图片并上传附件…';
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());
  const mime=detectAllowedImageType(bytes);
  if(!mime){
   throw new Error('仅支持有效的 PNG / JPG / WebP 图片文件');
  }
  const tableId=state.activeTableId;
  const attFieldId=state.fieldsInfo.attachmentFieldId;
  const priorExisting=normalizeExistingAttachments(await state.backend.getAttachmentCell(tableId,attFieldId,recordId));
  if(policy==='skip'&&priorExisting.length>0){
   throw new Error('该行「简要展示」已有附件，默认不操作（请先勾选上方允许包含已有附件的行）');
  }
  const row=state.rows.find(r=>r.recordId===recordId);
  const ext=mime==='image/png'?'png':mime==='image/jpeg'?'jpg':'webp';
  const safeName=row?.historyId?`${row.historyId}.${ext}`:buildAttachmentFileName('',file.name);
  const uploadBlob=new File([bytes],safeName,{type:mime});
  const token=await state.backend.uploadFile(uploadBlob);
  const attObj={token,size:bytes.length,name:safeName,type:mime,timeStamp:Date.now()};
  const nextPlan=buildNextAttachmentList({existing:priorExisting,added:attObj,existingPolicy:policy});
  await state.backend.setAttachmentCell(tableId,attFieldId,recordId,nextPlan.attachments);
  const after=normalizeExistingAttachments(await state.backend.getAttachmentCell(tableId,attFieldId,recordId));
  const hasNew=after.some(a=>a.token===token);
  const keptOld=policy!=='append'||priorExisting.every(old=>after.some(a=>a.token===old.token));
  const verified=hasNew&&keptOld;
  ui.manualStatus.textContent=verified
   ?(policy==='append'&&nextPlan.preservedCount>0
    ?`上传成功并已回读确认（保留原有 ${nextPlan.preservedCount} 个附件，新增 ${safeName}，${Math.round(bytes.length/1024)} KB）`
    :`上传成功并已回读确认（${safeName}，${Math.round(bytes.length/1024)} KB）`)
   :!keptOld
    ?'已提交上传，但回读检测到原有附件未完整保留，请刷新表格核查。'
    :'已提交上传，但回读未确认，请刷新表格核查。';
  updateReceipt({
   action:'manual-local-upload',
   mode:state.mode,
   tableId,
   recordId,
   historyId:row?.historyId||'',
   existingPolicy:policy,
   preservedCount:nextPlan.preservedCount,
   fileName:safeName,
   bytes:bytes.length,
   verified
  });
  if(verified){
   ui.manualFileInput.value='';
   await runScan();
  }
 }catch(err){
  ui.manualStatus.textContent=`上传失败：${err.message}`;
  updateReceipt({action:'manual-local-upload-error',recordId,existingPolicy:policy,error:err.message});
 }finally{
  state.uploading=false;
  syncManualUploadBtn();
  updateUploadButton();
 }
}

async function init(){
 const canonicalPluginUrl=window.location.href.split('?')[0].split('#')[0];
 ui.pluginUrlInput.value=canonicalPluginUrl;
 syncPolicyUi();

 if(DEMO_MODE){
  state.mode='demo';
  state.backend=createDemoBackend();
  ui.demoBanner.classList.remove('hidden');
  ui.standaloneBanner.classList.add('hidden');
  ui.mainPanel.classList.remove('hidden');
  setBadge('离线演示模式','warn');
  await mountBackend();
  return;
 }

 setBadge('正在连接飞书…','muted');
 try{
  const backend=createLiveFeishuBackend();
  const tables=await withTimeout(backend.listTables(),4000,'feishu-host-timeout');
  state.mode='feishu-live';
  state.backend=backend;
  state.tables=tables;
  ui.standaloneBanner.classList.add('hidden');
  ui.mainPanel.classList.remove('hidden');
  setBadge('已连接飞书多维表格','ok');
  await mountBackend(tables);
 }catch{
  state.mode='standalone';
  ui.standaloneBanner.classList.remove('hidden');
  ui.mainPanel.classList.add('hidden');
  setBadge('独立浏览器视图','muted');
 }
}

async function mountBackend(preloadedTables=null){
 const tables=preloadedTables||await state.backend.listTables();
 state.tables=tables;
 const selection=await state.backend.getSelection();
 ui.tableSelect.innerHTML='';
 for(const t of tables){
  const opt=document.createElement('option');
  opt.value=t.id;
  opt.textContent=`${t.name} (${t.id})`;
  ui.tableSelect.appendChild(opt);
 }
 const preferred=
  tables.find(t=>t.id===selection?.tableId)?.id||
  tables.find(t=>t.id===DEFAULT_TABLE_ID)?.id||
  tables[0]?.id||
  '';
 if(preferred){
  ui.tableSelect.value=preferred;
  await loadTableAndManifest(preferred);
  await runScan();
 }
}

ui.copyUrlBtn.addEventListener('click',async()=>{
 try{
  await navigator.clipboard.writeText(ui.pluginUrlInput.value);
  ui.copyUrlBtn.textContent='已复制';
  setTimeout(()=>{ui.copyUrlBtn.textContent='复制地址';},1500);
 }catch{}
});

ui.retryConnectBtn.addEventListener('click',()=>init());
ui.tableSelect.addEventListener('change',async()=>{
 await loadTableAndManifest(ui.tableSelect.value);
 await runScan();
});
ui.refreshBtn.addEventListener('click',async()=>{
 await loadTableAndManifest(state.activeTableId);
 await runScan();
});
ui.scanBtn.addEventListener('click',()=>runScan());
ui.overwriteToggle.addEventListener('change',()=>{
 syncPolicyUi();
 runScan();
});
for(const radio of document.querySelectorAll('input[name="existing-policy"]')){
 radio.addEventListener('change',()=>{
  syncPolicyUi();
  renderMatchList();
  renderManualRowSelector();
  if(state.receipt&&typeof state.receipt==='object'){
   updateReceipt({...state.receipt,existingPolicy:getSelectedExistingPolicy()});
  }
 });
}
ui.uploadBtn.addEventListener('click',()=>runBatchUpload());
ui.cancelBtn.addEventListener('click',()=>{state.cancelRequested=true;});
ui.manualRowSelect.addEventListener('change',syncManualUploadBtn);
ui.manualFileInput.addEventListener('change',syncManualUploadBtn);
ui.manualUploadBtn.addEventListener('click',()=>runManualLocalUpload());
ui.copyReceiptBtn.addEventListener('click',async()=>{
 try{
  await navigator.clipboard.writeText(ui.receiptBox.textContent);
  ui.copyReceiptBtn.textContent='已复制';
  setTimeout(()=>{ui.copyReceiptBtn.textContent='复制 JSON';},1500);
 }catch{}
});

init();
