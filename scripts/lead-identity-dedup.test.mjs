import test from 'node:test';
import assert from 'node:assert/strict';
import {listingIdentity,buildListingIdentityIndex,canonicalizeIncomingRows} from '../lead-identity.js';
import {canonical,mergeRows,enrichLead,defaults} from '../model.js';
import {initMonitor,observe} from '../monitor.js';
import {classifyListingUrl} from '../search-links.js';
import {initialState,scan} from '../cloud/scan.mjs';
import {createEmptyDownstreamState,ensureVersionState} from '../cloud/downstream-state.mjs';
import {indexExistingTableRows,deduplicateLead,runTableEntryStage,createStateHistoryIdAllocator} from '../cloud/downstream-table.mjs';
import {stableLeadKey} from '../cloud/downstream-source.mjs';

test('listingIdentity maps cross-locale, mobile, tracking-param, and Landwirt PDF variants to stable IDs without false positives',()=>{
 // Landwirt 2026-12-08 incident reproductions (6535454, 6535451, 3744910)
 assert.equal(listingIdentity('https://www.landwirt.com/fr/detail/svea-sveaverken-f200-6535454'),'landwirt.com:6535454');
 assert.equal(listingIdentity('https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454'),'landwirt.com:6535454');
 assert.equal(listingIdentity('https://www.landwirt.com/en/detail/svea-sveaverken-f200-max-6535451'),'landwirt.com:6535451');
 assert.equal(listingIdentity('https://www.landwirt.com/cs/detail/svea-sveaverken-f200-max-6535451'),'landwirt.com:6535451');
 assert.equal(listingIdentity('https://www.landwirt.com/it/detail/sonstige-sveaverken-f-100-lenksystem-3744910'),'landwirt.com:3744910');
 assert.equal(listingIdentity('https://www.landwirt.com/sr/detail/sonstige-sveaverken-f-100-lenksystem-3744910'),'landwirt.com:3744910');
 assert.equal(listingIdentity('https://landwirt.com/detail/sonstige-sveaverken-f-100-lenksystem-3744910'),'landwirt.com:3744910');
 assert.equal(listingIdentity('https://static.landwirt.com/3514/3744910/lw3744910_de.pdf?timestamp=1787488200'),'landwirt.com:3744910');
 assert.notEqual(listingIdentity('https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454'),listingIdentity('https://www.landwirt.com/en/detail/svea-sveaverken-f200-max-6535451'));

 // OLX mobile vs desktop, /uk/ locale prefix, tracking query params, case-sensitive base62 IDs, country isolation
 assert.equal(
  listingIdentity('https://m.olx.ua/d/uk/obyavlenie/portativna-elektrostantsya-fjdynamics-mp2000-IDZ6z5Q.html'),
  listingIdentity('https://www.olx.ua/d/obyavlenie/portativna-elektrostantsya-fjdynamics-mp2000-IDZ6z5Q.html?reason=ip%7Clister')
 );
 assert.notEqual(
  listingIdentity('https://m.olx.ua/d/uk/obyavlenie/portativna-elektrostantsya-fjdynamics-mp2000-IDZ6z5Q.html'),
  listingIdentity('https://www.olx.ua/d/obyavlenie/fjdynamics-powersec-mp2000-portable-power-station-ID10XvB0.html')
 );
 assert.notEqual(
  listingIdentity('https://www.olx.ua/d/obyavlenie/item-IDAbC12.html'),
  listingIdentity('https://www.olx.pl/d/oferta/item-IDAbC12.html')
 );
 assert.notEqual(
  listingIdentity('https://www.olx.ua/d/obyavlenie/item-IDAbC12.html'),
  listingIdentity('https://www.olx.ua/d/obyavlenie/item-idabc12.html')
 );

 // IndiaMART, Agroline, Tradera (distinct auction IDs under same category stay distinct), Tmall skuId
 assert.equal(
  listingIdentity('https://www.indiamart.com/proddetail/velodyne-2858288623448.html'),
  listingIdentity('https://m.indiamart.com/proddetail/velodyne-2858288623448.html')
 );
 assert.equal(
  listingIdentity('https://agroline.com/-/sale/GPS-land-leveling-systems/DINAMICA--25042422203266062800'),
  listingIdentity('https://de.agroline.com/-/sale/GPS-land-leveling-systems/DINAMICA--25042422203266062800?amp%3BopenMessageFormType=list_send_message_button')
 );
 assert.equal(
  listingIdentity('https://www.tradera.com/da/item/344622/741080882/fj-dynamics-2000w'),
  listingIdentity('https://www.tradera.com/item/344622/741080882/fj-dynamics-2000w')
 );
 assert.notEqual(
  listingIdentity('https://www.tradera.com/da/item/344622/741080882/fj-dynamics-2000w'),
  listingIdentity('https://www.tradera.com/item/344622/750961909/fj-dynamics-2000w')
 );
 assert.notEqual(
  listingIdentity('https://detail.tmall.com/item.htm?id=12345678&skuId=111'),
  listingIdentity('https://detail.tmall.com/item.htm?id=12345678&skuId=222')
 );
 assert.equal(
  listingIdentity('https://detail.tmall.com/item.htm?id=12345678&skuId=111'),
  listingIdentity('https://detail.m.tmall.com/item.htm?id=12345678&skuId=111')
 );

 // Generic dealer URLs without verified listing IDs stay null (zero false-positive merges)
 assert.equal(listingIdentity('https://dealer.example/products/fjd-at2'),null);
});

