import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdtemp,mkdir,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
 listLeadScreenshotAssets,
 mirrorLeadScreenshotsToSite,
 sanitizePublicScreenshotEntry,
 upsertScreenshotManifestAsset
} from '../cloud/lead-screenshot.mjs';
import {publishSource} from '../cloud/publish-policy.mjs';
import {
 buildNextAttachmentList,
 detectAllowedImageType,
 extractCellText,
 extractCellUrl,
 isPngBytes,
 matchRowsToScreenshots,
 normalizeUrlForMatch,
 resolveExistingPolicy,
 resolveTableFields,
 uploadMatchedAttachments
} from '../tools/feishu-attachment-plugin/src/matcher.mjs';

const makeValidPng=(fillByte=0x41,len=2048)=>Buffer.concat([
 Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),
 Buffer.alloc(len-8,fillByte)
]);
const sha256=buf=>createHash('sha256').update(buf).digest('hex');

test('sanitizePublicScreenshotEntry enforces strict public allowlist and rejects traversal/unsafe URLs',()=>{
 const clean=sanitizePublicScreenshotEntry({
  historyId:'20261129-001',
  sourceId:'lead-'+'a'.repeat(64),
  reportDay:'2026-11-29',
  url:'https://dealer.example/fjd-ag1',
  assetName:'20261129-001-deadbeef.png',
  releaseTag:'lead-screenshots-2026-11',
  sha256:'b'.repeat(64),
  bytes:4096,
  capturedAt:'2026-11-29T02:00:00.000Z',
  capturedAtBeijing:'2026-11-29 10:00:00（北京时间 UTC+8）',
  note:'PRIVATE REVIEW NOTE MUST BE DROPPED',
  reviewNote:'PRIVATE',
  token:'secret_tok',
  webhook:'https://fjdynamics.feishu.cn/base/workflow/webhook/event/secret'
 });
 assert.equal(clean.historyId,'20261129-001');
 assert.equal(clean.sourceId,'lead-'+'a'.repeat(64));
 assert.equal('note' in clean,false);
 assert.equal('reviewNote' in clean,false);
 assert.equal('token' in clean,false);
 assert.equal('webhook' in clean,false);

 // Rejects path traversal and unsafe release tags
 assert.equal(sanitizePublicScreenshotEntry({assetName:'../evil.png',releaseTag:'lead-screenshots-2026-11'}),null);
 assert.equal(sanitizePublicScreenshotEntry({assetName:'20261129-001-deadbeef.png',releaseTag:'mirror-storage-v1'}),null);

 // Rejects javascript: and credentialed URLs without dropping valid screenshot metadata
 const strippedUrl=sanitizePublicScreenshotEntry({
  assetName:'20261129-002-12345678.png',
  releaseTag:'lead-screenshots-2026-11',
  url:'https://user:pass@evil.example/secret'
 });
 assert.equal(strippedUrl.historyId,'20261129-002');
 assert.equal(strippedUrl.reportDay,'2026-11-29');
 assert.equal(strippedUrl.url,'');
});

