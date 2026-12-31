# Architecture and regression record

## 2026-10-22 — correct notification scope

The earlier interpretation disabled daily group delivery too broadly. Restore
feishuNotifications=true and the daily group receipt card. Only the separate
initial-review-to-Base workflow has no message node. Existing daily schedule,
webhook, report checksums and sending receipts are unchanged. Keep the private
Base outbox and OIM-0001 exclusion. The live endpoint remains unconfigured.


## 2026-10-22 — initial review to Feishu Base, notifications disabled

The existing encrypted browser migration/review flow now queues only evidenced
initial-to-IP suspected transitions in the original private vault. New review IDs
are compared before migration; ordinary search results and unchanged historic
cloud reviews never become table writes. The backend reads a separate Actions
secret, FEISHU_BASE_REVIEW_WEBHOOK; no live endpoint is in browser code or logs.
The workflow contract and setup are in docs/feishu-initial-review.md.

Persist sending state before POST; a rejected checkpoint blocks dispatch. Record
workflow acceptance separately from actual row-write confirmation. Lost responses,
5xx and interrupted sends remain uncertain for manual table verification; bounded
429 retries cool down. Duplicate events and concurrent same-source requests are
suppressed. Stable source IDs hash the canonical URL rather than per-device IDs.
Search market is never presented as evidenced operator location. Public status
contains aggregate counts, never payloads or private review bases.

The user's latest instruction disables group notifications in config, including
format tests. Old push receipts stay intact; a newly archived formal report can be
published with an explicit disabled-notification receipt and no fabricated send.
The queue has no extra scheduler and runs through the existing serialized jobs.
The workbench's delivery card displays table acceptance and pending checks.

Regression covers transition filtering, stable IDs, source completeness, privacy,
save-before-send, duplicates, unknown receipts, throttling, notification suppression
and immutable archive-only publication. Production endpoint configuration and a
real workbench-to-table write remain separate verification steps.

## Data flow and compatibility boundaries
- Browser: app.js -> model/buildPlans -> search-engine -> monitor observation/review
  ledger -> report-chain immutable events -> storage IndexedDB/task journal.
- Cloud: workflow -> runner -> scan -> same monitor/report modules -> github-store
  atomic encrypted/private and whitelisted/public checkpoints on data-cloud.
- Browser migration uploads encrypted inbox objects. Cloud merges existing reviews
  and immutable events, never treating an uploaded public copy as a new discovery.
- reportOverviews computes the current per-day cohort separately from immutable
  update events. Notion overview is mutable; event history and checksums remain.
- delivery.py drives Notion and Feishu independently; acknowledged receipts gate
  success. Feishu stores send intent before POST; ambiguous responses must not be
  blindly repeated (custom webhooks have no delivery lookup/idempotency API).
- Daily report cohort is unique newly found/changed pages on the selected Beijing
  date. Its pending count must equal the pending + investigating rows in that
  same dated cohort, not a three-row sample or all-time unresolved records.
- October 12 deletion tombstones, legacy null configuration normalization, and
  no-credential public reads are permanent regression constraints.

## 2026-10-16 implemented changes
1. Public evidence page and complete per-day case list; retain original URLs and
   exact historical queries, provide shorter public search alternatives. Login or
   access control on third-party pages cannot be guaranteed removable.
2. Fixed 10:30 Beijing brief from persisted data, independent of scan completion;
   subsequent scans/reviews update the same day without a second routine brief.
   Retry definite failures; expose ambiguous send receipts for manual verification.
3. Remove risk ratings from user-visible views, reports, cards and exports. Keep
   legacy data fields only where needed to verify historical event checksums.
4. Review outcomes and company/brand filters derive from existing rows. Unknown
   ownership remains unknown; spreadsheet regions are explicitly archive groups.
5. Group platform observations by actual index execution status; batch retry uses
   the existing browser pipeline and merge/archive path, not a second search engine.
6. ISO countries/territories + documented platforms; country availability does not
   assert local shipping, a native API connection, or full product coverage.

## Required verification
- npm test; python3 -m unittest discover -s cloud -p 'test_*.py'
- Conflict retries/atomic persistence; ambiguous webhook receipt; delayed digest;
  duplicate archive delivery; stale-browser merge; deleted-date restoration.
- Counts and links agree for every retained report day; no risk rating in output.
- Browser: inbox -> configuration -> operations, review save, filters, grouped
  retry/stop/resume, evidence view without credentials, desktop and narrow viewport.
- Real cloud sync and Notion read-back; document observed external access limits.

## Product references
- https://www.redpoints.com/blog/anti-fraud-dashboards/ : separate overview and detail.
- https://corsearch.com/brand-protection-solutions : case workflow and human review.
These inform layout and workflow only; no proprietary implementation is copied.

## Verification results before publication
- 91 Node tests, 24 Python tests passed (including atomic 409 conflict recovery).
- Chromium: legacy null config recovery; repeated inbox/config navigation; four
  grouped retry requests with a first 403, resume without skipping remaining items;
  required review evidence, saved review after reload, brand-family display.
- Public evidence: no credentials, anonymous API 403 fallback, deleted-day and
  unsafe URL rejection. Desktop and 390 px viewport exercised.
- Chart label glyph regression added after detecting missing characters in the
  old subset font; new font rendered and visually inspected.
- CI workflow verify.yml runs Node/Python regression on main changes and PRs.
- Browser scripts run against TEST_BASE_URL; only mocked calls in controls tests.
  External original-page 403/login remains dependent on the third-party site.
- Manual search remains browser-local; archive submission requires the previously
  configured session credentials. No test credentials or internal notes published.

## Post-publication cloud verification and source fallback
- Real sync 38885602121 completed and Notion read-back confirmed full cohorts:
  Oct 13: 43; Oct 14: 34 (33 pending); Oct 15: 7; Oct 16: 23. A legacy Oct 13
  initial 22-row snapshot was labelled/folded; its historical chain was retained.
- Independent desktop/mobile public reads each loaded 159 rows and five review
  events. The retired Oct 12 date remained absent.
- Run 38886408056 persisted and archived successfully, but its eight attempted
  searches failed: primary access was restricted and RSS results were off-site.
  Workflow completion is therefore distinct from search success.
- Added a third, normal public HTML index after primary/RSS failure. It rejects
  challenges, unexpected HTML and off-site results; brand/context normalization
  remains in the shared scan path. Independent source cooldowns are respected.
  Source failures and provenance remain in the run history. No login or challenge
  bypass is implemented. Browser search and its permission model are unchanged.
- Added seven regression cases for HTML parsing, source fallback, domain checks,
  throttling and cancellation. All 98 Node and 24 Python tests pass.
- After release 9c1e84c, real site retry 38887571302 completed five queries with
  five successes, zero failures and one new page. Notion read-back showed 24
  daily cases and 24 pending. Desktop/mobile each loaded 160 rows and five reviews;
  an anonymous live evidence page loaded without a credential or console error.
- Cross-platform run 38887840866 completed two queries successfully and retained
  eight failures before the consecutive-error guard paused it; archive delivery
  completed. This is partial source availability, not universal platform access.
  The prior Oct 16 Feishu success receipt remains intact, so no duplicate routine
  message was sent. New card layout and ambiguous-receipt behavior were tested
  with fixtures; next actual scheduled delivery still depends on GitHub/Feishu.
- The final overview chart spans the full row in web/HTML exports. Actual browser
  layouts at 1360 px and 390 px were checked; navigation regression also passed.

## 2026-10-18 impact analysis and compatible changes
- Configuration uses the same persisted selectedBrandIds, market codes, platform
  IDs, query builders and browser/cloud pipelines. Tabs are replaced by native
  collapsible sections; their open state is stored separately from query meaning.
  Existing custom reference files and ownership fields are retained in backups;
  the official/custom-image upload section is removed from the visible UI.
- Market presentation combines mainland China/Hong Kong/Taiwan/Macao and folds
  Middle East into Asia without merging locale/domain codes. The Antarctic group
  (five catalogue entries) is removed from selectable scope, not historical data.
- Domestic/overseas archive expansion filters individual registration references,
  not just families. Ambiguous region codes remain in the source catalogue and do
  not participate in territory filters. Family IDs and previous selections remain.
- New platformTerritory/aliasTerritories config applies territory conditions per
  brand and country in both query builders. All is the compatible default. Unknown
  custom terms participate only in All; unlisted does not assert absent rights.
- Coverage legend is the disjoint site/domain partition: successful index / failed
  without a success / unattempted. Percent denominator is daily recorded scope,
  not product coverage. Historical reports remain snapshots. Current views show
  actual saved progress, next cron check, budget and cooldown, including stale data.
  Next check mirrors existing cron windows, excluding the digest-only 10:30 slot.
- Scope-unverified answers are site/query failures and no longer stop unrelated
  sites after eight occurrences. Provider denial/rate-limit/timeout controls remain.
- Image work is a second-stage evidence pipeline after text discovery. Shared
  shape descriptors normalize background/colour/crop; Python retrieves bounded
  public page images, browser uses CORS-readable images. Cloud: at most six pages
  per execution, four images/page, 70-second collector budget. Public targets,
  redirects, size/type limits and no-cookie requests are checked. Image failure
  does not change a manual verdict or turn a textual query into a failed query.
  Actual compared/matched/unavailable counts are stored separately. Public feed
  only includes image-evidence fields, and later image checks never rewrite past
  event checksums or manual imageMatch. No result is called infringement.
- This is near-shape matching, not universal reverse-image search or OCR. Logos
  embedded in photos or highly transformed designs can be missed. Pure-image
  reverse search remains an explicit per-reference external search entry. Browsers
  blocked by CORS retain pending work; cloud processing requires existing sync.
- Image tests use real pixels plus fixtures for blocked sources, latest-result
  merges, safe public fields, and manual-review preservation. Browser fixtures
  cover per-country platform filtering, persisted folds and selections, the new
  combined page, coverage links, real canvas comparison and 390 px overflow.
- Pre-release validation: 109 Node tests and 26 Python tests passed. Browser
  navigation, prior review/save and stopped-batch recovery checks passed. Unified
  configuration test passed persisted selections/folds, territory modes, coverage
  navigation, actual canvas matching (88.7% fixture score), and mobile overflow;
  no page errors. Live cloud/Notion verification follows deployment.
- Published browser checks on desktop and mobile read the same 180 rows and five
  review records, no retired Oct 12 observations, and no page errors. A visual
  inspection caught the compact trend chart overlapping its labels; changed it
  to intrinsic height and added a bounding-box regression assertion (passed).
- Image queue regression additionally verifies unchecked/pending pages are handled
  before stale refreshes, and pending totals include work beyond the per-run cap.
  This prevents frequent refreshes of recent pages from starving older unchecked
  evidence. Final local totals: 110 Node tests and 26 Python tests passed.
- Progress additionally displays actual image-page checks and remaining backlog;
  malformed legacy schedule timestamps no longer break the progress renderer.
  Browser regression fixtures now self-generate instead of requiring a downloaded
  production ledger. Final Node suite: 111 passing tests.
- Production scan 39095597906 completed all 60 planned queries (18 successful,
  42 scope-unverified), showing that unrelated sites continue after consecutive
  scope errors. First six actual image reads were access-restricted (five OLX
  403 responses and one redirect failure). To avoid concentrating a small image
  batch on one blocked platform, sampling now spreads unchecked pages across
  platforms before filling additional slots; regression added (112 Node tests).
- Production verification completed: scan 39095597906 and sync 39096205880 both
  succeeded. Second image batch actually compared six images from two pages
  (Alibaba and IMEXBB) against 123 references; no candidate met the threshold.
  Three other pages were restricted, one had no usable image, and 168 remained
  queued. Access restrictions are retained, not counted as negative matches.
- Notion Oct 18 read-back confirmed 414 entrances: 99 queried (23.9%), 94 needing
  retry (22.7%), 221 unattempted (53.4%); 14 pending cases matched 14 full entries.
  Parent and daily report retained the appended event chain. Archive receipt
  confirmed 55 updates; no archive error. Feishu daily receipt was sent once at
  12:01 Beijing; subsequent sync did not resend it. This run was manually invoked
  in auto mode; future cron timing still depends on GitHub queue availability.
- Desktop and mobile published-page checks confirmed consistent 180 rows and five
  reviews, configuration navigation and chart non-overlap; no page errors. CI
  passed all 112 Node and 26 Python regressions. Keep source failures, transformed
  logo recognition limitations, and browser CORS limitations visible to users.

## 2026-10-19 data visibility and runtime incident
- Verified cloud ledger still held 198 rows and Oct 13–19 observations. Four
  genuine scheduled batches ran at 02:27, 05:02, 07:09, 09:13 Beijing (240 queries).
  The public JSON had grown to 16 MB; the website required a successful GitHub
  ref lookup before reading it and Promise.all hid both status and data if either
  read failed. A blank date was shown as four zeros, obscuring read failures.
- Added anonymous raw/Contents fallback, gzip transport (~660 KB), independent
  runtime/feed reads, same-revision missing-record repair, and explicit unread
  state. Same-origin gzip snapshot bootstraps history without GitHub/Notion hosts.
  Existing encrypted state, reviews, immutable events and retired dates retained.
- Runner publishes the same whitelisted public feed in gzip atomically alongside
  old JSON, then mirrors public feed/status to main and explicitly requests Pages
  rebuild with pages:write. No password, encrypted vault, private notes or token
  is placed in the public mirror. Mirror failure does not erase the source ledger.
- Incident run 39187536318 hit status.json conflict protection after five queries.
  No concurrent monitoring job existed. Added cache-busting ref reads and bounded
  retries for previously superseded heads, reproducing a lagging own-write read.
  Actual competing writers remain protected; no forced branch updates introduced.
- Added transport, permission denial, partial read, missing local record, compressed
  bootstrap, unread dashboard and stale-ref regressions. A browser failure test
  blocks both GitHub hosts and checks last-three-day metrics from the site snapshot.
- Before release: all 120 Node and 26 Python tests passed. Browser fault injection
  blocked both GitHub hosts and recovered Oct 17–19 metrics from the same-origin
  snapshot in 4.4 seconds. Manual stop/resume and review save passed; navigation
  now checks durable IndexedDB (a >5 MB ledger legitimately exceeds localStorage).
  Isolated interaction fixtures exclude the production bootstrap snapshot.
- Production release e7a1aaa verified with both GitHub read hosts blocked: same-origin
  bootstrap restored Oct 17–19 reports in 5.9 seconds, with no page errors. Desktop
  and mobile both recovered 198 rows, five reviews and all seven retained dates.
  Actual live raw-gzip read also succeeded; no JSON-only fixture assumption.
- Cloud runs 39188304314 and 39188429009 succeeded. The latter completed all 60
  queries (2 successful, 58 scope-unverified, no new rows), image checks and archive
  delivery; no persistence conflict recurred. Notion read-back at 10:15 Beijing
  confirmed today's nine new / one changed / ten pending cases, with 64 archived
  update receipts. Failed source queries remain pending and are not called empty.
- Each run automatically committed its whitelisted same-origin snapshot and Pages
  deployment completed (latest 39189135057). Main mirror updates preserve unrelated
  source files and need no user credentials in the browser. Notion web access speed
  itself is not guaranteed by this fix; the monitor's own daily view is the tested
  independent reading path. Future schedule timing still depends on GitHub queues.

## 2026-10-19 — territory selector and report evidence entry

- Impact: configuration display → per-name/per-country plan generation → saved task;
  public report links → browser evidence view → public snapshot; Python Notion
  presentation migration. Per-brand query semantics, selections, encrypted data,
  manual reviews, cloud schedules and immutable event payloads remain unchanged.
- Platform companies overlap between listed/unlisted markets (e.g. one global
  marketplace serves both). Replace misleading dropdown platform counts with
  explicit name × market combinations, show applied-market/platform totals and
  scoped card markets. Unknown-territory supplemental names remain all-only.
- Report evidence URLs now carry the original URL in a browser fragment, keeping
  encoded external query strings out of the hosting HTTP request. Legacy query
  URLs remain readable. Evidence first uses the same-origin public gzip snapshot,
  then existing public fallbacks; source access is never fabricated as successful.
- The supplied OLX title was located in the Oct 19 Notion report. Both its original
  URL and old evidence URL returned HTTP 200 from this environment; the user's
  CloudFront 403 was not reproduced here. New entry reduces dependence on long
  query URLs and remote ledger reads but does not remove third-party restrictions.
- Historical Notion link presentation migrates separately from checksums/events.
- Validation: 122 Node tests, 27 Python tests; configuration browser checks cover
  all/listed/unlisted change feedback and persistence, search and mobile layout.
  Controls regression covers manual retry/pause, review save and navigation.
  Real OLX evidence passes old query and new fragment links with GitHub API 403,
  raw-host failure, and source restrictions; hash changes, invalid URL, deleted
  date, and mobile rendering are covered. Same-document hash changes now re-render
  with an async generation guard to prevent a stale evidence response overwriting
  the newly selected record.
- Live deployment verified on desktop/mobile: 198 leads, 5 review events, all
  retained Oct 13–19 dates match across fresh contexts. Three selector modes save,
  reload, change the applied summary and fit expanded mobile layout.
- A render benchmark found card-level scope recomputation took ~6.3 s for the
  listed mode. Scope markets are now computed once and reused; same fixture
  renders all three modes in ~58–61 ms. Added an access-count regression guard.
- Final suite: 123 Node tests and 27 Python tests pass. Notion sync run
  39190383254 completed successfully; Oct 13 and Oct 19 readback has new fragment
  evidence links and no old query links. The reported OLX title remains present.
  Actual live evidence tests pass with external ledger routes intentionally
  unavailable and both old/new link formats; external-source 403 is not claimed
  to be resolved at the third-party site.

## 2026-10-19 — search existing leads by website address

- The existing list filter already included raw URLs but a pasted HTTPS homepage
  failed to match HTTP/www/subpage variants. Added a pure list-only matcher with
  protocol/www normalization, bounded hostname/subdomain matching and decoded path
  support. Plain merchant/title/keyword/note search remains intact. Filters and
  exports share viewRows; no scan, ledger migration or archival mutation occurs.
- Latest public ledger at 2026-10-19T02:35:35.232Z contains 198 leads: no occurrence
  of fj-dynamic.com in rows or historical observations. This is absence from the
  retained records, not a finding about the external site's actual contents.
- Regression: 125 Node and 27 Python tests pass. Browser checks cover bare-domain
  versus homepage matching, empty results for a reserved .invalid domain, and clearing the
  filter without losing records. Cloud/Notion writing paths are unchanged.

## 2026-10-20 — read-only page archives for source access failures

- Impact mapping: public ledger → bounded archive collector → independent static
  archive files and index → same-origin reader; evidence/detail views link to it.
  Archive requests do not add leads, observations, review events, daily counts,
  Notion events or Feishu messages. No private vault is read by the archive worker.
- Publicly accessible HTML is extracted into inert text plus saved JPEG previews.
  Scripts, forms, iframes, login flows and original third-party requests are absent
  from the reader. CSP allows only same-origin data and inline JPEG previews.
- Each cloud batch adds up to six captures; discovered links stay on the same
  site, exclude session/query/action routes, and are bounded to depth two and 40
  candidates/site (2,000 catalog cap). Public access/robots rules are checked.
  HTTP 403/challenge/failed retrieval is explicitly reported; no response is
  fabricated as a full mirror. Failed refresh retains the last good capture.
- Each page has capture time, source URL, response SHA-256 and truncation flags.
  Page archives are latest readable copies, not backdated daily-report evidence.
  Retired lead roots are removed from the published archive catalog/files.
- Captures use existing Actions identity and Pages hosting. Independent optional
  archive step cannot fail an otherwise successful monitor/digest job. Archive-only
  workflow option is for maintenance; normal scheduled runs continue capture.
- Validation before publication: 133 Node tests and 32 Python tests pass. Real UK
  independent-site captures include six HTTP 200 pages, stored images and 33 known
  page candidates. Browser test blocks every external origin and still reads the
  root and a child with stored images; mobile width, unknown-page state, legacy
  evidence links, manual retries and review saving pass. Test captures total about
  180 KB. Existing local preview port failed and was replaced with port 4208; this
  was not a deployed application failure.
- Live validation: archive-only Actions run 39361360942 completed; the monitoring,
  Notion and Feishu step was skipped as intended. Archive step itself succeeded:
  six attempted/six captured, bringing the catalog to 12 readable pages (nine UK
  site pages). Pages deployment 39361446659 succeeded. The deployed reader passes
  external-origin blocking, actual child-link navigation, saved-image rendering,
  missing-page state, restricted refresh with retained old copy, and mobile checks.
- Added a guard for HTTP-200 login/robot/access-denied titles; these are restricted
  responses, not successful product archives. Python suite now has 33 passing
  tests; source failure cannot manufacture a saved body.

## Four-stage review workflow — impact and compatibility design

- Before changes: backup/review-four-stage-before points to 85d3f303; protected
  /workspace/backups/fjd-review-four-stage contains the code head, public gzip
  snapshot and original encrypted vault. Baseline: 215 rows, 5 reviews, 192
  observations, 72 immutable update events. No decrypted credential backup.
- Data flow: review.js → dynamic detail form → recordReview/appendReview → local
  database → encrypted workspace/review sync → cloud state → public projection →
  reportModel/overviews → Notion sections/Feishu summaries. Search merges and
  imports must retain workflows, full rounds and manual evidence.
- Extend rows with reviewWorkflow v1 (stage, opinion, node, closure, round,
  immutable per-round events and legacy baseline). Derive legacy views without
  writing to old records. New human actions keep a legacy-compatible projection
  while saving all original manual fields in the first round. No automated stage
  movement; closed→reopen always starts initial in a fresh numbered round.
- Keep old outcomes/reviewValues interface for older clients. New four-stage
  selectors use independent stage keys. Private basis/reopen explanations stay
  encrypted; public projections contain stage/outcome metadata, not private notes.
- Version 2 daily statistics apply from 2026-10-20 or recorded workflow events.
  Previous daily snapshots/events keep their original fields and meanings. For
  version 2 only closed is complete; IP review/business/legal remain pending.
  Historical Notion event checksums must not be rewritten.
- UI semantics: four exclusive stage cards exclude the active stage filter from
  their denominator while retaining all market/company/platform/text/date filters.
  A stage dropdown and a secondary return-to-all control keep list navigation.
  Closure progress is closed/total; merely recording facts is not a verdict.
- The new workflow retains legacy confirmedIssue and note signals on reopen, so
  reopening itself cannot change the existing automatic priority calculation.
  New-round input starts blank while the prior note remains in history.
- Private workflow bases, explanations, reopened reasons and legacy originals are
  excluded from anonymous public feeds. Credentialed cloud state keeps full rounds.
  Same-time merges retain longer event histories; stale human-stage submissions
  are rejected rather than silently replacing a newer decision.
- Validation: 152 Node tests / 37 Python tests; old test assertions retained and
  browser selectors updated to the new stage form. New tests exercise all stage
  transitions, both closure types, multiselect/other explanations, actual-complete
  confirmation, reopen round isolation, stale cloud submissions, encrypted full
  roundtrip, public redaction, older-device merges and production snapshot purity.
- Browser passes two full review rounds, CSV, mobile detail, impossible-storage
  rollback, original 403 retry/resume, repeated navigation, configuration/market/
  image comparison, and blocked-host cross-device reading. Old data remains at
  215 rows / 5 reviews / 192 observations / 72 events, byte-identical to backup.
- Additional endpoint and Notion checks bring the final suites to 153 Node / 38
  Python tests. Sequential review API transitions preserve all five action events
  through closure/reopen; new Notion case lists count legal handling as open.
- Production Pages 39395754795 and CI 39395755695 succeeded. Read-only desktop and
  mobile checks agree at 215 rows, 5 reviews, stage partition 210/0/0/5; no real
  review action was submitted. The preexisting scheduled batch completed normally
  and added its legitimate event while the newer configuration check queued.
- Final external receipts: configuration check 39395756417 and real sync
  39396525781 succeeded. Notion Oct 20 readback has four-stage counts 7/0/0/0
  for its seven daily cohort leads; Oct 19 keeps its historical labels. Original
  72 event payloads remain identical, with one legitimate scheduled addition.
  No production human review or extra group test message was submitted.

## Review confirmation UI — 2026-10-20

- Restore point: local branch `backup/review-ui-before-20261020`, commit
  `1c1082b8`. No ledger, encrypted vault, saved report or archive file is edited.
- Impact map: `review-view.js` renders the existing form and conditional fields;
  `app.js` combines `reviewValues` with pageState/imageMatch/evidence/watch/note,
  then calls recordReview/appendReview → persist/flush → existing sync. All
  supplemental controls already participate in formal submission when their native
  details section is collapsed. No new storage format or transport is needed.
- Remove only the standalone facts button and its browser submitter override.
  Keep review.js `facts` action, original fields, prior workflow events and old
  review endpoints for historical/older-client compatibility. Four-stage rules,
  completion confirmation and reopen remain unchanged.
- Use 处理意见/处理依据/处理记录 and 确认处理 in the form, relevant validation
  feedback, list/timeline and CSV headings; exported keys/data remain identical.
  Only user-facing validation strings change in review.js, no validators/enums.
- Regression additions cover all stages' single main confirmation, supplementary
  values saved while collapsed, closed-case supplementation retaining original
  closure basis, and historical standalone facts read/history/CSV preservation.
  Formal tests still include impossible-storage rollback and a complete reopened
  second round. Production checks are read-only; external writes are not needed
  for this UI-only change.
- Completed verification: 155 Node tests and 38 Python tests pass, no skipped
  tests. Workflow, legacy facts, original retry controls and navigation browser
  checks pass. Mobile 390px detail/list retain their existing layout without
  horizontal overflow. Old event/review values are compared before and after
  formal saves; no standalone facts control remains.
- During test development, one assertion used an ambiguous info-grid selector
  and a synthetic legacy row lacked an id. Both fixtures were corrected; no
  production business behavior was changed to accommodate tests.

## V2 review priority — impact analysis

- Recovery: backup/priority-v2-before-20261020 at a6d4936b; protected local
  /workspace/backups/fjd-priority-v2 records code head and original public gzip.
- Keep legacy risk/assess functions and immutable report/event fingerprints. New
  priorityV2 row data stores auto assessment, independent manual override and
  append-only adjustment history. No recordReview/appendReview calls on adjustment.
- Shared V2 definitions drive deterministic evidence relations and criteria UI.
  Catalog aliases/context and known product types inform matching; no ownership or
  authorization is inferred. No paid LLM API or unsupported narrative generation.
- Full data flow: ingest/enrich → deduplicating merge → independent priority model
  → IndexedDB → existing encrypted sync (optional priorityUpdates in sync payload)
  → cloud ledger → redacted public projection → current-priority report overlay.
  Merge manual audit records independently of review timestamps and retain both
  devices' events; deterministic latest event determines the active override.
- L3 requires structured verification scope and exact substantive-evidence hash,
  valid time and basis. A closed stage, note alone, access failure or image score
  cannot prove stable use. Ambiguous evidence remains unassessed.
- Current priority on old report dates is explicitly labeled current and kept
  outside saved report snapshots/cumulative event checksums. Notion/Feishu get a
  separate current-priority projection, never replacement of immutable events.
- Automatic evidence history is also retained, deduplicated by rule/input/context/
  result signature. Public views omit this private history. An anonymous device
  must not recompute a cloud grade from a shortened public evidence excerpt.
- Independent synchronization uses the existing sync action, optional encrypted
  priorityUpdates, existing credential gate and acknowledgements. No added service,
  token-consuming model call or new secret is required.
- Added local regression for all nine independent rules, compatibility-vs-original
  goods, actual marketplace offers, model disambiguation, L3 complete coverage,
  independent persistence/rollback, crypto upload/readback, public privacy,
  cross-device merges, current daily overlays and immutable report preservation.
- Release verification gates: 182 Node tests / 41 Python tests pass with no
  skipped tests. Priority UI, full workflow, legacy facts, original controls,
  configuration/pixel matching, navigation, public fallback reading and archive
  browser checks pass. Encrypted sync test decrypts the isolated actual request,
  applies the independent server handler and verifies readback acknowledgements.
- A real pre-release vault ciphertext backup is saved (2,440,001 bytes) with
  restrictive permissions; no credentials or private notes are printed.
- Production source verification identified Portuguese explicit compatibility and
  Mercado Livre /up/ product paths that were left pending despite adequate
  evidence. V2.1 implements these relationships and known content/video routes,
  with actual-structure regression fixtures. No auxiliary English part name is
  required for an explicit compatible-with-target statement. Automatic history
  preserves the prior V2.0 evaluation rather than overwriting its evidence.
- Large adjustment batches reuse encrypted upload pointers; all pending IDs stay
  visible even when a batch is bounded. Final gates: 184 Node / 41 Python pass.
- A rebased production snapshot now already contains V2 automatic grades. The
  initial-evaluation regression is extended to validate both pre-V2 and already
  graded input: every non-priority field and monitor event remains exact, current
  manual history stays exact, and an old automatic assessment is retained in
  history on a rules-version update. No preexisting assertion was skipped.
- Cross-device verification added two regressions: a newer excerpt-derived grade
  must not override the authoritative full-evidence cloud grade, including the
  equal-review-time private-note branch. A content hash locks only unchanged
  received evidence; a real browser search change unlocks reevaluation. This
  local cache marker is stripped from encrypted migration and never public.
  Private handling notes and independent manual priority history are retained.
- Keep public cloud assessments unchanged on direct snapshot restoration; a real
  non-public search result with changed evidence clears the public-only source
  flag before reevaluation. Added explicit snapshot/search regressions.
- The existing regression workflow gains only workflow_dispatch so checks can
  be explicitly run after bot-authored snapshot commits; original push/PR
  triggers, all test commands and scheduled monitor workflows remain intact.

## 2026-10-20 · Compact priority display and processing-first detail

- Restore point: `backup/priority-layout-before-20261020` at `07967bbd`;
  read-only public snapshot retained in `/workspace/backups/fjd-priority-layout`.
- Scope: `priority-view.js`, `daily-view.js`, `app.js`, entry cache versions and
  focused UI tests. No priority rules, workflow transitions, storage schema,
  cloud transport, archive generators or immutable report events are modified.
- Daily metrics embed compact current-priority counts inside the existing new
  and changed metric cards separately. Counts and links use exactly that metric's
  cohort (`new` or `changed`), never the combined delta denominator. Metric links
  remain accessible without nesting priority links inside another anchor.