test('search-links classifies Landwirt static PDF brochures and Bazar.bg / SS.lv category feeds while keeping real details',()=>{
 assert.equal(classifyListingUrl('https://static.landwirt.com/3514/3744910/lw3744910_de.pdf?timestamp=1787488200','Sonstige Sveaverken F 100'),'landwirt-static-pdf-brochure');
 assert.equal(classifyListingUrl('https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454','SVEA Sveaverken F200'),null);
 assert.equal(classifyListingUrl('https://bazar.bg/obiavi/spetsializirana-tehnika?kv=455&page=17','Bazar'),'bazar-category-list');
 assert.equal(classifyListingUrl('https://bazar.bg/obiava-45123456/fjdynamics-at2','FJDynamics AT2'),null);
 assert.equal(classifyListingUrl('https://m.ss.lv/ru/agriculture/agricultural-machinery/today-5/page113.html','SS'),'ss-category-list');
 assert.equal(classifyListingUrl('https://m.ss.lv/ru/agriculture/agricultural-machinery/today-2/sell/fDgTeF4SFVMFfDgQeF4S.html','SS'),'ss-category-list');
 assert.equal(classifyListingUrl('https://www.ss.lv/msg/ru/agriculture/agricultural-machinery/abc123def.html','FJDynamics AT2'),null);
});