test('upsertScreenshotManifestAsset merges existing release manifest and mirrorLeadScreenshotsToSite mirrors verified PNGs',async()=>{
 const png1=makeValidPng(0x31,2048);
 const png2=makeValidPng(0x32,2048);
 const badPng=Buffer.from('not-a-png-file-at-all');
 const sha1=sha256(png1);
 const sha2=sha256(png2);

 const existingManifest=Buffer.from(JSON.stringify({
  version:1,
  releaseTag:'lead-screenshots-2026-11',
  items:[{
   historyId:'20261128-001',
   sourceId:'lead-'+'1'.repeat(64),
   reportDay:'2026-11-28',
   url:'https://first.example/p1',
   assetName:'20261128-001-11111111.png',
   releaseTag:'lead-screenshots-2026-11',
   sha256:sha1,
   bytes:png1.length,
   capturedAt:'2026-11-28T02:00:00.000Z',
   capturedAtBeijing:'2026-11-28 10:00:00（北京时间 UTC+8）'
  }]
 }),'utf8');

 let uploadedManifestBody=null;
 let deletedAssetId=null;
 const upsertResult=await upsertScreenshotManifestAsset({
  repository:'wang10086-creator/fjd-brand-watch-',
  token:'ghs_test',
  releaseTag:'lead-screenshots-2026-11',
  entry:{
   historyId:'20261129-001',
   sourceId:'lead-'+'2'.repeat(64),
   reportDay:'2026-11-29',
   url:'https://second.example/p2',
   assetName:'20261129-001-22222222.png',
   sha256:sha2,
   bytes:png2.length,
   capturedAt:'2026-11-29T02:00:00.000Z'
  },
  fetcher:async(url,opts)=>{
   if(url.includes('/releases/tags/lead-screenshots-2026-11')){
    return new Response(JSON.stringify({
     upload_url:'https://uploads.github.com/repos/wang10086-creator/fjd-brand-watch-/releases/10/assets{?name,label}',
     assets:[{id:900,name:'manifest.json'}]
    }),{status:200});
   }
   if(url.endsWith('/releases/assets/900')&&opts.method==='GET'){
    return new Response(existingManifest,{status:200});
   }
   if(url.endsWith('/releases/assets/900')&&opts.method==='DELETE'){
    deletedAssetId=900;
    return new Response(null,{status:204});
   }
   if(url.startsWith('https://uploads.github.com/')&&url.includes('name=manifest.json')){
    uploadedManifestBody=JSON.parse(Buffer.from(opts.body).toString('utf8'));
    return new Response(JSON.stringify({id:901,name:'manifest.json'}),{status:201});
   }
   return new Response('',{status:500});
  }
 });
 assert.equal(deletedAssetId,900);
 assert.equal(upsertResult.count,2);
 assert.equal(uploadedManifestBody.items.length,2);
 assert.equal(uploadedManifestBody.items[0].historyId,'20261129-001');

 // Mirror releases into a temp _site dir: validates PNG magic, SHA-256, and skips corrupt/old assets
 const tmpSite=await mkdtemp(join(tmpdir(),'fjd-pages-shot-'));
 try{
  const fetcher=async(url)=>{
   if(url.includes('/releases?per_page=30')){
    return new Response(JSON.stringify([
     {
      tag_name:'mirror-storage-v1',
      assets:[{id:1,name:'fjd-abc.html',size:100,created_at:'2026-11-29T02:00:00Z'}]
     },
     {
      tag_name:'lead-screenshots-2026-11',
      assets:[
       {id:901,name:'manifest.json',size:500,created_at:'2026-11-29T02:01:00Z'},
       {id:101,name:'20261128-001-11111111.png',size:png1.length,created_at:'2026-11-28T02:00:00Z'},
       {id:102,name:'20261129-001-22222222.png',size:png2.length,created_at:'2026-11-29T02:00:00Z'},
       {id:103,name:'20261129-002-33333333.png',size:badPng.length,created_at:'2026-11-29T02:05:00Z'}
      ]
     },
     {
      tag_name:'lead-screenshots-2025-01',
      assets:[{id:201,name:'20250101-001-44444444.png',size:png1.length,created_at:'2025-01-01T02:00:00Z'}]
     }
    ]),{status:200});
   }
   if(url.endsWith('/releases/assets/901'))return new Response(JSON.stringify(uploadedManifestBody),{status:200});
   if(url.endsWith('/releases/assets/101'))return new Response(png1,{status:200});
   if(url.endsWith('/releases/assets/102'))return new Response(png2,{status:200});
   if(url.endsWith('/releases/assets/103'))return new Response(badPng,{status:200});
   return new Response('',{status:404});
  };
  const listed=await listLeadScreenshotAssets({
   repository:'wang10086-creator/fjd-brand-watch-',
   token:'ghs_test',
   fetcher,
   now:()=>Date.parse('2026-11-29T04:00:00Z')
  });
  assert.equal(listed.length,3); // expired 2025-01 skipped

  const mirrored=await mirrorLeadScreenshotsToSite({
   repository:'wang10086-creator/fjd-brand-watch-',
   token:'ghs_test',
   siteDir:tmpSite,
   fetcher,
   now:()=>Date.parse('2026-11-29T04:00:00Z')
  });
  assert.equal(mirrored.count,2); // corrupt asset 103 rejected!
  assert.equal(mirrored.bytes,png1.length+png2.length);
  const indexJson=JSON.parse(await readFile(join(tmpSite,'lead-screenshots','index.json'),'utf8'));
  assert.equal(indexJson.count,2);
  assert.equal(indexJson.items[0].path,'./files/20261129-001-22222222.png');
  assert.equal(indexJson.items[0].sourceId,'lead-'+'2'.repeat(64));
  const diskPng=await readFile(join(tmpSite,'lead-screenshots','files','20261129-001-22222222.png'));
  assert.deepEqual(diskPng,png2);
 }finally{
  await rm(tmpSite,{recursive:true,force:true});
 }
});