- Inbox keeps the four stage cards first, then a compact independent priority
  row and shared collapsed V2 criteria within the same progress panel. Stage
  counts omit their own stage filter; priority counts omit their own priority
  filter and retain the current stage/brand/platform/date/search filters. Each
  row documents its own denominator. Re-clicking a selected priority clears it.
- Detail keeps independent forms and existing save handlers; only reorders the
  processing card before priority and shares its neutral card styling. Narrow
  layouts show the action column first while retaining all source/image evidence.
- Regression scope: new/changed metric partitions and dated links, no all-priority
  card, same-grade toggle, combined filters, nine shared criteria, form order and
  consistent styles, separate saves preserving unsent drafts, storage rollback,
  historical events/snapshots unchanged, desktop/mobile/HTML export, existing
  Node/Python and workflow/sync/navigation/public-read browser checks.

## 2026-10-20 · Exact-hit evidence summaries and downloadable PDFs

- Restore point: `backup/evidence-archive-before-20261020` at `59d8a00a`;
  public ledger and archive catalog snapshots retained outside the repository.
- Reuse: public feed → existing archive batch → inert compressed page + index
  → same-origin archive/evidence readers. Add optional summary/PDF metadata to
  the archive index, never to immutable report events or handling records.
- New automatic targets are live lead URLs only; no link traversal. Retain old
  child records while their root remains live; promote a child independently hit
  by a live lead. Existing removal policy still prunes retired roots and files.
- Deterministic Chinese summaries share brand/rule evidence extraction but do not
  use or modify manual grades, workflow or private notes. Prefer captured body,
  otherwise explicitly labelled search snippets or title-only information.
- PDF rendering uses escaped local HTML with embedded JPEGs and system Chromium;
  it executes no source-page code and makes no source network requests. Optional
  Playwright renders only genuinely incomplete public HTML, never retries a
  login/challenge/403 through a different identity. All its resource requests
  pass the bounded public downloader; no browser cookies/account state.
- Bounded six-URL batches, retained last successful copies, content-based PDF
  deduplication, cooldowns, URL/redirect/response limits and nonfatal archive-step
  failures preserve the existing monitor/Notion/Feishu pipeline.
- Regressions must cover exact-hit-only scheduling, legacy child retention and
  tombstones, summary provenance/false-claim prevention, PDF existence/content,
  403/history-first fallback, SSRF/redirect/XSS limits, original workflow/priority
  independence, anonymous cross-device reading and desktop/mobile navigation.

## 2026-10-20 独立 HTML 证据副本（停止新增 PDF）

范围：用户后续明确仅从北京时间 2026-10-20 起命中/重新命中的有效 URL 生成副本，不做历史全量补齐。公开台账 → archive-runner → 安全公开采集 → 单页打包、净化 → 分层 HTML/索引 → Pages/详情入口。保留旧 JSON、PDF、元数据、历史子页与删除政策；不修改台账、人工处理、优先级、日报事件及校验值。PDF 模块退役，不再被任务、浏览器或测试调用生成。依赖 Playwright 仍用于正常公开页面渲染。

先保存代码分支 backup/html-mirrors-before-20261020；索引、公开快照及历史 PDF 哈希存于 /workspace/backups/fjd-html-mirrors。第三方 DOM 必须经过白名单净化、禁用外部资源/CSP 及无权限 sandbox；不能执行原站脚本或规避登录、robots、noarchive/403。索引添加 mirror 字段，不覆盖旧 path/pdf 字段。原始镜像、正文重建、搜索重建、基础记录四类独立标记；失败不降级已有高质量版本。日常队列限批、冷却、断点继续；低层副本先发布，正常可采集页面逐批升级。浏览器未同步记录仅提供明确标记的临时页面，不宣称已发布。

线上验收补充：存档 archiveKey 会去 www，原台账 canonical 保留 www 并兼容移动京东等别名；生成副本的返回处理链接必须复用 core.canonical，不能用 archiveKey 代替。只修正新增镜像导航，保持原台账键/旧路由不变；增加 www、移动京东、农机通别名的回归。HTML 模板版本进入输入哈希，使修正发布为新版本，保留旧版本及原证据。

## 2026-10-20 新增与变化统计整合及内容对比

依赖与边界：monitor.snapshot/observe → 按日 observation（before/snapshot、kind）→ report-model 固有统计/不可变更新链 → daily-view 展示、reviewKeys 日期范围 → app 列表/详情。cloud/public-feed 只白名单公开字段；mergeMonitors 合并本机/加密云端/公开副本；归档直接复用日报 HTML。本次保留原报告模型、历史分类和事件校验值，新增/变化卡片仅对其既有范围做去重展示及统一当前优先级。线索处理、优先级引擎、镜像、任务调度不改。

展示从真实 observation 派生，不把 needsRecheck/最近发现/访问成功/人工操作当成内容变化。旧 before/snapshot 不足时明确局限；索引差异不称为原网页修改。若新增同日变化明细，则作为 observation 的可选 contentChanges 扩展，保留真实发生时的成对快照，防止后续不同查询覆盖已发生的对比；同步公开裁剪和合并，既有无扩展事件不迁移。轻量文字差异只做展示、格式归一化，不回写旧快照。

保护版本：backup/delta-changes-before-20261020；公开快照与存档索引备份 /workspace/backups/fjd-delta-changes。验证以历史公开快照逐字节不变、历史日报 fingerprint/更新链不变、四阶段/人工优先级独立、桌面与移动浏览器和云端数据契约测试为门槛。


## 2026-10-20 — independent trademark and official product image evidence

Impact map before implementation: browser search calls visual-browser; cloud runner calls
visual-enrichment after scan/sync. Legacy imageAnalysis is a 32 px contour candidate,
manual imageMatch belongs to review facts, and neither is sufficient for a new confirmed
badge. core.mergeRows, mergeWorkspace and publicFeed are shared persistence boundaries;
the new category fields must merge by timestamps/evidence IDs and be publicly whitelisted.
Current imageUrl must never be replaced by a discovered best candidate. IndexedDB/JSON
backups already retain additive row properties. Daily snapshots/update-chain checksums,
reviewWorkflow, priorityV2, Notion/Feishu delivery and scan schedules are out of scope.

Plan: retain legacy APIs and records, add an independent V2 evidence model, bounded
robots-aware public downloads and OpenCV/Pillow verification, official-only provenance
library, and compact list/detail UI. Browser performs exact-file/decoded-pixel checks
and queues unsupported/cross-origin checks; cloud verifies local regions and transformed
material. An image-only operation can backfill without search, review or delivery events.
Failed downloads remain unavailable/pending, not negative matches; previously confirmed
evidence remains readable with its capture date. Product matches must cover substantial
product image content, never only a logo. Exact 100% requires file or decoded pixel equality.

Restore point: backup/dual-images-before-20261020; public snapshot, archive index and code
head in /workspace/backups/fjd-dual-images. No history migration or report rewrite.
Verification gates: nine dual-image cases, real/derived image calibration with independent
negative images, merge/public-redaction/encrypted roundtrip tests, all Node/Python suites,
desktop/mobile review and existing business-flow browser regressions, live Pages checks.

Real cloud verification found an HTTP 422 at POST /git/trees before any ref update.
The prior public ledger is about 22.9 MB and encrypted files about 2.4 MB each;
new image evidence increases this existing large request. Large (>512 KiB) text
entries now use verified Git blobs, then the same atomic tree/commit/ref path.
No conflict guard or historic data changes. Added a large-JSON regression.
Cold reference initialization is included in the image-worker deadline, with an
outer exit/serialization grace; interrupted system attempts are retryable and
remain distinct from source HTTP/robots failures. Added a cold-start budget test.

V2.1: exact pixel identity now retains RGBA/EXIF-normalized pixels and zeros only
invisible RGB. Added a transparent-white negative case, avoiding an RGB-white
compositing collision. Existing SHA evidence remains valid; legacy decoded pixel
results without RGBA provenance stay stored and require revalidation for a 100%
badge. Product/trademark IDs and original hashes are unchanged; derived reference
versions and feature caches advance. Flat-background polarity normalization does
not invert arbitrary photos. A verified light crop retains the same inlier/SSIM
thresholds and allows the expected slightly larger projected frame. Added JSON-LD
public image discovery, without script execution or authentication changes.

Final image-resume guard: a per-lead candidate cursor rotates the bounded eight-image
batch when time runs out, so repeated early failures cannot starve a later readable
image. Stored previews are exposed in a compact optional gallery even without a
confirmed match. Collection time and comparison time are distinct. No handling
form is replaced, and no processing/review events are created.
# 2026-10-21 复核证据入口与地域提示

影响清单与证据内容对照见 `docs/evidence-territory-delivery.md`。视图派生地域提示不写回台账；逐品牌查清单，实际经营地必须有依据，否则注明查询目标。详情仅补入缺少的查询记录和访问说明；保留 evidence.html 的历史公开协议及所有原报告链接。复核表单、优先级、图片比对、归档、同步与历史事件数据保持原实现。上线前增加地域边界、原 URL 安全、历史查询日期、响应式及只读不变性回归。

## 2026-10-21: bounded mirror lifecycle (incremental)

Impact: monitor.observe future query provenance -> public projection -> mirrorHits ->
archiveBatch/applyMirrors -> actual-byte capacity planner -> atomic index/payload publish ->
Pages assembly -> existing evidence readers. No row, review, priority, report checksum,
Notion or Feishu mutation. Source evidence JSON and legacy PDF assets remain outside rotation.
Fixed inclusion boundary is 2026-10-19T16:00:00Z, based on search observations / indexed
watch checks, not row edit timestamps or report-day labels. Optional query `method` fixes
mixed manual/search observations without rewriting historical events.

Storage: preserve old paths; version HTML holds the body, stable HTML is a small redirect.
500 MiB upper / 400 MiB target, >=7-day protection, pins via storage config or existing
mirror.pinned. Inventory checks real blob/asset byte lengths, includes old versions and
shared resource references; unknown unreferenced files are not guessed eligible for deletion.
Capacity eviction leaves a lightweight tombstone; a later actual hit (not an edit) permits
regeneration. Reject oversized additions while keeping protected previous bodies.

Sustainable storage: new HTML assets stored by SHA-256 in a dedicated GitHub Release;
Git stores only the manifest. Pages artifact deploy overlays these assets at the SAME paths.
One-time migration copies existing mirror files with digest verification before removing
tracked copies; no Git history rewrite. Saved page JSON, PDFs, source and live data stay put.
Asset GC occurs only after a successful deployment and rechecks the current manifest;
unreferenced fresh assets get a 7-day grace to protect interrupted uploads. Deployment
failure leaves previous online artifact intact. Legacy Pages remains supported until
workflow deployment activation succeeds. The public-snapshot publisher dispatches the
appropriate build mechanism so cloud updates still reach the website.

Optional HTTPS collection nodes accept only public URL tasks using the SAME collector;
no secrets or internal lead fields sent. Default Actions remains operative without them.
Only typed connectivity failures permit another node; explicit 401/403/429, CAPTCHA,
robots/noarchive never fail over. Remote HTML is sanitized again before publication.
No existing self-hosted runners or external nodes were claimed as available.

Regression scope: timestamp boundary, manual edits, re-hits, mixed provenance, capacity
ordering/rollback/protection, shared resources, tombstone reopening, no dead previews,
node restrictions, digest-checked release publish, legacy/workflow Pages builds, existing
Node + Python suites, desktop/mobile review and mirror readers, real Actions/Pages receipts.

Actual Actions capture exposed Portuguese HTTP-200 sign-in interstitials mistaken for
product body text. Added bounded multilingual access-gate checks at capture and read time.
Previously saved raw responses stay intact, but their content validation is flagged and
current mirrors fall back to real search evidence; no product capture success is claimed.
Regression covers this real response and ensures incidental account navigation in long
product content is not misclassified. Browser regression also exposed an empty public-scan
seed crash; import now ignores an empty batch instead of dereferencing its absent last item.


### 2026-10-21 Pages activation permission regression

User changed Pages Source to GitHub Actions; read API confirmed `build_type=workflow`.
Mirror-only run 39535290718 uploaded and verified Release assets and atomically migrated
38 paths (commit 82c9899e), but final Pages dispatch returned HTTP 403. The cloud workflows
had contents/pages write, not Actions write; bot commits do not trigger push builds.
Grant Actions write to both existing cloud publishers (monitor and images), with a
regression assertion. No credential changes, event/schema edits, schedules or message
behavior changes. Archive-only execution skips Notion/Feishu and normal searches.

Activation receipts: archive run 39535804538 completed the actual mirror step with
no error, explicitly dispatched Pages run 39535860776, and assemble/deploy/GC checks
all succeeded. 38 paths served with verified lengths and SHA-256, represented by
36 Release assets (149695 physical bytes, 159354 assembled bytes). Seven current
search-evidence pages retain their prior content hashes. Source captures remain
restricted; no original mirror success inferred from a successful workflow.
Local Node 269 / Python 81 passed; CI 39535758020 success. Live desktop/mobile
readers and storage card verified without overflow/errors or source-site requests.
Published monitoring snapshot identical to pre-activation (215 rows).


## 2026-10-21 Beijing overnight cycle and immutable formal reports

Impact map: Actions cron → automation → scan/monitor observation day → report-chain /
report-model → public-safe cycle draft → formal report → chart assets → Notion seal →
Feishu receipt → encrypted checkpoint/public feed → daily-view/export. Manual reviews,
priority and evidence continue to use the operational ledger; snapshots never merge back
into rows. Prior dates retain their original events, IDs, report day and checksums.

Recovery point: pre-change main and data-cloud commit IDs and public snapshot captured
outside the repository before editing. Activation records the next full 18:00 cycle;
no old cycle is fabricated or re-sent. Budgets use reportDay, 720 total / 60 per batch,
while shared query cursor and source cooldown remain intact. The actual clock controls
scan admission; deadline bounds requests to 09:20. Manual operations after cutoff are
retained with real timestamps for the next open business day, with their original trigger.

During a cycle the existing encrypted checkpoint keeps a public-safe report draft.
This preserves priority/stage/evidence as of the last saved pre-cutoff checkpoint even
if final publication starts late. At 09:30 the draft becomes a SHA-256-checked formal
snapshot, saved before any external mutation. Snapshot contents and update chain are
immutable from preparation onward, not just after send. Charts derive from that same
body and cannot fail open into a different text-only version. Status/receipt metadata
is outside the content hash. Notion uses an immutable final marker and resumable event
chunks; repeat publication reuses identical content. Bot intent is checkpointed before
POST; uncertain responses never auto-retry. Archive failure blocks sending the report.
Historical Notion pages are not refreshed by the new publisher. Live hub can change.

Cloud merges reject browser attempts to introduce/replace formal records; public devices
receive those records and preserve them on old-backup merge. Full JSON backups keep the
new fields. Internal notes are excluded via the existing public projection before a
snapshot is formed. Explicit record-deletion policy is separate and remains supported.
Testing includes timezone/month/year rollover, midnight budget, delayed scan no-op,
post-cutoff manual operations, same-body retry, Notion response loss, bot uncertainty,
old/public merges, immutable export and desktop/mobile views. Production check must not
send a test report or manufacture a historical cycle; first real overnight publication
is observable only after the newly activated cycle ends.

Cutoff persistence regression: candidate draft generation time is not proof of a saved
Git checkpoint. Only successful writes acknowledged before 09:20 are confirmed;
each candidate retains the prior confirmed draft for recovery. A late/ambiguous write
cannot replace that confirmed version. The frozen body records `sourceSavedAt`.
A sole unconfirmed draft blocks formal publication rather than claiming saved evidence.

Live UI validation found the runtime center had no batch progress container when idle.
Added the cycle business date, budget remaining, next slot and cutoff to its existing
cloud status panel, with a regression assertion; no new standalone page. Before the
first new cycle starts, show the planned first report date. Manual activity after
activation and before 18:00 also targets that first new report, preserving old dates.


## 2026-10-21 — automatic image evidence in review list

The existing browser/cloud collectors still write independent trademarkImageMatch and
productImageMatch fields; no change to confidence rules, originals, review workflow,
priority or schedule. List badges now expose pending/failed categories without treating
missing evidence as a negative. Details resolve catalog names by saved brand IDs and
retain actual official sourcePage URLs. Public sync refreshes only the image evidence
slot inside an open dialog, preserving unsaved review/priority forms. Existing 30-second
public refresh updates list badges and persists through the normal local storage path.
Cloud batch selection prefers the oldest image attempt within existing eligibility and
platform fairness tiers, after explicit manual requests, so recurring failures do not
continually displace unattempted historical leads. No independent data store or new
scheduled workflow was added. Existing weekly image task and post-scan enrichment remain.

Regression: scripts/image-list-auto.test.mjs and
scripts/image-auto-refresh-browser-check.mjs (real reference image bytes, mocked public
transport, desktop/390px, independent badges, automatic merge, preserved form draft,
refresh persistence). This is controlled integration evidence, not production execution.

## 2026-10-21 — bounded first image pass and resumable continuation

Search result normalization retains genuine per-result image URLs. cloud/scan.mjs
runs firstImagePass before observation/merge/checkpoint visibility: max 20s per result
set, max 90s per scan, bounded by the existing scan/cycle deadline. Rows beyond the
24-row worker or time budget receive explicit deferred reasons and remain queued.
Fast mode verifies exact bytes/decoded pixels using verified reference manifests;
it never declares a complete negative. Deep matching retains existing thresholds.
Python emits completed rows incrementally so a later timeout retains earlier facts.
Browser scans and manual collection use the same bounded-first-pass semantics;
CORS/403 failures are unavailable, not a default unending pair of pending badges.

Independent images jobs run hourly at UTC :20 except hour 01 (Beijing 09), plus the
existing weekly library refresh. Late jobs in Beijing 08:50–09:45 exit without work.
Each invocation has a 240s processing budget, at most four 12-row batches, and saves
after each batch. No query budget, report schedule, Notion or Feishu invocation is
added. images-only checkpoints do not refresh priorities/drafts/formal reports.
Per-row evidence is the durable queue: fingerprint/library versions, attempted time,
firstPass, deepStatus, candidate cursor, retry clock and retryCount. Unchanged complete
results are reused; failures back off from 30 minutes up to 24 hours. New deferred
first passes precede historical work; platform fairness remains. Indexing the full
candidate pool fixes the prior first-eight-only truncation. Failed comparisons do not
populate successful comparison caches. Only confirmed evidence yields success badges.

Public projection retains first-pass/cursor metadata. Equal public revisions can still
merge demonstrably newer image timestamps; older revisions remain rejected. Valid
historical confirmations survive later failures. Private review fields and immutable
report events are not part of image updates. UI describes unavailable, fast-only and
deferred states, and does not imply queued work is already running.

Tests: image-first-pass.test.mjs, test_dual_images.py, image-auto-refresh-browser-check,
dual-images-browser-check, workflow-browser-check and report-cycle-browser-check.
Live read-only first pass also obtained real official image bytes with SHA-256 equality;
the requested Mercado Libre FV2000 page returned HTTP 403 with zero acquired images.
That case must remain unavailable unless a later authorized fetch actually succeeds.

Live backfill follow-up: the GitHub node returned only Mercado Libre navigation
artwork for the requested FV2000 URL. A navigation-only candidate set cannot prove
product-image coverage. Such sets now remain unavailable/incomplete and retry; Spanish
login titles and account-verification redirects are also restricted. Public evidence
retains final page URL/title for diagnosis. Previously completed navigation-only
records are revalidated without altering their source URL or manual review history.
Explicit URL verification now bypasses legacy unchecked/compared tiers and processes
only the requested existing record. Normal scheduled jobs retain four bounded batches.
Deferred attempts clear stale completion and advance requestedAt without erasing valid
historical matches; otherwise an old successful retry date could postpone unfinished
work. A regression covers legacy imageAnalysis.status=compared plus a future retry date.

## 2026-10-21 search recovery and confirmed persistence

- Production path: scan -> cloudSearch -> independently budgeted primary/RSS/HTML;
  inTarget and existing normalizeResults brand/context filters remain mandatory.
  RSS Bing /ck/a a1-base64url and DuckDuckGo /l/ uddg are decoded locally only;
  credentials, non-HTTP protocols, nested/unknown engine wrappers are rejected.
- searchProviders.health separates source-wide transport/access faults from
  domain-specific scope-unverified. Three scoped failures trigger 15 minutes,
  exponential extension capped at 2 hours. Existing source access cooldowns
  survive. Recovery probes are bounded by each task budget, not extra timers.
- Source budgets primary20s/RSS12s/HTML15s share the existing 60s task signal and
  report deadline; no retry loops for cloud 401/403/429. The existing 720/60
  budget counts query tasks (as before); source attempts are recorded separately.
- queryRotation stores per-plan alias-pair cursor/completion/retry reasons inside
  the existing encrypted state. Two aliases rotate without deleting termRules,
  model/exclusion constraints, or changing full-query brand relevance filters.
  Completed combinations are skipped for that cycle; future cycles resume cursor.
  Manual browser search uses rotation too; explicit manual repeats remain allowed.
  Cloud restores its own scheduling state rather than trusting stale browser data.
- New run items retain sourceTrace privately and outcome/combination counts in the
  public projection. Current coverage states successful query != all aliases covered.
  Old snapshots without combination details do not invent covered keyword counts.
- Five-query intermediate checkpoint persists vault + status, without rebuilding
  encrypted dashboard + both public copies. Final checkpoints keep old reader paths.
  No historical log truncation, data split or destructive migration introduced.
- Git blob422 is not a ref conflict even if branch moved. Only ref-update422 with
  observed movement retries; verified uploaded blobs reused across ref retries.
  Diagnostics allow stage, method, category, byte/encoded sizes, safe request ID,
  standard machine code and confirmation; never bodies/private text/credentials.
- Failed save halts more queries and external delivery. Best-effort status-only
  failure notice does not acknowledge unsaved query counts. Restart reads prior
  confirmed remote state. Finalizer cannot silently acknowledge a failed batch.
- Formal reports require valid checksummed draft and pre-cutoff Git confirmation.
  Small checksum-bound cycle-draft-receipts.json survives process restarts. Missing
  or ambiguous legacy confirmation stays intact and blocked, never reconstructed
  from live rows. Already formal snapshots keep their original checksum payload.
  An unverifiable old report does not prevent scanning an independent new cycle.
- Regression adds search-recovery / search-save-integrity and Git blob422 cases.
  Browser fixed-report fixtures now explicitly construct a confirmed saved draft.
  During browser regression a misplaced rotation call in public scan import caused
  p-is-not-defined; removed before publication, retaining controls regression.

## 2026-10-22 production checkpoint and bounded report recovery

- Affected path: runner checkpoint -> Git Data blob/tree/commit/ref -> draft proof ->
  frozen report -> Python Notion/Feishu delivery. Public gzip/raw readers remain.
- Existing production run 39733570808 rejected a public-dashboard blob (45,717,294
  original bytes; 60,956,392 base64 bytes). Previous logs discarded top-level API
  messages, so the historical 422 cause is not proven. No claim of a GitHub file
  size limit follows from those bytes alone.
- JSON values now upload as official GitHub UTF-8 blobs; explicitly binary bytes
  (gzip and report PNGs) still use base64. Local byte SHA checks and atomic tree,
  non-force ref updates, competing-writer detection and saveBlocked are retained.
  Diagnostics add UTF-8/base64, actual JSON request size, and enumerated message,
  resource and field labels; never upload bodies or raw API error strings.
- The original data-cloud checkpoint is read by immutable commit SHA and its blob
  bytes are rehashed. Recovery compares its encrypted draft to the fixed existing
  checksum/time/checkpoint receipt, then uses the ordinary freezeReport checks.
  Current post-cutoff evidence is never used to rebuild the report or old checksum.
- One dated recovery request triggers the original repository's production recovery
  workflow. It shares fjd-cloud-monitor concurrency with scheduled scans/images.
  save-only confirms all five checkpoint paths by remote tree/blob hashes and writes
  a safe receipt. recover-digest requires that same run/commit receipt, validates
  the source again, checkpoints the formal report, then calls existing delivery.
  Both modes exit before query configuration, scanning or visual backfill. The
  workflow is triggered only by changes to its dated request, not ordinary commits.
  Same-day checks prevent this request from being used for a later day's report.
- sent/sending/uncertain receipts stop recovery; the existing Python daily sending
  checkpoint and idempotency key are shared with scheduled delivery. Any ambiguous
  send remains blocked. Only the configured existing webhook is used. Recovery
  does not perform historical deletion housekeeping or process other pending days.
- Regression: Unicode/escaped/lone-surrogate JSON bytes; gzip/raw equivalence; SHA
  mismatch; rejected422 creates no checkpoint; immutable historical reads; safe
  error labels; exact-source/cutoff/receipt guards; runner422 does not seal, scan or
  spawn delivery. Existing Node/Python and fixed-report/navigation browser checks
  are required. Production verification and final receipts are recorded after run.

Production follow-up: commit eac71fa's save-only passed at data checkpoint
c5d7ad7d43ff22fd672e88adc86ae673a35dd776, and independently decrypted/verified
original draft 0f30316a... at 0407bd76... before cutoff. The same run's sealing
checkpoint was rejected before delivery: UTF-8 public blob 45,717,294 bytes;
actual escaped HTTP JSON body 50,918,863 bytes. API422 still had no classified
message/resource/field. UTF-8 alone therefore is NOT a complete production fix;
no Feishu call or sealing commit occurred. An undocumented size threshold is not
claimed as proven merely from this response.

Checkpoints containing a blob over 32 MiB now use Git's native object transport
for the entire atomic checkpoint. A temporary bare staging directory fetches
only the current original data-cloud parent/tree (shallow and blob-filtered),
hashes the exact bytes, updates its index, creates one child commit and performs
one ordinary non-force push to that same branch. It creates no auxiliary remote
repository or branch. REST observed-file guards still run first; moved parents
retry against the latest tree and refuse competing ledger changes. Lost push
responses reconcile through the same expected blob hashes. Server branch
protections remain enforced. Local staging and credentials are removed after use;
raw Git stderr and credentials never enter diagnostics. Smaller JSON still uses
UTF-8 and binary REST uploads still use base64. Native Git file limits apply.
The dated request's transportRevision records the materially changed retry;
its original four proof fields and all historical data/checksums remain intact.

Additional regression covers exact Git input bytes, immutable parent, no-force
original ref, parent races, protected-branch rejection, hash mismatch, local
cleanup and store-level concurrent-writer guards. The prior run's rejection
occurred before external delivery, so a single new transport attempt is safe
subject to rereading the original daily receipt again at runtime.

Final production evidence (2026-10-22 UTC):
- Code commit c6682ca57300a107584e8970225dc0dcdf07470c; Actions regression
  39737889355 passed. Local Node314/Python90 passed; fixed-report browsers at
  1360/390px and navigation/reload passed without page errors.
- Controlled run 39737889598 succeeded. Original draft body checksum
  0f30316a91284a4ef4dbce1809be69d336f73735b7520638d26ed42f81e8a3e2
  and savedAt 2026-10-22T01:09:33.239Z at original 0407bd76... were independently
  verified twice using the original encrypted vault and existing Actions secret.
- Full pre-delivery save a36d4cb2ad7ee6be00da83f684c5eba3ef9c4256 confirmed five
  paths. Native Git sealing save b8d4f764ba242727341ab8d07f65b6c2c049bee6 confirmed
  five paths, including raw/gzip; several subsequent atomic Git checkpoints passed.
- Final data-cloud checkpoint 5889f3ed08321af22bc3e577c52c2f82272cf69f confirms
  formal status published, Notion archived, Feishu sent with attempts=1 and checksum
  694ce6ce236702069e49045d0916975a0f265aa6bc98698f9a7da1a8b578fa8d.
  This formal checksum includes generatedAt/sourceSavedAt per existing sealing
  policy; the original draft/event checksums were not changed. The stored Feishu
  timestamp is the delivery routine's captured operation time; it is not read
  confirmation or a claim that anyone opened the message.
- Main public snapshot 0b1b159472524b75a68ed15b0084f660a29096c4 deployed in
  39738289507. Code deployment 39737889235 passed; controlled run independently
  fetched online github-store.mjs and git-checkpoint.mjs and matched exact bytes.
- Post-deploy verification now reads both complete production blobs at one pinned
  data-cloud commit, rehashes their bytes, compares decompressed gzip to raw, and
  checks live code and public-snapshot bytes against the deployed checkout. It
  emits only hashes and existing public receipts; it performs no writes or sends.
- No night queries were restarted. Production search progress still points to the
  prior 00:45:29Z run/360 daily attempted queries; no independent repository,
  test branch, site, recipient, credential, Railway or force push was introduced.
- Historical REST422 cause remains unclassified; native Git publication is proven
  successful for the exact full production checkpoint that UTF-8 REST rejected.
  We do not assert a documented 50MB limit or that UTF-8 alone fixes the problem.


## Browser review upload and Base entry (2026-10-22)

- A saved browser review is distinct from cloud acceptance and Feishu workflow
  acceptance. A real initial review was visible on the user's device at 18:49
  Beijing while the cloud still showed its 18:33 connection check and zero Base
  queue items. No cloud workflow had received that review. The originating local
  browser is unavailable to this session, so its exact credential state cannot
  be independently inspected.
- Keep the browser's private review and append-only event intact. Saving now
  explicitly says whether a browser connection is missing, and pending reviews
  have a persistent connection/retry entry on every workbench page and the Base
  panel. The connection page can upload the already saved review; a second human
  verdict is unnecessary. Existing session-only credential storage is retained.
- For reviews of leads already in the cloud, submit the encrypted review
  operation instead of requiring a full workspace migration. New local leads or
  pending search events retain full migration. Apply sequential reviews in time
  order, in batches of five, preserving private review records while omitting
  generated chart images from transport. Cloud event IDs acknowledge receipt;
  neither Notion receipts nor remembered browser queue IDs prove cloud receipt.
  A failed or interrupted submission can retry the same immutable event IDs.
- Flow remains local durable save -> encrypted GitHub dispatch -> validated
  cloud review -> private Base outbox -> Feishu workflow. The original OIM-0001
  protection, per-lead notification removal, and daily Feishu group report
  configuration are unchanged. No synthetic review is sent to production.
- Regression cases exercise disconnected saves, encrypted review dispatch through
  backend validation and outbox enqueue, ordered stage transitions, lost-submit
  retry, cloud acknowledgements, and new-lead migration. Live row creation still
  requires the original device's saved review to be uploaded; do not describe
  endpoint configuration or a mocked dispatch as a verified Feishu write.


## Missing browser credential and encrypted review handoff (2026-10-22)