test('observe() and mergeRows() collapse cross-locale/PDF/mobile variants onto existing anchor while preserving review history and historic keys',()=>{
 const originalUrl='https://www.landwirt.com/fr/detail/svea-sveaverken-f200-6535454';
 const originalPdfAnchorUrl='https://www.landwirt.com/it/detail/sonstige-sveaverken-f-100-lenksystem-3744910';
 const existing=[
  enrichLead({id:'orig-1',url:originalUrl,title:'SVEA Sveaverken F200',platform:'landwirt',country:'AT',status:'reviewing',reviewedAt:'2026-10-20T05:00:00Z',note:'已核实并跟进',firstSeen:'2026-10-18T02:00:00Z',checkedAt:'2026-10-18T02:00:00Z'}),
  enrichLead({id:'orig-2',url:originalPdfAnchorUrl,title:'Altro sistema di sterzo Sveaverken F 100',platform:'landwirt',country:'IT',status:'pending',firstSeen:'2026-10-18T02:00:00Z',checkedAt:'2026-10-18T02:00:00Z'})
 ];
 const m=initMonitor(null,existing,'2026-10-18T02:00:00Z');
 const incoming=[
  enrichLead({url:'https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454',title:'SVEA Sveaverken F200',platform:'landwirt',country:'DE',checkedAt:'2026-12-08T01:00:00Z'}),
  enrichLead({url:'https://static.landwirt.com/3514/3744910/lw3744910_de.pdf?timestamp=1787488200',title:'Sonstige Sveaverken F 100 Lenksystem',platform:'landwirt',country:'DE',checkedAt:'2026-12-08T01:00:00Z'}),
  enrichLead({url:'https://www.olx.ua/d/obyavlenie/elektro-generator-fjd-x2800ie-IDX0Wf7.html',title:'FJD X2800iE',platform:'olx-ua',country:'UA',checkedAt:'2026-12-08T01:00:00Z'}),
  enrichLead({url:'https://m.olx.ua/d/uk/obyavlenie/elektro-generator-fjd-x2800ie-IDX0Wf7.html',title:'FJD X2800iE',platform:'olx-ua',country:'UA',checkedAt:'2026-12-08T01:00:00Z'})
 ];

 const canonicalized=canonicalizeIncomingRows(incoming,existing,m.known,canonical);
 assert.equal(canonicalized.length,3);
 assert.equal(canonicalized[0].url,originalUrl);
 assert.equal(canonicalized[1].url,originalPdfAnchorUrl);
 // Same-batch mobile+desktop OLX prefers desktop URL
 assert.equal(canonicalized[2].url,'https://www.olx.ua/d/obyavlenie/elektro-generator-fjd-x2800ie-IDX0Wf7.html');

 // Even calling observe() + mergeRows() directly on raw incoming rows must NOT emit new duplicates
 const events=observe(m,incoming,existing,{at:'2026-12-08T01:00:00Z',runId:'run-1',reportDay:'2026-12-08'});
 assert.equal(events.filter(e=>e.isNew).length,1,'only the genuinely new OLX listing should be new');
 assert.equal(events.filter(e=>!e.isNew).length,2,'both Landwirt variants must collapse into repeat observations');
 assert.equal(events[0].key,canonical(originalUrl));
 assert.equal(events[1].key,canonical(originalPdfAnchorUrl));

 const merged=mergeRows(existing,incoming);
 assert.equal(merged.length,3,'total rows must be 2 original + 1 genuinely new OLX');
 const keptF200=merged.find(r=>r.id==='orig-1');
 assert.equal(keptF200.url,originalUrl);
 assert.equal(keptF200.status,'reviewing');
 assert.equal(keptF200.note,'已核实并跟进');
 assert.ok((keptF200.alternateUrls||[]).includes('https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454'));
});

test('buildListingIdentityIndex prefers non-PDF HTML and reviewed historical anchors when legacy duplicates already exist',()=>{
 const legacyDupes=[
  {url:'https://static.landwirt.com/3514/3744910/lw3744910_de.pdf?timestamp=1',firstSeen:'2026-10-10T00:00:00Z'},
  {url:'https://www.landwirt.com/sr/detail/sonstige-sveaverken-f-100-lenksystem-3744910',firstSeen:'2026-11-30T00:00:00Z',status:'reviewing',reviewedAt:'2026-12-01T00:00:00Z'},
  {url:'https://www.landwirt.com/it/detail/sonstige-sveaverken-f-100-lenksystem-3744910',firstSeen:'2026-10-18T00:00:00Z',status:'pending'}
 ];
 const idx=buildListingIdentityIndex(legacyDupes,{},canonical);
 assert.equal(idx.get('landwirt.com:3744910').url,'https://www.landwirt.com/sr/detail/sonstige-sveaverken-f-100-lenksystem-3744910');
});

