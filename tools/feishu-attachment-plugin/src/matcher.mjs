// Pure, zero-dependency core matching and sequential attachment upload logic
// for the Feishu Bitable custom sidebar extension (tbl76uhMEgt3fmQK / 简要展示).

export const DEFAULT_TABLE_ID='tbl76uhMEgt3fmQK';
export const ATTACHMENT_FIELD_TYPE=17;
export const FIELD_NAMES=Object.freeze({
 attachment:'简要展示',
 historyId:'ID',
 sourceId:'云端线索键',
 url:'URL'
});

export const PNG_MAGIC=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const JPEG_MAGIC=new Uint8Array([0xff,0xd8,0xff]);

export function isPngBytes(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<1024)return false;
 for(let i=0;i<PNG_MAGIC.length;i++){
  if(bytes[i]!==PNG_MAGIC[i])return false;
 }
 return true;
}

export function detectAllowedImageType(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<32)return null;
 if(bytes.length>=8){
  let png=true;
  for(let i=0;i<8;i++){if(bytes[i]!==PNG_MAGIC[i]){png=false;break;}}
  if(png)return 'image/png';
 }
 if(bytes.length>=3&&bytes[0]===JPEG_MAGIC[0]&&bytes[1]===JPEG_MAGIC[1]&&bytes[2]===JPEG_MAGIC[2]){
  return 'image/jpeg';
 }
 if(
  bytes.length>=12&&
  bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&
  bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50
 ){
  return 'image/webp';
 }
 return null;
}

export function normalizeUrlForMatch(raw){
 if(typeof raw!=='string'||!raw.trim())return '';
 try{
  const u=new URL(raw.trim());
  if(u.protocol!=='http:'&&u.protocol!=='https:')return '';
  u.hash='';
  u.hostname=u.hostname.toLowerCase();
  if((u.protocol==='https:'&&u.port==='443')||(u.protocol==='http:'&&u.port==='80'))u.port='';
  let path=u.pathname.replace(/\/+$/,'');
  if(!path)path='/';
  return `${u.protocol}//${u.host}${path}${u.search}`;
 }catch{
  return '';
 }
}

export function extractCellText(val){
 if(val==null)return '';
 if(typeof val==='string')return val.trim();
 if(typeof val==='number'||typeof val==='boolean')return String(val).trim();
 if(Array.isArray(val)){
  return val
   .map(seg=>{
    if(typeof seg==='string')return seg;
    if(seg&&typeof seg==='object'){
     if(typeof seg.text==='string')return seg.text;
     if(typeof seg.link==='string')return seg.link;
     if(typeof seg.name==='string')return seg.name;
    }
    return '';
   })
   .join('')
   .trim();
 }
 if(typeof val==='object'){
  if(typeof val.text==='string')return val.text.trim();
  if(typeof val.link==='string')return val.link.trim();
 }
 return '';
}

export function extractCellUrl(val){
 if(val==null)return '';
 if(typeof val==='string')return normalizeUrlForMatch(val)?val.trim():'';
 if(Array.isArray(val)){
  for(const seg of val){
   if(seg&&typeof seg==='object'){
    if(typeof seg.link==='string'&&normalizeUrlForMatch(seg.link))return seg.link.trim();
    if(typeof seg.text==='string'&&normalizeUrlForMatch(seg.text))return seg.text.trim();
   }else if(typeof seg==='string'&&normalizeUrlForMatch(seg)){
    return seg.trim();
   }
  }
  return '';
 }
 if(typeof val==='object'){
  if(typeof val.link==='string'&&normalizeUrlForMatch(val.link))return val.link.trim();
  if(typeof val.text==='string'&&normalizeUrlForMatch(val.text))return val.text.trim();
 }
 return '';
}

export function hasExistingAttachment(val){
 return normalizeExistingAttachments(val).length>0;
}

export function normalizeExistingAttachments(val){
 if(!Array.isArray(val))return [];
 return val.filter(item=>item&&typeof item==='object'&&typeof item.token==='string'&&item.token.trim().length>0);
}