- A production screenshot showed seven local review events and an unconnected
  browser after the upload button. syncArchive intentionally returns false
  without credentials for background callers, but the portal failed to reject
  a missing GitHub token and rendered the blocked result as ordinary status.
  Interactive submission and permission checks now validate both inputs before
  clearing fields or touching the ledger, show an alert, and focus the missing
  field. Export requires only the existing data password.
- Add an encrypted review handoff for browsers without GitHub credentials. Read
  the authenticated encrypted dashboard, retain local reviews, and export only
  reviews absent from the cloud in chronological order. If the cloud does not
  contain their source leads, export the existing compatible migration instead.
  No workflow dispatch, source-record edit, cloud acceptance flag, or external
  write occurs while preparing the file. The existing backend payload cipher
  remains compatible; the JSON envelope contains ciphertext plus operation,
  count, version and preparation time. Do not request the user's password in
  chat or regenerate the production data password.
- This fallback needs the original browser to generate/download the file. Once
  supplied, a signed-in operator can use the existing GitHub workflow and inbox
  without creating another browser token. Unwrap the envelope's payload when
  dispatching; use its operation. Never put plaintext review notes in inputs,
  logs, public files or messages. A downloaded file is not proof of receipt.
  Existing cloud review validation, Feishu outbox guards and first-row protection
  remain authoritative; daily group reports remain enabled.

- UI verification also found an in-flight public-status request could overwrite a
  newer credential alert. A status version now rejects outdated refresh output;
  a regression resolves that earlier request after an unsuccessful submission
  and confirms the alert, input focus and hidden download remain correct.

## Event-driven review and API-independent ciphertext export (2026-10-22 r4)

Affected path: durable browser review and append-only event -> encrypted review
dispatch -> serial original Actions runner -> atomic original data-cloud vault /
dashboard / public projections -> private Base outbox -> existing Feishu workflow
-> lookup by platform source ID -> create/update in the existing monitoring table.
The original r3 portal and parallel main changes are retained (started from
6fe8e6c after fast-forwarding the clean original worktree). No test repository,
test Site, production fixture, credential change or Railway operation is needed.

The screenshot's exact text was emitted for both HTTP403 and HTTP429 by the ref
API reader. The r3 token-free export nevertheless called refreshCloud, which
required that API to read dashboard.json. This made an API limit look like missing
execution permissions. The actual screenshot lacks headers, so its precise HTTP
status and underlying denial cannot be reconstructed from the text alone. The
reader now falls back to the existing raw ciphertext, without Authorization, when
ref lookup is operationally unavailable. AES-GCM and role/password validation
still precede any merge. No token or privilege is required merely to export.

API diagnostics classify 401, rate limits using headers/message, explicit
permission refusal, SSO, ambiguous403, invisible404, conflicts, invalid requests,
service errors, timeout and network separately. Never echo raw response messages
or URLs. A timed-out mutation remains outcome-uncertain. Anonymous API limits
must not prompt a new persistent credential or broader permissions.

A new review saved while browser sync was busy previously lost its immediate
request; it retried only on the 30s interval. Pending cloud tasks and a global
five-minute cooldown also postponed new reviews. Keep a save-triggered request
until the current browser sync releases it, and allow that request to submit the
ordered missing review events while the cloud queues them. Send the complete
pending review batch (ciphertext/file size guards remain); mixed unrelated search
events no longer force a full migration for an already-cloud-backed review.
Normal background refreshes retain their existing throttle and acknowledgement
checks. Local-only source records retain the existing compatible migration path.

The explicit review runner now validates a cloned candidate before changing the
vault, saves events/outbox before dispatch, and delivers only the submitted event
IDs. It returns before generic scans, image enrichment, Notion delivery, report
freezing/digests and archive preparation. Shared ledger-writer workflows use
queue:max with cancel-in-progress:false. GitHub documents the 100-pending-run
limit and non-guaranteed dispatch order; this remains asynchronous. Existing
transition/version checks stop stale events rather than overwrite a newer review.
References: https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency
and https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api .

Per-event Base receipts are added only to the encrypted dashboard. Explicit retry
may reset queued, definite-failed or blocked original requests after validation;
accepted/uncertain requests cannot be reset. Keep attempt history and verdicts.
Missing/invalid endpoint configuration is explicit; public status contains only
counts and safe configuration text. Existing same-source async workflow guards,
OIM-0001 protection, source-ID lookup, first-found/manual-field preservation and
no-per-lead-message contract remain. Feishu acceptance is never labeled confirmed
row creation. Production Feishu workflow behavior/unique lookup still requires
actual table/log verification; source-ID lookup is not an atomic database key.

Production read evidence before changes: status updatedAt
2026-10-22T10:33:51.346Z, run39763837219, operation check, Base configured true,
queued/accepted/uncertain/failed/blocked all zero and lastAttemptAt null. Existing
daily group receipt remains sent with attempts1. No cloud review payload has been
received from this session. The original browser's seven local operations are
unavailable here; code/browser fixture tests cannot establish real Base writes.

Regression additions cover the exact403/429 export failure, seven encrypted
events through401/403/429/network fallback, explicit diagnostics, immediate save
with a busy reader/running cloud/cooldown, retry immutability, duplicate reload,
atomic invalid-batch rejection, selected-only delivery and missing configuration.
The browser check intercepts all external requests, disables periodic sync,
exercises the real save button and token-free portal download at1360/390px, and
never sends fixture data to GitHub or Feishu.

The user subsequently supplied the originating browser's ciphertext file. Its
4316-byte SHA-256 is
ac07a250a0e995af5a4952446df9842ad1d68dfa222db12f1a59b62422f5a76b,
outer operation review, eventCount7, createdAt2026-10-22T11:50:27.729Z. Library
prepare_materialize returned an authorized download URL, but the environment's
proxy refused that host. The supported Library read action returned the exact
4316-byte content instead; its hash matched. Neither the plaintext nor password
is available to this execution environment, and Library readability is not a
cloud-import receipt.

The connected GitHub tools expose repository writes and run reads but no workflow
dispatch. A narrowly scoped original-repository push workflow therefore consumes
only cloud/review-transfer-request.json. Its bytes/count/operation are pinned to
this user-supplied file; authenticated decryption occurs inside original Actions
using the existing secret. Decoding rejects duplicate/mismatched event IDs,
unordered dates, missing before/after evidence and unrelated payload keys. Before
and after import, compare original review records by stable fingerprints and
check each event occurs once. The child is forced to review mode; bot/Notion
secrets are absent and explicitly blank. No new stored credentials or external
access identity are introduced. The existing original ledger concurrency lock
still applies. Only this request path triggers it; changing ordinary application
code or the unrelated daily-recovery workflow file does not trigger daily sends.

The importer publishes a safe count/hash receipt on data-cloud, with per-transfer
eligible/queued/accepted/failed/uncertain counts and exact-original-record and
unchanged-daily-group-receipt checks. rowWriteVerified remains false because a
Webhook code0 receipt cannot prove downstream table creation. A rerun never
resets accepted/uncertain requests or recreates human decisions. Runtime UI also
shows decrypted per-event failures and acceptance labels without public notes.

Local verification: the actual save button submitted exactly one encrypted review
while a background dashboard read was blocked and all periodic sync was disabled.
Reload after acknowledgement submitted zero additional requests. The token-free
portal exported all seven offline events under API403; mobile390px had no overflow
and both pages had no uncaught errors. Cloud Python92 passed. The first full Node
run had a pre-existing 30s fixture-child timeout under CPU contention; the exact
422-save-blocking case independently passed in25.8s. Raise that test's subprocess
timeout to60s while retaining its required HTTP422/no-delivery assertions, then
rerun the full suite. Production delivery/deployment receipts are recorded below
only after observed; none of these local fixture results proves a real Base row.

## Three-way review reconciliation and private transport retirement (2026-10-22 r5)

Continue Willon's latest plan: compare the original base, immutable browser
review and current cloud record; retain version/transition guards; save before
event-driven Base delivery; never call workflow acceptance confirmed row creation.
Production read evidence remains the failed review run39774860172, with the
review-version error and zero Base queue/acceptance at12:00:38Z. Main012e0bb
already removed the transfer request file. No production review replay is part
of this change, and no real transfer ciphertext is added to source or fixtures.

- Extract the original guarded apply operation into a browser-compatible module.
  Compare all manual base fields as well as the original timestamp, stage and
  round. Normalize only the absent/null closure representation produced by the
  existing history merge; do not normalize or ignore review times or evidence.
  Same-ID content mismatches remain fatal rather than idempotent success.
- Plan on a clone. Quarantine version conflicts and subsequent same-lead events
  with their exact original payload in the encrypted vault. Independent valid
  events may persist and reach the existing outbox. An invalid/tampered event
  still rejects the complete candidate before persistence or delivery. Field
  comparisons identify independent and conflicting changes, but never rewrite
  an immutable source event or invent a replacement human decision. Cloud-only
  edits require a fresh reviewed base; they are not silently overwritten.
- The browser preflights against the decrypted cloud record. Known version
  conflicts stop automatic retries and cannot fall through to whole-workspace
  migration. Add a password-only read-only comparison panel, accepting either
  the originating browser history or the original encrypted handoff. Render
  escaped private comparisons locally, including explicit predecessor simulation
  labels. The comparison performs no dispatch, writes, persistence or Feishu call.
- Retire the legacy push-triggered seven-record importer workflow; its source
  history remains recoverable. Regression tests use synthetic ciphertext rather
  than requiring the deleted user file. Static publication excludes transport
  filenames, inboxes, renamed envelopes and payload ciphertext, and normal JSON
  and mirror publication remain available. This cannot erase old Git history;
  history rewriting is neither requested nor performed.
- Keep the existing serial, review-only runner: checkpoint confirmed records and
  exact outbox items before calling Feishu, deliver only selected event IDs, keep
  source-ID deduplication and OIM-0001 protection, and leave daily group reports
  enabled. Private conflict details do not enter public feeds or diagnostics.
  Accepted receipts explicitly distinguish cloud saved, Feishu acceptance and
  actual table verification still pending. Real seven-event transfer and table
  writes are not asserted by offline regression results.
- Add a separately dispatched read-only audit using the existing cloud data
  password inside the runner. Its token has contents:read only; it reads one
  encrypted vault snapshot, runs the same guarded planner on a clone and emits
  aggregate counts, field names and the original ciphertext fingerprint only.
  Dispatch input remains ephemeral, never a source file, step environment
  value or artifact. It has no Feishu credentials, delivery call or state write.
- The original seven-event read-only audit returned ready=3, received=0 and
  conflicts=4 (one review-version mismatch followed by three dependent events),
  with zero cloud writes and zero Feishu requests. Keep the source events intact.
  Before dispatching the guarded review operation, remove its payload from the
  step environment prelude and read the ephemeral event input inside the runner.
  Existing local FJD_PAYLOAD callers and scheduled operations remain supported.

## 2026-10-23 optional handling basis
User requested the handling-basis textarea be optional. Remove note-only required
checks from shared browser/cloud workflow validation and legacy review input;
keep stage, node, closure reason/measures, actual-completion confirmation and
reopen-reason requirements. Existing round histories and evidence are not migrated.
Initial-review notification eligibility no longer depends on nonempty basis text.
UI labels explicitly mark optional; browser regression submits empty basis through
both the failed-save rollback and successful initial transfer paths.

## 2026-10-23 browser connection persistence and read recovery

Connection credentials formerly lived exclusively in sessionStorage, so a new
browser session lost upload permission while local reviews remained pending.
Add a separate browser-only IndexedDB credential vault with AES-GCM ciphertext
and a non-exportable CryptoKey, default opt-in shown as “在此浏览器保持连接”.
Never include these records in ledger serialization, JSON backup, public feeds
or Git commits. This protects against plaintext storage/export, not a malicious
same-origin script or another person using the same browser profile. UI explains
the device trust requirement and provides explicit removal. Restore before auto
sync; cross-tab changes notify the workbench and existing retry logic handles
pending original events without new events or fabricated receipts. New devices,
cleared site storage, and expired/revoked GitHub credentials still need connection.

If raw GitHub and anonymous Contents reads fail, refreshRuntime can use the
validated Pages public snapshot, visibly dated as fallback rather than live.
Older fallback status cannot roll newer local service status back. Encrypted
full-dashboard reads can fall back to the same repository's GitHub Contents API;
Authorization is sent only to that API, never raw or arbitrary hosts. AES-GCM
verification still occurs before any merge. Successful full reads clear stale
read-error banners. No report, checksum or original record is rewritten.

The observed image-only job does not receive FEISHU_BASE_REVIEW_WEBHOOK; its
missing runtime secret cannot alone establish that the main review workflow's
integration is absent globally. Wording distinguishes missing/unloaded entry.
Actual Secrets metadata inspection was denied (403); no secret or permission
was changed. Feishu row-write success remains unverified.

## 2026-10-23 Railway shared connection

The original static workbench delegates authenticated private dashboard reads and encrypted workflow submissions to `gateway/server.mjs`. `cloud/service-config.json` contains only the public endpoint. An administrator proves original repository ownership and decrypts the existing dashboard before one-time setup. Other devices use administrator-issued workbench accounts, never GitHub credentials. Until setup completes, the legacy connection remains available.

The gateway has a separate Railway `/data` volume. AES-GCM protects persisted configuration, accounts, hashed sessions and request receipts; scrypt protects account passwords. This is not a second lead database. Only one replica is supported: atomic file replacement and a serialized mutation queue govern state. Protect and back up the volume and encryption key together; never publish either. Existing private ledger, report checksums, workflow and integration secrets remain on the original data-cloud/Actions paths.

Browser sessions last 30 days, are revocable, and are persisted encrypted with a non-exportable browser key. This avoids repeated connection setup, not all authentication forever. All members are trusted internal business operators; only administrators manage accounts. Public browsing still requires no login. Server requests use fixed repository/API/workflow targets, allowed origins, payload limits and encrypted original payload formats. A dispatch receipt means queued, never accepted by the ledger or written to Feishu. Ambiguous dispatches retain durable uncertainty and are not blindly resent after restart.

Tests: `scripts/shared-gateway.test.mjs` uses Unix HTTP sockets, temporary encrypted storage and mock GitHub. `scripts/shared-gateway-browser-check.mjs` uses the actual local gateway, separate browser contexts, mock GitHub and desktop/390px screenshots. No production business writes. Gateway code/key/state are excluded from Pages publication. Railway service health does not prove downstream GitHub, Notion or Feishu writes.

### Shared gateway first-setup HTTP 401 (2026-10-23)

Production health remained configured=false when the user reported GitHub HTTP 401. This establishes failed first setup, not successful backend connection; invalid/expired/revoked credentials cannot be distinguished from a screenshot. Never replace the owner's token with an agent tool credential. Setup must still verify owner and decrypt the original cloud dashboard before persisting configuration or creating an account.

Classify upstream GitHub credential rejection separately from ordinary workspace-session expiry. Upstream 401 returns gateway 502 with a safe error code and token-field hint, so it cannot log a valid workspace session out. Do not relay GitHub response bodies or token values. Trim surrounding whitespace and one optional Authorization prefix; reject malformed URL/whitespace inputs before sending any GitHub request. Portal shows the owner/repository/permission requirements and focuses the failed token field; explicitly entered credentials override a stale browser value. No production data changes.

Regression uses mock 401 at both owner and dashboard stages, verifies configured=false and no created account, then retries with a corrected token; browser checks the visible error, retained setup form and focus, followed by cross-browser login and reload. Successful mock setup does not prove a real owner's token is valid. Production activation still requires the owner's valid credential submitted through the private setup form.

### Visible setup validation (2026-10-23)

After the user reported no visible error, live health still returned configured=false and proxy logs showed two setup HTTP400 responses. Their payloads were not inspected; the missing/invalid field cannot be established from those old logs. Existing setup feedback was placed above a long form. Add persistent feedback directly beside the submit button, scroll it into view on failure, capture native form-validation errors, and open first setup by default. Preserve owner/token verification and all existing credential requirements.

Server validation now names username, new login password, existing cloud data password or missing token separately. Return only safe error codes and field names. Production rejection diagnostics contain status/code/field only, never account names, credential values, response bodies or private ledger content. This makes subsequent failures diagnosable without requesting secrets. No setup success is inferred from an absence of UI errors.

Mock regressions cover all four missing/invalid fields and successful retry, non-persistence on failure, and non-sensitive diagnostics. The browser exercises native validation, an actual local-gateway HTTP400 for missing cloud password at desktop width, then an upstream mocked 401 at 390px; both server errors must be visible next to the submit button inside the viewport. Existing cross-browser account/session/command checks remain in place. Production activation remains unverified until the owner completes setup successfully.

### Large dashboard disconnect and setup receipt recovery (2026-10-23)

Observed proxy logs show two setup connections closed unexpectedly after 3.9s and 3.2s, followed by container startup logs; neither produced a normal application rejection. Live health remained configured=false. The 500MB container limit and large ledger create a concrete memory risk; 30s metrics sampling does not capture these brief failures, so an OOM kill is not asserted as independently confirmed. The encrypted dashboard was about 7.5MB and public snapshot expanded to about 62MB; no production private content or credentials were inspected.

The shared cipher decoder formerly used Uint8Array.from over a decoded string, creating an intermediate JS array. A 5.65MB synthetic Base64 case peaked at 240848KiB with the old code versus 53944KiB with direct buffer filling. Encoding, PBKDF2, AES-GCM, roles and historical ciphertext formats stay identical. Gateway reads now cache compressed response bytes instead of cloned full ledgers, coalesce concurrent refreshes, and serialize first administrator verification. Compressed responses are negotiated; legacy clients receive streamed JSON. No business data is persisted in this cache.

Railway memory limit raised from 500MB to 1GB, retaining one CPU, one service instance and the original volume. Usage-based billing remains applicable; no plan upgrade or new database. A 62378268-byte synthetic ledger completed setup and four parallel, checksum-verified reads with one download; heap was capped at 384MiB for that standalone check. Standalone evidence is under /workspace/outputs/fjd-gateway-memory-20261023. Regular regressions cover gzip/legacy responses, shared refresh, serialized setup and original private fields.

For a lost setup response, the browser checks health and authenticates the intended workbench account if setup has committed. It never automatically resubmits the GitHub/cloud credentials. A browser test aborts the successful setup response and verifies automatic health+login recovery without another setup POST. This is mock-GitHub evidence; production activation and actual record sync still require a successful administrator submission and downstream receipts.

### Bounded streaming validation after the 1GB retry (2026-10-23)

The next real setup attempt still closed unexpectedly after 4.35s and restarted the container with a 1GB limit. No configuration was saved. The earlier 62MB whole-object fixture did not reproduce the actual private-ledger workload; its passing result did not establish a production fix. Stop requesting retries until the whole-object parse is removed.

Add `unsealCompressed` using the unchanged authenticated cipher format, followed by a full streaming JSON validator (`stream-json` 1.9.1 BSD-3-Clause, exact dependency and lockfile). Validate original ready/state/rows/monitor shape, duplicate-field final semantics, complete syntax, gzip integrity, depth/size/time limits. Do not merely inspect a header. Cache and serve the original authenticated compressed bytes; no JSON.parse, cloning or JSON.stringify of the full private dashboard occurs on the gateway path. Safe technical diagnostics record compressed/expanded byte counts, never contents. All underlying production records stay in data-cloud. Browser legacy unseal remains compatible.

`node --max-old-space-size=128 scripts/shared-gateway-large-check.mjs` runs the actual local gateway with mock GitHub and a 536870999-byte synthetic document. Setup returned 200, authenticated read matched the complete SHA-256, one download, peak RSS 147512KiB. This is materially larger than the previous fixture and tests bounded memory independently of the heap needed for a complete object. Unit regressions reject truncated/trailing JSON, duplicated invalid schema fields, bad gzip and wrong passwords/roles. Desktop/390px recovery tests remain. Docker now uses the locked npm dependencies; normal cloud scanner/archival entry points do not import this gateway dependency. First setup timeout is 120s; all mutations and owner/decryption requirements remain unchanged. Real binding/read success still requires actual production receipts.

### Open business synchronization after shared setup (2026-10-23)

The owner confirmed setup successfully; the existing Railway connection and encrypted volume are retained. Ordinary users now obtain an automatic renewable public business session on any device, without account distribution or per-browser GitHub/cloud credentials. Production defaults to public mode; existing administrator/member sessions and an accounts-mode rollback remain compatible. Administrative account/credential/configuration controls stay behind maintenance login.

Opening the full private dashboard anonymously would publish internal notes and historical bases. Instead, the gateway validates and streams only the existing public-dashboard.json.gz into a publicOnly dashboard envelope, with safe public status metadata. Public read failure never falls back to private decryption. No second lead database is created. Anonymous commands carry a backend-generated publicAccess marker inside the original encrypted payload. The runner restricts their operation fields, reconstructs public workflow transitions using the existing workflowValues/applyReviews on authoritative private rows, retains raw original submissions privately, rejects stale versions and protects configuration, original URLs/IDs, historical events and frozen reports. Genuine local private pending events still work unchanged when their authoritative baseline matches.

The browser applies public projections using applyPublicFeed, sends incremental original local events, and bypasses private-baseline comparison only for the public projection path. Existing private syncing stays unchanged. Public priority and image changes use the existing independent handlers. Same request IDs survive automatic session renewal and gateway restart; an uncertain POST is not blindly retried. Pending/submitted is distinct from a cloud-accepted event and Feishu/Notion receipts. Open collaboration allows any site visitor to create authorized business changes; it does not grant repository, credential, history deletion or all-site configuration privileges. Local records never uploaded still need the originating browser to come online once.

Regression evidence uses temporary encrypted gateway storage, Unix sockets, mock GitHub and the real original app in separate desktop/390px browser contexts. The app saves a new review against a redacted privately-reviewed baseline, sends the encrypted original operation through the gateway, reconciles it in the trusted adapter, preserves historical private bases, reads the accepted public stage on another browser, reloads without resubmission and renews expired public sessions without credentials. Pure regressions cover stale workflow/version conflicts, duplicate original submissions, URL/ID injection, new-lead migration, closure/reopen preservation and immutable/configuration protections. Production session/read checks are separate from mock write evidence; do not claim Feishu/Notion writes based on gateway health.

Shared reads no longer require a second direct browser GitHub status read after the gateway has already returned a verified dashboard. Public gateway envelopes include the existing safe automation/runtime metadata. The browser regression deliberately blocks direct GitHub status reads with HTTP403 and still completes the original UI save→encrypted command→cloud adapter→second-device read sequence.

This round: `npm test` 400/400, cloud Python 92/92, original-app public browser and backwards-compatible account browser checks passed (desktop and390px); 512MiB authenticated streaming regression passed under128MiB heap with complete checksum verification. Tests use fake credentials/mock GitHub; they do not write production business data. All255 tracked source evidence/catalog/archive files compared byte-for-byte unchanged. Production publication/session/read checks are reported separately after deployment.

Final production UI inspection found the connection portal still made a direct GitHub status request before using the public gateway, even though the main workbench no longer did. A strengthened browser assertion reproduced the misleading HTTP403 status (exit1) while actual public sync already worked. Public portal status now reuses its verified gateway envelope too. The unchanged private/account path remains covered by the backwards-compatibility browser check. Portal cache tag advanced independently. Production anonymous session/read, redaction, folded maintenance and390px UI were verified against the deployed gateway; no fabricated production review/Notion/Feishu writes were used.

## 2026-10-23 Feishu ledger field preparation

The existing path remains original review event → strict reconciliation → encrypted
outbox checkpoint → Feishu webhook. `base-fields.mjs` supplies common platform names,
source-page category, explicit unknown facts, effective priority, access state and
a canonical workbench deep link. A search market is never used as the website or
operator country. Navigation logos and credential-bearing URLs are excluded from
the image candidate; this candidate is NOT an uploaded Feishu attachment or proof
that a ledger cell contains an image. Accepted historical payloads are immutable.
No extra group notifications, review decisions, retries or production fixtures
are generated by these changes.

The Feishu UI requires separate field mapping. New rows default to 待核查;
remarks are left for manual entry, and URL text should reference the actual URL.
Updates must not replace previously verified operator/model/country cells with
unknown placeholders. Image attachment upload and return/delete reconciliation
still require a supported write/read integration; do not present these as complete.

20 targeted payload/outbox tests pass. The local full run passed 395 tests; ten
gateway tests cannot bind Unix sockets in this host (EPERM). Python collected92
tests; two existing browser/archive tests require the CI browser tools. CI now
installs the root lockfile before npm test, as the shared gateway introduced a
stream-json dependency. Remote CI is the full-environment verification.

### Three-tier priority and independent URL checks (2026-10-23)

See `docs/priority-url-status.md` for the current model, queue/security bounds and exact update-only Feishu contract. V2.2 removes pending from current classifications but retains original assessments and immutable reports. Verified page content may update automatic priority using actual evidence; access status alone never changes order or workflow. URL snapshots/history use the existing row storage and public projection, with separate manual pageState. New formal reports freeze URL observations before cutoff; old formal bytes/checksums are untouched. Source/body/priority privacy regression exposed accidental publication of assessment identified snippets; public projection keeps those private as before. Original tests asserting a fourth current priority are updated only to the newly authorized three-tier behavior, retaining all nine-rule, persistence, privacy and workflow assertions.

Production follow-up: the complete 67-alias catalog exposed a punctuation escaping error for SVEA EST.1911 in the new URL target matcher. Reuse the existing V2 name matcher; keep parser failures deferred and count them separately from actual access failures. Full Node regression now 434 tests; no business histories or frozen report bytes rewritten.

Update-only outbox audit found URL inspection time cannot order later manual priority edits or a revert to an accepted value. Persist a private monotonic intent order, retain old entries, deduplicate consecutive identical intentions, and select the latest intention across all statuses. Two before-failing regressions now pass; full Node suite 436. No real Feishu status endpoint is configured.

## 2026-10-23 native browser-window evidence prerequisite

Original repository baseline: 7d01bbb2. The previous text-only webhook accepted
an initial review even without `page_status` or an uploaded attachment. An isolated
baseline reproduction records one such mock send; no production row was created.
The existing review reconciliation/commit remains first. Base delivery now gates
both new and old queued requests against a recent direct URL observation and an
actual PNG, native omnibox clipboard reading, window metadata and SHA-256. Program
failure, queued checks, robots/noarchive and missing screenshots defer delivery.
No new review is manufactured to resume an original event.

A bounded `base-evidence` operation in the existing runner supplements two original
approved sources per pass, with backoff and the shared writer concurrency lock.
It skips the 09:10–09:45 publication guard.

After an eligible initial-review transfer and its private outbox are saved, the
review runner now confirms the final Git checkpoint and requests one immediate
`fjd-base-evidence.yml` pass for the newly queued events. The request is bounded
to one per review batch; replayed reviews and existing outbox items do not wake
it again. A rejected or ambiguous workflow dispatch does not undo the saved
review or claim that a screenshot or Feishu attachment exists. The existing
hourly schedule remains the fallback, including during the publication guard.
Capture is not moved into cloud search: a search-time image could expire before
initial review, and full native-window capture would consume the scan deadline.
The worker still processes at most two distinct URLs per run. It first selects
the newest eligible review by its original review time, then the oldest remaining
eligible URL in outbox order. A URL in retry backoff or with an already verified
current check is skipped, and two review rounds for one URL share the same slot.
Recent verified window bytes awaiting attachment upload or permission are reused
instead of occupying a fresh capture slot; expired evidence can enter again.
This lets new work start promptly while older requests continue to advance.

An optional URL-preview route retains the original sealed PNG and creates a
separate sealed 256-bit bearer grant after Git readback. The existing Railway
gateway can read this grant and the original encrypted image from `data-cloud`,
validate the native-window proof and image hash, and serve only that PNG to a
holder of the opaque URL. No plaintext evidence is placed in Pages, main or
mirror assets. The Base `简要展示` field remains a type-17 attachment: URL
preview uses a separate Base link field and an explicitly selected preview
plugin. The Actions variable `FEISHU_BASE_PREVIEW_MODE=url` is activated only
after that field and workflow mapping have been checked in the actual Base.
Webhook acceptance is recorded as `preview-accepted`, never as attachment
verification. Accepted, ambiguous, and explicitly failed requests do not
consume further screenshot capture slots; a missing preview sidecar may reenter
the bounded queue. An ambiguous receipt is not blindly resent, and the original
review and frozen daily reports remain unchanged.

The evidence worker applies the same URL prerequisite as Base delivery before
starting headed Chromium. A robots/noarchive refusal, unsafe URL or oversized
response is saved as a URL-check fact and left in `waiting-url` with its normal
retry backoff; it does not consume a browser capture attempt. A direct HTTP 403
on the original page can still be captured as access-restriction evidence when
robots permits it. Neither case is treated as a product removal or a completed
Base write.

The screenshot workflows install the small WenQuanYi CJK font package instead
of the large Noto CJK archive. A real production run stalled while downloading
the 61 MB Noto package and timed out before capture; this keeps CJK fallback
available without making that large download a prerequisite for each run.

For one-record preview acceptance, the evidence worker may add a sealed,
readback-confirmed source-ID index for an already saved native-window screenshot.
It does not publish the bearer URL or change the original review event. The
Railway gateway resolves only an explicitly requested source ID for an existing
administrator session, checks the sealed index, saved grant and PNG proof, and
returns the one preview link in a no-store response. Public and member sessions
cannot enumerate or resolve screenshots. The maintenance page offers this lookup
without storing the link after logout. This check does not prove the Feishu Base
row displays the picture; the production URL mode stays disabled until the
same real row is mapped and read back in Feishu.

Headed Chromium runs in a fresh X display; Pillow reads the actual framebuffer,
XTest operates the native address bar, and
Tk reads that display's clipboard. No fake toolbar, page screenshot or product
photo qualifies. Scripts, service workers, credentials and active interactions
are disabled. HTTP requests use the existing DNS-pinned transport, including each
redirect/resource. An explicitly configured egress proxy uses CONNECT to the
validated public IP while retaining TLS hostname verification. This does not
bypass target access controls. Robots/noarchive and bounded resource budgets apply.

Original PNG plus manifest is encrypted using the existing cloud data password
and stored by content hash in `data-cloud/private-evidence/`. No screenshot, file
attachment token, credential or internal review basis enters the public feed.
Only controlled per-event receipt statuses are public. The new fields are private
outbox/evidence extensions; original review IDs, report events, checksums, manual
fields and original images are retained. Evidence-only checkpoints bypass report
regeneration. Auxiliary failures do not block review or daily notification logic.

