// Stage 1 webpage screenshot capture (carrying visible URL + Beijing timestamp)
// and zero-git-bloat hosting on GitHub Releases (uses existing GITHUB_TOKEN).
// Never bypasses CAPTCHA/anti-bot gates, never touches private credentials, and
// preserves 100% unmodified webpage pixels below the top evidence header bar.
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {
 assertPublicTargetUrl,
 buildLeadRelevanceNote,
 fetchPublicLeadPage,
 resolveLeadCountry
} from './lead-enrichment.mjs';

const PNG_MAGIC=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const sha256=buf=>createHash('sha256').update(buf).digest('hex');

const escapeHtml=s=>String(s||'')
 .replaceAll('&','&amp;')
 .replaceAll('<','&lt;')
 .replaceAll('>','&gt;')
 .replaceAll('"','&quot;')
 .replaceAll("'",'&#39;');

export function formatBeijingTimestamp(msOrIso=Date.now()){
 const ms=typeof msOrIso==='number'?msOrIso:Date.parse(msOrIso);
 if(!Number.isFinite(ms))throw Error('invalid-timestamp');
 const bj=new Date(ms+8*3600000);
 const iso=bj.toISOString();
 return `${iso.slice(0,10)} ${iso.slice(11,19)}（北京时间 UTC+8）`;
}

export function findChromeBinary(){
 const candidates=[
  process.env.FJD_CHROME,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
 ].filter(Boolean);
 for(const p of candidates){
  if(existsSync(p))return p;
 }
 return null;
}