test('Feishu sidebar plugin field validation, multi-key exact matching, and non-overwrite protection',()=>{
 // Rejects wrong field type for 简要展示 (e.g., Hyperlink=15 instead of Attachment=17)
 const wrongType=resolveTableFields([
  {id:'fld1',name:'简要展示',type:15},
  {id:'fld2',name:'ID',type:1}
 ]);
 assert.equal(wrongType.valid,false);
 assert.deepEqual(wrongType.errors,['attachment-field-wrong-type']);

 const okFields=resolveTableFields([
  {id:'fld_att',name:'简要展示',type:17},
  {id:'fld_id',name:'ID',type:1},
  {id:'fld_src',name:'云端线索键',type:1},
  {id:'fld_url',name:'URL',type:15}
 ]);
 assert.equal(okFields.valid,true);
 assert.equal(okFields.attachmentFieldId,'fld_att');

 assert.equal(extractCellText([{type:'text',text:'20261129-001'}]),'20261129-001');
 assert.equal(extractCellUrl([{type:'url',link:'https://Example.COM/path/#frag',text:'查看'}]),'https://Example.COM/path/#frag');
 assert.equal(normalizeUrlForMatch('https://Example.COM:443/path/#frag'),'https://example.com/path');

 const manifestItems=[
  {historyId:'20261129-001',sourceId:'lead-'+'a'.repeat(64),url:'https://dealer.example/a',assetName:'20261129-001-aaaa1111.png',path:'./files/20261129-001-aaaa1111.png',capturedAt:'2026-11-29T02:00:00Z'},
  {historyId:'20261129-002',sourceId:'',url:'https://dealer.example/b',assetName:'20261129-002-bbbb2222.png',path:'./files/20261129-002-bbbb2222.png',capturedAt:'2026-11-29T02:01:00Z'},
  {historyId:'20261129-003',sourceId:'lead-'+'c'.repeat(64),url:'https://dealer.example/unique-url',assetName:'20261129-003-cccc3333.png',path:'./files/20261129-003-cccc3333.png',capturedAt:'2026-11-29T02:02:00Z'},
  // Two distinct leads sharing an ambiguous URL -> must NOT fuzzy-match by URL!
  {historyId:'20261129-004',sourceId:'lead-'+'d'.repeat(64),url:'https://shared.example/home',assetName:'20261129-004-dddd4444.png',path:'./files/20261129-004-dddd4444.png',capturedAt:'2026-11-29T02:03:00Z'},
  {historyId:'20261129-005',sourceId:'lead-'+'e'.repeat(64),url:'https://shared.example/home',assetName:'20261129-005-eeee5555.png',path:'./files/20261129-005-eeee5555.png',capturedAt:'2026-11-29T02:04:00Z'}
 ];

 const rows=[
  {recordId:'rec1',historyId:'20261129-001',sourceId:'lead-'+'a'.repeat(64),url:'https://dealer.example/a',hasAttachment:false},
  {recordId:'rec2',historyId:'20261129-002',sourceId:'',url:'https://other.example',hasAttachment:false},
  {recordId:'rec3',historyId:'',sourceId:'',url:'https://DEALER.EXAMPLE/unique-url/#top',hasAttachment:false},
  {recordId:'rec4',historyId:'',sourceId:'',url:'https://shared.example/home',hasAttachment:false},
  {recordId:'rec5',historyId:'20261129-001',sourceId:'lead-'+'a'.repeat(64),url:'https://dealer.example/a',hasAttachment:true}
 ];

 const res=matchRowsToScreenshots({rows,manifestItems,includeNonEmpty:false});
 assert.equal(res.alreadyFilled.length,1);
 assert.equal(res.alreadyFilled[0].recordId,'rec5');
 assert.equal(res.matched.length,3);
 assert.equal(res.matched[0].matchedBy,'sourceId');
 assert.equal(res.matched[1].matchedBy,'historyId');
 assert.equal(res.matched[2].matchedBy,'url');
 assert.equal(res.unmatched.length,1);
 assert.equal(res.unmatched[0].recordId,'rec4'); // ambiguous URL refused!
});