The fixed-target Feishu adapter validates the actual schema, finds the stable
platform lead URL, uploads `bitable_image`, writes the attachment, reads the record
and downloads the original media to compare SHA-256. Only then is `verified` saved.
Legacy accepted/uncertain requests cannot create a new row when lookup finds none.
Ambiguous creation is reconciled before another write. Existing rows only receive
the two requested field updates, appending attachments; no delete endpoint exists.
First-row ID, original discovery date, human processing status and remarks are not
changed. New rows require verified business field mappings and default to 待核查
and empty remarks. Missing API authorization is explicit and never falls back to
the old text-only webhook.

The old webhook-only tests now require deferred delivery for missing evidence;
all original review preservation/conflict assertions remain. New isolated tests
cover prerequisites, encrypted restart, final preflight, lost responses, old-row
field preservation and attachment byte readback. Real native screenshot captured
for the existing Mercado Libre FV2000 URL showed HTTP403 and an actual error page;
this is restricted-access evidence, not a product display or proof of removal.
Real Feishu attachment permissions, schema and readback must be verified separately
before declaring the production backfill complete.

### 2026-10-24 Administrator manual window evidence

`cloud/portal.html` adds an administrator-only upload inside the existing single-lead
preview panel. `gateway/manual-evidence.mjs` verifies PNG signature, chunk CRCs,
bounded decoded scanlines, dimensions, URLs and declared time. Native address-bar
presence cannot be proven from raster bytes: administrator attestation and subsequent
visual review are explicitly required. No automatic browser/version/status metadata
is fabricated. Current input supports noninterlaced 8-bit RGB/RGBA PNG, <=8 MB,
>=600x400 and <=20 million pixels; other formats are rejected without conversion.

The authenticated server identity supplies uploader/time. The original URL must
exactly exist in the current encrypted dashboard; canonical SHA-256 must match the
requested lead key. Reads stream the rows rather than materializing histories.
Manual evidence uses separate AES-GCM roles and `private-manual-evidence/<lead>/<hash>`
immutable ciphertext; `private-manual-index/<lead>` is a CAS-updated encrypted version
list on data-cloud. Same lead/hash reuses the original record and metadata. Lost PUT
receipts are read back; failed index updates retain the object for idempotent retry.
Old automatic evidence paths and manual review data are untouched. Admin lookup
prefers the saved manual version; bearer PNG preview is intentionally shareable by
holders, never placed in public feeds/logs. Logout clears the displayed URL/file.
This does not enable FEISHU_BASE_PREVIEW_MODE or send any table/report requests.

Validation uses synthetic test-only PNG and mocked GitHub, with real local HTTP,
AES-GCM persistence and Chromium on desktop/390px. Production acceptance still needs
the user's genuine screenshot, visual review, then Feishu URL mapping/preview/readback.

### 2026-10-24 Read-only screenshot acceptance

The manually dispatched `fjd-evidence-audit.yml` reads at most three existing stable
lead IDs from one pinned data-cloud commit. It verifies an original approved initial
review, the encrypted source pointer, PNG/hash/native-window metadata and matching
preview grant. No website request, table call, business-state update or preview-mode change
is performed. The artifact is AES-GCM encrypted under a fresh key wrapped with the
maintenance recipient's RSA-OAEP public key (>=3072 bits); credentials are not exported.
Original PNGs and holder grants never appear in workflow logs or plaintext artifacts.
Integrity alone does not establish visible webpage content or a Feishu record: the
maintenance operator must inspect the actual image and independently read the table.

When artifact downloads are unavailable, the same recipient-encrypted envelope is
created once at `data-cloud/maintenance-audits/<run-id>.enc.json` using a create-only
Contents request. It never overwrites an existing file or any production ledger.

## 2026-10-24 截图跳转证据及当前轮次入表保护

截图 v2 保存每次实际主文档 HTTP 响应及 Location，按原网址到最终地址校验链；最终网页状态不能取 documents 最后一项（可能是 iframe），也不能从图片预览 HTTP 200 推断。浏览器显示经过原有安全传输取得的真实最终文档，原生地址栏截图继续保留，资源受限时如实显示。旧仅含 301 的截图不改写，要求补采；新截图可绑定网址核查 ID 和时间。

入表、证据调度及发送前均检查稳定线索键、原初核事件、当前轮次和有效阶段。结案或重新打开后旧事件保留但不再发送；等待证据仍保留原初核决定。已受理同源事件必须核对已有记录，不能换轮次盲目新增。即时调度仍在原保存确认后触发，定时仅恢复。

维护 evidence-audit 工作流默认只读取已有证据；显式 refresh_source 仅允许已选既有历史获准线索，采集新加密版本并更新受保护源索引，绝不重放原事件或修改人工决定。原版本保留。采集证据成功不等于当前轮次允许入表。飞书 URL 模式在可见预览和回读验收前保持关闭。

回归：evidence-consistency.test.mjs 覆盖初始 301/最终 200、子框架干扰、错误版本/时间、重开第 3 轮、发送前竞态和同源重复事件；test_window_navigation.py 覆盖真实响应链、逐跳 robots、访问失败、循环与非法地址。

### 同次检测与截图核验包

维护单条重采现在先调用既有 detectUrl，再把检测 ID/时间绑定至 captureWindow；entryPrerequisites 完整通过才保存新版本。专用检测记录与 PNG 一起加密，audit 将其与实时台账旧检测明确分开，不修改原台账或人工决定。普通后台 captureWindow 同样保留已绑定检测记录。此机制不解除有效初核和飞书发送前门槛，也不授权重建人工删除的行。自动实际写表仍由原保存确认后即时 dispatch 触发，定时恢复保留。测试覆盖未完成检测不得继续、版本不符拒绝、加密保存读取及原台账不变。

同像素重复采集修复：旧实现仅以 PNG 哈希保存元数据，重复画面可能覆盖前次采集时间，再遇中断导致索引与文件不一致。新原始截图由 Pillow 写入实际 CaptureTime 标准 PNG 文本元数据，画面像素不变，不添加或拼接地址栏；各次采集文件独立。配对证据保存拒绝用相同哈希覆盖不同原始元数据。显式单条重采从既有台账确认稳定键，不依赖损坏旧索引，生成新版本后才更新索引；默认读取仍严格验证旧索引，不放宽时间限制。

## Notion screenshot archive (2026-10-25; supersedes site-image attachment proposal)

New native-file adapter and private archive coordinator are isolated from formal
report publication. No capture, no inferred report date, no external-image fallback.
An existing day page and explicit inherited-sharing review are required before any
mutation. Durable intents and remote lookup reconcile ambiguous page/upload/block
creation without blind retries. Native file readback hash produces only a stable
page/block link, never a signed download URL. The original review must remain current.
Runner uses the existing immediate evidence wake-up but the new archive defaults off,
with sample-specific private approvals; it makes no Feishu table writes. No fields,
permissions, secrets or production data were changed. See notion-screenshot-archive.md.

## Scoped screenshot sharing (2026-10-25)

The fixed Rakuten PNG gains a gateway-owned durable consent/tombstone gate on the
existing encrypted-file route. It binds hash, byte length, microsecond timestamp,
original URL and token digest. Legacy and manual URL paths cannot bypass revocation;
no worker can clear it. No-store responses contain only PNG bytes. Notion native
file upload/readback remains internal and disabled until destination approval.
External handoff explicitly excludes the Notion page URL, requires a fresh gateway
consent lookup and rechecks current review after awaits. No Feishu writes here.
The cancelled representative-image policy is excluded from the release. Retain
the validated send-intent race fix. See single-image-share.md for deployment and
rollback boundaries; never downgrade away a live revocation gate.

## Feishu single-image link compatibility (2026-10-25)

New events use single-image-link, without a Notion dependency. Fixed field IDs/type
checks separate the renamed attachment and hyperlink. The gateway's exact-image
consent is rechecked after intent persistence; current event/round checks remain.
Existing record identity is mandatory. Webhook acceptance is not completion; a
read-only same-record verifier compares the link and every non-link field against
the private baseline. Missing read permission blocks sending/reconciliation, no
credentials or schema changes. Old events are not replayed. See feishu-single-image-link.md.

## Single-run Base read diagnostic (2026-10-25)

The manual-only fjd-base-read-diagnostic workflow uses the same repository/organization
secret context and credential precedence as the production workflows (no environment
binding). Its isolated script allows only tenant authentication plus fields, records
and the fixed reczz28R8hw3MztU GET routes. It imports no business runner and has no
webhook, vault password, Notion token or Git write permission. Logs/artifacts contain
only credential presence, numeric API errors and fixed-field/stable-source checks;
no record bodies, attachment tokens, URLs or authentication response are exported.
An empty injected secret establishes runtime unavailability, not whether the secret
is absent or inaccessible at another scope. Failure stops diagnostics; it never
replays review events, changes permissions, or repairs production records.

## Separate initial entry from screenshot update (2026-10-25)

Only newly applied events in submitReviewEvents receive initial-entry. Previously
received events, migration and old single-image-link queues are not reclassified.
The first valid initial suspected decision uses the existing Webhook immediately
after durable save and a real URL check, without an app identity, existing row or
screenshot. No image/Notion/record_id fields are included in this creation request.
Prior source dispatches, older suspected events and later rounds prohibit blind
creation or restoration of manually deleted rows. A sending intent is saved before
POST; current event/round, source history and URL evidence are rechecked afterwards.
Acceptance remains unverified; uncertain sends never automatically repeat.

Screenshot supplementation is a separate nested outbox on that same event. It
requires a unique existing row, the fixed image authorization, native evidence and
the original single-image checks; it cannot create rows. Its receipt and readback
do not overwrite the initial acceptance, and neither path modifies review history.
The external workflow's zero-match creation behavior and its event acknowledgement
cannot be proved by HTTP 200. Deployment restores the platform request path only;
actual first-row creation still needs a genuine business event and row verification.
No test event, credentials, Base field change, Notion archive or PR #2 merge is part
of this release. Existing approved single-image sharing remains unchanged.

## Native workflow readback bridge (2026-10-25)

The disabled-by-default gateway bridge replaces app API reads only after the
administrator confirms native workflow wiring. Per-task random credentials and
encrypted task registration reuse the existing cloud password; no new persistent
secret. Atomic checkpoint adds a small encrypted current-task eligibility index.
The gateway persists permit/replay tombstones and readback receipts in its encrypted
volume. First creates require zero lookup matches; image updates require one exact
record and authorized fixed PNG. Native readback compares record identity, link and
protected fields, and is explicitly a workflow attestation rather than an independent
API read. No production event/row is generated by deployment. See feishu-native-receipts.md
for endpoint contracts, finite credential windows, cross-service race boundary and
safe disable procedure. Closed or replayed historical events cannot create tasks.


### Public review gateway confirmation compatibility (2026-10-25)
Production review runs 40205496417 and 40205541859 were rejected before business
mutation because the runner public payload allowlist did not accept the gateway's
workflowFenceId. Public review/migrate now accept only a 64-character lowercase
hex confirmation ID; other operations/unknown fields remain rejected. The marker
is not a review event. Regression exercises sealed payload decoding and the actual
gateway forwarding contract. Failed production events are not replayed by release.


### New first-entry screenshot preparation (2026-10-25)
The evidence worker's production runner had retained the Notion-only reuse path,
so new accepted first-entry records never invoked native capture. Restore bounded
private capture for initial-entry policy only, independently of Notion/API upload
configuration, reusing fresh saved evidence and preserving cooldowns. No expanded
public image grant. A legacy accepted first-entry may use native screenshot-only
supplementation after wiring; it cannot enter create again or restore a deleted row.
# Native workflow selector compatibility (2026-10-26, not deployed)

Live Feishu configuration exposes Attachment ID in the HTTP value selector but
the formula editor rejects the same property. A local compatibility adapter
accepts `native_record` with scalar `record_id`, `source`, `link`, an unchanged
`attachment_ids` array, and optional `protected_fields` keyed by actual field ID.
It preserves strict match counts (zero for creation; one for existing records),
current event/round checks, the write nonce and before/after comparison. Mixed
`records`/`native_record` requests, stringified arrays, duplicate attachment IDs
and protected-field overrides fail closed. Native IDs are not represented as API
download tokens. Existing `records` callers remain compatible. This adapter does
not establish actual Feishu wire serialization; that still needs real native
workflow readback, and unmapped manual fields must not be claimed as verified.

## 2026-10-26 日报发布保存容量修复

生产未压缩公开快照已达 100,247,744 字节，新增正式报告时触发 Git 单文件保护。
保持 100 MiB 限制，超过 80 MiB 的公开 JSON 改为索引，压缩正文按最多 4 MiB
拆成 `public-parts/<sha256>.json`（base64），与索引、gzip 兼容副本及加密台账
同次原子提交。正文完整还原，不删除事件、不改变历史 checksum；相同分块复用。
旧提交/备份普通 JSON 仍可读。浏览器、原始证据备用读取、存档 runner 与只读
发布核验均校验分块哈希和全量正文哈希；禁止任意路径或外部链接。
旧分块先保留用于历史恢复，不做未经验证的清理。当前总读取内存仍随完整台账增长，
本次解决单文件发布限制，不声称实现按需加载全部历史报告。
保存错误细分路径无效/大小超限，只记录预定义文件类别及字节数，不输出业务正文。
恢复使用当日截止前成功保存草稿及原 Git 证明，先完整保存回读，再固定版本归档和
幂等发送；不触发检索、初核、台账写表或截图归档。

本轮验证：569 Node、98 Python 全通过；1360px/390px 日报固定快照、详情、导航刷新
通过。真实只读公开快照 100,247,744 字节拆为 532 字节索引和 2 个子文件，最大
子文件 5,592,419 字节；247 条线索及 10/22–10/25 四份正式报告逐字节还原、
全部历史 checksum 核验通过。此验证不代表今天已经发送，生产发送另以回执确认。
## Terminal review-command acknowledgements (2026-10-26, not deployed)

Public review normalization rejects invalid batches atomically, before the review
submission checkpoint. Previously that failure could leave its exact gateway
workflowFenceId unacknowledged forever, fencing unrelated current native tasks.
A thin review-command boundary now records a private rejected/not-applied result
for that command, plus a safe aggregate runtime result. The acknowledgement and
result share one guarded atomic checkpoint with explicit readback. An unconfirmed
checkpoint restores the prior in-memory acknowledgement and the runner's existing
save-blocked rule stops further execution. Only that exact fence is acknowledged;
no gateway request/fence is removed and live eligibility/round checks are unchanged.
If the write committed but its verification failed, the remote atomic rejected
result may already exist; restoring staged memory does not claim a remote rollback.

Review/outbox candidate preparation completes before swapping it into the vault.
Thus an exception before the first checkpoint has applied no business changes.
Errors after any business checkpoint starts retain the existing uncertain-result
and readback policy; they are never reclassified as rejected/unsent. Invalid legacy
public events are not converted, rebased or replayed. Tests cover a mixed malformed
batch, a public version conflict, exact durable fence release, an unrelated pending
fence, persistence failures, later save failure, valid/idempotent submissions and
private per-event conflicts. This change does not repair historical failed requests
automatically, alter review conclusions, or establish actual Feishu writes.

## Pending-entry URL queue (2026-10-26, not deployed)

Pending first-entry records require URL evidence newer than 24 hours, but normal
monitoring used a three-day refresh interval. Derive scheduling priority only from
current eligible queued/waiting events and refresh successful evidence after 23
hours. Closed, different-round, uncertain and accepted events cannot gain priority
or be replayed. Restricted/error evidence and deferred verifier failures retain
their original backoff; the same robots, SSRF and request-budget checks still apply.

Up to three independent original hosts are checked concurrently within the existing
batch limit, deadline and shared 24-request budget. Same-host checks keep a 30-second
cooldown; duplicate URLs cannot run twice in a batch. All workers settle before the
single cloud checkpoint. Cloud writers and review dispatch remain serialized; this
is not parallel vault mutation. URL results still pass the existing first-entry
gate and cannot manufacture a successful page or an eligible review.

Git size preflight now reports only safe file category, byte count and not-sent
classification, never file contents, private paths or credentials. The existing
100 MiB limit remains enforced. Production's generic size/path failure is not
treated as a proven specific oversized file until this diagnostic provides evidence.

## Approved repair integrated on latest production snapshot (2026-10-26)

Apply the approved eda700c review-command and URL queue changes on production
6378c0a, preserving its public storage chunking, controlled recovery and snapshot
bytes. The shared Git preflight keeps the 100 MiB guard and uses safe categories
plus an attached not-sent diagnostic. Both production size and private-path
regressions remain covered. This integration does not merge PR #2.

## 2026-10-27 历史监控线索分批同步

新增history-sync持久队列，原18字段契约，保守实际URL查重；未知网址状态空、无图先入。
不从零重编已有历史ID：先导入现有记录身份基线，再由现有网关原子分配新编号。
新受保护/history接口复用现有管理员/云端加密身份，单任务凭证，无新应用或持续密钥。
原初核仍保存，production配置history-native隔离旧直写台账；转台账仅由历史表原生流程。
公开状态仅队列计数，不公开payload/token/备注。图片网址不等于附件。
飞书工具在本会话不可用，两个目标工作流的节点/基线/实际落表必须标记未验证。
完整字段及最小接线见 docs/feishu-history-sync.md，不合并草稿PR。

## 2026-10-27 历史表初始状态改名兼容（本地补丁，未部署）

数据流保持云端18字段→历史表原生查重→网关写前许可→飞书新增/仅补空→实际回读→回执。
历史表初始状态改为“待IP对接人初核”，台账初始状态改为“待IP部门复核”；后者仅由
现有原生转台账流程写入。云端payload不含人工处理状态，不增加新凭据、入口或发送路径。
原网关在新建回读中固定要求“待核查”，只改飞书名称会产生已写入但回执拒绝的问题。
新建许可现在原子保存 initialProcessingStatus，响应和回执使用同一任务状态快照；
缺此字段的旧许可/已验证回执保留原“待核查”契约及回执哈希。已有行仍严格比较前后状态，
不统一别名、覆盖人工状态或重放事件。切换须先停发并排空在途，网关与飞书发布协调后再启用。
回归覆盖新状态、旧名称拒绝、重启后许可快照、旧许可/旧已验证回执、重复回执以及
已有行新旧标签间的人工变化拦截。旧初核/API创建路径保持history-native隔离，不在本轮修改。
本地测试结果不证明生产部署、真实新状态写入或原生工作流现场验收通过。
本地相关13项通过。完整Node回归604项中583项通过，21项因本地Unix socket listen EPERM
未通过；未修改基线对同3个测试文件复跑仍是相同21项失败。完整Python98项中96项通过，
2项真实浏览器渲染因本环境缺少Chromium未通过，未跳过或替换真实渲染测试。完整CI仍待运行。

## 2026-10-27 历史编号按首次正式日报归属（本地补丁，未部署）

依赖：scan.run.reportDay→observation.day→不可变formalReports[day].report.cohort；
只有verifyFormal成功的首次new归属可生成v2，未封版、早期未证实归属或缺真实firstSeen均等待。
不把检索自然日加一天当归属，不以checkedAt补造首次检索。v2在旧18字段外加正式日报日/
checksum、独立北京日期和原UTC ISO时间，共22字段；v1旧许可/回执仍保持原契约和哈希。
编号原子分配改用正式归属日，实际检索UTC毫秒/ISO和日期另存，重复/补图复用同一身份。
同批全新初始候选按真实firstSeen和稳定source排序，仅影响新建队列项；旧队列/旧ID不重排。
未知归属的既有ID不动，v1未知身份不得再按自然日分配新号。

有证据的更号采用现有admin会话下prepare/confirm，不重导247基线。prepare绑定真实
record_id/URL/source/旧号及完整原生导出fields，停发无在途，预留全部旧号和新号；根端仅改ID。
同形全字段实际回读除ID外必须逐字一致，confirm才切换身份并保留旧ID alias。旧task payload/
tokenHash/receiptHash不动；旧verified状态查询返回有效当前ID，缓存旧号的enrich亦可对齐。
Excel显示关联不冒充OpenAPI数组。旧registered不自动改payload，显式审核旧哈希和正式归属后
方可同event/tokenHash升级，保存完整旧payload审计并保留旧号。permitted/unknown/verified拒绝升级。

history-sync为现有Actions的管理员单条入口，先保存只读status、再重复核对同event并发送一次；
已有派发意图只查回执。沿既有admin维护授权20分钟精确source/event/token窗口，普通auto仍暂停，
只能controlled加密注册消费窗口；过期/撤销/更号锁定均阻止许可，verified消费窗口。
独立runner提前return，仅保存加密台账/安全状态，不运行检索、日报、Notion或公开快照/镜像。
普通auto原批量顺序和预算不变。v1旧许可未映射ISO时，新空ISO仅还原原回执形状/哈希，真实
非空值仍拒绝；原许可已映射ISO则严格保护原值。不会用空值兼容掩盖人工时间变化。
这些隔离测试不代表生产两场景已通过；提交、部署、六行现场回读及恢复普通发送仍待根端验收。
本地相关32项通过；完整Node 622项中601通过、21项既有Unix socket listen EPERM未通过。
完整Python98项中96通过、2项真实浏览器渲染因环境缺Chromium未通过，未跳过或伪造渲染。
实际六条计划和完整旧导出仅在本地纯函数校验，248旧号全部保留并预留6新号；没有生产写入。

### History command dispatch recovery (2026-10-27)

The deployed first-report-day release exposed a separate command-boundary issue:
`/command` retains an uncertain UUID after a GitHub dispatch error, but offered
no protected receipt readback or bounded recovery. The original GitHub failure
cause remains unknown; absence of a run or history task is not proof of rejection.
The existing administrator history maintenance GET now lists at most 20 receipts
belonging to that administrator: UUID, digest, time, status, recovery count and
whitelisted upstream status/error code only. It never returns payloads or credentials.

Explicit `operation=recover-command` is restricted to that same administrator's
original uncertain `history-sync/send` UUID and recomputed digest, source and
initial event. It requires a fresh matching validation window, paused ordinary
sending, no prepared renumber, no task for the source and no bound record identity.
The original uncertain receipt is retained in an append-only attempt snapshot;
only one recovery is reserved durably before GitHub is contacted, including when
the retry fails or the gateway restarts. Repeating this maintenance request reads
that attempt instead of dispatching again. Immediately before saving the external
dispatch intent, the window, paused state, task absence and identity binding are
checked again to cover changes during encryption/save. Ordinary `/command` retries
remain inert.

Recovery dispatches the same existing source/event, never a new business event.
The unchanged runner still demands a fresh source-bound status within five minutes,
rechecks it and persists `dispatchedAt` before the Webhook. Late original and
recovered jobs share the existing global Actions concurrency group and event token;
they must produce at most one external write. Definite GitHub rejection statuses
are recorded as failed; network/5xx/unrecognized 2xx remain uncertain. Acceptance
still requires actual native record readback, not an accepted command or HTTP 204.

## Published lightweight daily input, isolated review patch (2026-10-27)

Based on main 955a4f2, preserving the approved history-only/report-day work. Only
text renderer, secondary publisher, final runner hook, byte-read support, tests and
docs are included. Stopped Feishu API code and experimental full exporter stay on
their own branches. No new workflow, credential, permission or Railway changes.

Flow: existing final formal-receipt checkpoint -> same publicFeed -> checksum-
verified published days after manual-history boundary -> guarded body commit and
public byte/hash readback -> daily manifest commit/readback -> discovery index.
Both body and manifest URLs in the index pin immutable Git commits. Failure before
index leaves recoverable artifacts, not a successful discovery record. Existing
files and version observations are checked before writes; conflicting content is
never overwritten. Oversized reports advertise requires_segmentation with no body
URL and complete=false. All eligible dates are examined, including gaps.

Manual priority free text is deliberately excluded from the public renderer;
private review notes, transport identities and Feishu IDs never enter artifacts.
Trace uses a checksum-matched already-public Notion receipt, configured public
archive entrance explicitly labeled as an index, or explicit unavailable state.
The first verified trace remains immutable for an exported date. Failures are
isolated from Notion, group receipts, history tasks, business writes and the existing
website snapshot. See docs/daily-text-publication.md for exact files/URL modes and
the still-pending publication approval.
## 2026-10-27 — isolated historical metadata dry-run

Added tools/metadata-backfill only: local complete snapshot + reviewed evidence →
5-record JSON plan. No imports or changes to runtime, WF2/enrich, numbering,
Railway, notifications or publishing. Existing protected fields remain protected.
Country/entity exact blanks/placeholders can be proposed; preview only accepts
reviewed matching webpage screenshots with visible addresses, per the user's
clarification. No text summary or related-link column changes are included. All other native values
are fingerprinted for concurrent-change and readback checks. Conditional atomic
writes remain a prerequisite for a future separately authorized adapter; no
write adapter exists. See docs/history-metadata-backfill.md for input contract,
evidence requirements, pause/resume and remaining production acceptance scope.
Validation: 6 focused tests, full npm suite 636/636 and existing project Python
venv cloud suite 98/98 passed. Synthetic CLI continuation produced no duplicate
proposals. No real Base snapshot/connector available in this environment; actual
249-row inventory, source verification and production readback remain unverified.
Follow-up screenshot semantics: user explicitly requires an address-bearing
screenshot of the original webpage in preview_image_url. Added reviewed visual
match/visible-address evidence gates and negative cases for product/logo/no-address
or mismatched-page images. Related-link column untouched. Focused 7/7 and full
Node 637/637 pass after this revision; sample plan regenerated with three fields.

## 2026-10-27 — independent history notes cutover planning

User authorized renaming the history table's related-link text column to notes,
retaining its field ID and all historic content. Added offline history-notes
contract only; legacy strict 18/22-field payloads and receipts are unchanged.
Notes append without deleting old links, initial summaries cite facts, and change
notes require the original ID and a distinct preallocated new row/ID. No allocator,
production route, workflow edit or column rename is implemented here. Production
history writes must stay paused across a separately coordinated cutover; the old
snapshot_url mapping cannot safely continue after rename. See history-notes-cutover.md
for affected paths, field-ID uncertainty and the unrelated ledger fldEFLQwAo warning.
Notes validation: 4 new focused cases; full Node 641/641 and Python cloud 98/98
passed. Two independent synthetic append plans preserve historic mirror content.
Actual history field ID/workflow binding, in-flight task reconciliation, runtime
routing and change-row allocation remain prerequisites, not verified deliveries.
Owner handoff clarification: branch HEAD is 955a4f2e0884c9f8da65c892e4a385a7248d062e,
not PR6. Read-only origin/main fetch resolved to
496b02f01529b7f65f35bbde251ee312e043945b; ancestry check confirms PR6 is not in
HEAD. No merge/rebase performed. The 641/98 results apply only to the older base
plus local changes. See history-notes-owner-handoff.md for the unimplemented
runtime migration and owner-specific file/contract/test acceptance checklist.

## Latest user override — manual preview, related screenshot, separate notes

Supersedes the earlier rename/automatic-preview proposal above. Never rename
related links to notes. Preview is human-only across ALL automatic paths; related
links retain their column and receive only verified address-bearing webpage
screenshots; notes are a separate newly added text column next to preview.
Offline metadata contract bumped to v2, with screenshot_url explicitly bound to
the related-link field and preview_image_url/snapshot_url rejected as candidates.
Notes prototype now rejects the related-link column. Old production 18/22-field
contracts remain unchanged; their automatic preview writes require owner cutoff
and version migration before resuming. See updated owner handoff for full scope.
Latest validation: metadata 8 + notes 4 focused cases, full Node 642/642 and
Python 98/98 pass on 955a4f2 plus local changes (not PR6 integrated). Parent reports
blank notes column already created to the right of preview: 20 columns, 249
original records unchanged. Its actual field ID is still unknown; do not recreate
or guess. Workflow mapping/manual-preview production protection remains pending.

## Executable opt-in history v3 compatibility module (local only)

Added standalone v3 service/dispatcher, shared evidence validators packaged under
gateway, with stable tools re-export entrypoints. New event registration atomically
reserves unique IDs in the existing store, retains first-row identity and separate
change lineage, enforces manual-preview omission, handles unknown results by
lookup/readback only, and limits batches to 5 at 1-second spacing. Legacy 18/22
contracts and server remain unchanged. No adapter, HTTP mount, producer or native
mapping is installed. Atomic snapshot writes + durable operation lookup are
required to enable; ordinary Feishu find-then-update is not claimed sufficient.
See history-v3-release-window.md for a single-writer rollout and remaining gates.
V3 validation: 13 focused cases (25 across this task), full Node 655/655,
Python cloud 98/98, isolated gateway-image import and diff checks passed.
Five synthetic dry-run records: 2 proposed, 1 unchanged, 2 blocked. Real first
batch unavailable without actual field IDs, native export and reviewed sources.
Private real-sample follow-up: parent supplied verified field identities and five
actual rows (has_more=true). These data stay only in mode-0600 files outside the
repository. Public-address source review yields four country-only candidates and
one protected skip; no entity/preview/screenshot/note mutation. Incomplete snapshot
still fails the write-capable planner. Gateway locking/idempotency and pre-write
reads are local safeguards, NOT proof of Feishu CAS or cross-system transactions.
No new persistent credential or enterprise grant; stop extending abstractions.

## 2026-10-27：history v3原生单writer接入（本地，未发布）

后续授权允许当前任务接管原owner历史生产入口。已rebase至PR6 496b02f，保留日报和通知代码。gateway/server挂载v3注册/身份/许可/回读，cloud/history-sync及history-only路由新生产器；旧18/22回执语义保留，但旧注册/许可/恢复窗口禁写。此前“未挂载server/需原子适配器”的阶段描述已由此更新取代：采用现有原生writer、串行持久幂等与写前查找/写后核对，明确不承诺Feishu CAS。简要展示所有新自动patch不含该列，关联线索只接审核截图，独立备注用于新行摘要或原号+变化。真实变化从正式报告取证、另号另行，同事件只许可一次。

完整合同与切换门槛见history-v3-release-window.md及history-notes-owner-handoff.md。尚需完整现场schema、排空旧队列和原生节点配置验收；不能用离线contract或模拟native测试替代真实回读。首批5条私有dry-run为4国家候选+1保护跳过，has_more样本未冒充全表快照。没有生产写入、push、部署、新凭据或权限。

收口安全修正：原v3生成器会扫描全部冻结报告，原先仅文档要求复核范围，存在误建历史变化的风险。已增加默认country-pilot策略、最多4个精确国家候选event_id白名单以及2026-10-28正式报告硬下界；pilot在注册/分号前拒绝所有新建事件，云端队列和网关preflight共同执行，旧缓存不能绕过。事件模式不自动启用，须既有管理员另行显式配置。没有新增角色、凭据或权限。