export function resolveExistingPolicy({includeNonEmpty=false,existingPolicy=''}={}){
 if(!includeNonEmpty&&!existingPolicy)return 'skip';
 if(existingPolicy==='skip'||existingPolicy==='append'||existingPolicy==='replace'){
  return includeNonEmpty||existingPolicy==='skip'?existingPolicy:'skip';
 }
 return includeNonEmpty?'append':'skip';
}

export function buildNextAttachmentList({existing=[],added,existingPolicy='skip'}={}){
 const prior=normalizeExistingAttachments(existing);
 if(existingPolicy==='skip'&&prior.length>0){
  return {skip:true,attachments:prior,preservedCount:prior.length};
 }
 if(existingPolicy==='append'){
  return {skip:false,attachments:[...prior,added],preservedCount:prior.length};
 }
 return {skip:false,attachments:[added],preservedCount:0};
}

export function resolveTableFields(fieldMetaList){
 const list=Array.isArray(fieldMetaList)?fieldMetaList:[];
 const byName=new Map();
 for(const f of list){
  if(f&&typeof f.name==='string'&&typeof f.id==='string'){
   byName.set(f.name,f);
  }
 }
 const attachmentMeta=byName.get(FIELD_NAMES.attachment)||null;
 const historyIdMeta=byName.get(FIELD_NAMES.historyId)||null;
 const sourceIdMeta=byName.get(FIELD_NAMES.sourceId)||null;
 const urlMeta=byName.get(FIELD_NAMES.url)||null;

 const errors=[];
 if(!attachmentMeta){
  errors.push('missing-attachment-field');
 }else if(attachmentMeta.type!==ATTACHMENT_FIELD_TYPE){
  errors.push('attachment-field-wrong-type');
 }
 if(!historyIdMeta&&!sourceIdMeta&&!urlMeta){
  errors.push('missing-identifier-fields');
 }

 return {
  valid:errors.length===0,
  errors,
  attachmentFieldId:attachmentMeta?.type===ATTACHMENT_FIELD_TYPE?attachmentMeta.id:null,
  historyIdFieldId:historyIdMeta?.id||null,
  sourceIdFieldId:sourceIdMeta?.id||null,
  urlFieldId:urlMeta?.id||null
 };
}

function addNewestByKey(map,key,item){
 if(!key)return;
 const prev=map.get(key);
 if(!prev){
  map.set(key,[item]);
  return;
 }
 prev.push(item);
}

function pickBestSameIdentity(list){
 if(!Array.isArray(list)||!list.length)return null;
 if(list.length===1)return list[0];
 const sorted=[...list].sort((a,b)=>(b.capturedAt||b.reportDay||'').localeCompare(a.capturedAt||a.reportDay||''));
 return sorted[0];
}