test('uploadMatchedAttachments enforces sequential upload, PNG/SHA integrity, race-safe skip, readback verify, cancellation, and zero token leakage',async()=>{
 const pngOk=new Uint8Array(makeValidPng(0x55,2048));
 const pngOkSha=sha256(Buffer.from(pngOk));
 const badBytes=new Uint8Array([1,2,3,4,5]);
 assert.equal(isPngBytes(pngOk),true);
 assert.equal(isPngBytes(badBytes),false);
 assert.equal(detectAllowedImageType(pngOk),'image/png');
 assert.equal(detectAllowedImageType(new Uint8Array([0xff,0xd8,0xff,0xe0,...new Array(40).fill(0)])),'image/jpeg');

 const cellStore=new Map([
  ['rec_race',[{token:'tok_manual_existing',name:'manual.png',size:500,type:'image/png',timeStamp:1}]]
 ]);
 let inFlightUploads=0;
 let maxConcurrentUploads=0;
 let cancelFlag=false;

 const items=[
  {recordId:'rec_ok',historyId:'20261129-001',screenshot:{assetName:'20261129-001-11111111.png',path:'./files/ok.png',sha256:pngOkSha}},
  {recordId:'rec_race',historyId:'20261129-002',screenshot:{assetName:'20261129-002-22222222.png',path:'./files/ok.png',sha256:pngOkSha}},
  {recordId:'rec_bad_sha',historyId:'20261129-003',screenshot:{assetName:'20261129-003-33333333.png',path:'./files/ok.png',sha256:'0'.repeat(64)}},
  {recordId:'rec_unconfirmed',historyId:'20261129-004',screenshot:{assetName:'20261129-004-44444444.png',path:'./files/ok.png',sha256:pngOkSha}},
  {recordId:'rec_cancelled',historyId:'20261129-005',screenshot:{assetName:'20261129-005-55555555.png',path:'./files/ok.png',sha256:pngOkSha}}
 ];

 const summary=await uploadMatchedAttachments({
  items,
  includeNonEmpty:false,
  fetchPng:async()=>pngOk,
  sha256Hex:async b=>sha256(Buffer.from(b)),
  createFile:(bytes,name,type)=>({bytes,name,size:bytes.length,type}),
  uploadFile:async(file)=>{
   inFlightUploads++;
   if(inFlightUploads>maxConcurrentUploads)maxConcurrentUploads=inFlightUploads;
   await new Promise(r=>setTimeout(r,5));
   inFlightUploads--;
   return `secret_feishu_token_${file.name}`;
  },
  setCellValue:async(recordId,val)=>{
   if(recordId!=='rec_unconfirmed'){
    cellStore.set(recordId,val);
   }
  },
  verifyCellValue:async(recordId)=>cellStore.get(recordId)||null,
  isCancelled:()=>cancelFlag,
  onProgress:({entry})=>{
   if(entry.recordId==='rec_unconfirmed')cancelFlag=true;
  }
 });

 assert.equal(maxConcurrentUploads,1);
 assert.equal(summary.verified,1);
 assert.equal(summary.skipped,1);
 assert.equal(summary.failed,1);
 assert.equal(summary.unconfirmed,1);
 assert.equal(summary.cancelled,true);
 assert.equal(summary.attempted,4);
 assert.equal(summary.results[0].status,'verified');
 assert.equal(summary.results[1].status,'skipped-existing-attachment');
 assert.equal(summary.results[2].errorCode,'png-sha256-mismatch');
 assert.equal(summary.results[3].status,'unconfirmed');
 // Raw Feishu tokens must NEVER appear in the sanitized UI receipt
 assert.doesNotMatch(JSON.stringify(summary),/secret_feishu_token_/);
});