## 2026-10-28 maintenance preparation before history v3

A separate main-based release adds GET `/maintenance/history-sync/backup` behind the existing admin session. It resolves data-cloud to a commit before decrypting its vault and exports every persisted history queue entry, history/workflow task (including permitted and unknown), identity, ID reservation, retained receipt and command record. Authentication fields and bearer image URLs are redacted; config/users/sessions are excluded. The export includes state counts, cloud revision, content digest and explicit limitations: separate capture times, no cross-system atomicity, no direct replay, and Feishu schema/records must be exported separately. Cloud read or decrypt failure aborts the export; partial data is not labelled a complete snapshot. No legacy routes, switches, writer permits, schedules or notification flows change.

The administrator download UI creates its DOM anchor lazily when clicked, not during portal initialization. Regression tests exercise real anchor append/click/remove/revoke lifecycle with a faithful document fixture, error paths, credential exclusion, all task states and the admin-only HTTP route. This preparation does not enable v3 or validate Feishu native array transport.


### 2026-10-28 read recovery
Dashboard refreshes re-read and authenticate the remote envelope after cache expiry,
but only re-run complete JSON validation when authenticated compressed bytes differ
from the last fully validated body. A changed invalid body is never cached or
served from stale fallback. This avoids repeatedly parsing the same ~213 MB
production dashboard every minute. Validation consumes tokens through a bounded
Writable sink instead of creating an async-iterator promise per token; byte,
time, nesting, full-tail syntax and gzip checks remain enforced. Backup parse
failures log only elapsed time, compressed byte count and abort classification;
no payload, credentials, source URLs or raw exception messages are logged.
Regression covers identical, changed-valid, changed-invalid and upstream-auth
failure refreshes. Local socket tests may require CI because this work runtime
rejects Unix socket listen with EPERM; never suppress those assertions.
Production backup and dashboard restoration remain unverified until deployed
and observed separately. This patch does not change history gates or notifications.
# Read-only Feishu native transport acceptance (2026-10-28)

## Integration with the pending v3 release (2026-10-28)

Merged preparation main `9e8ab8a` into the pending v3 branch. Both maintenance
panels and both gateway protocols remain available. The gateway and cloud runner
share the strict single-history command validator; native-probe is accepted only
for the same four fixed source keys with no extra fields. Without this integration,
the v3 validator would reject the newly deployed read probe before dispatch.
Regression covers all four allowed keys, an out-of-scope key and extra payload.
The Docker-contents startup smoke test continues to pass with both modules.

Local integration regression: Node 681/703 passed, with 22 Unix socket tests
blocked by host EPERM. Python 98/100 passed after installing CI dependencies;
two real-browser rendering tests failed in the local runtime. Full remote CI is
required. No production mapping, history write, notification or deployment was
performed by this integration. Feishu transport acceptance remains outstanding.

PR #7 requires complete typed native records; selecting all 20 fields in the
Feishu lookup does not prove the HTTP serialization preserves those values.
Before retiring the accepted legacy path, this separate preparation adds an
admin-only `history-sync/native-probe` command for the four approved country
targets. It reuses the existing cloud job, encrypted checkpoints and history
webhook. It never queues or replays a business history event.

Flow: admin selection -> encrypted command -> cloud checkpoint -> sealed probe
registration -> durable dispatch intent -> existing Feishu native lookup ->
`/history/native-probe/capture` -> private admin report. Registration/capture
require paused legacy sending, a confirmed baseline and no unresolved history
tasks or maintenance window. The callback always returns `allowed:false` and
cannot mutate business tasks, identities, rows or notification configuration.
Each source has one probe; ambiguous transmission is status-only thereafter.
Probe tokens expire after 30 minutes and are omitted from admin reports.

The report preserves the raw bounded sample, count, shape and hash but explicitly
does **not** certify a complete native record snapshot. Production mapping must
be backed up, then temporarily point only preflight reads at this deny-write
callback while senders are paused. A fresh native table export remains required;
gateway audit snapshots do not include the Feishu rows. Do not promote PR #7 or
enable writes until real typed values, empty values, link/attachment/relationship
fields, counts and full record identity have been compared. Restore the saved
mapping if the native transport cannot preserve them.

Regression covers callback authentication, exact target scope, pause/in-flight
gates, preserving business state, token redaction, nested values, immutable
captures, checkpoint-before-send, no ambiguous resend, webhook origin validation
and the real gateway routes. Full local socket tests require a runtime permitting
Unix sockets; CI is the authoritative full suite when the local host returns
`EPERM` on `listen`.

### Attachment field compatibility before the v3 cutover

The live history and monitoring tables now use attachment fields for 简要展示.
The native history-to-monitoring workflow separately copies the manually supplied
attachment. History v3 still never writes this field. Its configuration UI and
server now require type 17 for manual_preview, preserve complete attachment data
in the full-row hash, and accept only null or an empty attachment array on a new
row. Nonempty or text-shaped new-row values fail receipt validation and pause.
Regression uses native attachment fixtures and checks changed attachment tokens,
wrong schema types, and empty/nonempty new-row receipts. No production row or
workflow fixture is committed. Local Node 683/705 pass; 22 socket tests hit host
EPERM. Python 98/100 pass; two rendering tests remain local-runtime failures.
Full remote CI is required before any release claim.
## 2026-10-28 暂停 Notion 路径
生产 runner 强制 FJD_NOTION_PAUSED 并剥离子进程的 NOTION_TOKEN；三个现有工作流停止注入该令牌，截图 Notion 归档同时保持关闭。旧 Notion 页面、回执与仓库凭据不删除。正式快照经加密持久化 ACK 后产生独立 publicationReceipts（saved，encrypted-ledger），用于继续原冻结/群简报/公开文字输出流程；不伪造 Notion 或飞书 archived 回执。飞书云文档仍由现有归档执行方完成，完成回执发布映射独立验收。旧已发布报告不修改；未确认保存不得发送。
回退必须经业务确认后同时恢复 runner 策略与工作流令牌注入；不能仅改页面提示自动恢复 Notion 写入。


### PR #7 acceptance checkpoint after the Notion pause