export function buildEvidenceWrapperHtml({
 rawPngBase64,
 finalUrl,
 originalUrl='',
 capturedAtBeijing,
 httpStatus=null,
 historyId=''
}){
 const statusText=Number.isInteger(httpStatus)?`HTTP ${httpStatus}`:'已加载';
 const redirected=originalUrl&&originalUrl!==finalUrl;
 const metaParts=[
  `采集时间：${capturedAtBeijing}`,
  `访问状态：${statusText}`,
  ...(historyId?[`线索编号：${historyId}`]:[]),
  ...(redirected?[`原始入口：${originalUrl}`]:[])
 ];
 return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;padding:0;width:1280px;height:984px;overflow:hidden;background:#ffffff;font-family:"Noto Sans CJK SC","WenQuanYi Micro Hei","Microsoft YaHei",sans-serif}
.bar{width:1280px;height:84px;padding:10px 18px;background:#0f172a;color:#f8fafc;border-bottom:3px solid #38bdf8;display:flex;flex-direction:column;justify-content:center;gap:6px}
.url{font-size:14px;font-weight:700;line-height:1.3;color:#e0f2fe;word-break:break-all;max-height:38px;overflow:hidden}
.meta{font-size:12px;line-height:1.25;color:#cbd5e1;display:flex;gap:18px;flex-wrap:nowrap;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.shot{display:block;width:1280px;height:900px;object-fit:contain;object-position:top left;background:#ffffff}
</style></head><body>
<div class="bar">
 <div class="url">网址 URL：${escapeHtml(finalUrl)}</div>
 <div class="meta">${metaParts.map(p=>`<span>${escapeHtml(p)}</span>`).join('')}</div>
</div>
<img class="shot" src="data:image/png;base64,${rawPngBase64}" alt="webpage-screenshot">
</body></html>`;
}

function runChrome(chromeBin,args,timeoutMs=25000){
 return new Promise((resolve,reject)=>{
  execFile(chromeBin,args,{timeout:timeoutMs,maxBuffer:2*1024*1024},err=>{
   if(err)reject(err);
   else resolve();
  });
 });
}

export function isValidPngBuffer(buf){
 return Buffer.isBuffer(buf)&&buf.length>=1024&&buf.subarray(0,8).equals(PNG_MAGIC);
}

export async function captureStampedScreenshot({
 url,
 finalUrl='',
 httpStatus=null,
 historyId='',
 chromeBin=findChromeBinary(),
 now=()=>Date.now(),
 timeoutMs=28000,
 resolveHost=null,
 skipUrlValidation=false
}={}){
 if(!chromeBin)throw Object.assign(Error('chrome-binary-unavailable'),{code:'chrome-binary-unavailable'});
 const target=finalUrl||url;
 const safeTarget=skipUrlValidation?target:await assertPublicTargetUrl(target,{resolveHost});
 const dir=await mkdtemp(join(tmpdir(),'fjd-lead-shot-'));
 const profileDir=join(dir,'profile');
 const rawPath=join(dir,'raw.png');
 const wrapperPath=join(dir,'wrapper.html');
 const stampedPath=join(dir,'stamped.png');
 try{
  const commonFlags=[
   '--headless=new',
   '--no-sandbox',
   '--disable-gpu',
   '--disable-dev-shm-usage',
   '--disable-background-networking',
   '--disable-extensions',
   '--disable-sync',
   '--hide-scrollbars',
   '--force-device-scale-factor=1',
   `--user-data-dir=${profileDir}`
  ];

  // 1. Capture raw public webpage viewport (1280x900)
  await runChrome(chromeBin,[
   ...commonFlags,
   '--window-size=1280,900',
   '--virtual-time-budget=6000',
   `--screenshot=${rawPath}`,
   safeTarget
  ],timeoutMs);

  const rawPng=await readFile(rawPath);
  if(!isValidPngBuffer(rawPng))throw Object.assign(Error('raw-screenshot-invalid'),{code:'raw-screenshot-invalid'});

  const capturedMs=now();
  const capturedAt=new Date(capturedMs).toISOString();
  const capturedAtBeijing=formatBeijingTimestamp(capturedMs);

  // 2. Composite crisp top evidence bar (URL + Beijing timestamp) above unmodified raw screenshot
  const html=buildEvidenceWrapperHtml({
   rawPngBase64:rawPng.toString('base64'),
   finalUrl:safeTarget,
   originalUrl:url||safeTarget,
   capturedAtBeijing,
   httpStatus,
   historyId
  });
  await writeFile(wrapperPath,html,'utf8');

  await runChrome(chromeBin,[
   ...commonFlags,
   '--window-size=1280,984',
   `--screenshot=${stampedPath}`,
   `file://${wrapperPath}`
  ],Math.min(timeoutMs,15000));

  const stampedPng=await readFile(stampedPath);
  if(!isValidPngBuffer(stampedPng))throw Object.assign(Error('stamped-screenshot-invalid'),{code:'stamped-screenshot-invalid'});

  return {
   pngBytes:stampedPng,
   sha256:sha256(stampedPng),
   bytes:stampedPng.length,
   capturedAt,
   capturedAtBeijing,
   finalUrl:safeTarget,
   width:1280,
   height:984
  };
 }finally{
  await rm(dir,{recursive:true,force:true});
 }
}