test('scan() does not add Landwirt locale/PDF duplicates of existing rows and ingests only genuinely new listings',async()=>{
 const state=await initialState();
 const existingUrl='https://www.landwirt.com/fr/detail/svea-sveaverken-f200-6535454';
 state.rows=[enrichLead({url:existingUrl,title:'SVEA Sveaverken F200',platform:'landwirt',country:'DE',firstSeen:'2026-10-18T01:00:00Z',checkedAt:'2026-10-18T01:00:00Z'})];
 state.monitor=initMonitor(null,state.rows,'2026-10-18T01:00:00Z');
 state.config={...defaults,regions:['DE'],platforms:['landwirt']};
 state.selectedBrandIds=[];
 state.customAliases=['Sveaverken'];
 const run=await scan(state,{
  budget:1,
  wait:async()=>{},
  imageVerifier:async()=>{},
  marketProcessor:{expand:async results=>({results,discovery:{applied:false}})},
  fetcher:async()=>({
   ok:true,
   json:async()=>({
    results:[
     {url:'https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454',title:'SVEA Sveaverken F200',content:'Sveaverken F200'},
     {url:'https://static.landwirt.com/3514/6535454/lw6535454_de.pdf?timestamp=123',title:'SVEA Sveaverken F200',content:'Sveaverken F200'},
     {url:'https://www.landwirt.com/de/detail/svea-sveaverken-f300-9999999',title:'SVEA Sveaverken F300',content:'Sveaverken F300'}
    ]
   })
  })
 });
 assert.equal(run.added,1);
 assert.equal(state.rows.length,2);
 assert.ok(state.rows.some(r=>r.url===existingUrl));
 assert.ok(state.rows.some(r=>r.url==='https://www.landwirt.com/de/detail/svea-sveaverken-f300-9999999'));
});