test('publishSource excludes plugin node_modules symlinks and workflows wire plugin build cleanly',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fjd-plugin-pub-'));
 try{
  const src=join(dir,'src'),out=join(dir,'out');
  await mkdir(join(src,'tools','feishu-attachment-plugin','node_modules','.bin'),{recursive:true});
  await writeFile(join(src,'tools','feishu-attachment-plugin','index.html'),'<html></html>');
  await writeFile(join(src,'tools','feishu-attachment-plugin','node_modules','target.js'),'// bin');
  await symlink('../target.js',join(src,'tools','feishu-attachment-plugin','node_modules','.bin','esbuild'));
  await cp(src,out,{recursive:true,filter:publishSource});
  const html=await readFile(join(out,'tools','feishu-attachment-plugin','index.html'),'utf8');
  assert.equal(html,'<html></html>');
 }finally{
  await rm(dir,{recursive:true,force:true});
 }

 const pagesYml=await readFile(new URL('../.github/workflows/fjd-pages.yml',import.meta.url),'utf8');
 const verifyYml=await readFile(new URL('../.github/workflows/verify.yml',import.meta.url),'utf8');
 assert.match(pagesYml,/tools\/feishu-attachment-plugin\/build\.mjs/);
 assert.match(pagesYml,/feishu-attachment-plugin\/app\.bundle\.js/);
 assert.match(pagesYml,/verify-published-snapshot\.mjs/);
 assert.match(verifyYml,/tools\/feishu-attachment-plugin\/build\.mjs/);
});