// Host public webpage screenshots as GitHub Release assets (0 bytes added to .git repo).
export async function uploadScreenshotToGithubRelease({
 repository,
 token,
 historyId,
 pngBytes,
 sha256:hashHex,
 capturedAt,
 fetcher=fetch
}={}){
 if(!repository||!/^[\w.-]+\/[\w.-]+$/.test(repository))throw Error('invalid-repository');
 if(!token)throw Error('github-token-required');
 if(!isValidPngBuffer(pngBytes))throw Error('invalid-png-bytes');
 const digestHex=hashHex||sha256(pngBytes);
 const month=(typeof capturedAt==='string'&&/^\d{4}-\d{2}/.test(capturedAt)?capturedAt.slice(0,7):new Date().toISOString().slice(0,7));
 const tag=`lead-screenshots-${month}`;
 const safeId=String(historyId||'lead').replace(/[^A-Za-z0-9_-]/g,'');
 const assetName=`${safeId}-${digestHex.slice(0,8)}.png`;
 const apiBase=`https://api.github.com/repos/${repository}`;
 const headers={
  Authorization:`Bearer ${token}`,
  Accept:'application/vnd.github+json'
 };

 // 1. Find or create monthly screenshot release
 let release=null;
 const getRes=await fetcher(`${apiBase}/releases/tags/${encodeURIComponent(tag)}`,{
  method:'GET',
  headers,
  redirect:'error',
  signal:AbortSignal.timeout(15000)
 });
 if(getRes.ok){
  release=await getRes.json();
 }else if(getRes.status===404){
  const createRes=await fetcher(`${apiBase}/releases`,{
   method:'POST',
   headers:{...headers,'Content-Type':'application/json'},
   body:JSON.stringify({
    tag_name:tag,
    name:`Lead Screenshots ${month}`,
    body:'Public webpage evidence screenshots (with URL and Beijing timestamp) for Stage 1 Feishu table entry. Stored as release assets outside git object history.',
    draft:false,
    prerelease:false
   }),
   redirect:'error',
   signal:AbortSignal.timeout(15000)
  });
  if(!createRes.ok)throw Error(`github-release-create-http-${createRes.status}`);
  release=await createRes.json();
 }else{
  throw Error(`github-release-get-http-${getRes.status}`);
 }

 // 2. Reuse identical asset if already uploaded
 const existingAsset=(release.assets||[]).find(a=>a?.name===assetName&&typeof a.browser_download_url==='string');
 let downloadUrl=existingAsset?.browser_download_url||null;
 if(!downloadUrl){
  const uploadBase=String(release.upload_url||'').replace(/\{[^}]*\}$/,'');
  if(!uploadBase.startsWith('https://uploads.github.com/'))throw Error('invalid-release-upload-url');
  const uploadRes=await fetcher(`${uploadBase}?name=${encodeURIComponent(assetName)}`,{
   method:'POST',
   headers:{...headers,'Content-Type':'image/png'},
   body:pngBytes,
   redirect:'error',
   signal:AbortSignal.timeout(30000)
  });
  if(!uploadRes.ok)throw Error(`github-release-upload-http-${uploadRes.status}`);
  const uploaded=await uploadRes.json();
  downloadUrl=uploaded?.browser_download_url||'';
 }

 if(!downloadUrl||!downloadUrl.startsWith(`https://github.com/${repository}/releases/download/`)){
  throw Error('invalid-release-download-url');
 }

 // 3. Independently verify public download URL responds OK (ranged GET avoids S3 HEAD 403 on redirects)
 const verifyRes=await fetcher(downloadUrl,{
  method:'GET',
  headers:{Range:'bytes=0-15'},
  redirect:'follow',
  signal:AbortSignal.timeout(15000)
 });
 if(!verifyRes.ok&&verifyRes.status!==206)throw Error(`screenshot-url-verify-http-${verifyRes.status}`);
 if(typeof verifyRes.arrayBuffer==='function'){
  const headBytes=Buffer.from(await verifyRes.arrayBuffer());
  if(headBytes.length>=8&&!headBytes.subarray(0,8).equals(PNG_MAGIC)){
   throw Error('screenshot-url-verify-not-png');
  }
 }

 return {
  url:downloadUrl,
  assetName,
  releaseTag:tag,
  sha256:digestHex,
  bytes:pngBytes.length
 };
}

const RELEASE_TAG_RE=/^lead-screenshots-(\d{4}-\d{2})$/;
const ASSET_PNG_RE=/^[A-Za-z0-9_-]{4,80}\.png$/;
const ASSET_HISTORY_PREFIX_RE=/^(\d{8}-\d{3,})-[a-f0-9]{8}\.png$/i;

function sanitizePublicHttpUrl(raw){
 if(typeof raw!=='string'||!raw.trim())return '';
 try{
  const u=new URL(raw.trim());
  if(u.protocol!=='http:'&&u.protocol!=='https:')return '';
  if(u.username||u.password)return '';
  return u.href;
 }catch{
  return '';
 }
}