test('downstream Stage 1 deduplicates cross-variant URLs via existing Feishu table index, encrypted state, pre-cycle ledger, and same-batch dedup',async()=>{
 const state=createEmptyDownstreamState();
 const checksum1='a'.repeat(64);
 const v1=ensureVersionState(state,{report_day:'2026-12-08',formalChecksum:checksum1});
 const oldOlx='https://m.olx.ua/d/uk/obyavlenie/portativna-elektrostantsya-fjdynamics-mp2000-IDZ6z5Q.html';
 const oldOlxKey=stableLeadKey(oldOlx);
 v1.tableEntry.items[oldOlxKey.source_id]={
  source_id:oldOlxKey.source_id,
  canonicalUrlHash:oldOlxKey.canonicalUrlHash,
  actualUrlHash:oldOlxKey.actualUrlHash,
  status:'verified',
  record_id:'recOlx1',
  history_id:'20261208-005',
  lastPayload:{url:oldOlx}
 };

 // 1. State-level dedup catches desktop variant of already-verified mobile OLX ad (deriving listingIdentity from lastPayload.url!)
 const desktopOlx='https://www.olx.ua/d/obyavlenie/portativna-elektrostantsya-fjdynamics-mp2000-IDZ6z5Q.html?reason=ip%7Clister';
 const dedupState=deduplicateLead({lead:{url:desktopOlx,...stableLeadKey(desktopOlx)},state});
 assert.equal(dedupState.status,'duplicate-existing');
 assert.equal(dedupState.matchedBy,'state:listing-identity');
 assert.equal(dedupState.record_id,'recOlx1');

 // 2. External Feishu index dedup catches locale variant of Oct 18 Landwirt listing
 const existingIndex=indexExistingTableRows([
  {record_id:'recLw1',history_id:'20261018-009',source_id:'lead-old',url:'https://www.landwirt.com/fr/detail/svea-sveaverken-f200-6535454'}
 ]);
 const enLandwirt='https://www.landwirt.com/en/detail/svea-sveaverken-f200-6535454';
 const dedupExt=deduplicateLead({lead:{url:enLandwirt,...stableLeadKey(enLandwirt)},state,existingIndex});
 assert.equal(dedupExt.status,'duplicate-existing');
 assert.equal(dedupExt.matchedBy,'listing-identity');
 assert.equal(dedupExt.record_id,'recLw1');

 // 3. runTableEntryStage pre-cycle ledger dedup + same-batch dedup block duplicates even without external Feishu readback
 const checksum2='b'.repeat(64);
 const v2=ensureVersionState(state,{report_day:'2026-12-09',formalChecksum:checksum2});
 const dupLeadUrl='https://www.landwirt.com/cs/detail/svea-sveaverken-f200-max-6535451';
 const freshDesktop='https://www.olx.ua/d/obyavlenie/fjd-new-IDNew99.html';
 const freshMobile='https://m.olx.ua/d/uk/obyavlenie/fjd-new-IDNew99.html';
 const dupKey=stableLeadKey(dupLeadUrl);
 const freshDKey=stableLeadKey(freshDesktop);
 const freshMKey=stableLeadKey(freshMobile);
 const ledgerRowsByKey=new Map([
  [canonical('https://www.landwirt.com/en/detail/svea-sveaverken-f200-max-6535451'),{url:'https://www.landwirt.com/en/detail/svea-sveaverken-f200-max-6535451',firstSeen:'2026-10-18T02:00:00Z',platform:'landwirt',title:'SVEA F200 Max',history_id:'20261018-011'}],
  [freshDKey.canonicalUrl,{url:freshDesktop,firstSeen:'2026-12-09T00:10:00Z',checkedAt:'2026-12-09T00:10:00Z',platform:'olx-ua',title:'FJD New',country:'UA',priority:'low',urlCheck:{current:{status:'normal',at:'2026-12-09T00:10:00Z'}}}],
  [freshMKey.canonicalUrl,{url:freshMobile,firstSeen:'2026-12-09T00:15:00Z',checkedAt:'2026-12-09T00:15:00Z',platform:'olx-ua',title:'FJD New',country:'UA',priority:'low',urlCheck:{current:{status:'normal',at:'2026-12-09T00:15:00Z'}}}]
 ]);
 const dispatched=[];
 const result=await runTableEntryStage({
  source:{
   report_day:'2026-12-09',
   formalChecksum:checksum2,
   cycle:{startAt:'2026-12-08T18:00:00+08:00',cutoffAt:'2026-12-09T09:20:00+08:00'},
   leads:[
    {kind:'new',url:dupLeadUrl,title:'SVEA F200 Max',platform:'landwirt',priority:'low',...dupKey},
    {kind:'new',url:freshDesktop,title:'FJD New',platform:'olx-ua',priority:'low',...freshDKey},
    {kind:'new',url:freshMobile,title:'FJD New',platform:'olx-ua',priority:'low',...freshMKey}
   ]
  },
  state,
  versionState:v2,
  ledgerRowsByKey,
  allocateHistoryId:createStateHistoryIdAllocator({state}),
  webhookUrl:'https://fjdynamics.feishu.cn/base/workflow/webhook/event/testHook123',
  fetcher:async(_u,opts)=>{dispatched.push(JSON.parse(opts.body));return {ok:true,status:200,json:async()=>({code:0})};},
  maxLiveWrites:5
 });
 assert.equal(dispatched.length,1,'only ONE copy of fresh OLX listing should be dispatched; pre-cycle Landwirt and same-batch OLX variant must be deduplicated');
 assert.equal(dispatched[0].url,freshDesktop);
 assert.equal(v2.tableEntry.items[dupKey.source_id].matchedBy,'ledger:listing-identity');
 assert.equal(v2.tableEntry.items[freshMKey.source_id].matchedBy,'batch:listing-identity');
 assert.equal(v2.tableEntry.items[freshDKey.source_id].listingIdentity,'olx.ua:IDNew99');
 assert.equal(result.liveWrites,1);
});