export function matchRowsToScreenshots({rows=[],manifestItems=[],includeNonEmpty=false}={}){
 const bySourceId=new Map();
 const byHistoryId=new Map();
 const byUrl=new Map();

 for(const item of Array.isArray(manifestItems)?manifestItems:[]){
  if(!item||typeof item.path!=='string'||!item.assetName)continue;
  if(typeof item.sourceId==='string'&&/^lead-[a-f0-9]{64}$/.test(item.sourceId.trim())){
   addNewestByKey(bySourceId,item.sourceId.trim(),item);
  }
  if(typeof item.historyId==='string'&&/^\d{8}-\d{3,}$/.test(item.historyId.trim())){
   addNewestByKey(byHistoryId,item.historyId.trim(),item);
  }
  const normUrl=normalizeUrlForMatch(item.url);
  if(normUrl){
   addNewestByKey(byUrl,normUrl,item);
  }
 }

 const matched=[];
 const alreadyFilled=[];
 const unmatched=[];

 for(const row of Array.isArray(rows)?rows:[]){
  if(!row||!row.recordId)continue;
  if(row.hasAttachment&&!includeNonEmpty){
   alreadyFilled.push(row);
   continue;
  }
  const sourceId=typeof row.sourceId==='string'?row.sourceId.trim():'';
  const historyId=typeof row.historyId==='string'?row.historyId.trim():'';
  const normUrl=normalizeUrlForMatch(row.url);

  let screenshot=null;
  let matchedBy=null;

  if(sourceId&&bySourceId.has(sourceId)){
   screenshot=pickBestSameIdentity(bySourceId.get(sourceId));
   matchedBy='sourceId';
  }else if(historyId&&byHistoryId.has(historyId)){
   screenshot=pickBestSameIdentity(byHistoryId.get(historyId));
   matchedBy='historyId';
  }else if(normUrl&&byUrl.has(normUrl)){
   const urlCandidates=byUrl.get(normUrl);
   // URL fallback only when unambiguous (single distinct identity).
   const distinctIdentities=new Set(urlCandidates.map(c=>c.sourceId||c.historyId||c.assetName));
   if(distinctIdentities.size===1){
    screenshot=pickBestSameIdentity(urlCandidates);
    matchedBy='url';
   }
  }

  if(screenshot){
   matched.push({
    recordId:row.recordId,
    historyId:historyId||screenshot.historyId||'',
    sourceId:sourceId||screenshot.sourceId||'',
    url:row.url||screenshot.url||'',
    hasAttachment:Boolean(row.hasAttachment),
    matchedBy,
    screenshot
   });
  }else{
   unmatched.push(row);
  }
 }

 return {
  matched,
  alreadyFilled,
  unmatched
 };
}

export function buildAttachmentFileName(historyId,assetName='screenshot.png'){
 const safeHistory=typeof historyId==='string'&&/^\d{8}-\d{3,}$/.test(historyId.trim())
  ?historyId.trim()
  :'';
 if(safeHistory)return `${safeHistory}.png`;
 const safeAsset=String(assetName||'screenshot.png').replace(/[^A-Za-z0-9._-]/g,'');
 return safeAsset.endsWith('.png')?safeAsset:'screenshot.png';
}