// Strict allowlist for public Pages screenshot index entries.
// Never forwards private review notes, search queries, tokens, or webhooks.
export function sanitizePublicScreenshotEntry(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const assetName=typeof raw.assetName==='string'?raw.assetName.trim():'';
 const releaseTag=typeof raw.releaseTag==='string'?raw.releaseTag.trim():'';
 if(!ASSET_PNG_RE.test(assetName)||!RELEASE_TAG_RE.test(releaseTag))return null;
 const historyMatch=assetName.match(ASSET_HISTORY_PREFIX_RE);
 const rawHistory=typeof raw.historyId==='string'?raw.historyId.trim():'';
 const historyId=/^\d{8}-\d{3,}$/.test(rawHistory)?rawHistory:(historyMatch?historyMatch[1]:'');
 const rawSource=typeof raw.sourceId==='string'?raw.sourceId.trim():'';
 const sourceId=/^lead-[a-f0-9]{64}$/.test(rawSource)?rawSource:'';
 const rawDay=typeof raw.reportDay==='string'?raw.reportDay.trim():'';
 const reportDay=/^\d{4}-\d{2}-\d{2}$/.test(rawDay)
  ?rawDay
  :historyId
   ?`${historyId.slice(0,4)}-${historyId.slice(4,6)}-${historyId.slice(6,8)}`
   :'';
 const rawSha=typeof raw.sha256==='string'?raw.sha256.trim().toLowerCase():'';
 const sha256=/^[a-f0-9]{64}$/.test(rawSha)?rawSha:'';
 const bytes=Number.isSafeInteger(raw.bytes)&&raw.bytes>0?raw.bytes:0;
 const capturedAt=typeof raw.capturedAt==='string'&&Number.isFinite(Date.parse(raw.capturedAt))
  ?new Date(Date.parse(raw.capturedAt)).toISOString()
  :'';
 const capturedAtBeijing=typeof raw.capturedAtBeijing==='string'&&raw.capturedAtBeijing.trim()
  ?raw.capturedAtBeijing.trim().slice(0,64)
  :(capturedAt?formatBeijingTimestamp(capturedAt):'');
 return {
  historyId,
  sourceId,
  reportDay,
  url:sanitizePublicHttpUrl(raw.url),
  assetName,
  releaseTag,
  sha256,
  bytes,
  capturedAt,
  capturedAtBeijing
 };
}

async function downloadReleaseAssetBytes({repository,token,assetId,fetcher=fetch}){
 const res=await fetcher(`https://api.github.com/repos/${repository}/releases/assets/${assetId}`,{
  method:'GET',
  headers:{
   Authorization:`Bearer ${token}`,
   Accept:'application/octet-stream'
  },
  redirect:'follow',
  signal:AbortSignal.timeout(30000)
 });
 if(!res.ok)throw Error(`github-release-asset-download-http-${res.status}`);
 return Buffer.from(await res.arrayBuffer());
}