test('existing-attachment policy supports skip (default), append (preserving prior attachments with readback guard), and replace',async()=>{
 assert.equal(resolveExistingPolicy({includeNonEmpty:false}),'skip');
 assert.equal(resolveExistingPolicy({includeNonEmpty:false,existingPolicy:'replace'}),'skip');
 assert.equal(resolveExistingPolicy({includeNonEmpty:true}),'append');
 assert.equal(resolveExistingPolicy({includeNonEmpty:true,existingPolicy:'append'}),'append');
 assert.equal(resolveExistingPolicy({includeNonEmpty:true,existingPolicy:'replace'}),'replace');

 const oldAtt={token:'tok_old_1',name:'old.png',size:1234,type:'image/png',timeStamp:100};
 const newAtt={token:'tok_new_2',name:'new.png',size:2048,type:'image/png',timeStamp:200};
 const skipPlan=buildNextAttachmentList({existing:[oldAtt],added:newAtt,existingPolicy:'skip'});
 assert.equal(skipPlan.skip,true);
 const appendPlan=buildNextAttachmentList({existing:[oldAtt],added:newAtt,existingPolicy:'append'});
 assert.equal(appendPlan.skip,false);
 assert.equal(appendPlan.preservedCount,1);
 assert.deepEqual(appendPlan.attachments,[oldAtt,newAtt]);
 const replacePlan=buildNextAttachmentList({existing:[oldAtt],added:newAtt,existingPolicy:'replace'});
 assert.equal(replacePlan.skip,false);
 assert.equal(replacePlan.preservedCount,0);
 assert.deepEqual(replacePlan.attachments,[newAtt]);

 const pngOk=new Uint8Array(makeValidPng(0x66,2048));
 const pngSha=sha256(Buffer.from(pngOk));
 const item={recordId:'rec_existing',historyId:'20261129-001',screenshot:{assetName:'20261129-001-66666666.png',path:'./files/ok.png',sha256:pngSha}};

 // 1. Append preserves prior attachment and verifies both old + new tokens on readback
 const appendStore=new Map([['rec_existing',[oldAtt]]]);
 const appendSummary=await uploadMatchedAttachments({
  items:[item],
  includeNonEmpty:true,
  existingPolicy:'append',
  fetchPng:async()=>pngOk,
  sha256Hex:async b=>sha256(Buffer.from(b)),
  createFile:(bytes,name,type)=>({bytes,name,size:bytes.length,type}),
  uploadFile:async()=>'tok_new_append',
  setCellValue:async(id,val)=>appendStore.set(id,val),
  verifyCellValue:async(id)=>appendStore.get(id)||[]
 });
 assert.equal(appendSummary.existingPolicy,'append');
 assert.equal(appendSummary.verified,1);
 assert.equal(appendSummary.results[0].preservedCount,1);
 assert.equal(appendStore.get('rec_existing').length,2);
 assert.equal(appendStore.get('rec_existing')[0].token,'tok_old_1');
 assert.equal(appendStore.get('rec_existing')[1].token,'tok_new_append');

 // 2. Append fails closed as unconfirmed if readback shows an old attachment disappeared
 const lossySummary=await uploadMatchedAttachments({
  items:[item],
  includeNonEmpty:true,
  existingPolicy:'append',
  fetchPng:async()=>pngOk,
  sha256Hex:async b=>sha256(Buffer.from(b)),
  createFile:(bytes,name,type)=>({bytes,name,size:bytes.length,type}),
  uploadFile:async()=>'tok_new_lossy',
  setCellValue:async()=>{},
  verifyCellValue:(() => {
   let reads=0;
   return async()=>reads++===0?[oldAtt]:[{token:'tok_new_lossy',name:'20261129-001.png',size:2048,type:'image/png',timeStamp:300}];
  })()
 });
 assert.equal(lossySummary.verified,0);
 assert.equal(lossySummary.unconfirmed,1);
 assert.equal(lossySummary.results[0].errorCode,'readback-existing-attachment-lost');

 // 3. Replace writes only the new attachment
 const replaceStore=new Map([['rec_existing',[oldAtt]]]);
 const replaceSummary=await uploadMatchedAttachments({
  items:[item],
  includeNonEmpty:true,
  existingPolicy:'replace',
  fetchPng:async()=>pngOk,
  sha256Hex:async b=>sha256(Buffer.from(b)),
  createFile:(bytes,name,type)=>({bytes,name,size:bytes.length,type}),
  uploadFile:async()=>'tok_new_replace',
  setCellValue:async(id,val)=>replaceStore.set(id,val),
  verifyCellValue:async(id)=>replaceStore.get(id)||[]
 });
 assert.equal(replaceSummary.existingPolicy,'replace');
 assert.equal(replaceSummary.verified,1);
 assert.equal(replaceSummary.results[0].preservedCount,0);
 assert.equal(replaceStore.get('rec_existing').length,1);
 assert.equal(replaceStore.get('rec_existing')[0].token,'tok_new_replace');

 // 4. Plugin HTML exposes default-checked append radio and replace radio
 const html=await readFile(new URL('../tools/feishu-attachment-plugin/index.html',import.meta.url),'utf8');
 assert.match(html,/name="existing-policy" value="append" checked/);
 assert.match(html,/name="existing-policy" value="replace"/);
});