Integrated current main (including PR #15 and the refreshed public snapshot)
without restoring Notion tokens, writes, or trace links. The sole merge conflict
was in this append-only architecture log; both decisions are retained. This is
branch preparation, not a deployment or a history-send enablement.

Live acceptance established that the two manual-preview columns are attachment
fields and the history import create/update nodes no longer map that manual
field. The separate transfer workflow copies the source attachment. A one-shot
native raw-JSON probe returned HTTP 400 before any write permit; full typed-row
transport remains unverified. The temporary JavaScript-node draft was discarded.

The cloud status observed on 2026-10-28 reports attachmentConfigured=false.
This means the runner has no complete selected application credential pair; it
does not prove which Secrets exist or whether a configured application has Base
permissions. The next API-read option must reuse baseAppCredentials precedence,
request only field/record reads for the authorized history table, and keep the
native workflow as the sole writer. Credentials belong in the existing GitHub
Secrets slots, never in source, logs, reports, or chat. The existing single-image
read diagnostic targets the monitoring table and is not history acceptance.
A successful API read alone must not be labeled complete native workflow
transport: explicit empty values, typed attachments/relationships/URLs, stable
identity, complete lookup and post-write comparison still require validation.


### Existing-workflow JSON transport, 2026-10-28

The owner explicitly retained the existing native workflow and clarified that
new history rows leave manual attachment preview empty for later human input.
No application credentials or new app permissions are a release prerequisite.
The existing create/update nodes omit that field; no empty patch is sent to
existing rows. The independent transfer workflow still copies existing manual
attachments to the monitoring ledger.

A real read-only probe returned HTTP 200 after proper JSON escaping. A full
20-field draft exceeded Feishu's per-node referenced-formula limit. Combining
record serialization into one formula succeeded: the capture contains exact
record ID, all 20 field IDs, URL link/text, numeric timestamp, actual remarks,
and measured empty attachment/relation arrays. This is native transport evidence,
not a successful write/readback or a complete multi-record/event-mode acceptance.

Added a bounded records_json decoder for the country pilot only. It requires
one actual lookup result, the exact target record, complete configured fields,
and verified cell shapes; nonempty attachment/relation values are explicitly
unsupported and block writes rather than being replaced with empty arrays.
Encoded input cannot inject lookup_complete or alternate records. Existing raw
native-record contracts remain unchanged. Full-row hashes still catch changed
notes, URL text, dates and attachments after a write. The workflow must use an
exact-record-ID lookup before enabling this transport. New/change event mode is
not enabled by this adapter. No production business write has occurred yet.

Targeted regression: 21/21 passed (including 5 transport integration tests).
Full regression and remote CI for this addition remain pending.

## 2026-10-28 stopped native pilot reconciliation

Production pilot 20261010-001 reached a valid v3 preflight at 09:24:55Z,
then native run 7701647212519148831 stopped at switch 10 with condition 0.
The modify/readback nodes did not execute. Both gateway and native workflow
were paused; the permit is retained and must not be blindly resent.

Dependency flow: the existing authenticated administrator maintenance route
calls historyV3.reconcileUnwritten; the portal uploads evidence through that
same route; cloud single-task status then records the terminal failed state.
No Feishu app credentials, direct write API, retry permission, report/schedule
change, or new authentication surface is introduced.

Reconciliation requires a paused gateway, an operator-confirmed stopped native
workflow/run, exact task hash, five minutes after permit expiry, and an export
captured after expiry and within five minutes. All configured fields must
match the preflight before-row hash. Any changed field or actual write blocks
unwritten reconciliation; the original receipt can still verify a real write.
The audit preserves the original permit and records the export hash and run ID.
Cloud delivery excludes failed tasks, and a fresh explicitly prepared candidate
requires separate configuration, registration and single-send acceptance.

The deployed native lookup uses unique history ID plus URL and exact record-ID
validation at the gateway, not a direct target_record_id formula filter.
Country write/readback and daily new/change paths are still not accepted.

### Daily initial native transport (2026-10-28)

After the four country pilots, the daily rollout uses a separate `daily-initial`
policy: only checksummed formal-report new leads at/after the cutover date can
register. Existing metadata and change events remain outside this policy. The
native initial preflight must serialize an actual zero-match lookup across URL,
source key and reserved history ID; a nonzero count cannot receive a permit.
The receipt requires one exact operation record with all schema fields and an
empty manual attachment cell. The existing nonce, expiry, deduplication, reserved
number and complete write-field readback checks are preserved. Manual previews
are omitted from creation and never synthesized. Identity resolution prioritizes
current formal new leads so a historical backlog cannot starve daily entries.
Native mapping and live initial acceptance remain required before enabling this
policy; passing unit tests or saving configuration does not constitute rollout.

### Retire a v3 task before permission (2026-10-28)

A stopped native run can leave a v3 task registered after preflight rejects its
transport. Such tasks correctly block policy reconfiguration, but the legacy
retirement and permitted-update reconciliation operations cannot end them.
The administrator maintenance route now exposes retire-unpermitted, with a
fixed portal form. It never calls Feishu or grants a retry. The authenticated
administrator name is supplied by the server, not the request body.

Within the same store mutation used by preflight, retirement requires both
channels paused, no conflicting legacy activity, an exact event and payload
hash, operator confirmation of a stopped native run, an expired registration
write window, and no permit/plan/record/receipt artifacts (even null ones).
It preserves the task, identities and reserved numbers, records the operator,
run, hash, time and expired window, and uses terminal failed with the explicit
reason operator-retired-before-permit. This is an operator cancellation, not
a claim of failed native writing. Identical repeated evidence is idempotent;
conflicting evidence is refused. Late preflight, receipt and registration do
not revive the event. Other unresolved tasks still prevent configure.

No production event is hardcoded. Existing date transports and native mapping
are unchanged. Tests cover guards, atomic rejection, audit preservation,
idempotency, late requests, other-task isolation and real HTTP administrator
permissions, including spoofed actor rejection. The portal form is exercised
locally at desktop and mobile widths with mocked maintenance responses; this
is not production/native-write acceptance.

The same rollout adds native_first_discovered_date to daily-initial create
permits only. The alias is derived from the actual plan.patch field selected by
the unique schema name 首次发现日期 (type 5), never the current date or reserved
number. Missing/ambiguous schema, missing patch value, nonnumeric, negative or unsafe
milliseconds, non-UTC+8-midnight values, or dates beyond year 9999 reject before
issuing a nonce. The fixed UTC+8 date is rendered YYYY/MM/DD for the native
TODATE(text) input. The existing numeric write_fields, plan hashes, payload and
event identity remain authoritative and unchanged; other modes/kinds/actions
receive no alias. This adds no transport or receipt coercion. Node 7 must return
its actual native date timestamp; node 8 still compares exact milliseconds.
Regressions include UTC day crossing, leap day, year end, invalid ranges/types,
non-midnight values, excluded actions, transactional rejection and readback drift.

Permits also expose native_create_shape_supported, a read-only compatibility
flag for the fixed native node. It is true only for daily-initial initial/create,
a valid native date, exactly the nine named create-field IDs in the configured
allowlist, and a patch containing exactly those IDs plus history_id/url/source_id/
note_text bindings. Extra screenshot/country/entity keys are unsupported even
when empty; missing keys and other combinations are false. The patch is never
filtered. Node 5 must require allowed=true, action=create, event_kind=initial,
native_create_shape_supported=true and a nonempty native date before node 6.
For workflowJsonTransport + daily-initial + initial/create only, an unsupported
shape rejects atomically before nonce/plan/permit state is persisted. The task
stays registered, does not lock later permits, and can use the expired-window
unpermitted retirement path. Other transports and country/metadata behavior
remain unchanged. No automatic resend is introduced.

The existing administrator status display now includes the current config
projected to table_id/schema/bindings/create_field_ids for manual file reuse.
It uses the same response, adds no request or endpoint, and omits credentials
and policy from the upload configuration.

### Fixed source-key diagnostic
Manual-only read-only Actions diagnostic reads the pinned data-cloud vault commit,
authenticates it with the existing vault cipher, verifies the fixed 2026-10-28
formal report and two unique private URL rows, and projects only URL/source key/day,
key provenance and an existing initial event ID. It reuses production canonical
and digest functions; no queue, registration, checkpoint or delivery is invoked.
No gateway request or Railway deployment is part of this diagnostic. Failures emit
one fixed code. Tests cover output projection, immutability, duplicate/conflicting
identities, invalid formal proof and GET-only transport.

### Fixed receipt-only recovery for the already-created 20261028-001 row
The administrator authorizes only the constant event/source/payload hash/record/run
in history-recovery-contract.js, while both gateway channels remain paused.
Native UI evidence must establish that the existing Webhook belongs to the original
workflow and its published recovery branch performs only lookup and receipt, with
normal creation explicitly excluding recovery input. workflow_id in JSON is a
binding assertion, not cryptographic proof of the remote workflow's identity.
The command contains only source_id, recover-receipt mode and recovery_id. Actions
requires automatic history delivery disabled, loads the existing encrypted task,
checks its original payload hash, and uses its existing token to claim once. The
gateway persists dispatching atomically before releasing the original nonce; a
lost response cannot be claimed again. The existing webhook secret is the sole
destination, never a command parameter. Transport failure becomes unknown without
retry. Authorization/status/results never expose tokens or nonce. No preflight,
create/update, queue registration, plan replacement or direct verified assignment
occurs. The original receipt validator alone confirms the full actual native row;
recovery additionally pins its record ID. Existing task/identity audit is retained.
The grant lasts at most 20 minutes and never beyond the original seven-day read
window. No renewal/retry UI is provided after a claim or expiry. Tests cover fixed
scope, pauses, expiry, concurrency, credentials, uncertain send, and transport
shape; existing receipt regression verifies full fields and manual protections.


## 2026-10-29 original-page evidence and scheduled images

See [page-evidence-release.md](page-evidence-release.md). The independent release
contains only upstream evidence classification, live report/site filtering,
lightweight draft confirmation and explicit images operation resolution. Gateway,
initial delivery configuration and sealed historical data are unchanged. Native
change transport remains offline.

## 2026-10-29 配置与运行中心模式
日报/线索导航置灰，直接旧hash回到配置页。启动不下载 leads/public-scan/完整公开快照；自动刷新及读取最新结果只取 status.json，轮询改为120秒。保留本机历史及配置、显式保存/同步能力；云端定时任务和飞书入表不变。状态读取不得降级为全量snapshot请求。

## History v3 terminal reconciliation (October 29)

Cloud readback previously mapped every non-verified gateway state to pending,
including two audited unwritten failure transitions. Both automatic and single
status handling now accept only exact event/history bindings: verified with a real
record ID, or explicit record_id:null for operator-retired-before-permit and
metadata native-run-stopped-without-write. Unknown failures, missing bindings,
permit/unknown states and status timeouts remain fenced; none grants a retry.
Single inspect must additionally bind payload/source and fetch authenticated status.

Read-only terminal observations are checkpointed together, before any new register
or send. Queue identities are durable before registration, sending markers before
HTTP, and outcomes after HTTP. Persistence failure propagates and prevents further
network mutations. Restart after ambiguous send only reads status, never replays.
Daily-initial and metadata exclusions remain unchanged. No gateway changes or
new writer/transport are included; use one existing controlled source at a time,
query exact event first, then await native receipt before the next source.

## 2026-10-30 电商主商品发现与续查

仅 catalog.kind=market 的云端检索/单站补查/网址复查应用新规则。
非电商与来源不明保持原路径；没有品牌图文证据的页面不入库。
market-page.py 使用 lxml 抽取主商品，移除可识别的推荐/导航/广告/评价区域；
商品标题、主图、SKU、描述/购买控件、与标题和 URL 一致的 Product 数据组合判定。
URL 形状和 canonical 均不能独立确认详情。脚本空壳/访问限制/结构不明为待核实。
图片证据复用 firstImagePass 和 imageMatches 的原有判定，必须关联当前主区域图片
且参照图 brandIds 属于当前检索品牌，不把匹配分数冒充完全一致或侵权结论。
当前快速图片比对未确认时保留候选，不作完整阴性结论。

云端 scan 内只有一个顺序抓取器：每次 plan 最多访问5个候选页（含列表，因此比
每入口5个详情更保守），每列表本次最多展开10个相关卡片，深度最多2；
每检索批次最多24次 HTTP 请求（含 robots/跳转）、45秒实际展开时间，
单页8秒，相同主机请求间隔至少750ms，重试0次；严格受扫描总截止时间约束。
索引请求间等待不消耗45秒展开额度。复用 detectUrl 的 DNS/SSRF/robots/访问限制
检查与同批缓存，不增加 Railway 抓取。现有图片核验仍受其独立时间预算约束。

marketDiscovery 按 plan+关键词组合保存完整已提取的相关候选前沿、重试时间和
近期已核验决策；超过10/5限制的候选保留，失败20分钟起退避，上限24小时。
同批重复链接仅抓取一次；候选续查优先复用前沿，不重复请求搜索索引；每批最多2个优先续查位占用原有批次额度。
6小时内复用主商品决策，保留原证据时间；任务总预算耗尽后由下一批续查。
深度超限显式待核实，不擅自重置深度。当前不会执行列表分页/全站递归。
请求数/原始索引数/保留详情数/待续查分别记账；待续查不标记组合完成或有效零结果。
队列随现有加密台账 checkpoint 保存，浏览器迁移不能覆盖云端队列。运行历史仅保存展开统计摘要，不复制完整候选前沿与图片证据。

只去除明确的 utm_*/gclid/fbclid/msclkid；保留商品、SKU、变体和卖家参数。
存在明确 SKU 与结构化 seller URL 时可按平台/主机/卖家/SKU/参数合并；
缺少这些证明时按保守 URL 去重，不根据标题合并。来源入口合并到 marketEvidence。
旧记录的原 URL、ID、首次发现、人工字段不变，新的最终地址保存在证据中。

网址复查使用 market-primary-v1 extractionScope，与旧整页快照分离。
新范围首次只建立基线；saveUrlCheck 的 beforeKey 及 qualifyPageChange 均禁止
跨范围比较；推荐区域轮换、搜索摘要变化、解析升级不能制造实质变化。
历史快照/事件/封版校验值不重写。后续主商品真实差异沿用既有变化规则。

验证入口：npm test；Python unittest discover；scripts/market-discovery.test.mjs
覆盖解析、假HTTP、真实scan编排/保存、跨批续查、范围基线与人工数据保护。
fjd-market-check.yml 仅手动读取3个既有公开页面，最多12请求/30秒，不导入runner、
不读取凭据、不写台账/日报/通知。成功退出仅表示只读检查运行完成，页面受限仍
须按结果 JSON 的 pending/observations 报告，不能冒充成功获取详情。

回退：回退本次检索源码提交并保留 marketDiscovery/marketEvidence 扩展字段与所有
业务数据；不得恢复整页/主商品跨范围比较，page-change-evidence 范围保护需保留。
无新凭据、服务或自动定时任务。浏览器手动索引入口未迁移为原页爬虫；当前公开
站点只开放配置/运行中心，新的云端详情校验不向 Railway 转发。

## 2026-10-31 历史电商入口专项

用户授权对已有入口展开商品详情，归入10/31实际检索周期。market-history 工作流
复用现有监控锁、加密台账、scan/marketBatch、保存确认及日报草稿机制；不调用
通知/Notion/飞书写表函数。必须处于请求日的真实18:00–09:20周期，且未封版，
否则拒绝；不改时间戳、不迁移历史日报。每次最多6批，每批6个入口、24次页面请求，
总运行预算6分钟；计入原720周期预算。未完成入口由原定时任务每批最多2个名额
续查，只在同一目标周期内运行，不新增定时器，不占用未知未来日报。

初始盘点区分目录电商、列表形状候选、详情形状候选、未知及社交搜索；不能把
URL形状当作已核验页面或精确归因。原254条/60电商是公开基线，执行时读取生产
台账重新统计。仅入口候选与未知进入专项；来源表原记录、人工信息与ID保留。
一入口可产生多个经主商品核验的详情；URL已存在则复用，不制造新增。
按实际观测写reportDay=10/31、firstSeen使用真实10/30晚间采集时间。配置仍取
当前有效监控品牌及termRules；来源域名取既有平台目录，允许合法商品子域。

详细根入口检查记录与待续查保存在现有加密state.marketHistory/marketDiscovery；
公开 market-history/YYYY-MM-DD.json 仅包含已有公开标题、URL、稳定ID、HTTP结果、
来源关联、计数及保存提交号。checked仅指有实际观察/失败检查，预算未执行不计。
新增结果已保存后才更新公开统计；真正写入以data-cloud回读及公开观测事件为准。

10/31专项实测发现京东列表同时给出 item.jd.com/数字.html 与
item.jd.com//数字.html；仅此已知平台商品编号路径归一化，查询参数全部保留，
其他平台双斜杠不变。避免同一详情重复消耗预算；不会把脚本骨架当作商品正文。
专项首轮36次请求只需约几十秒，但逐批重复生成并回读完整公开快照占用多数时间。
后续批次使用既有progressOnly原子保存（仍更新草稿及Git确认），收尾再完整保存并
verifyWrite回读，保留失败停止机制；不改变存储格式或省略最终保存验证。

### 2026-10-30 历史入口实测后的乐天修复
真实岩佐商会列表使用 risFil 内表格单元格，详情无 h1，旧解析器遗漏3个相关
商品入口。仅对 item.rakuten.co.jp 的上述网格识别同店铺两段商品路径，排除分类
及导航；详情要求 pagebody Product、可见商品名与元数据一致、SKU等于URL中的
店铺:商品编号、唯一主图元数据。正文只取核实的主商品区域，推荐命中不算相关。
该域实际使用EUC-JP，HTTP读取按声明解码，其他来源解码保持不变。主商品提取
scope升级到v2，旧快照只能作为历史证据，不把解析器升级认定为内容变化。
仅重开本周期旧版乐天入口的解析检查，保留其他完成项、旧线索及人工字段；
已有截止/封版、请求预算、冷却和保存确认不变。回归包含真实模板的最小固定样本、
乱码、SKU/可见名称冲突、无图、推荐区误命中及旧缓存/快照兼容。
专项续查次序明确为：未实际访问入口→需修复重验的乐天入口→尚未访问的子商品→
已到重试时间的失败地址，避免已有空队列状态被误当作已访问，或失败重试挤占新入口。

专项任务的ubuntu-latest在本次执行中分配了24.04及26.04两种镜像；26.04两轮依赖准备
明显延长。将该专项任务固定为已完成真实采集的ubuntu-24.04，避免环境漂移挤占15分钟
作业上限。只调整专项运行环境，不改变其他工作流、采集预算、权限或保存协议。

## 2026-10-30 native source association compatibility

The narrower replacement for unmerged PR #28 keeps fldeDsHGN7 as text and resolves
only that known history field by ID/type in cloud creation and the native fixed
13-field gate. A new same-name relation cannot capture old text payloads. Existing
event hashes/verified tasks and original receipt checks remain unchanged. Native
association is separate postprocessing, not gateway-verified business creation.
See [history-source-native-relation.md](history-source-native-relation.md) for the
untested native contract, downstream naming constraints and deployment boundary.
No app credentials, new API, schema reader or processing-state trigger changes.

The same compatibility boundary now resolves monitoring select fldGAnWiwP by ID
in its API schema/create path, retaining legacy unique text/select fallback for
other caller schemas and refusing same-name relations. Existing update fields and
processing-state triggers are unchanged.


### 2026-10-30 历史电商展开线索的首次入表来源说明
仅在正式日报的新发现事件、真实首次发现时间、历史入口清单、主商品核验来源及
对应运行新增记录一致时，在现有备注说明事实摘要中补充“基于电商平台类历史线索
进一步核查获得，由历史列表入口展开并核验商品详情页后收录”。复用原备注契约、
字段和初次入表链路，不调整网关、工作流、事件ID、日报校验或人工备注。已发送/排队
载荷和已入表记录不重写；不存在真实来源依据的普通新线索不加此说明。
来源判定也可使用保留的原线索与历史运行记录，不依赖活动补查任务永久停留在同一天。

## 2026-10-31 文字日报 pending-only 覆盖兼容

文字导出原三类覆盖校验不涵盖“已尝试、仅待续查”的冻结行。新增由冻结 coverage.rows 严格证明的互斥第四类，原概览数字与正式checksum保持不变；缺证据不推算。历史无pending schema在零差额时兼容，旧正文/清单不能重写。异常日志仅使用静态安全原因码。
新增单日手动文字补导出入口，默认只读、必须指定日期和checksum，复用监控锁，仅目标body/manifest/index可写。独立于扫描、业务投递及网关。详见 daily-text-recovery.md。

## 2026-11-02 — local maintenance export integrity and failure classification

Scope/data flow: admin-only GET `/maintenance/history-sync/backup` pins the cloud
revision, authenticates compressed vault bytes, streams/validates the whole JSON,
selects top-level history fields, redacts the gateway/cloud snapshot and hashes
its exported data. Only the selector and this route's failure diagnostic change.
Writer, IDs, queues, permissions, settings and production data remain untouched.

Synthetic reproductions on main 825bde3 establish two defects: a non-object JSON
root is filtered to empty output then accepted as `{}`; a surrogate pair split at
the parser's 256-code-unit token boundary becomes two U+FFFD characters when
Stringer independently UTF-8 encodes its pushes. Lone JSON surrogates also change.
Validate the original root token and escape surrogate code units in serialized
JSON before Stringer pushes UTF-8. Do not pack unrelated values in memory.

Failure diagnostics add only fixed categories (`plain-limit`, `selected-limit`,
`root-invalid`, `timeout`, `gzip-invalid`, `json-invalid`, `unexpected`), stage, byte counts and
elapsed time. No input fragments, parser messages, keys, identities or secrets
are logged. Existing 2 GiB plaintext, 32 MiB selected output and 45-second bounds
remain; exceeding any limit or invalid trailing input yields no snapshot. Escaped
surrogates use more output bytes, so a near-limit Unicode-heavy selection may
correctly fail earlier under the unchanged serialized-output bound.

Regression: original admin authorization/method/revision/no-mutation checks,
HTTP 503 with no data on invalid root, nested/escaped/multibyte strings spanning
parser/gunzip chunks, lone surrogates and Unicode keys, large unrelated fields,
all history/identity/reservation preservation, corrupt gzip/ignored trailing JSON,
each resource limit, redaction and SHA-256 over exported data.

These are local integrity fixes plus diagnosis, NOT proof of the observed
production 503's root cause or proof the live export now succeeds. No production
vault or authenticated service was accessed. A synthetic 21,888,950-byte ignored
structured array took ~2.95s on the baseline in this environment; this establishes
token-volume cost, not production timeout or OOM. Deployment of the gateway would
be required to obtain the new diagnostic from the existing UI download; approval
and live acceptance remain with the parent task. No alternative API is added.

## 2026-11-02 — avoid object-stream work for ignored vault tokens (local follow-up)

The single post-release UI audit request returned HTTP 503 after 46,673ms. Its
structured Railway diagnostic (`@event:gateway-history-backup-parse-failed`)
reported timeout / stream / 45,005ms / 331,972,608 plaintext bytes / 0 selected
bytes / 20,870,296 compressed bytes. This proves the 45-second streaming limit
expired before any history data was selected, rather than either byte limit.
The service stayed Online with 1/1 replica. No request was replayed.

Data flow remains authenticated compressed bytes -> bounded gunzip -> the same
pinned stream-json 1.9.1 syntax parser -> selected JSON -> existing redaction and
checksum. The previous parser forwarded every ignored token through a root-check
Transform and a general path-stack Filter. A fused Transform alone saved only
~15% on a 21.9MB structured fixture. Selection at the parser's public push output
boundary instead drops ignored tokens before they enter object-mode stream
queues/callbacks. Depth and the current top-level key suffice for this fixed
history-prefix selection; full path-stack maintenance is unnecessary. No private
parser fields or syntax methods are changed. Selected packed keys are serialized
with Stringer's useKeyValues option, preserving the existing surrogate fix.

The original root is still validated before filtering. All source bytes,
including ignored data after history fields, still pass the original syntax
parser. Selected output is returned only after the entire pipeline succeeds.
The 45-second, 2GiB plaintext and 32MiB selected-output bounds, safe diagnostics,
admin authentication, response scope, redaction and hashing are unchanged.
No API, writer, identity allocation, queue state, setting or permission changes.

Regression adds alternating selected/ignored containers and scalars, malformed
ignored tails after complete identities, and 60 deterministic nested fixtures
compared with native JSON top-level selection. Existing root/gzip/Unicode,
resource-limit, HTTP authorization/fail-closed, redaction and hash tests remain.
The standalone scripts/history-backup-benchmark.mjs generates synthetic gzip
fixtures incrementally (no full giant input in memory), places every selected
field at the end, and measures each version in an isolated child process under
unchanged production defaults. Its reported maxRSS includes worker startup and
compressed input but excludes fixture generation. This benchmark is manual,
not part of ordinary unit tests or production startup.

Production acceptance still requires a separately authorized controlled release
and one UI read. Synthetic improvement does not establish the unknown production
vault's total expanded size/token mix or guarantee it finishes within 45 seconds.

Measured on Node v24.19.0, sequential isolated processes, history at the tail:

| Expanded fixture | Old wall / peak RSS | New wall / peak RSS | Output |
| --- | --- | --- | --- |
| 134,548,828 bytes | 15.886s / 134,824 KiB | 6.855s / 87,228 KiB | identical SHA-256 |
| 537,179,868 bytes | timeout at 45.027s / 156,056 KiB | 26.396s / 134,312 KiB | new equals expected SHA-256 |

The large old run stopped at 366,608,384 plaintext bytes with selectedBytes=0,
reproducing the live failure category without relaxing any limit. Expected/output
SHA-256: `9b4475ed1b1bd48aaddd10553fd8b605fb0081daa1a18f72bc6f3d120ae58d78`.
No output hash is claimed for the failed old large run.

Separate CPU profiling on the 128MiB fixture confirms the targeted cost: old
Node internal-stream self samples 5,501/14,540 plus Filter 1,185/14,540; new stream
samples 96/7,236 and no Filter. Parser samples remain ~4,586 vs ~4,582, consistent
with retaining full syntax work while removing transport/filter overhead. These
are profiler self samples, not absolute CPU-time percentages or production data.

Pre-PR hardening additionally checks duplicate keys against native JSON's
last-key semantics (never merging stale identities from an earlier duplicate),
rejects extra root values, and runs the revised parser over the entire 512MiB
fixture followed by an invalid trailing comma in a concatenated gzip member.
The large-tail check must fail with json-invalid after selectedBytes becomes
positive, proving that collected identities are not returned before full-input
validation finishes. It uses the same production limits.
The final large invalid-tail run (64KiB legal trailing whitespace before the bad
comma) consumed 537,245,405 plaintext bytes and buffered 361 selected bytes, then
rejected with json-invalid in 28.680s; no snapshot/hash returned. Local complete
regression: 829 Node tests and 103 cloud Python tests passed.

### Gateway-only numbering handoff export

`GET /maintenance/history-sync/state-export` is an admin-only, no-store read of the in-memory persisted gateway state. It does not fetch/decrypt GitHub vault or mutate any writer/identity/queue state. The explicit v1 scope contains all identity and reservation entries and all legacy/v3 task allocation/state indexes; payloads, task tokens, nonces and unrelated configuration are omitted. Unsafe selected values or malformed maps reject the entire export with a fixed error. Unknown task states and identity conflicts remain visible; counts and SHA-256 describe the returned data, not cross-system consistency. `cutoverReady:false` is unconditional: a snapshot is never proof of quiescence. The separate portal button validates format, counts and hash before downloading, only on explicit click. Existing full backup remains unchanged. Migration must independently fence old writers and reconcile Feishu records; this release does neither.

Export task references retain separate `history_ids` and `record_ids` provenance (task, payload, target, original, plan), including pre-receipt targets. No fallback discards a conflicting stored value. Diagnostics compare known identifier claims across identities, aliases and both task indexes, allowing explicit aliases and repeated tasks for the same record. They are not an exhaustive proof of safety when links are absent. Failed tasks expose only fixed retirement/reconciliation reason classes or `unknown`, never raw errors; `safe_to_replay:false` and `cutoverReady:false` remain unconditional. Regression cases cover conflicting candidates, metadata/permitted targets, cross-index collisions, legitimate aliases, failed classification and 1501 entries in every index.

### Cloud-UI dispatcher retirement

Optional `historyWriterMode: cloud-ui` fences queue construction, native delivery and manual history-sync before transport calls. The runner rejects history-sync before reading vault, skips native queue/delivery during unrelated jobs, and keeps historyNative isolation true to avoid reviving legacy baseReview/baseStatus writers. Missing mode retains current native behavior; invalid modes fail closed. The repository config enables cloud-ui mode. This changes future runners only; old checked-out jobs must still be settled by the operator. Existing native instances and gateway/Feishu direct triggers must be retired independently before activation; this fence is not quiescence proof. UI receipts must live in approved private persistent storage, never this public repository.

## 2026-11-04 日报保存与文字关键路径（本地候选，未上线）

见 [隔离验证记录](report-critical-path-2026-11-04.md)。正式日报使用原权威 vault 的
progressOnly 原子 checkpoint；published 仍由原 syncFormalReceipts 决定。文字发布
只取保存成功后的 formal-only 副本，先于辅助公开大快照，不引入第二 ledger/writer。
Notion 暂停时不生成其专用图表；历史文件与 checksum 保留。独立审查撤销了白天
auto/digest 跳过业务的新分支：日报/文字先行后仍按原条件执行业务，只按预算延后。
保留原 sending/sent/uncertain 协议。

较大 checkpoint 提前使用既有 Git 通道（8 MiB），5xx/丢响应诊断为 unconfirmed；
重试仍回读父版本且禁止 force/覆盖竞争 writer。22 分钟协作预算从 workflow 第一
步计时，23 分钟硬限制/cron/并发组不改；不足时记录 deferredStage，保存后自然续查。
完整快照可滞后，正式索引不得领先于其权威状态的持久化确认。测试注入各保存边界、
索引部分失败和发送后丢回执，验证不伪造 published、不重发 uncertain。

独立审查修正：公开快照预算不足只写小型 status，非零退出，合并延后原因并保留
已有 failed/lastError；不以额外大快照保存声明延后。文字失败不缓存成功签名，finally
预算充足时仅补检一次，每个已确认版本最多两次，不调用业务 delivery。实际 runner
编排 mock 覆盖白天原业务、分阶段延后、尾部状态和文字补检，不依赖替代 writer。

## 2026-11-04 partial Git tree and per-workflow budget candidate

After PR #36 rollout, natural evidence run 41785686844 was cancelled with a
`git-tree` unconfirmed diagnostic. No new data-cloud commit was observed (head
remained dd84a68a, 04:20:29Z). The log does not establish a unique cancellation
cause or prove absence of all external effects. The evidence workflow's 8-minute
hard limit had no shared start/budget input; runner incorrectly used a fresh
22-minute budget.

Purely local filtered-fetch fixtures reproduced an unrelated-blob lazy fetch in
ordinary `write-tree`; `write-tree --missing-ok` produced the same tree without
fetching historical blobs. The candidate verifies fetched parent SHA AND tree,
writes and SHA-checks every changed blob and checks its type before modifying the
index. Only inherited references may remain absent. The original nonforce push,
parent guard and lost-response readback remain. Git subprocesses now run in a
process group so timeout also kills transport helpers retaining stdout/stderr.
Diagnostics separate pre-push failure from a possibly executed ref update.

All five workflows invoking runner now pass their existing job timeout and record
the start before checkout/setup. Runner uses the smaller of 22 minutes and hard
limit minus one minute. No cron, concurrency, writer, hard limit, production data
or receipt changes. This is a cooperative storage budget, not a guarantee that
every third-party subprocess stops before the job limit. Existing external-send
uncertainty rules are unchanged; no retry/dispatch was run for diagnosis.

Regression adds a real local blob:none transport, unchanged inherited object and
mode/tree verification, new/changed/removed files, mismatched parent tree, missing
changed object, SHA mismatch, nonforce parent preservation, timeout helper cleanup,
and workflow start/hard-limit coverage. This follow-up is local only until a new
explicit release approval; PR #36's approval does not authorize this release.

## 2026-11-04 image budget/status and Git diagnostic candidate

Read-only diagnosis of natural runs 41816346963 and 41819329109 established:
Git stderr was reduced to a synthetic 403 label, so neither an actual HTTP 403
nor permission/rate-limit root cause is proven. Main vault progress stopped at
5/60 despite a later status-only 9/60. Failure status was saved separately, then
image checkpoints inherited stale main runtime and overwrote that failure.
Two image batches (24 attempts) were committed before the image loop exhausted
its shared deadline. No business resend or production retry is appropriate.

Image operations now preserve the latest public main runtime (fail closed for
legacy mixed run IDs) and write independent `operations.images` state, keeping
legacy top-level runtime/continuation consumers on main monitor state. All runner
entries merge the latest independent status so a subsequent main run cannot
resurrect an old image-running record from the vault. Image-only saves do not
replace main runtime with an image persistence error. Actual publicStatus and
continuationInfo tests verify main save-unconfirmed remains visible even when
images finish. Formal report checksums, receipt semantics and writer selection
are unchanged.

Each image batch is capped by both the existing four-minute local window and
shared remaining budget minus 180 seconds for preparation/encryption/save and
15 seconds for final status. If less than five seconds of useful work remains,
no next batch starts. Saved batches remain counted; failed saves do not count.
Pending queue/budget deferral is partial, never ready. Final small status uses
the last confirmed public projection, not unsaved image results. Website snapshot
publication uses the same deadline; status/transport failure stays partial.
If even the small status cannot persist, only logs prove the final failure;
there is no unsafe budget extension or success claim. Python 3.12 and pinned
existing dependency versions use explicit pip cache restore/save steps for image jobs; cache is saved after a successful install, before the business runner can exit partial.

Git diagnostics emit enumerated reason/stage/httpStatus/exitCode only. Explicit
HTTP text is separate from authentication, permission, protection, conflict,
rate-limit and unknown hints; bare denied is not proof of HTTP 403. Ambiguous
denial does not gain retry permission. After push/ref failure the original store
performs bounded read-only ref/tree reconciliation against every changed file
SHA. Exact match recovers without duplicate write; no match/readback failure
retains failure and existing retry limits/conflict guards. Nonforce publication,
single writer, main daytime business eligibility and send-idempotency are unchanged.

No new deployment is authorized. Tests use local fixture repositories and mocked
business I/O; no credentials, raw stderr or private payload are logged.

Follow-up independent review: pip cache saving now runs explicitly immediately
following successful installation, not a job-success-only post hook. Git rate
limits stop rapid retries; diagnostic ref/tree readback is a single pass retaining
retired-head fencing. Publickey denial is authentication evidence, not a fabricated
HTTP 403. Independent checkpoint failure never uses the generic empty-status
fallback; combined first-save/final-status failure retains existing main receipts.

## 2026-11-05: new-source-only image eligibility and Feishu notes overlay

Discovery → trusted persisted enrollment → quick/deep image gate → encrypted checkpoint + `image-notes/latest.json` → existing single cloud UI task's note reconciliation. No new writer, no Railway, no changes to screenshot completion or formal checksums. Cutover is first verified policy/vault checkpoint under existing monitor concurrency; old identity registry and image history stay intact. See `docs/image-notes-contract.md` for public URLs, checksum binding, stable per-result version, late same-row updates and exact-block/manual-edit conflict handling.

Regression fixtures cover old forced/priority/quick work exclusion, product aliases, stable activation, enrolled new work, stale merge/updates, independent statuses, asynchronous result versions, immutable formal bytes/hash, idempotent notes and human-edit conflicts. Existing matcher tests now explicitly mark their synthetic leads as enrolled instead of assuming every legacy lead is eligible. Full npm/Python suites required; production discovery and Feishu writes are not fabricated for acceptance.

Independent review hardening: batch enrollment remembers all previously enrolled product keys before rows are merged, so same-batch and later URL aliases cannot acquire another eligibility. Note reconciliation counts all automatic start/end markers before its unchanged shortcut; duplicate exact blocks, unknown additional blocks and malformed markers conflict without modifying human text.


## 2026-11-08 checkpoint outcome preservation and safe diagnostics

The existing Git publisher's finally cleanup could replace a confirmed push
result or the original push failure. Catch cleanup failure separately and emit
only {stage: git-cleanup, reason: cleanup-failed}. Protect the warning callback
so it cannot replace either outcome. Branch guards, non-force push, reconciliation,
retries, credentials, receipts, workflow triggers and schedules are unchanged.
Cleanup failure can still leave temporary Git objects/index in the existing
restricted-access temporary directory. Confirmed push does not mean local deletion
succeeded; retain the fixed warning for operator attention.

Checkpoint failure diagnostics contain only closed-enum caller, stage, errorClass
and primarySave. No exception message, stack, cause, input fragment, path, payload
or secret is logged. Error name is read once with a guard. Logging failure must
not replace the original exception or alter saveBlocked/fallback behavior. Outer
checkpoint failures use a fixed error rather than forwarding exception text.

Callers distinguish startup, report-before-delivery, actual Python CHECKPOINT ACK,
report-after-delivery and finalize. Other callers remain other; pre-Python chart
saves must not be labelled python-ack. The original save options are preserved.
primarySave confirmed means store.write returned, not that draft proofs, optional
verification or the complete checkpoint succeeded. Later failures remain visible.

Regression covers pre/post-write failures, original exception/latch preservation,
independent failure projection, hostile error properties, logger failure, caller
wiring, and Python ACK only after save. Cleanup tests retain success and original
failures with cleanup/logger failure. Existing local Git transport tests cover
parent/tree guards, non-force publication and timeout process cleanup.

These changes fix a demonstrated cleanup defect and improve diagnosis. They do
not establish the unique cause of a past production failure or authorize replaying
uncertain sends. Production recovery and schedule restoration are separate from
regression CI. No new recovery operation or workflow is introduced.


## 2026-11-08 persist canonical delivery bodies only

Each runner delivery invocation rebuilds formalReports, events, reportOverviews
and testOverviews from canonical monitor state before the Python input is written.
Python checkpoints return the whole delivery object, so serializing the vault
again previously duplicated those report bodies. JSON.stringify does not deduplicate
shared references; sufficiently large repeated inputs exceed the engine's string
limit before encryption. An offline synthetic fixture reproduces that RangeError
with the original seal function and successfully seals/reloads with this projection.
The production vault-seal diagnostic narrows the failing stage but does not identify
the exact internal allocation that threw; no production data was decrypted to infer it.

Only the input to seal is projected: shallow-copy delivery and omit the four exact
rebuildable body keys. Live vault, Python input, canonical state, unknown fields,
all publication/archive/send receipts and cryptographic format remain unchanged.
No new writer, recovery operation, workflow, trigger or message action is introduced.
This reduces serialized input, not every live-process memory peak, and cannot
promise that every future RangeError is eliminated.

Compatibility review includes formal, legacy non-formal and test-digest paths,
plus root/cloud/gateway/bridge/tools consumers. Reload tests execute actual encryption,
decryption and runner input reconstruction. Send-safety tests cover sent, sending,
uncertain and recent-failed states and ordinary/test-mode POST success, lost response
or rejection followed by final checkpoint failure. The durable pre-POST sending
receipt remains sending after reload, then becomes uncertain without another POST.
Never clear or downgrade such receipts to retry. These tests are not evidence that
any particular production message was or was not sent.


## Bounded scan diagnostics and deadline markers

Both pre-task and post-throttle budget exits now mark the same cancellation/continuation reason, without starting another query. Source summaries expose only fixed source/outcome names and integer counts, never queries, domains, URLs, messages or arbitrary error fields. Unknown outcomes map to `other`; dynamic fields are read once before validation. Logging is best-effort after successful persistence and cannot change scan results; exceptions or failed persistence may omit the summary. No scheduling, delivery, sealed report, credentials or workflow changes. Synthetic tests cover both deadline checks, normal completion, log failures, malformed/legacy traces and sensitive sentinel/getter exclusions. This improves visibility, not search coverage or upstream availability.


## Search source compatibility and safe diagnostics

Use documented Tavily include_domains_mode=restrict while preserving keyless access and strict local host checks. Parse RSS item attributes and direct link/title/description fields without treating malformed envelopes or comment/CDATA pseudo-links as verified zero results; reject DTD/entity declarations and ambiguous links. Parse numeric and HTTP-date Retry-After, respecting longer provider delays while preserving the existing paced manual retry fallback for missing/invalid values. Aggregate only allowlisted HTTP categories (401/403/429/503/other) in source diagnostics, never raw responses, messages, queries, domains or credentials. Regression cases cover each change, malicious pseudo-links, malformed feeds, dynamic status fields and invalid-header backoff. No new credentials, sources, fees, workflow, schedule, delivery or sealed-report changes. Longer cooldowns and stricter RSS validation may reduce apparent coverage; these fixes do not prove the cause of out-of-domain responses or guarantee coverage recovery.


## 2026-11-26 incremental checkpoints, lead retention compaction, public-parts pruning, and private snapshot store boundary

Repository audit established that GitHub hard quota exhaustion (`105,457,610 KB` ≈ `100.57 GiB`, rejecting even 27-byte writes with `Repository is above its size quota.`) was driven primarily by repeated uncompressible full snapshots in `data-cloud` (`vault.json` 4,953 versions, `dashboard.json` 3,273 versions, `public-dashboard.json.gz` 2,310 versions, and 3,678 unpruned `public-parts/*.json` files where 3,674 are orphaned) plus 441 historical `public-snapshot.json.gz` versions on `main`.

Routine checkpoints (`startup`, `scan-start`, `scan-batch`, `stage-batch`, `finalize`) now serialize encrypted incremental checkpoints (`checkpoint-delta.json`, AES-GCM 256 / PBKDF2-310000 via `cloud/incremental-checkpoint.mjs`) containing only cursors, runtime stage, delivery/Feishu receipts, compact run progress (stripping duplicated `item.plan` arrays), formal report status refs, and changed lead deltas instead of re-encrypting and committing full `vault.json`, `dashboard.json`, or `public-parts/*`. Startup deterministically replays newer `checkpoint-delta.json` onto the loaded base vault while preserving monotonic revision fencing, single-writer conflict checks, read-after-write verification, and non-downgrading delivery receipts.

`cloud/lead-retention.mjs` preserves complete evidence on all relevant/active/unreviewed leads (never inferring irrelevance or trademark ownership from language, country, or source access failures) and compacts explicitly irrelevant leads to dedup/stable-key and review-traceability fields only. `cloud/public-storage.mjs` adds atomic pruning of obsolete `public-parts/*.json` entries when publishing updated multipart public feeds, and `cloud/runner.mjs` skips rewriting unchanged `vault.json`, `workflow-task-index.json`, and bulk public snapshots by canonical digest. `cloud/github-store.mjs` and `cloud/git-diagnostic.mjs` classify `Repository is above its size quota` as a non-retryable rejection (`repo-size-quota` / `size-quota`) so `saveBlocked` stops downstream queries and delivery immediately without retry storms.

`cloud/snapshot-store.mjs` defines the authorized private persistent snapshot store interface (`createSnapshotStore`, `createUnconfiguredSnapshotStore`, and test-only `createMemorySnapshotStore`), enforcing non-ephemeral target paths (rejecting `tmpdir`, `/tmp`, `/var/tmp`, `RUNNER_TEMP`, `GITHUB_WORKSPACE`), mandatory encrypted `fjd-cloud-cipher` envelopes, optimistic revision fencing, and SHA-256 independent readback verification. Because no authorized private persistent object store is configured in this repository yet, production remains fail-closed (`createUnconfiguredSnapshotStore`) until an authorized private bucket/endpoint, scoped secrets, retention policy, and production write/readback verification are provisioned.

Offline synthetic tests (`scripts/incremental-checkpoint.test.mjs`) verify multi-round delta-only persistence, quota-rejection fail-closed behavior, crash/interruption resume, non-rebuild/non-resend of delivered Feishu/formal receipts, relevant vs irrelevant retention, atomic `public-parts` pruning, and snapshot store guards. No remote refs, schedules, Tavily searches, or Feishu channels were triggered; offline verification does not mean remote GitHub writes are restored.

Follow-up hardening & offline recovery toolkit: extended incremental checkpointing in `cloud/runner.mjs` to cover `imagesOnly && independent` batches, `python-ack`, `report-after-delivery`, and per-item Feishu review/status/sync callbacks while retaining all existing single-writer/test contracts (`report-before-delivery` still persists newly frozen formal reports). Added unchanged-feed business-digest deduplication (`public-snapshot-meta.json`) to `cloud/web-snapshot.mjs` so routine no-op runs do not commit duplicate 15 MiB `public-snapshot.json.gz` blobs to `main`. Added `cloud/repo-recovery.mjs` (CLI + library for `plan`, `backup`, `build-clean`, and zero-retry `verify-write` with independent GET readback) and `docs/repo-quota-recovery-runbook.md` so production `data-cloud` backups run strictly on company-controlled machines and rebuild a 3-commit clean orphan chain (`S1` preserved base + `daily-text/*/body.md` → `S2` re-pinned `daily-text/*/manifest.json` → `S3` re-pinned `daily-text/index.json`) verified against `publishLightReports()` in `scripts/repo-recovery.test.mjs`.

Full-budget tail & lossless delta hardening: guarded the tail `checkpoint()` in `cloud/runner.mjs` so routine full-budget runs (including `base-evidence`, `market-history`, `url-check`, and `auto`/`scan`/`check`) never rewrite full `vault.json`, `dashboard.json`, `public-dashboard.json.gz`, or `public-parts/*` into Git unless an authorized private `snapshotStore` is configured; wired startup `snapshot-pointer.json` reload when `snapshotStore.configured` is true. Extended `cloud/incremental-checkpoint.mjs` to carry `monitor.known` deltas, `checks`, `coverageScopes`, active pre-cutoff `reportDrafts` (on draft-capable checkpoints), and newly frozen `formalReports` so cold restarts freeze daily reports and deduplicate known leads losslessly without full-vault Git rewrites. Routed `report-before-delivery` through verified incremental checkpoints (`verify: true` on `reportSave`) so daily formal report freezes persist only the newly frozen day in encrypted `checkpoint-delta.json` instead of rewriting all historic days in `vault.json`. Refined `snapshotBusinessDigest` in `cloud/web-snapshot.mjs` to exclude volatile empty `monitor.runs` churn and `priorityV2.auto.evaluatedAt` timestamps so `main` avoids duplicate 15 MiB `public-snapshot.json.gz` commits on no-hit runs.


## 2026-11-26 unified resumable downstream delivery pipeline (table entry -> daily archive -> confirmation-gated group brief)

### Data flow and dependency map
- **Upstream boundary (preserved)**: `fjd-cloud.yml` continues to own batched search, daily sealing, and lightweight publication to `data-cloud/daily-text/{index.json,<day>/manifest.json,<day>/body.md}`. Existing `cloud/config.json` (`feishuHistoryNative: true`, `historyWriterMode: 'cloud-ui'`), browser manual search, encrypted private vaults, retired dates, and historic report checksums remain untouched.
- **Lightweight source connector (`cloud/downstream-source.mjs`)**: Connects via GitHub Contents API (`daily-text/index.json` ~4 KB first; fast-exits with zero writes when no new sealed report exists for the target Beijing day) and fetches only `manifest.json` + `body.md` (~5 KB) on hit without re-downloading full snapshots. Verifies SHA-256, UTF-8 bytes, Unicode character count, `formalChecksum`, lead counts, and coverage/failure metrics (never converting failures or unexecuted queries into zero leads). Explicit historical replay (`mode=replay`) is tagged `isHistoricalReplay: true` / `isTodayNew: false` and never issues external writes.
- **Encrypted resumable state (`cloud/downstream-state.mjs`)**: Persists per-`(report_day, formalChecksum)` stage states and receipts in `data-cloud/downstream-delivery-state.json` using existing `cloud/crypto.js` (`seal`/`unseal` AES-GCM 256 / PBKDF2-310000, role `downstream-state`, `MONITOR_CLOUD_PASSWORD`) and `cloud/github-store.mjs` atomic write + readback verification. Promotes stale `sending`/`creating` (>20 min) to `uncertain` without auto-retrying. Public/log output uses `sanitizeDownstreamSummary`, stripping webhooks, secrets, passwords, raw lead notes, and raw Feishu receipts.
- **Stage 1 — Table entry (`cloud/downstream-table.mjs`)**: Reuses the original history workflow webhook contract (`FEISHU_HISTORY_WEBHOOK`, `tbl76uhMEgt3fmQK`, `wkfQwGPTGxlwgiUq`, 22-field `reportKeys` schema from `gateway/history-protocol.mjs`), preserving table ID, `YYYYMMDD-NNN` numbering, field types/options, attachments, and transfer rules. Deduplicates by BOTH `source_id` (`lead-` + SHA-256 of canonical URL) and actual/canonical URL before dispatch. Audits five legacy hazards (`base-fields.mjs:35` silent `page_status` omission, `base-evidence.mjs:19` 24h `waiting-url` gate, `base-fields.mjs:37` stale `'待核查'` vs renamed `'待IP对接人初核'`, `fldeDsHGN7` renamed column binding, and lightweight `body.md` hydration gap) and fails closed with explicit `missingFields` rather than dropping fields or fabricating timestamps. Persists `sending` before POST; treats Webhook HTTP 200 / `code=0` strictly as `accepted-unverified` (never `verified` without independent `record_id` + field readback); halts on `uncertain` without blind retries.
- **Stage 2 — Daily archive (`cloud/downstream-archive.mjs`)**: Preserves archive overview `UZzZdC44dolRAqx2lFbcp4yKnVc`, source table `tblUcSezDdVSfWsa`, and `assets/feishu-daily-archives.json` (`cloud/feishu-archive-map.mjs`), strictly enforcing one formal report per `report_day`. Supports mandatory readback verification of document heading, `formalChecksum`, key numbers, coverage counts, and every lead URL; supports index-only backfill when the Feishu doc already exists (`mode=index-backfill` or `findExistingByDay`) without creating duplicate documents. Because GitHub Secrets currently contain no authorized cloud Feishu docx writer (and Antigravity does not assume Codex Cloud Feishu login), defaults fail-closed to `createUnconfiguredArchiveAdapter()` (`paused-unconfigured`) while exposing concrete least-privilege cloud alternatives without blocking Stage 3 preview.
- **Stage 3 — Group brief (`cloud/downstream-brief.mjs` + `cloud/brief.py`)**: Reuses `cloud/brief.py` (`interactive-card-v2`, minimally extended with optional `archive_map_path`, `pendingOnly`, and `failureReasons` display while keeping existing callers byte-identical) and custom bot webhook `FEISHU_BOT_WEBHOOK` (+ optional `FEISHU_BOT_SECRET` HMAC). Default/preview runs persist `awaiting-confirmation` and exit without calling the bot webhook. Manual `confirm-send` sends ONLY when `confirmDay === report_day`, `confirmChecksum === formalChecksum`, `report_day` is not a historical backfill (`< currentBeijingDay`), archive link is verified (unless explicitly overridden), and prior receipt is neither `sent`, `sending`, nor `uncertain`. Save-before-send persists `sending` before POST and stores sanitized platform success receipts in encrypted state only.
- **Unified workflow (`.github/workflows/fjd-downstream-delivery.yml`)**: Single `workflow_dispatch` entry (`preview`, `confirm-send`, `index-backfill`, `replay-preview`) with single-writer concurrency (`fjd-downstream-delivery`). Documented Beijing `10:00` (`0 2 * * *` UTC) schedule remains commented/disabled pending live acceptance and explicit approval. Image backfill and history cleanup remain decoupled and never block delivery.
- **Read-only Feishu reconciliation (`cloud/reconcile-feishu-leads.mjs`)**: Allows read-only comparison of exported Feishu Base CSV/TSV/TXT URLs against the cloud ledger and sealed formal reports without requiring Feishu enterprise app credentials.

### Verification scope
- **Offline verified**: `scripts/downstream-pipeline.test.mjs` (7/7 passing: fast-exit on no new sealed report, legacy field audit & dual-key dedup, save-before-send & Webhook `accepted-unverified` vs `verified` readback, uncertain-receipt non-duplication, resumable skip of already-verified table/archive stages, index-only backfill with zero duplicate docs, version-bound brief confirmation gate, historical backfill block, encrypted state roundtrip & zero secret leakage, CSV reconciliation) and `cloud/test_brief_links.py` (+1 regression test).
- **Live read-only verified**: Connected to live `wang10086-creator/fjd-brand-watch-` `data-cloud/daily-text/*` via GitHub Contents API (~9.4 KB total) confirming `2026-11-26` fast-exit (`no-new-sealed-report`, `latestSealedDay: 2026-11-14`) and isolated replay of real `2026-11-14` (`formalChecksum: 12d75383ed02a752141559639bab00ec970a60935cb3a96d5e8b1ccd60a5826d`, 6 leads, `31/414` coverage, `cardDigest: 9e7896e1e4aaa84e5a8844f6eff368c1dca6bdc066c74c9afe346bdef6da2049`) with zero live Feishu or Tavily writes.
- **Awaiting authorization / confirmation**: Live Feishu table single-row write & independent readback (no readback API configured and no unentered live today lead), cloud Feishu docx archive writer authorization, explicit operator confirmation for any real group send, and production schedule activation.

### Follow-up: Option A Feishu archive webhook adapter & safe upstream schedule restoration
- **Option A (`FEISHU_ARCHIVE_WEBHOOK`)**: Implemented `validateArchiveWebhookUrl` and `createWebhookArchiveAdapter` in `cloud/downstream-archive.mjs`, wired into `cloud/downstream-pipeline.mjs` and `.github/workflows/fjd-downstream-delivery.yml`, and documented exact Feishu automation node wiring in `docs/feishu-archive-webhook-setup.md`. Official Feishu HTTPS webhook endpoints only; save-before-send persists `creating`; async `HTTP 200 / code=0` is recorded strictly as `accepted-unverified` (blocks duplicate POST and reconciles to `verified` once the verified link lands in `assets/feishu-daily-archives.json` via `fjd-archive-link.yml` or `mode=index-backfill`); synchronous readback responses must pass `verifyArchiveReadback` before index publication.
- **Safe upstream `fjd-cloud.yml` schedule restoration**: Added `skippedReportRanges` (`2026-11-15`..`2026-11-26`) to `cloud/config.json`, opt-in `skippedRanges` filtering in `cloud/automation.mjs` / `cloud/runner.mjs`, and `FJD_UPSTREAM_BOT_PAUSED: 'true'` in `.github/workflows/fjd-cloud.yml` + `upstreamBotEnabled` guard in `cloud/runner.mjs` (preserving `cloud/config.json` `feishuNotifications: true` compatibility). Restoring `fjd-cloud.yml` immediately skips the stale quota-outage window, resumes batched `2026-11-27` scanning/sealing into `data-cloud/daily-text/2026-11-27/*`, and suppresses unconfirmed upstream group pushes so group briefs are exclusively sent after human confirmation via `fjd-downstream-delivery.yml`.

### Follow-up: Sparse checkpoint-delta compaction & scan commit frequency reduction (measured from run 45837681040)
- **Measurement**: First post-recovery live run `45837681040` succeeded cleanly without touching `vault.json` or `dashboard.json`, but produced `99` `data-cloud` commits (`+84 MiB`, `3.25 GiB -> 3.33 GiB`) because: (1) `checkpoint-delta.json` started at `1.41 MB` on `startup` by copying unchanged `cursors`, `deliveryReceipts`, and `workflowReceipts` (e.g. `queryRotation`, `marketDiscovery`, `layoutBlocks`, `977` `baseStatus.items`) verbatim; (2) `scan.mjs` wrote `checkpoint-delta.json` + `reportDrafts` + `cycle-draft-receipts.json` every `5` queries; (3) `onSite` committed `207 KB` `status.json` on every single query (`~55` commits); (4) `workflow-task-index.json` digest included volatile `vault.revision`, forcing re-writes on every checkpoint; and (5) `buildReport` cloned all `157 MB` of `monitor.formalReports` before deleting it.
- **Optimizations**: Upgraded `cloud/incremental-checkpoint.mjs` with map/item-level baseline diffing (`cursorMapDeltas`/`cursorMapRemovals`, `completedAdded`, per-key `deliveryReceipts`/`deliveryMapRemovals`, per-item `workflowReceipts.__deltaItems`, and changed `formalReportRefs`, fully backwards-compatible with existing full-object deltas); omitted `monitor.formalReports` before `structuredClone` in `cloud/formal-reports.mjs`; skipped redundant mid-scan `updateCycleDraft` / `includeDrafts` / `persistDraftProofs` during intermediate incremental checkpoints (retaining full draft + receipt confirmation on `finalize`, `report-before-delivery`, `pageEvidence`, and non-incremental callers); excluded volatile `revision` from `nextTaskIndexDigest` in `cloud/runner.mjs`; added configurable `checkpointInterval` (default `5` preserved in `cloud/scan.mjs`, set to `15` by `cloud/runner.mjs`); and throttled `onSite` `status.json` commits in `cloud/runner.mjs` to at most once per `90` seconds.

### Follow-up: Off-peak prime-minute cron redundancy & zero-write preflight guard (`fjd-cloud.yml`)
- **Root cause (measured across 50 historical runs, 2026-11-12..2026-11-27)**: All 6 original cron expressions in `.github/workflows/fjd-cloud.yml` fired exclusively on GitHub Actions' worst global thundering-herd minutes (`:00`, `:10`, `:30`, `:40`, `:50`), especially during UTC `00:00–02:30` (global midnight / Beijing `08:00–10:30`). Out of `43` configured slots/day, GitHub Actions delivered only `~6–9` runs/day (~80% drop rate), causing 6 of the last 7 sealing mornings (`Nov 13–18, 27`) to miss `09:30–10:10` Beijing by `75–231` minutes.
- **Fix & data-flow boundary**: Added 6 off-peak prime/non-multiple-of-5 backup schedules (`17,47 10-23`, `17,47 0`, `4,14 1`, `33,41,53 1`, `7,23,43 2`, `17 3-9` UTC) alongside all preserved original schedules, paired with a fail-open, zero-write preflight guard (`cloud/schedule-preflight.mjs`) invoked before `setup-python` / `pip install` / `runner.mjs`. Manual `workflow_dispatch` and primary schedules never skip; backup seal watchdogs fast-exit in seconds with zero `data-cloud` commits once both `status.json` (`published`, `phase=ready`) and `daily-text/index.json` (`complete=true`) confirm today and the prior non-skipped day are sealed; night backup crons fast-exit if a scheduled scan for the same business cycle already ran within cooldown. Verified by `scripts/schedule-preflight.test.mjs`, `scripts/report-cycle.test.mjs`, `scripts/base-review.test.mjs`, `scripts/workflow-input.test.mjs`, `scripts/mirror-lifecycle.test.mjs`, and `scripts/downstream-pipeline.test.mjs`.

### Follow-up: Search coverage recovery (`2026-11-27` 108/115 `scope-unverified` investigation)
- **Root cause**: Since `2026-11-13T17:30Z`, primary `Tavily` keyless mode (`X-Tavily-Access-Mode: keyless`) stayed in `source-unavailable` cooldown (`2026-11-14` before `17:30Z` achieved `40/45 = 89%` via Tavily `include_domains_mode: restrict`). All subsequent queries fell back to Bing RSS (`rss`), where case-duplicate aliases (`"FJDynamics" OR "FJDYNAMICS"`) plus cross-language intent clauses (e.g., Greek/Malay/Japanese terms on English marketplaces) caused Bing to silently relax `site:domain` and return off-domain results (`scope-unverified` on `108/115` queries).
- **Minimal compatible fixes**: (1) Deduplicated case-identical aliases in `simplifiedQuery` (`search-engine.js`) while preserving order, CN CJK preference, and context rules; (2) Added optional `TAVILY_API_KEY` Bearer auth in `searchPlan` (`search-engine.js`) and wired optional `TAVILY_API_KEY` secret in `.github/workflows/fjd-cloud.yml` (browser manual search and unset cloud environments keep `X-Tavily-Access-Mode: keyless` unchanged); (3) Added a single strictly scoped brand-only `site:domain` Bing RSS retry in `cloud/search.mjs` when cross-language `plan.terms` trigger `scope-unverified`, remaining strictly fail-closed if off-domain results persist. Verified by `scripts/search-recovery.test.mjs` and `scripts/coverage.test.mjs`.

### Follow-up: Immutable manifest `tableLeads` hydration for Stage 1 table entry (`2026-11-28+`)
- **Boundary & immutability**: To close the `lightweight-daily-text-hydration-gap` for new leads without touching historic manifests (`2026-10-28`..`2026-11-27`) or mutating `formalChecksum`/`body.md`, `cloud/publish-light-reports.mjs` exports `publicTableLeadsForReport(report)` (derived exclusively from the immutable `verifyFormal`-verified `report.report.cohort` new entries, never reading mutable `feed.rows` and never exposing `note`, `reviewNote`, `snippet`, `query`, or `manual.reason`) and appends `tableLeads` to `daily-text/<day>/manifest.json` strictly for `day >= '2026-11-28'`.
- **Downstream wiring**: `cloud/downstream-source.mjs` validates and binds `manifest.tableLeads` onto matching parsed `leads` (`tableHydration`); `cloud/downstream-table.mjs` hydrates all 22 `reportKeys` from `ledgerRow` or `lead.tableHydration` (preserving strict fail-closed validation on legacy unhydrated manifests) and adds `createStateHistoryIdAllocator` (`YYYYMMDD-NNN` monotonic allocation persisted in encrypted `state.historySeqByDay` and deduplicated against `existingRows` and prior versions); `cloud/downstream-pipeline.mjs` auto-enables the allocator when manifest hydration is present while retaining `maxLiveTableWrites = 1` for safe single-row live acceptance. Verified by `scripts/publish-light-reports.test.mjs` and `scripts/downstream-pipeline.test.mjs` (Test 10).

### Follow-up: Scheduled downstream `preview` enablement, zero-write backup idempotency, and `FJD_TABLE_ENTRY_PAUSED` safety guard
- **Live acceptance baseline (`2026-11-27` & `2026-11-28`)**: End-to-end Stage 2 (`FEISHU_ARCHIVE_WEBHOOK` -> Feishu doc creation & `tblUcSezDdVSfWsa` row -> `index-backfill` into `assets/feishu-daily-archives.json`) and Stage 3 (`preview` -> human confirmation -> `confirm-send` via `FEISHU_BOT_WEBHOOK`) passed live on both `2026-11-27` and `2026-11-28`. Independent read-only audit of legacy Feishu workflow `wkfQwGPTGxlwgiUq` (`tbl76uhMEgt3fmQK`) confirmed it remains disabled (`停用`) with deleted-field references in Find nodes (`2, 7, 13, 15`), legacy `fld4uOaWY0` dynamic mapping in Add node (`6`), and broken legacy Railway HTTP callback nodes (`9, 10, 14, 17`).
- **Schedule & zero-write no-op guards**: Enabled daily `schedule:` in `.github/workflows/fjd-downstream-delivery.yml` at Beijing `10:00` (`0 2 * * *` UTC) plus off-peak prime compensation slots (`13,37,53 2 * * *` UTC = Beijing `10:13/10:37/10:53`), always running `mode: preview` (group briefs still require explicit human `confirm-send` with `report_day` + `formalChecksum`). Added state-equality no-op guards in `cloud/downstream-table.mjs`, `cloud/downstream-archive.mjs`, and `cloud/downstream-brief.mjs` so redundant backup cron slots produce zero `data-cloud` commits and zero external POSTs when state is unchanged. Added `FJD_TABLE_ENTRY_PAUSED: 'true'` (`cloud/downstream-pipeline.mjs` + `.github/workflows/fjd-downstream-delivery.yml`) to keep new leads cleanly `pending` (avoiding false `accepted-unverified` locks from the disabled Feishu webhook gateway) until `wkfQwGPTGxlwgiUq` is repaired and enabled in Feishu. Verified by `scripts/downstream-pipeline.test.mjs` (Test 11).

### Follow-up: Stage 1 new Feishu table workflow (`wkfCCuWm1JPV2qBa`) & explicit single-lead operator retry
- **Feishu automation replacement**: Because legacy 17-node workflow `wkfQwGPTGxlwgiUq` triggered Feishu editor `ChunkLoadError` / `(-10)` on deleted-field legacy nodes, left `wkfQwGPTGxlwgiUq` disabled untouched and created a clean 4-node workflow `丰疆历史线索自动入表` (`wkfCCuWm1JPV2qBa`) in `tbl76uhMEgt3fmQK` (Webhook -> OR dedup by `ID`/`URL查重键`/`云端线索键` -> `event_type=upsert && count=0` -> Add record mapping all 15 writable columns with fixed `处理状态 = 待IP对接人初核` and blank `备注说明`), and updated Repository Secret `FEISHU_HISTORY_WEBHOOK`.
- **Stage 1 resume & audited single-lead retry**: Flipped `FJD_TABLE_ENTRY_PAUSED: 'false'` in `.github/workflows/fjd-downstream-delivery.yml` and added an explicit, strictly manual `retry_table_source_id` (`FJD_RETRY_TABLE_SOURCE_ID`) single-item override in `cloud/downstream-table.mjs` + `cloud/downstream-pipeline.mjs`. Scheduled runs never retry; only an exact `lead-<64hex>` matching a same-version `'accepted-unverified'` or `'uncertain'` item is permitted to re-dispatch once (preserving `history_id`, incrementing `attempts`, recording `operatorRetryAt`), never overriding `'verified'`, `'duplicate-existing'`, or in-flight `'sending'`. Verified by `scripts/downstream-pipeline.test.mjs` (Test 11 & Test 12). Live verified on `2026-11-28` (`run 46138082306` -> Feishu `tbl76uhMEgt3fmQK` record `reczz28f4g6vUqZa`, 0 errors).

### Follow-up: Stage 1 enrichment (`国家/地区` extraction, `备注说明` relevance summary, and URL+timestamp webpage screenshot)
- **Evidence-backed country extraction (`cloud/lead-enrichment.mjs`)**: Upgrades Stage 1 `country_region` resolution without altering historic manifests or `cloud/base-fields.mjs`: domain ccTLD / known CN domain -> verified `observedCountry` -> high-precision explicit location phrasing in page title (e.g. `from Germany`) -> SSRF-safe public HTML structured metadata (JSON-LD `addressCountry`, Microdata `itemprop="addressCountry"`, `geo.country`/`geo.region`/`business:contact_data:country_name`, and explicit address labels scoped strictly inside `<footer>`/`<address>`) -> fallback `'待核实'`. Never infers country from `<html lang>`, `og:locale`, search market, or unrelated competitor descriptions in `<main>`.
- **Objective `备注说明` relevance summary (`cloud/lead-enrichment.mjs`)**: Generates a concise, public-only Chinese `remarks` string explaining matched FJD brand terms, title/channel, priority basis, and manual verification focus (zero private review notes, zero query strings, zero infringement verdicts) and includes it in the Stage 1 Webhook payload.
- **URL+timestamp webpage screenshot (`cloud/lead-screenshot.mjs`)**: Detects anti-bot/CAPTCHA gates strictly without bypass; for accessible public pages, captures `1280×900` via pre-installed headless Chrome (`google-chrome --headless=new`), composites an `84px` evidence header bar (`网址 URL`, `采集时间（北京时间 UTC+8）`, `HTTP 状态`, `线索编号`) above unmodified webpage pixels, uploads the PNG as a monthly GitHub Release asset (`lead-screenshots-YYYY-MM`, adding `0` bytes to git object history, using existing `GITHUB_TOKEN`), verifies ranged-GET PNG readback, and dispatches the permanent URL in `snapshot_url` (plus `screenshot_captured_at`) to `FEISHU_HISTORY_WEBHOOK`. Verified by `scripts/lead-enrichment.test.mjs` and `scripts/downstream-pipeline.test.mjs` (Test 13).

### Follow-up: Zero-cost Feishu Bitable custom sidebar extension for native `简要展示` attachment uploads (no schema changes, no external API keys)
- **Live tenant findings (`2026-11-28`)**: Live audit of `tbl76uhMEgt3fmQK` confirmed no `关联线索` column exists, the canvas `URL 转附件` marketplace shortcut requires an external paid/third-party API Key (`blocked-needs-human-auth`), and `wkfCCuWm1JPV2qBa` has `备注说明 ← remarks` enabled with `0` errors. User confirmed `tbl76uhMEgt3fmQK` keeps its original `简要展示` (`type: 17` Attachment) column unchanged and verified that `fjdynamics.feishu.cn` exposes the official native Bitable **「自定义插件 → + 新增插件」** entry.
- **Data flow & zero-git-bloat same-origin mirroring**:
  1. `cloud/lead-screenshot.mjs` maintains a strictly public-only `manifest.json` asset (allowlisted fields: `historyId`, `sourceId`, `reportDay`, `url`, `assetName`, `releaseTag`, `sha256`, `bytes`, `capturedAt`, `capturedAtBeijing`; zero private review notes, queries, tokens, or webhooks) inside each monthly `lead-screenshots-YYYY-MM` GitHub Release.
  2. `cloud/pages-mirrors.mjs` (`mirrorLeadScreenshotsToSite`) mirrors recent verified PNGs (`<=60` days, `<=120 MiB` cap, PNG magic + byte length + SHA-256 checked) from `lead-screenshots-*` Releases into ephemeral GitHub Actions `_site/lead-screenshots/{index.json,files/*.png}` (**0 bytes committed to `.git`**) and copies the bundled extension (`tools/feishu-attachment-plugin/dist`, bundled with pinned `@lark-base-open/js-sdk@1.0.2` via `esbuild@0.25.0`, zero runtime third-party CDN dependencies) to `_site/feishu-attachment-plugin/`.
  3. `.github/workflows/fjd-pages.yml` adds a `workflow_run` trigger on `丰疆下游交付（入表→归档→简报）` gated by a fast read-only `sync_gate` check comparing live `lead-screenshots/index.json` against Release assets so no-op backup downstream slots skip Pages redeployment cleanly.
  4. The sidebar extension (`tools/feishu-attachment-plugin/`) runs inside the user's own logged-in Feishu Bitable session (`https://wang10086-creator.github.io/fjd-brand-watch-/feishu-attachment-plugin/`), validates that `简要展示` is strictly `FieldType.Attachment` (`17`), paginates `getRecordsByPage` (`>200` rows supported), matches empty-attachment rows strictly by `云端线索键` (`sourceId`) -> `ID` (`historyId`) -> unambiguous normalized `URL`, defaults to skipping existing-attachment rows (`existingPolicy: 'skip'`), and when the user explicitly opts in to include existing-attachment rows offers a two-way radio choice defaulting to **`append` (preserve all prior attachments + append new screenshot, verifying both old and new tokens on readback)** vs explicit **`replace`**. Uploads sequentially via `bitable.base.batchUploadFile([file])` + `table.setCellValue`, supports cancellation and single-row local image upload fallback, and never leaks raw Feishu file tokens in UI receipts.
- **Verification boundary**: Offline unit/regression tests (`scripts/feishu-attachment-plugin.test.mjs`, `scripts/lead-enrichment.test.mjs`, `scripts/publish-policy.test.mjs`, `scripts/mirror-lifecycle.test.mjs`, `scripts/downstream-pipeline.test.mjs`) and CI esbuild bundle verification (`verify.yml`) pass; live read-only scan inside `fjdynamics.feishu.cn` verified (`mode: feishu-live`, `tbl76uhMEgt3fmQK`, `306` paginated rows, `160` existing attachments protected, `146` empty rows, `manifestCount: 0`). Live cloud screenshot upload + native `简要展示` attachment write readback awaits the first post-PR-#55/56 lead or manual local upload acceptance.

### Follow-up: Scheme A automatic post-archive brief delivery (`archive-and-send`), Pages `sync_gate` archive-map fix, and daytime downstream cron compensation (`2026-11-29`)
- **Context & observed findings (`2026-11-29`)**:
  1. On `2026-11-29` (`00:00–03:30 UTC`), GitHub Actions dropped all scheduled cron events for both `fjd-cloud.yml` and `fjd-downstream-delivery.yml` (which previously only had UTC hour `2` slots `10:00–10:53` Beijing). Manual dispatch sealed `2026-11-29` (`formalChecksum: 6df34c64...`), captured the first live screenshot PNG (`20261129-001-4ca7d4a0.png`, `382 KB`) in `lead-screenshots-2026-11`, and auto-mirrored it via `fjd-pages.yml` (`46221405905`).
  2. When `mode=index-backfill` (`46222303234`) committed `2026-11-29` to `assets/feishu-daily-archives.json` via `GITHUB_TOKEN`, the triggered `fjd-pages.yml` `workflow_run` (`46222323835`) skipped deployment because `sync_gate` only compared `lead-screenshots/index.json` and did not check `assets/feishu-daily-archives.json`.
  3. User opted for **Scheme A**: fully automatic daily Feishu group brief delivery WITH the verified same-day Feishu document link button (`[查阅当日日报]`), 100% free, preserving all existing manual `preview` / `index-backfill` / `confirm-send` / `replay-preview` flows.
- **Minimal compatible design**:
  1. `cloud/downstream-archive.mjs`: Added strict `normalizeFeishuDocxUrl` (strips `?from=...`/hash/markdown/JSON hyperlink wrappers strictly to `https://fjdynamics.feishu.cn/docx/<AlnumToken>`, rejecting foreign hosts, non-docx paths, or ambiguous multi-token strings) and `buildArchiveReceiptFromInputs` (constructs the canonical 4-key `tblUcSezDdVSfWsa` receipt from flat `archive_record_id` + `archive_document_url` inputs so Feishu HTTP Request nodes need zero nested JSON string escaping). Allowed explicit verified receipts to reconcile `creating`/`uncertain` archive states via index-only backfill (`createdDoc: false`) and always pass merged map rows to Stage 3.
  2. `cloud/downstream-pipeline.mjs` & `.github/workflows/fjd-downstream-delivery.yml`: Added `mode=archive-and-send` plus optional flat inputs `archive_record_id` and `archive_document_url` (8 total inputs <= GitHub's 10-input limit) and daytime off-peak compensation crons (`23 3,4,6 * * *` UTC = Beijing `11:23/12:23/14:23`, always running `mode=preview` on schedule). `archive-and-send` enforces fail-closed pre-gates BEFORE any Stage 2/3 writes (`report_day >= currentBeijingDay`, `confirmDay === report_day`, `confirmChecksum === formalChecksum`, valid canonical receipt), skips Stage 1 (`runTableEntryStage` and `leadEnricher`) so Stage 1 stays owned by scheduled `preview` slots, runs Stage 2 compare-and-swap index publication, and runs Stage 3 with `allowPendingArchive` hard-forced `false` (sending strictly once per `(report_day, formalChecksum)` via `cloud/brief.py` + `FEISHU_BOT_SECRET` signing).
  3. `.github/workflows/fjd-pages.yml`: Upgraded `sync_gate` to compare BOTH `lead-screenshots/index.json` AND `assets/feishu-daily-archives.json` bytes against live Pages before skipping a downstream `workflow_run`.
- **Verification boundary**: Offline unit/regression tests (`scripts/downstream-pipeline.test.mjs` Test 14, full `npm test`, and Python brief tests) and remote CI (`verify.yml`) verified; live end-to-end Feishu Bitable Automation **"发送 HTTP 请求"** callback awaits the user adding the one-time HTTP Request node with a repo-scoped `Actions: Read and write` Fine-grained GitHub PAT in Feishu (`docs/feishu-archive-webhook-setup.md`).

### Follow-up: Upstream-to-downstream `workflow_run` chaining (`seal_gate`) & 5-lead Stage 1 batch budget (`2026-11-30`)
- **Root cause observed (`2026-11-29` & `2026-11-30`)**: GitHub Actions free-tier cron delayed `fjd-downstream-delivery.yml` slots by 6–7 hours on `2026-11-29` (`03:23/04:23/06:23Z` fired at `09:56/10:13/13:34Z`) and dropped all morning `01:00–03:35Z` (`09:00–11:35` Beijing) scheduled slots on `2026-11-30` for both `fjd-cloud.yml` and `fjd-downstream-delivery.yml`. First live execution of Feishu workflow `wkfZ2EwMEK0YqeGn` step 6 (`回调 GitHub 补索引并发群简报`, `11:44:10–11:44:12` Beijing) confirmed outbound reachability and valid dynamic variable substitution, returning `HTTP 403` because the Fine-grained PAT lacked repository `Actions: Read and write` (or repo selection).
- **Minimal compatible changes**:
  1. Added `workflow_run: workflows: [丰疆云端监控], types: [completed], branches: [main]` to `.github/workflows/fjd-downstream-delivery.yml` (preserving all existing `schedule:` and `workflow_dispatch:` triggers and `mode=preview` safety), gated by a zero-write, fail-open `seal_gate` (`evaluateDownstreamWorkflowRunGate` in `cloud/downstream-pipeline.mjs`) that skips overnight pre-seal runs in ~6 seconds and launches downstream immediately once `daily-text/index.json` marks Beijing today `complete: true`.
  2. Added clamped `FJD_MAX_LIVE_TABLE_WRITES` (`parseMaxLiveTableWrites`, bounds `1..10`, library default preserved as `1`, workflow set to `'5'`) so a single post-seal `preview` pass can ingest up to 5 new leads and screenshots without waiting for delayed backup crons.
  3. Documented optional zero-cost Feishu Bitable daily `09:32` Beijing scheduled HTTP trigger (`POST .../fjd-cloud.yml/dispatches`, `{"ref":"main","inputs":{"operation":"auto"}}`) in `docs/feishu-archive-webhook-setup.md` so daily sealing executes on time via instant `workflow_dispatch`.
- **Verification boundary**: Offline unit/regression tests (`scripts/downstream-pipeline.test.mjs` Test 15, targeted Node suites, Python brief tests) and remote CI (`verify.yml`) verified; live end-to-end Feishu `09:32` trigger + `workflow_run` chaining + fixed `Actions: Read and write` PAT callback (`HTTP 204`) remain pending live verification on the next cycle (`2026-12-01`).

### Follow-up: Redirect group brief `日报总览` button to `日报归档执行记录` (`tblUcSezDdVSfWsa`) (`2026-12-03`)
- **Live operational context (`2026-12-01` – `2026-12-03`)**:
  1. End-to-end unattended delivery passed live across `2026-12-02` (`09:32:03` Feishu schedule trigger -> `fjd-cloud.yml` `46787976453` -> `workflow_run` `fjd-downstream-delivery.yml` `46788774680` -> Feishu archive Step 6 callback `46788939291` -> group brief sent at `09:39:46` -> Pages sync `46789012554`) and `2026-12-03` (`47013052120` -> `47013528456` -> `47013596656`).
  2. Because the Feishu Bitable AI Agent's `更新飞书云文档` tool performs full-document overwrite rather than block-level insertion, updating the legacy overview doc (`UZzZdC44dolRAqx2lFbcp4yKnVc`) risked truncating history; the overview doc was restored from Version History (`44` historical entries) and Step 4 was locked read-only against editing `UZzZdC44dolRAqx2lFbcp4yKnVc`, while `tblUcSezDdVSfWsa` (`日报归档执行记录`) was backfilled to all historical days and sorted descending by `日报归属日` so deterministic Step 5 (`新增记录`) appends each day at row 1 with zero overwrite risk.
- **Minimal compatible change**:
  - Updated `FEISHU_OVERVIEW` in `cloud/brief.py` (shared by both upstream `brief_card` and downstream `cloud/downstream-brief.mjs`) from `https://fjdynamics.feishu.cn/docx/UZzZdC44dolRAqx2lFbcp4yKnVc` to `https://fjdynamics.feishu.cn/base/X9rmbnf25aBv7isYJvYcA9UfnIe?table=tblUcSezDdVSfWsa`, so the group brief card's `日报总览` button opens the live reverse-chronological `日报归档执行记录` table directly.
  - Preserved `FEISHU_ARCHIVE_OVERVIEW_URL` in `cloud/downstream-state.mjs` / `cloud/downstream-archive.mjs` so existing encrypted downstream state and archive webhook payloads remain 100% backward compatible, and never modified or re-sent historical cards.
- **Verification boundary**: Updated Python brief/runtime/notion tests (`cloud/test_brief_links.py`, `cloud/test_runtime.py`, `cloud/test_notion.py`), verified downstream Node tests (`scripts/downstream-pipeline.test.mjs`) and remote CI (`verify.yml`). Live group brief card button click takes effect on the next cycle (`2026-12-04`) without resending `2026-12-03`.

### Follow-up: Filter multi-product menu/catalog/pic pages & active detail-page retrieval retry (`2026-12-03`)
- **Root cause observed (`20261203-005` & snapshot audit)**:
  - Lead `20261203-005` (`http://tw.1688.com/pic/-CAD6C9A8C3E8D2C7.html`, "手掃描儀圖片 - 阿里巴巴商務搜索") entered because `1688` (`kind: 'b2b'`) and all other `b2b`/`resale`/`dealer` platforms bypass `cloud/market-discovery.mjs` (`kind === 'market'` only) and went straight into `normalizeResults()`, which had no URL-level multi-product catalog/menu/search/pic-grid filter.
  - Auditing all `318` cloud snapshot rows (`public-snapshot.json.gz`) confirmed `131` multi-product menu/search/pic/category/directory/buying-guide URLs across `1688` (`tw.1688.com/pic/`, `s.1688.com/kq/`), `jd-cn` (`/hprm/`, `/jiage/`, `/hotitem/`, `/cppf/`), `taobao` (`/list/product/`, `*.world.taobao.com/product/`, `guangtao.taobao.com`), `aicaigou` (`/clist/`, `/zhuanti/`), `alibaba` (`/showroom/`, `/supplier/`, `/buyingguides/`), `indiamart` (`dir.indiamart.com/impcat/`), `tractorhouse`/`auctiontime` (`/listings/`), `emag` (`/brands/`, `/filter/.../c`), `rakuten` (`/c/`, `search.rakuten.co.jp`), `kleinanzeigen` (`/s-...` non-`/s-anzeige/`), `agriaffaires` (`/pros/list/`, regional list pages), `agroline` (`--c\d+`), `landwirt` (non-`/detail/` category/brand pages), `technikboerse` (`/gebraucht/`, `/marke/`, `/haendler/`), `blocket`/`finn` (`/search`, `/annonser/`), `olx`/`lalafo` (`/q-...`), `avito-ru` (`-ASgBAg...`), `bazos` (`/inzeraty/`), `agrofy` (category pages), `ebay` (`/shop/`, `/sch/`), and Shopify `/collections/<brand>`.
- **Minimal compatible changes**:
  1. `search-links.js`: Added conservative `classifyListingUrl`, `isCatalogOrListingPage`, and `detailScopeForDomain` (zero Node-only dependencies, browser + cloud shared). Preserves all single-product detail pages (`/offer/`, `/item/`, `/proddetail/`, `/product-detail/`, `/land/`, `/s-anzeige/`, `/detail/`, `/listing/`, `/pd/`, `/itm/`, `/products/<slug>`, `/product/<slug>`, `/shop/<slug>`).
  2. `model.js` (`normalizeResults`): Rejects confirmed catalog/listing pages by default (`allowListingSeed=false`) for both browser manual search and cloud scans, while supporting `allowListingSeed=true` when `cloud/scan.mjs` passes `acceptListingSeed: marketSource(p)` to `cloud/search.mjs` so `market-discovery.mjs` continues expanding `kind === 'market'` search seeds into child detail cards before `marketRows` filters the final output.
  3. `search-engine.js` & `cloud/search.mjs`: When a non-seed query returns in-scope results that were 100% rejected as catalog/menu pages and `detailScopeForDomain(plan.domain)` is known (e.g., `detail.1688.com`, `item.jd.com`, `alibaba.com/product-detail`, `indiamart.com/proddetail`, `b2b.baidu.com/land`, `tractorhouse.com/listing`, `kleinanzeigen.de/s-anzeige`, `landwirt.com/detail`), triggers one detail-targeted follow-up query instead of returning zero leads.
  4. `cloud/market-page.py`: Hardened `catalog_url`, `listing_heading`, and `list_signal` against `/pic/`, `/kq/`, `/hprm/`, `/jiage/`, `/hotitem/`, `/cppf/`, `/list/product/`, `/clist/`, `/zhuanti/`, `/showroom/`, `/listings/`, `/filter/`, `/brands/`, `/impcat/`, `/pros/list/`.
- **Verification boundary**: Offline regression suite (`scripts/listing-filter.test.mjs`, `scripts/model.test.mjs`, `scripts/china-review.test.mjs`, `scripts/search-recovery.test.mjs`, `scripts/cloud.test.mjs`, `scripts/market-discovery.test.mjs`, cloud Python tests) and remote CI (`verify.yml`) verified. Existing historic Feishu table rows, report events, review history, and checksums remain untouched; historic Feishu table cleanup awaits read-only table audit + explicit user review.

### Follow-up: Retire references to 7 manually deleted legacy Feishu workflows (`2026-12-03`)
- **Audit of the 7 deleted Feishu workflows (`2026-12-03`)**:
  1. Five deleted workflows (`wkfVoxw87MQZgbZD`, `wkfidSZN7qb3ipwh`, `wkfRrrzzteIbSdVb`, `wkfb5u6Sj4PF96h7`, `wkfyNvbikWsxQJt0`) had zero references in the GitHub repository.
  2. Deleted `wkfQwGPTGxlwgiUq` (`每日检索线索写入历史监控表`, replaced by active `wkfCCuWm1JPV2qBa`) was still emitted as `workflow_id` by `cloud/downstream-table.mjs` and initialized in `cloud/downstream-state.mjs`.
  3. Deleted `wkfenA1XvWchZDDx` (`初核疑似侵权线索入表`) was still wired via `FEISHU_BASE_REVIEW_WEBHOOK: ${{ secrets.FEISHU_BASE_REVIEW_WEBHOOK }}` in `.github/workflows/fjd-cloud.yml` and disabled `.github/workflows/fjd-base-evidence.yml`.
- **Minimal compatible changes**:
  - Updated `cloud/downstream-state.mjs` (`ACTIVE_HISTORY_WORKFLOW = 'wkfCCuWm1JPV2qBa'`) and `cloud/downstream-table.mjs` (`TARGET_HISTORY_WORKFLOW = ACTIVE_HISTORY_WORKFLOW`) so live Stage 1 payloads and new encrypted downstream versions record the active workflow ID `wkfCCuWm1JPV2qBa`, while keeping existing encrypted `data-cloud` state 100% readable.
  - Removed `FEISHU_BASE_REVIEW_WEBHOOK` env injection from `.github/workflows/fjd-cloud.yml` and `.github/workflows/fjd-base-evidence.yml` so cloud runs never attempt to POST to the deleted `wkfenA1XvWchZDDx` webhook, while keeping encrypted review history and existing legacy unit test fixtures (`gateway/*`, `scripts/history-*.test.mjs`, `scripts/base-*.test.mjs`) intact.
- **Verification boundary**: Verified by `scripts/downstream-pipeline.test.mjs` (Test 16), `scripts/base-review.test.mjs`, `scripts/history-only.test.mjs`, `scripts/schedule-preflight.test.mjs`, and remote CI (`verify.yml`). Obsolete GitHub Repository Secret `FEISHU_BASE_REVIEW_WEBHOOK` can be deleted by the user in GitHub Settings -> Secrets when convenient.

### Follow-up: Preserve confirmed pre-cutoff drafts across mid-run incremental checkpoints and auto-recover from verified draft receipts (`2026-12-04`)
- **Root cause (`2026-12-04` seal miss)**: On `2026-12-04`, overnight run `47220669927` saved and confirmed the `2026-12-04` pre-cutoff draft in `checkpoint-delta.json` at commit `2aaf6bfaf9cfcf8086b291fdef2d4e0067666682` (`06:55:35` Beijing) with SHA-256 receipt in `cycle-draft-receipts.json`. At `09:11` Beijing, scheduled run `47241062391` wrote a `startup` incremental checkpoint (`375fa2f`) with `includeDrafts: false`, overwriting `checkpoint-delta.json` without `reportDrafts`, and then aborted at `09:13` (`90950b3`, `persistence: unconfirmed`) before reaching `finalize`. Because base `vault.json` predates `2026-12-04`, the `09:32` seal run (`47244288737`) found no in-delta draft and aborted with `没有截止前成功保存并确认的草稿`.
- **Minimal compatible fixes**:
  1. `cloud/incremental-checkpoint.mjs` (`buildIncrementalCheckpoint`): Even when `includeDrafts === false` (`startup`, `scan-batch`, `stage-batch`, etc.), preserve already-confirmed unsealed pre-cutoff drafts (`d.savedAt && d.checkpointSha`, or `d.confirmed` when wrapped) in `checkpoint-delta.json`, omitting them once sealed into `monitor.formalReports`.
  2. `cloud/formal-reports.mjs` (`recoverMissingConfirmedDrafts`) & `cloud/runner.mjs`: On cold start, if an unsealed non-retired day has a valid pre-cutoff receipt (`checksum`, `savedAt < cutoffAt`, 40-hex `checkpointSha`) in `cycle-draft-receipts.json` whose draft is missing from the latest `checkpoint-delta.json`, read `checkpoint-delta.json` (fallback `vault.json`) at `proof.checkpointSha` via `store.readJSONAt`, strictly verify SHA-256 checksum & `verifyDraft(...)`, and restore the exact confirmed draft while skipping retired `skippedReportRanges` / `deletedReportDays`.
- **Verification boundary**: Verified by new regression cases in `scripts/incremental-checkpoint.test.mjs`, `scripts/search-save-integrity.test.mjs`, `scripts/controlled-recovery.test.mjs`, cloud Python tests, and remote CI (`verify.yml`), followed by live `2026-12-04` seal & downstream delivery verification.

### Follow-up: Stop quadratic GitHub repo quota bleed (`data-cloud` delta externalization + no-op skipping + auto-rebaseline & `main` snapshot throttling) (`2026-12-04`)
- **Live audit finding (`2026-12-04`)**: Repository size reached `7.10 GiB` (doubling by `+3.5 GiB` in 7.75 days since the `2026-11-26` recovery), driven by two uncompressible blob loops:
  1. `checkpoint-delta.json` grew linearly (`2.33 MiB` on `11-27` → `8.17 MiB` on `12-04`, `+0.85 MiB/day`) because `vault.json` had not re-baselined since `11-26` and every newly sealed `formalReports[day]` was repeatedly encrypted inside `checkpoint-delta.json` ~90×/day (`~750 MiB/day`, quadratic $O(N^2)$ trajectory).
  2. `public-snapshot.json.gz` (`19.09 MB`) was committed to `main` ~7–8×/day (`~150 MiB/day`) on background `url-check`, `images`, zero-new-lead overnight scans, and even failed watchdog runs.
- **Minimal compatible changes**:
  1. `cloud/incremental-checkpoint.mjs` & `cloud/runner.mjs`: Externalize newly sealed immutable `formalReports[day]` into write-once encrypted per-day files (`formal-reports/YYYY-MM-DD.json`, loaded & SHA-256 verified on cold start before `vaultBaseline` capture) so `checkpoint-delta.json` only carries tiny `formalReportRefs` metadata.
  2. `cloud/incremental-checkpoint.mjs` (`incrementalDeltaBusinessDigest`) & `cloud/runner.mjs`: Skip rewriting `checkpoint-delta.json` on pure-runtime `startup`/`stage-batch` checkpoints when business delta is unchanged (writing only `status.json`), and auto-rebaseline `vault.json` on `finalize` only if `checkpoint-delta.json` exceeds `DELTA_REBASELINE_BYTES` (`4 MiB`).
  3. `cloud/web-snapshot.mjs` (`snapshotCoreDigest`, `minIntervalMs`) & `cloud/runner.mjs`: Throttle routine background `publishWebSnapshot` calls (`auto`, `images`, `url-check`, `base-evidence`) to 12h when core leads/formalReports/reviews are unchanged (and skip on failed `auto` runs), while keeping immediate publishing whenever a new lead, sealed daily report, or human review occurs.
  4. `cloud/repo-recovery.mjs`: Added `formal-reports/` and `downstream-delivery-state.json` to preserved paths.
- **Verification boundary**: Verified by new regression cases in `scripts/incremental-checkpoint.test.mjs`, existing `scripts/web-snapshot.test.mjs`, `scripts/repo-recovery.test.mjs`, cloud Python tests, and remote CI (`verify.yml`).

### Follow-up: Decouple auto-rebaseline from `finalize`, slim `vault.json` by omitting externalized `formalReports`, confirm drafts on `scan-end`, and recover `2026-12-08` from pre-cutoff commit `c723b90` (`2026-12-08`)
- **Incident root cause (`2026-12-06`–`2026-12-08`)**:
  - After PR #64's initial auto-rebaseline (`1d29066` on `2026-12-04`, `vault.json = 36.59 MB` compressed / `> 450 MB` uncompressed because all 32 historic `formalReports` (~181+ MB) and uncompacted `monitor.runs` (~59 MB) remained inside `vault.json`), `checkpoint-delta.json` crossed `4 MiB` again at `2026-12-06T11:53Z` due to full-fleet `imageEvidence`/`urlCheck` row updates.
  - Because `shouldAutoRebaseline` ran inline inside `checkpoint({caller: 'finalize'})`, every subsequent run (`20` consecutive runs `12-06`..`12-08`) failed inside `finalize` without falling back to `deltaCipher`. That prevented `updateCycleDraft` + `persistDraftProofs` from writing a `2026-12-08` draft receipt even though 6 overnight batches (`360` queries, `5` new leads) were durably persisted to `data-cloud/checkpoint-delta.json` at pre-cutoff commit `c723b906d76fa22c044d82e157d1509b5036398f` (`2026-12-07T23:58:41Z`, 81 minutes before `09:20` Beijing cutoff).
- **Minimal compatible fixes**:
  1. `cloud/incremental-checkpoint.mjs` (`compactVaultForStorage`, `reconcileFormalReportRefs`): Omit already-externalized `formalReports` from `vault.json` (storing only tiny `externalFormalRefs` reconciled on cold start after loading `formal-reports/*.json`) and compact `monitor.runs` / `state.history` via `compactRunRecord`, cutting uncompressed `vault.json` by >55% while preserving every historic formal report checksum and terminal `published` receipt.
  2. `cloud/runner.mjs` (`checkpoint`, `maybeAutoRebaseline`): Keep `finalize` strictly incremental (never blocked by full `vault.json` rewrite); move auto-rebaseline into an isolated, non-blocking post-`finally` `maybeAutoRebaseline(op)` helper that externalizes remaining historic `formalReports` atomically with slim `vault.json` and skips the morning `09:05`–`09:50` seal window; attach bounded safe `checkpointDiagnostic` enum to failure `status.json`.
  3. `cloud/scan.mjs` & `cloud/checkpoint-diagnostic.mjs`: Use `caller: 'scan-end'` when a scan batch finishes so every completed overnight batch immediately saves and confirms the cycle draft receipt.
  4. `cloud/formal-reports.mjs` (`reconstructPreCutoffDraftFromCommit`), `cloud/config.json` (`preCutoffDraftCommits`), & `cloud/runner.mjs`: Strictly reconstruct the `2026-12-08` pre-cutoff draft from GitHub-verified commit `c723b906d76fa22c044d82e157d1509b5036398f` (`committer.date = 2026-12-07T23:58:41Z < cutoff`) without weakening `freezeReport` or `verifyDraft`; becomes a zero-overhead no-op once `2026-12-08` is sealed.
- **Follow-up OOM & backfill-import fix (`2026-12-08`, run `48004012257` exit 134)**: (1) `delivery()` previously `structuredClone`d all 35+ historic `published` `formalReports` (`200+ MB`) and full `updateChain` into `delivery.json` on every `sync` even though `formal_delivery.py` skips every `status == 'published'` day, spiking V8 heap past default limit. Filtered `vault.delivery.formalReports` to unpublished days (`r.status !== 'published' || day === onlyDay`), passed `events: []` under `reportPolicy` non-`test-digest`, deleted `vault.delivery.formalReports` post-delivery, freed `preDeltaBase` immediately, and set `NODE_OPTIONS: --max-old-space-size=4096` in `.github/workflows/fjd-cloud.yml`. (2) `cloud/runner.mjs` had omitted `reconstructPreCutoffDraftFromCommit` from its `./formal-reports.mjs` import, causing `pendingCommitBackfills` to catch `ReferenceError` silently before draft reconstruction; added the import, switched backfill metadata reads to retrying `store.readCommitAt`, exposed bounded `operations.commitBackfill` diagnostics in `status.json`, and added an import regression assertion.
- **Verification boundary**: Verified by new regression cases in `scripts/incremental-checkpoint.test.mjs`, `scripts/checkpoint-diagnostic.test.mjs`, `scripts/runner-business-budget.test.mjs`, `scripts/github-store.test.mjs`, cloud Python tests, remote CI (`verify.yml`), and live `2026-12-08` seal + downstream delivery + slim rebaseline verification.

### Config-driven platform-scoped authorized dealer filter (`authorized-sellers.json`, `2026-12-08`)
- **Goal**: Allow suppressing known authorized dealer stores per platform via a dedicated editable config file ([`authorized-sellers.json`](../authorized-sellers.json)) without mutating historic records, sealed report checksums, or unrelated platforms. Initial entries: 天猫 (`tmall` / `tmall.com`) `泓量五金专营店` and 京东 (`jd-cn` / `jd.com`) `泓量测量工具专营店`.
- **Data flow**:
  1. `authorized-sellers.json` is the single source of truth (`sellers[]`, supporting `platform`, `domains`, `mirrorDomains`, `mirrorMarkers`, `sellerNames`, `sellerUrls`, `queryExclude`, `enabled`, `note`). Future authorized dealers are added by appending an entry to `sellers[]` with no code changes.
  2. `authorized-sellers.js` loads `authorized-sellers.json` synchronously on Node startup (cloud scheduled runs & tests) and via `loadAuthorizedSellers()` during browser `app.js` `init()`, exposing `platformExcludedTerms`, `matchAuthorizedSeller`, `isAuthorizedSeller`, and `getAuthorizedSellers`.
  3. Query layer (`model.js` `buildPlans`, `search-engine.js` `simplifiedQuery`): appends platform-scoped `-"<store>"` exclusions only on the rule's authorized platform(s), preserving all other platforms unchanged.
  4. Result & direct-page discovery layer (`model.js` `normalizeResults`, `cloud/market-page.py` additive `sellerName`/`pageTitle` extraction outside recommendation blocks, `cloud/market-discovery.mjs` pre-fetch / detail-page / list-card / `marketRows` filtering): drops matched authorized-seller results strictly on their authorized platform (and Taobao Tmall-mirror listings carrying explicit Tmall markers or `sellerName`), caching negative detail decisions instead of deferring them as pending failures, while preserving cross-platform misuse, partial store names, and third-party leads.
  5. Browser config UI (`config-view.js`): renders a read-only summary of active `authorized-sellers.json` entries in `检索规则`.
- **Verification boundary**: Verified by `scripts/authorized-sellers.test.mjs`, `scripts/china-review.test.mjs`, `scripts/search-recovery.test.mjs`, `scripts/configuration-visual.test.mjs`, `scripts/cloud.test.mjs`, `cloud/test_market_seller.py`, and remote CI (`verify.yml`, including `lxml` HTML parser and full Node/Python suite).

### Cross-variant listing identity deduplication (`lead-identity.js`, `2026-12-08`)
- **Audit finding (`2026-12-08` leads & 355-row production snapshot)**:
  - Three of the five `2026-12-08` leads were verified duplicates of `2026-10-18` Landwirt listings caused by locale path changes (`/fr/` → `/en/` for `6535454`, `/en/` → `/cs/` for `6535451`) and an auto-generated `static.landwirt.com` PDF brochure (`3744910`, previously also duplicated via `/sr/` and bare `landwirt.com/detail/`). The two `olx.ua` leads (`IDX0Wf7`, `IDZ6z5Q`) were verified genuinely new, though `m.olx.ua/d/uk/obyavlenie/...-IDZ6z5Q.html` carried the same mobile/locale duplication risk.
  - Full 355-row snapshot audit also confirmed real cross-variant duplicates on `indiamart.com` (`www.` vs `m.`), `agroline.com` (UI modal query parameter), `apps.apple.com` (`platform=watch` vs `ipad`), and paginated category pages on `bazar.bg` / `ss.lv`.
- **Minimal compatible design (zero historic key/checksum drift)**:
  1. Preserved `canonical(url)` byte-identically for all historic keys so existing `m.known`, `m.observations`, `m.reviews`, `formalReports` checksums, and Feishu `source_id` records stay untouched.
  2. Added shared [`lead-identity.js`](../lead-identity.js) (`listingIdentity`, `buildListingIdentityIndex`, `canonicalizeIncomingRows`) extracting strictly verified platform-unique listing IDs (preserving country domains, case-sensitive OLX/SS IDs, and Tmall/Taobao `skuId` variants; zero fuzzy title matching).
  3. Wired cross-variant resolution into `core.js` (`mergeRows`, preserving anchor `url` and appending `alternateUrls`), `monitor.js` (`observe`, resolving variants as `repeat` hits with `variantUrl` provenance), `cloud/scan.mjs`, and browser `app.js`.
  4. Added `static.landwirt.com/*.pdf`, `bazar.bg/obiavi/*`, and non-`/msg/` `ss.lv` category filters in `search-links.js`.
  5. Extended downstream Stage 1 deduplication (`cloud/downstream-state.mjs`, `cloud/downstream-table.mjs`) with `byListingIdentity` across external Feishu readback rows, persisted encrypted state (`item.listingIdentity` / `item.lastPayload.url`), pre-cycle historical ledger rows, and same-batch incoming leads.
- **Verification boundary**: Verified against all 355 live rows in `public-snapshot.json.gz` (7/7 real duplicate clusters caught, 0 false positives), new `scripts/lead-identity-dedup.test.mjs`, existing `scripts/listing-filter.test.mjs`, `scripts/downstream-pipeline.test.mjs`, `scripts/priority.test.mjs` (historic checksum stability), cloud Python tests, and remote CI (`verify.yml`).

### Follow-up: Time-bounded authorized dealer rules (`validFrom`/`validUntil`) & 2026 Dingfeng stores (`2026-12-23`)
- **Change**: Added three 2026-valid authorized dealers to [`authorized-sellers.json`](../authorized-sellers.json): 京东 (`jd-cn`) `鼎峰测绘仪器专营店`, 淘宝 (`taobao`) `鼎峰测绘仪器`, and 天猫 (`tmall`) `鼎峰五金专营店`, each scoped with `validFrom: "2026-01-01"` and `validUntil: "2026-12-31"` while preserving existing undated Hongliang rules (`泓量五金专营店`, `泓量测量工具专营店`).
- **Validity semantics & fail-closed guard**:
  1. `authorized-sellers.js` parses date-only `YYYY-MM-DD` bounds inclusively in Asia/Shanghai (`+08:00`: `00:00:00.000+08:00` to `23:59:59.999+08:00`), rejecting invalid calendar dates or inverted windows fail-closed (never silently treating malformed expiry as perpetual).
  2. Propagated evaluation timestamps through `platformExcludedTerms`, `matchAuthorizedSeller`, `isAuthorizedSeller`, `model.js` (`buildPlans`, `normalizeResults`), `search-engine.js` (`simplifiedQuery`, `searchPlan`), `cloud/search.mjs` (`cloudSearch`), `cloud/market-discovery.mjs` (`marketRows`, `marketBatch` — automatically invalidating the 6h negative `resolved` cache signature on rollover into `2027-01-01 00:00:00+08:00`), and `config-view.js` (displaying active validity windows and separating expired entries as `已不在有效期内（当前不过滤）`).
- **Verification boundary**: Verified by date-deterministic tests in `scripts/authorized-sellers.test.mjs` (covering `2025-12-31`, `2026-01-01`, `2026-12-23`, `2026-12-31`, `2027-01-01` transitions, cross-platform isolation, cache invalidation, and browser config rendering), full `npm test`, cloud Python unit tests, browser UI check, and remote CI (`verify.yml`).

### Follow-up: Eliminate V8 OOM (`exit code 134`), zombie `reportDrafts` rebaseline loop, and `main/public-snapshot.json.gz` repeat-hit churn (`2026-12-27`)
- **Incident root cause (`2026-12-26` night – `2026-12-27` morning)**:
  1. Nine consecutive `fjd-cloud.yml` runs (including `2026-12-27` seal run `52038500952` and recovery slots `52045792721` / `52049878392`) succeeded through formal report sealing and `publishLightReports` (`formal-reports/2026-12-27.json` + `daily-text/2026-12-27/manifest.json` written with `0` new leads), then aborted with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory` (`exit code 134`) in `v8::ValueDeserializer::ReadValue` (`structuredClone`). Because upstream exited failed, chained `fjd-downstream-delivery.yml` runs were skipped.
  2. Memory & capacity blowup had three compounding causes: (a) `formalTextFeed()` (called on every checkpoint) and `publicFeed()` deep-cloned all 55+ immutable `formalReports` (`>330 MiB` JSON ≈ `1.5+ GiB` V8 heap each), while `publishConfirmedText()` pinned `JSON.stringify(confirmedFormalFeed)` (`>330 MiB` string) in `lastTextSignature`/`textAttempts` and `publishWebSnapshot()` materialized another `>350 MiB` string + Buffer; (b) externalized historical `formalReports` never pruned their corresponding entries from `vault.json`'s `monitor.reportDrafts`, accumulating ~19 zombie drafts that bloated `checkpoint-delta.json` to `7.91 MiB` (`> 4 MiB` `DELTA_REBASELINE_BYTES`) and `vault.json` to `40.05 MiB` (driving repo size from `10.87 GiB` on `12-16` to `15.37 GiB` on `12-27`); (c) `coreRowForDigest()` left `lastSeen`/`checkedAt`/`marketEvidence`/`alternateUrls` in the core digest, bypassing the 12h throttle and committing `26.5 MiB` `main/public-snapshot.json.gz` 7–9 times/day.
- **Minimal compatible fixes**:
  1. `cloud/report-critical-path.mjs` (`formalTextFeed`) & `cloud/public-feed.js` (`publicFeed`): shallow-copy each immutable `formalReport` (cloning only mutable `receipt` metadata) and skip `structuredClone` for primitives in `pick`, preserving exact isolation and byte-identical JSON while cutting >3 GiB of redundant V8 cloning.
  2. `cloud/runner.mjs` (`publishConfirmedText`, `checkpoint`, cold start, `maybeAutoRebaseline`): replace `330+ MiB` text signature with compact formal metadata signature (`~8 KB`), clone only unsealed unconfirmed drafts in `submittedDrafts`, prune sealed/retired `reportDrafts` on cold start (setting `vaultHadStaleDrafts` so one slim rebaseline clears legacy `vault.json` zombies), and omit `reportDrafts` in `cloud/formal-reports.mjs` `buildReport`.
  3. `cloud/incremental-checkpoint.mjs` (`pruneSealedReportDrafts`, `compactVaultForStorage`, `captureCheckpointBaseline`, `buildIncrementalCheckpoint`, `applyIncrementalCheckpoint`): drop sealed/externalized drafts from `vault.json`, delta, and replay, and diff active unsealed drafts against baseline (`removedReportDraftDays`) so post-rebaseline `checkpoint-delta.json` drops back to `< 0.2 MiB`.
  4. `cloud/web-snapshot.mjs` (`snapshotBusinessDigest`, `coreRowForDigest`, `snapshotBytesAsync`, `publishWebSnapshot`), `cloud/lead-retention.mjs` (`compactRunRecord`), & `cloud/crypto.js`: stream JSON chunks into `zlib.createGzip()` and incremental SHA-256 hashing (preventing V8's `512 MiB` string limit), strip volatile repeat-hit fields from `coreRowForDigest`, eliminate double-cloning in `compactRunRecord`, and use native Node `Buffer` base64 conversion.
- **Verification boundary**: Verified by new regression cases in `scripts/incremental-checkpoint.test.mjs`, existing `scripts/report-critical-path.test.mjs`, `scripts/public-feed.test.mjs`, `scripts/public-reading.test.mjs`, `scripts/page-change-checkpoint.test.mjs`, `scripts/repo-recovery.test.mjs`, `scripts/runner-business-budget.test.mjs`, `scripts/priority.test.mjs`, remote CI (`verify.yml`), followed by live `fjd-cloud.yml` slim rebaseline + `2026-12-27` downstream delivery verification.

## 2026-12-31 — site coverage and bounded night scans

Baseline `100e265c47e14fa1cbca9a43dabc6ab34466cbda`. The deployment boundary remains main, after independent review and approval. No production migration or replay is part of the regression run.

### Execution and evidence

- One entry is platform plus domain. Build the configured plans once per normalized configuration and interleave sites. Consolidate case and outer whitespace only, preserving every distinct term, explicit territory controls and required context. Language and market metadata do not prove trademark rights. A failed request never proves removal.
- A batch reserves up to two watched URLs, two active history tasks and two exact-key detail continuations. Fill the other slots from sites missing an index request, oldest attempt first. A detail task alone does not consume that first request. After the first pass, retry only eligible failed sites after 20 minutes and at most once. Limit repeat slots to floor(site count / 19) including auxiliary checks. Stop when no useful work remains. An unsent request leaves the main cursor and attempt time unchanged.
- Store site statistics and continuation cursor in the encrypted operational checkpoint. Restore absent history from recorded items and available formal coverage rows, with runs taking precedence per site and day. A continuation binds one keyword bucket per site per cycle. Delay unrequested URLs for 30 minutes. Failed URLs wait 2, 8, 24, 72, 168 then 336 hours. Five entirely failed continuations isolate a site for seven days. Keep the pending work until an eligible probe can resolve it.
- Select the primary index separately across the remaining sites, including those beyond the first 60. Give first priority to sites with neither a previous primary request nor a confirmed index response. Then rank by oldest primary use, oldest confirmation, highest index failure streak and site key. A permanent source failure can still prevent confirmation. A selected slot, outgoing request, confirmed empty response and verified detail are different events. A Bing scope mismatch cools that domain and moves on to a different source.
- The public status coverage projection adds ten states and fourteen metric groups. These cover execution, confirmed index, clean completion, rolling 3/7/30 day unions, time since attempt and success, failure streaks, long gaps, unresolved index or clean success, source rates, repeats, free credit counters and combination coverage. A mixed success/pending day is not clean. The original four partitions remain based on success, failure, no attempt and pending-only in that order. Live projections never enter a historical checksum. Missing data is not proof of success.
- Tavily requires a verified free plan and zero pay-as-you-go usage. For the 15-minute cache, refresh after 13 minutes and deduct intervening reservations per key and calendar month. Limit both Beijing calendar day and report cycle, also across year-end. The v2 ledger accepts v1 input conservatively. Each basic request reserves one credit using a conditional write with at most two 409 rereads. Unknown writes or responses are never refunded or replayed. This deliberately retains one commit per credit to avoid stranded batch reservations. The 35/day ceiling can leave credits unused in February. Never enable overage or share the account with a paid workload.

### Scheduling and memory

- Preflight evaluates actual Beijing time for all cron groups. During the first pass the overlap guard is three minutes. Read failures permit recovery. Completed daytime publication skips work only after checking both days and recovery flags.
- At most three batches of 60 per 23-minute job. Keep ten seconds between batches and recheck time and save state. Dispatch at most six follow-ups on main, strictly before 09:05, only after an encrypted token and its commit have been verified. Consume the token before scanning. An uncertain POST waits for cron. Stop starting scans at 09:18, stop search at 09:20 and retain the 09:30 sealing watchdog. Cron and dispatch delivery times remain external dependencies.
- Normal active scans can use authenticated published report references for older days. Load the latest three, unresolved, unindexed or inconsistent days in full. Hydrate and verify before full export. Historical verification, migration and native history writing retain full bodies. If trusted metadata is absent, prefer complete verification to a partial snapshot.
- Keep all delivery pauses unchanged. Never publish tokens, API credentials or private review notes. Exercise the existing front-end, report, review and delivery fixtures offline. Live billing, access, production scheduling and outbound deliveries require separate observation after release.

### AGY second review · 2026-12-31

The previous review candidate was `9c388c33895e42dc2ee1d4065d1fd35e62f0ee07`. Keep its checkout separate from the original main baseline. The following changes affect live scheduling and projections only. Never recalculate an older formal report or event to correct today's counters.

- **AC-01 and AC-20.** A failed primary request still advances the allocation date. The third consecutive primary attempt without index confirmation starts a seven-day hold, the fourth and later failures start fourteen-day holds. Only an actual primary request changes the streak. A confirmed response on that attempt, including a confirmed fallback, clears it. Free-only checks remain available throughout. Eligibility returns at the exact deadline, at most once per report cycle. Imports preserve the server counters, and both incremental recovery and legacy initialization supply missing defaults. Compare the same 414 sites with 15 or 35 persistently unconfirmed targets and 32 allocations daily. Count the share spent on these targets during days 15–30 and require every healthy site to remain in rotation.
- **AC-05.** A worker rechecks account availability once if a delay invalidates the pre-write check. A second expiry refuses just that operation. After a confirmed conditional write, age alone cannot invalidate the one reserved request. A cancellation or period change still blocks sending. Test the cross-worker 14m58s plus 5s write and all time and account guards without an API key.
- **AC-10.** Public continuation reports a finished scan only with a complete first pass, no repeat or executable auxiliary slots left, zero known primary balance for this period and no recovery work. An empty run or a failed usage read is insufficient. A calendar-only limit sets a Beijing midnight recheck when the cycle still has room. A same-cycle image update may retain the marker. Pending publication, outstanding work and incomplete reads override the skip. The 09:30 seal remains independent. The regression projects a completed 435-attempt night and checks 56 simulated wakes from 19:30 to 09:15 plus the 09:33 seal.
- **AC-19.** The original item query is retained for traceability. Count only quoted aliases in the confirmed provider query, excluding negative terms. A missing attempt or an elapsed interval strictly greater than 48 hours qualifies for the long-unattempted list. Use timestamps instead of the rounded day counter.

### Reproduction and rollback

Use Node 24 in an isolated checkout with the production baseline in `../coverage-base` and the first review candidate in `../coverage-first-review`. Run the dependency preparation in `.github/workflows/verify.yml` and then the following commands.

```sh
npm test
python3 -m unittest discover -s cloud -p 'test_*.py'
node scripts/coverage-replay.mjs ../coverage-base ../coverage-first-review
node --expose-gc scripts/coverage-benchmark.mjs baseline ../coverage-base
node --expose-gc scripts/coverage-benchmark.mjs candidate . --hydrate
```

The replay uses 414 real site keys and synthetic outcomes. Compare identical fixture and scope digests for the two memory runs. The independent integration fixture interrupts the second batch and restores the verified checkpoint. Neither simulation estimates third-party availability.

After approval, merge once, observe one full 18:00–09:30 cycle and verify publication, all partitions, monthly and cycle counters, and delivery receipts. To stop follow-ups, set repository variable `FJD_CHAIN_DISPATCH_DISABLED=true`. Use `FJD_TAVILY_DAILY_CAP_OVERRIDE=0` to disable the primary index. Overrides can only tighten limits. Do not restart a delivery with an uncertain receipt.

To roll back from a fresh branch based on the deployed main, run `git revert --no-edit -m 1 "$MERGE_SHA"` for a merge commit or `git revert --no-edit "$SQUASH_SHA"` for a squash. Re-run verification and review the revert before integrating. Keep the encrypted history, append-only events and ledger intact. The old implementation rejects v2 and continues on free backups. Do not delete, zero or down-convert the ledger. Restore Tavily by redeploying the compatible reader with verified free-plan usage. A code revert cannot recall an already accepted dispatch or notification.