// Maintain a small public-only manifest.json asset inside the monthly
// lead-screenshots-YYYY-MM Release so GitHub Pages can mirror screenshots with
// exact sourceId/historyId/url bindings (0 bytes committed to .git).
export async function upsertScreenshotManifestAsset({
 repository,
 token,
 releaseTag,
 entry,
 fetcher=fetch
}={}){
 if(!repository||!/^[\w.-]+\/[\w.-]+$/.test(repository))throw Error('invalid-repository');
 if(!token)throw Error('github-token-required');
 if(!RELEASE_TAG_RE.test(String(releaseTag||'')))throw Error('invalid-release-tag');
 const cleanEntry=sanitizePublicScreenshotEntry({...entry,releaseTag});
 if(!cleanEntry)throw Error('invalid-screenshot-manifest-entry');

 const apiBase=`https://api.github.com/repos/${repository}`;
 const headers={
  Authorization:`Bearer ${token}`,
  Accept:'application/vnd.github+json'
 };
 const relRes=await fetcher(`${apiBase}/releases/tags/${encodeURIComponent(releaseTag)}`,{
  method:'GET',
  headers,
  redirect:'error',
  signal:AbortSignal.timeout(15000)
 });
 if(!relRes.ok)throw Error(`github-release-get-http-${relRes.status}`);
 const release=await relRes.json();

 const existingManifestAsset=(release.assets||[]).find(a=>a?.name==='manifest.json'&&a.id);
 let items=[];
 if(existingManifestAsset){
  try{
   const bytes=await downloadReleaseAssetBytes({repository,token,assetId:existingManifestAsset.id,fetcher});
   const parsed=JSON.parse(bytes.toString('utf8'));
   if(Array.isArray(parsed?.items)){
    items=parsed.items.map(sanitizePublicScreenshotEntry).filter(Boolean);
   }
  }catch{
   items=[];
  }
 }

 const byAsset=new Map(items.map(it=>[it.assetName,it]));
 byAsset.set(cleanEntry.assetName,cleanEntry);
 const nextItems=[...byAsset.values()].sort((a,b)=>(b.capturedAt||b.reportDay).localeCompare(a.capturedAt||a.reportDay)||b.assetName.localeCompare(a.assetName));

 if(existingManifestAsset){
  const delRes=await fetcher(`${apiBase}/releases/assets/${existingManifestAsset.id}`,{
   method:'DELETE',
   headers,
   redirect:'error',
   signal:AbortSignal.timeout(15000)
  });
  if(!delRes.ok&&delRes.status!==404)throw Error(`github-release-manifest-delete-http-${delRes.status}`);
 }

 const uploadBase=String(release.upload_url||'').replace(/\{[^}]*\}$/,'');
 if(!uploadBase.startsWith('https://uploads.github.com/'))throw Error('invalid-release-upload-url');
 const payload=Buffer.from(JSON.stringify({version:1,releaseTag,updatedAt:new Date().toISOString(),items:nextItems},null,2),'utf8');
 const upRes=await fetcher(`${uploadBase}?name=manifest.json`,{
  method:'POST',
  headers:{...headers,'Content-Type':'application/json'},
  body:payload,
  redirect:'error',
  signal:AbortSignal.timeout(20000)
 });
 if(!upRes.ok)throw Error(`github-release-manifest-upload-http-${upRes.status}`);
 return {releaseTag,assetName:'manifest.json',count:nextItems.length};
}