// Strictly sequential, readback-verified attachment uploader.
// Supports existingPolicy:
// - 'skip': never touch rows that already have attachments;
// - 'append': preserve all existing attachments and append the new screenshot (verifying both old & new tokens on readback);
// - 'replace': replace existing attachments on that row with the new screenshot.
// Never exposes raw Feishu file tokens in returned summary/results.
export async function uploadMatchedAttachments({
 items=[],
 includeNonEmpty=false,
 existingPolicy='',
 fetchPng,
 sha256Hex=null,
 createFile=(bytes,name,type)=>new File([bytes],name,{type}),
 uploadFile,
 setCellValue,
 verifyCellValue,
 onProgress=null,
 isCancelled=()=>false,
 now=()=>Date.now()
}={}){
 const effectivePolicy=resolveExistingPolicy({includeNonEmpty,existingPolicy});
 const results=[];
 let verified=0;
 let unconfirmed=0;
 let skipped=0;
 let failed=0;
 let cancelled=false;

 for(let i=0;i<items.length;i++){
  if(isCancelled()){
   cancelled=true;
   break;
  }
  const item=items[i];
  const fileName=buildAttachmentFileName(item.historyId,item.screenshot?.assetName);
  const report=(entry)=>{
   results.push(entry);
   if(typeof onProgress==='function'){
    onProgress({index:i+1,total:items.length,entry});
   }
  };

  try{
   const priorExisting=typeof verifyCellValue==='function'
    ?normalizeExistingAttachments(await verifyCellValue(item.recordId))
    :[];
   if(effectivePolicy==='skip'&&priorExisting.length>0){
    skipped++;
    report({
     recordId:item.recordId,
     historyId:item.historyId||'',
     assetName:item.screenshot?.assetName||fileName,
     status:'skipped-existing-attachment',
     existingPolicy:effectivePolicy,
     preservedCount:priorExisting.length,
     errorCode:null,
     bytes:0
    });
    continue;
   }

   const bytes=await fetchPng(item.screenshot.path,item);
   if(!isPngBytes(bytes)){
    failed++;
    report({
     recordId:item.recordId,
     historyId:item.historyId||'',
     assetName:item.screenshot?.assetName||fileName,
     status:'failed',
     existingPolicy:effectivePolicy,
     preservedCount:priorExisting.length,
     errorCode:'invalid-png-bytes',
     bytes:bytes?.length||0
    });
    continue;
   }

   if(typeof sha256Hex==='function'&&item.screenshot?.sha256){
    const actualSha=await sha256Hex(bytes);
    if(actualSha!==item.screenshot.sha256.toLowerCase()){
     failed++;
     report({
      recordId:item.recordId,
      historyId:item.historyId||'',
      assetName:item.screenshot?.assetName||fileName,
      status:'failed',
      existingPolicy:effectivePolicy,
      preservedCount:priorExisting.length,
      errorCode:'png-sha256-mismatch',
      bytes:bytes.length
     });
     continue;
    }
   }

   const file=createFile(bytes,fileName,'image/png');
   const token=await uploadFile(file);
   if(typeof token!=='string'||!token.trim()){
    failed++;
    report({
     recordId:item.recordId,
     historyId:item.historyId||'',
     assetName:item.screenshot?.assetName||fileName,
     status:'failed',
     existingPolicy:effectivePolicy,
     preservedCount:priorExisting.length,
     errorCode:'empty-upload-token',
     bytes:bytes.length
    });
    continue;
   }

   const attachmentObj={
    token:token.trim(),
    size:file.size||bytes.length,
    name:file.name||fileName,
    type:'image/png',
    timeStamp:now()
   };
   const nextPlan=buildNextAttachmentList({
    existing:priorExisting,
    added:attachmentObj,
    existingPolicy:effectivePolicy
   });
   await setCellValue(item.recordId,nextPlan.attachments);

   let confirmed=false;
   let readbackError='readback-token-not-found';
   if(typeof verifyCellValue==='function'){
    const after=normalizeExistingAttachments(await verifyCellValue(item.recordId));
    const hasNew=after.some(a=>a.token===attachmentObj.token);
    if(!hasNew){
     confirmed=false;
     readbackError='readback-token-not-found';
    }else if(effectivePolicy==='append'&&priorExisting.some(old=>!after.some(a=>a.token===old.token))){
     confirmed=false;
     readbackError='readback-existing-attachment-lost';
    }else{
     confirmed=true;
     readbackError=null;
    }
   }

   if(confirmed){
    verified++;
    report({
     recordId:item.recordId,
     historyId:item.historyId||'',
     assetName:item.screenshot?.assetName||fileName,
     status:'verified',
     existingPolicy:effectivePolicy,
     preservedCount:nextPlan.preservedCount,
     errorCode:null,
     bytes:bytes.length
    });
   }else{
    unconfirmed++;
    report({
     recordId:item.recordId,
     historyId:item.historyId||'',
     assetName:item.screenshot?.assetName||fileName,
     status:'unconfirmed',
     existingPolicy:effectivePolicy,
     preservedCount:nextPlan.preservedCount,
     errorCode:readbackError,
     bytes:bytes.length
    });
   }
  }catch(err){
   failed++;
   report({
    recordId:item.recordId,
    historyId:item.historyId||'',
    assetName:item.screenshot?.assetName||fileName,
    status:'failed',
    existingPolicy:effectivePolicy,
    preservedCount:0,
    errorCode:String(err?.code||err?.message||'upload-failed').slice(0,80),
    bytes:0
   });
  }
 }

 return {
  existingPolicy:effectivePolicy,
  attempted:results.length,
  verified,
  unconfirmed,
  skipped,
  failed,
  cancelled,
  results
 };
}