// Discover recent public lead screenshot assets across monthly GitHub Releases.
export async function listLeadScreenshotAssets({
 repository,
 token,
 fetcher=fetch,
 maxDays=60,
 now=()=>Date.now()
}={}){
 if(!repository||!/^[\w.-]+\/[\w.-]+$/.test(repository))throw Error('invalid-repository');
 if(!token)return [];
 const headers={
  Authorization:`Bearer ${token}`,
  Accept:'application/vnd.github+json'
 };
 const res=await fetcher(`https://api.github.com/repos/${repository}/releases?per_page=30`,{
  method:'GET',
  headers,
  redirect:'error',
  signal:AbortSignal.timeout(15000)
 });
 if(!res.ok)throw Error(`github-releases-list-http-${res.status}`);
 const releases=await res.json();
 if(!Array.isArray(releases))return [];

 const cutoffMs=now()-maxDays*86400000;
 const monthCutoffMs=cutoffMs-35*86400000;
 const discovered=[];
 const seenAssets=new Set();

 const matchingReleases=releases
  .filter(r=>typeof r?.tag_name==='string'&&RELEASE_TAG_RE.test(r.tag_name))
  .sort((a,b)=>b.tag_name.localeCompare(a.tag_name));

 for(const rel of matchingReleases){
  const m=rel.tag_name.match(RELEASE_TAG_RE);
  const monthStartMs=Date.parse(`${m[1]}-01T00:00:00Z`);
  if(Number.isFinite(monthStartMs)&&monthStartMs<monthCutoffMs)continue;
  const assets=Array.isArray(rel.assets)?rel.assets:[];
  const manifestAsset=assets.find(a=>a?.name==='manifest.json'&&a.id);
  const manifestByAsset=new Map();
  if(manifestAsset){
   try{
    const raw=await downloadReleaseAssetBytes({repository,token,assetId:manifestAsset.id,fetcher});
    const parsed=JSON.parse(raw.toString('utf8'));
    for(const item of Array.isArray(parsed?.items)?parsed.items:[]){
     const clean=sanitizePublicScreenshotEntry({...item,releaseTag:rel.tag_name});
     if(clean)manifestByAsset.set(clean.assetName,clean);
    }
   }catch{}
  }

  for(const asset of assets){
   if(!asset?.id||typeof asset.name!=='string'||!ASSET_PNG_RE.test(asset.name))continue;
   if(seenAssets.has(asset.name))continue;
   const fromManifest=manifestByAsset.get(asset.name)||null;
   const entry=sanitizePublicScreenshotEntry({
    ...(fromManifest||{}),
    assetName:asset.name,
    releaseTag:rel.tag_name,
    bytes:Number.isSafeInteger(asset.size)&&asset.size>0?asset.size:(fromManifest?.bytes||0),
    capturedAt:fromManifest?.capturedAt||asset.created_at||''
   });
   if(!entry)continue;
   const tsMs=entry.capturedAt?Date.parse(entry.capturedAt):Date.parse(asset.created_at||'');
   if(Number.isFinite(tsMs)&&tsMs<cutoffMs)continue;
   seenAssets.add(asset.name);
   discovered.push({
    ...entry,
    assetId:asset.id
   });
  }
 }

 discovered.sort((a,b)=>(b.capturedAt||b.reportDay).localeCompare(a.capturedAt||a.reportDay)||b.assetName.localeCompare(a.assetName));
 return discovered;
}

// Mirror recent lead screenshot PNGs from GitHub Releases into a GitHub Pages
// staging directory (same-origin for the Feishu custom sidebar attachment plugin;
// 0 bytes committed to .git).
export async function mirrorLeadScreenshotsToSite({
 repository,
 token,
 siteDir,
 fetcher=fetch,
 maxDays=60,
 maxTotalBytes=120*1024*1024,
 now=()=>Date.now()
}={}){
 if(!siteDir)throw Error('site-dir-required');
 const rootDir=join(siteDir,'lead-screenshots');
 const filesDir=join(rootDir,'files');
 await mkdir(filesDir,{recursive:true});

 const candidates=token
  ?await listLeadScreenshotAssets({repository,token,fetcher,maxDays,now})
  :[];
 const mirrored=[];
 let totalBytes=0;

 for(const item of candidates){
  if(item.bytes>15*1024*1024)continue;
  if(totalBytes+item.bytes>maxTotalBytes)break;
  try{
   const pngBytes=await downloadReleaseAssetBytes({repository,token,assetId:item.assetId,fetcher});
   if(!isValidPngBuffer(pngBytes))continue;
   if(item.bytes&&pngBytes.length!==item.bytes)continue;
   const actualSha=sha256(pngBytes);
   if(item.sha256&&actualSha!==item.sha256)continue;
   await writeFile(join(filesDir,item.assetName),pngBytes);
   totalBytes+=pngBytes.length;
   mirrored.push({
    historyId:item.historyId,
    sourceId:item.sourceId,
    reportDay:item.reportDay,
    url:item.url,
    assetName:item.assetName,
    releaseTag:item.releaseTag,
    path:`./files/${item.assetName}`,
    sha256:actualSha,
    bytes:pngBytes.length,
    capturedAt:item.capturedAt,
    capturedAtBeijing:item.capturedAtBeijing
   });
  }catch{
   continue;
  }
 }

 const indexDoc={
  version:1,
  generatedAt:new Date(now()).toISOString(),
  count:mirrored.length,
  bytes:totalBytes,
  items:mirrored
 };
 await writeFile(join(rootDir,'index.json'),JSON.stringify(indexDoc,null,2),'utf8');
 return {count:mirrored.length,bytes:totalBytes,indexPath:join(rootDir,'index.json')};
}

export function createLiveLeadEnricher({
 repository,
 token='',
 fetcher=fetch,
 resolveHost=null,
 captureFn=captureStampedScreenshot,
 uploadFn=uploadScreenshotToGithubRelease,
 manifestUpsertFn=undefined,
 now=()=>Date.now()
}={}){
 const effectiveManifestUpsert=manifestUpsertFn!==undefined
  ?manifestUpsertFn
  :(uploadFn===uploadScreenshotToGithubRelease?upsertScreenshotManifestAsset:null);
 return async ({lead,source,historyId,currentCountry='',platformLabel='',priorityLabel=''})=>{
  // 1. Fetch public HTML (SSRF-safe, strict anti-bot detection without bypass)
  const page=await fetchPublicLeadPage(lead.url,{fetcher,resolveHost});

  // 2. Resolve country from domain -> observed -> title -> structured HTML -> fallback '待核实'
  const countryResult=resolveLeadCountry({
   url:page.finalUrl||lead.url,
   title:lead.title,
   currentCountry,
   html:page.ok?page.html:'',
   observedCountry:lead.tableHydration?.observedCountry||'',
   countryEvidence:Boolean(lead.tableHydration?.countryEvidence)
  });

  // 3. Capture webpage screenshot with visible URL + Beijing timestamp & upload to Release asset
  let screenshotResult={status:'skipped',url:'',capturedAt:'',reason:null};
  if(page.challengeDetected){
   screenshotResult={status:'blocked',url:'',capturedAt:'',reason:page.reason||'anti-bot-gate'};
  }else if(token&&repository){
   try{
    const shot=await captureFn({
     url:lead.url,
     finalUrl:page.finalUrl||lead.url,
     httpStatus:page.status,
     historyId,
     now,
     resolveHost
    });
    const uploaded=await uploadFn({
     repository,
     token,
     historyId,
     pngBytes:shot.pngBytes,
     sha256:shot.sha256,
     capturedAt:shot.capturedAt,
     fetcher
    });
    if(typeof effectiveManifestUpsert==='function'&&uploaded?.releaseTag&&uploaded?.assetName){
     try{
      await effectiveManifestUpsert({
       repository,
       token,
       releaseTag:uploaded.releaseTag,
       entry:{
        historyId,
        sourceId:lead?.source_id||'',
        reportDay:source?.report_day||'',
        url:lead?.url||page.finalUrl||'',
        assetName:uploaded.assetName,
        releaseTag:uploaded.releaseTag,
        sha256:shot.sha256,
        bytes:shot.bytes||shot.pngBytes?.length||0,
        capturedAt:shot.capturedAt,
        capturedAtBeijing:shot.capturedAtBeijing
       },
       fetcher
      });
     }catch{
      // Manifest update is best-effort and must never fail screenshot delivery or table entry.
     }
    }
    screenshotResult={
     status:'captured',
     url:uploaded.url,
     capturedAt:shot.capturedAt,
     capturedAtBeijing:shot.capturedAtBeijing,
     sha256:shot.sha256,
     releaseTag:uploaded.releaseTag,
     assetName:uploaded.assetName,
     reason:null
    };
   }catch(err){
    screenshotResult={
     status:'unavailable',
     url:'',
     capturedAt:'',
     reason:err?.code||err?.message||'screenshot-unavailable'
    };
   }
  }

  // 4. Build concise public-only relevance summary for 「备注说明」
  const remarks=buildLeadRelevanceNote({
   lead,
   source,
   platformLabel,
   priorityLabel,
   screenshotResult
  });

  return {
   country_region:countryResult.country,
   countryEvidenceKind:countryResult.evidenceKind,
   snapshot_url:screenshotResult.url||'',
   screenshotCapturedAt:screenshotResult.capturedAt||'',
   screenshotStatus:screenshotResult.status,
   screenshotReason:screenshotResult.reason||null,
   remarks
  };
 };
}
