# Assessment scheduling and progress · v62 accepted release

## Visual review decisions and verification

The starting commit is 61b53647c73e166cc5cc499f97159e3388a2c511. Implementation 01 passed 17 verified operations on Development Preview dpl_B5Sq12JoMAxAMS9BG98WLXUFfi2i. Both report downloads matched their recorded hashes. The active and archived snapshots differed only by the archive flag. The Study stays archived. The original hosted exercise is closed. Production was held until the focused Implementation 02 corrections passed review.

Two independent reviewers examined the same 12 images. The application review accepts all six in-scope corrections. This patch changes presentation and feedback only. No migration, new RPC, JSON contract change, permissions change or background record creation.

| Finding | Decision and reason | Local check |
| --- | --- | --- |
| F1 · High · Save feedback | Fix. feedback.png contradicts the saved result for B. Report dated and pending counts from the confirmed preview. While waiting for the Study count to reflect the new tasks, show updating in place of the stale total and affected activity, including a selected unit. Retain the actual counts for reused tasks. | Delay the overview update. A remains scheduled, B shows updating, then both show one task. Reopening preview reports two already planned, zero saves available. One apply call. |
| F2 · High · Narrow layout | Fix. The table's intrinsic width expanded the containing grid. Bound the grid track and registry, stack report actions on small screens and leave table scrolling local. | Full workspace in Chromium with synthetic reads. At 390 × 844 the report width changed from 555.28 to 300 CSS px and document width from 621 to 390. At 320 px the report fits 230 px. Desktop at 1280 × 900 stays 934 px. All, filtered and cleared states fit. |
| F3 · Date interpretation | Fix. A suggestion can resemble a second visit and a recorded task's target can look like an observation date. Name each target and separate the attention cue. | A shows saved Jan 15 and suggested Jan 13. B shows Recorded and saved Jan 22. History navigation does not save. |
| F4 · Phase linkage | Fix. State the one-phase requirement at the linked controls when either scheduling field has a value. Keep checkboxes so descriptive links and edits survive. | Component tests exercise zero, one and two valid phase identities, including offset zero. One link passes structured validation. Multiple descriptive-only links still pass. |
| F5 · Comparison scope | Fix. Explain which choice changes the registry view. Keep the full applied phase name, version and entry beside results. Retain native selection and the independent scheduling rule. | Check two similar labels and All phases, then check a phase-specific preview against an unfiltered registry. Native collapsed options can still shorten long labels. |
| F6 · Reporting scope | Fix. Show visible and total task counts, label the visible download count and clarify overlapping filters. Registry totals still count units. | Local browser checks compared parsed whole, filtered A-only and cleared JSON against the reviewed report rows. UI tests also cover zero visible tasks and disabled download. |

Local checks used isolated React fixtures and simulated reads and saves. They do not certify a hosted build. A stalled refresh can leave updating visible. Use the existing registry Refresh control or reload to reconcile. Never repeat a save to clear feedback.

### Focused Preview retest contract (completed; retained for traceability)

On the new protected Development Preview, use a separate synthetic fixture and a separately reviewed write budget. Do not restore the original fixture or repeat W01–W17. Reuse trusted setup where available. Use local fixtures for state variations that would otherwise require extensive provisioning.

1. Capture a mixed preview, first success frame and settled registry. Verify one reuse, one new pending task and no contradictory unscheduled row. Independently read back the two tasks, reload and inspect the duplicate preview without submitting.
2. At 390 × 844 and 1280 × 900 capture All and filtered reports. Measure document and report client and scroll widths. Reach Close, search, filter, refresh, download and row actions without horizontal page movement. Compare both parsed downloads with the visible rows. Verify saved versus suggested labels and unchanged history after viewing.
3. Check the phase-link hint using local edits only. Compare similar saved phases and All phases. Verify the applied caption, Study-wide totals, intended scheduling rule and selected units. No extra saves for screenshots.
4. Retain before and after images, missing coverage and independent visual disposition. Verify cleanup of any new fixture. Request Production authorization only after material findings are verified.

### Separate observations

- Defer broader metadata inference testing to a separate role review. The existing assessment SQL suite denies noncreator administrators, analyst-side users and outsiders report, history and apply access. It tests encrypted Study report denial. The download regression rechecks authorization. These checks do not establish whether ordinary Collection task metadata could indirectly reveal allocation in a specific Study. Retain the warning. No disclosure was established.
- Reject the masked sidebar as an application defect on this evidence. Defer the separate unverified logo report. Session-specific UTC dates agree with their respective snapshots. Preserve unrelated approved controls and styling.

## Researcher workflow

1. In Protocol, keep descriptive timing or add timing to a named assessment occasion. Link one named phase, choose planned or actual start or end, and enter a signed whole-day offset from −36500 to 36500. Zero uses the anchor itself. Commit the specified Design and Collection sections to make the rule available. No narrative parsing or assumed durations.
2. Use existing Collection occasions and published instrument versions. In Research Units select up to 50 units across pages. Choose the occasion, instrument version and either a fixed date or a rule from the latest committed Protocol. Matching labels alone do not establish identity. A fixed date works without a Protocol.
3. Preview the batch. The server uses each unit's saved phase for the same Protocol version. Missing or removed phases and incompatible versions are skipped. A matching phase with an unknown anchor permits a pending schedule without a date. No fallback from actual to planned. Inspect new tasks for disclosure risk before saving.
4. Save once. Recheck the entire preview under the Study lock. Reuse an identical Collection task or create one through Collection. Preserve existing responses, schedules and conflicting versions. The task identity is still unit, occasion and instrument. A new visit needs a distinct occasion. No new unit registry, copied response or Protocol change.
5. Open Assessment report for the selected units or the whole Study when none are selected. Registry filters alone do not define report scope. Counts describe tasks. The reporting day is UTC. Search by research ID, instrument or occasion. Recorded means a response exists, including a response with missing items. A past target establishes neither missingness nor withdrawal. No eligibility, compliance, completion or analysis population is inferred.
6. Check dates is an overlapping review list. A change to a phase may suggest a date or remove a suggestion. The original date, including an unresolved original, and every saved revision remain intact. An intentional difference can stay visible. Open Dates & history to accept a suggestion or enter an individual target and reason. Revisions check the task revision, current basis and response state. Return to Collection to record data. History loads 25 revisions at a time.
7. Download the filtered report as JSON after a fresh authorized read. A changed snapshot requires another review. No answers, internal UUIDs, free-text reasons, phase names or allocations are included. Research IDs, dates, instrument and occasion names can still be sensitive. Keep the download protected. Reports above 1,000 tasks are refused in full. Try smaller selections.

## Safeguards and acceptance

Scheduling inherits the existing phase permission boundary. The original creator needs both administrative checks, managed storage and no disqualifying isolation. Archives are read-only. Dates are private. Ordinary Collection visibility of tasks and progress counts continues, including for newly scheduled tasks. Avoid identifying or allocation-revealing labels and schedules. Use synthetic data only.

The migration 20261218190000_assessment_schedule.sql extends the private Protocol validator and adds an immutable, private Collection date history with RLS, restricted helpers and six authenticated functions. Verify function definitions, grants, triggers, RLS, 56 migrations and historical lint on Development. Run tests/sql/assessment-schedule.sql plus all seven existing rollback suites. Include stale edits, date movement, access denial, task reuse, archive and unchanged Protocol evidence. Never apply Development fixtures to Production.

Use the current TASK_AUTHORING.md from mightymetrika/blindstats-devtools or request it if inaccessible. Prefer supported semantic operations. Describe other actions by intended behavior and observable result. Keep local controls, previews and downloads separate from persistent operations. Enumerate each authorized write and independently verify it by fresh reads, reload or exports. Do not replay an ambiguous write. Include a pending actual date, an individualized date preserved after phase movement, task navigation, report and export agreement, and archival. Measure reused entries and avoid unnecessary retyping. No paid AI execution or automatic external transmission.

## Design review and scope discipline

The allowed UI changes are the Protocol occasion timing controls and related phase link, assessment actions and report in Research Units, and the v61 filter width and applied phase label correction. Preserve other approved views, registry table, phase editor, registration, Collection and shared styling. Record unrelated observations separately for explicit prioritization. Do not bundle them into a visual correction.

Capture synthetic screenshots of representative tasks at wide and narrow widths, including long similar phase names, a mixed preview, pending and revised dates, and filtered results. Include viewport, task, state, candidate and matching baseline views where available. Compare unchanged surrounding elements. Supply the same sanitized images and neutral tasks separately to independent ChatGPT and Gemini reviewers before sharing implementation opinions or other findings. Keep each review independent of the functional verdict. Distinguish measurements from judgments and record unavailable coverage.

For every finding record screenshot, researcher consequence, scope, decision (fix, defer or reject), rationale and verification. Fix material in-scope issues before release, then compare matching screenshots and rerun affected checks on the revised candidate. Do not let passing interactions or screenshot hashes substitute for visual inspection. Escalate confidentiality or data integrity risks even when outside the planned UI work.

Reassess platform priorities after researchers can plan, record and review unit progress without a parallel schedule. Enrollment, consent, adjudication of attrition, automatic rescheduling and broader dashboard redesign remain separate decisions.

## Release and final evidence

Released December 19, 2026 (Pacific time), with explicit authorization for the exact candidate and migration.

- Prior synchronized closeout `0ae5e7cbda3b210ac22723641530504847126fa9`. Implementation 01 application `61b53647c73e166cc5cc499f97159e3388a2c511`; final Implementation 02 application `22bb008cc0bf766b46a87401482df9d701fa9b36`. Implementation 02 changed seven paths, with no further migration.
- Final protected Preview `dpl_69haRDUBJqdiumyLkQUTuYhmgDnL` at https://blindstats-od649sypd-blindstats.vercel.app.
- Production `dpl_CHzpps8AGYqh6AeKxPzrJakB2WiU` at https://blindstats-1r6zylz0j-blindstats.vercel.app, verified Ready on https://blindstats.com, replacing `dpl_3TNiQaWCxCoRnZbBSJFCbnYfkSnu`. Public /, /login and /policies returned HTTP 200. No authenticated Production test or synthetic Production records.
- The operator verified the exact accepted archive and all 436 source files. Production applied only `20261218190000_assessment_schedule.sql` after a verified dry run. Development `kfrfemqoalzxwzecyjjf` and Production `nafujgfnylnvmmhpbpot` both verified 56/56 migrations. Private validator normalized body MD5 `f19e881c78d1a3a7a1c1d1c6cfdf8112`, phase schema and eight assessment function signatures, bodies, grants, private RLS table and immutability trigger matched. Seven historical Collection lint warnings only. The working repository remained linked to Development.
- Windows: 888/888 application tests in 109 files, TypeScript, ESLint and build passed. Development: eight rollback suites and 20 duration probes passed. Local browser fixtures covered 320, 390 and 1280 CSS pixel widths.
- Operator transcript `BlindStats_v62_Production_20261219_204446.txt`.

### Implementation 01 functional evidence

The original protected Preview `dpl_B5Sq12JoMAxAMS9BG98WLXUFfi2i` passed 17/17 independently verified consequential operations. Two units, four phase plans, two Collection tasks, one recorded response and four date revisions remained unchanged except for archive state. A reused an existing task, retained an individualized January 15 target after a phase correction and displayed the revised January 13 suggestion. B gained an unset task, then a January 22 target after actual-start evidence, and a response. The latter date does not establish when the response was collected. The two native exports matched the verified report rows, with one filtered to A. Both independent visual reviews identified material issues; the six accepted findings above were corrected before release. The original Study was not restored or reused.

### Implementation 02 focused verification and disposition

A separate synthetic managed-storage Study was used. The first session interrupted after registering A; continuation verified that registration through fresh reads and did not replay P01–P04. All 13 logged persistent operations were verified once each, with 62 validated scoped RPC reads. A reused its Collection task, B received a new task without a target, and a duplicate preview required no further save. A's revised target and phase history survived reloading. The committed Protocol remained unchanged. P13 archived the Study; pre-archive and final snapshots differed only by archive state.

| Finding | Final acceptance evidence |
| --- | --- |
| F1 | Immediate sampled feedback displayed one dated, one awaiting date, and updating B/aggregate rather than contradictory unscheduled states. A retained its existing counts. The next sample 420 ms later showed both tasks, zero responses. Reload and duplicate preview agreed. This is one observed transition, not a latency guarantee. |
| F2 | At 390 px, document client/scroll widths were 375/375; panel client/scroll widths 284/284. At 1280 px, document 1265/1265 and panel 933/933. All and filtered views fit. All 32 control/link observations passed vertical reach and hit checks with no page horizontal movement. The registry can scroll locally. |
| F3 | Original and suggested January 12, saved January 15, and B's unset target were distinguished. A recorded task with a saved date was checked offline; no recorded response in this retest. |
| F4 | Zero, two and one phase links showed actionable guidance. Only the valid phase-specific rule was committed. Invalid combinations, descriptive links and zero offset were checked offline, not by invalid hosted writes. |
| F5 | Both saved phases showed their full applied captions; All restored both plans. Study-wide totals and the independent scheduling rule were unchanged. The native select may still truncate its collapsed option. |
| F6 | Showing 1 of 2 tasks matched the filtered export; empty search results disabled download and clearing restored both. Both native files matched independently read task fields exactly. |

The fresh independent reviewer received only neutral questions and 29 before/after screenshots, without functional verdicts or suggested dispositions. All six findings resolved within shown scope; no material disagreement required a second opinion. Application review verified the supplied package checksums and cross-matched the nine before images to the original evidence, all 29 paired images to the returned handoff, and the seven modified source fingerprints to the candidate. Both native exports were independently reconciled against the supplied task snapshots. DevTools reported 61 passing offline tests and two native offline downloads, 101 DevTools files checked, and 88 private evidence checksums matched; private raw evidence remains with DevTools, not independently re-read in this application closeout.

Hosted coverage was a single synthetic managed-storage creator in each exercise, not a general restricted-role, encrypted-Study, multiuser concurrency, scale or inference-disclosure exercise. The assessment SQL access-denial tests and UI/export regressions stand separately. Backend/deployment mapping relies on operator verification, not independent server attestation. No paid API calls were reported. A stalled refresh may require a read-only refresh or reload; never duplicate a write to clear feedback. No additional material correction is required for this release.

### SHA-256 evidence references

- Implementation 01 source archive: `75049662d58367f9789818d0a137aa03a8a4c3564454e2baf40b44302d8605c2`
- Consolidated Implementation 01 handoff: `f6533183d7ccf1bb5026edb29945d64005f982559ec58c0d2f010e3b7cfa8461`
- Implementation 02 source archive: `fafeb544344b786b5271a2ec3d26d80bc224d1694f63a0188a78d9d052`
- Implementation 02 consolidated functional evidence: `5104ca726253be877341bba1bc8f64c8d66f8fcdc3652c000c36d46fc16b38df`
- Implementation 02 visual pairs: `f6daedc18505ad7d85557210de363ed1657766a3b095d13708f62da93c5e9be5`
- Independent Implementation 02 visual review: `afe8331223590ffe8ea6a6d5f946f160e51ded9172c7879fb83936918780422e`
- Production release package: `e8341f0e5ab8bf5f4f0b4f4f3981062a9bf5c85b6f59a9b684ebd28751c79820`

### First lifecycle effort stopping point

v58–v62 provides a shared Research Units and Collection identity, bidirectional reuse of operational names and Protocol recommendations, structured duration specifications, individual planned and actual dates with history, and assessment scheduling and task progress reports. The researcher can use the coordinated workspace without duplicating each unit, phase or scheduled assessment in a separate tracker. The hosted examples establish reuse and preservation, not an estimate of elapsed-time savings or human comprehension.

This is a coherent first increment, not a claim that all lifecycle requirements are implemented. Reassess broader platform needs before further coding. Enrollment/consent, withdrawal and attrition adjudication, analysis populations, linkage with standalone Random Assignment, delegation and disclosure review, repeated cycles, richer milestone workflows and analytical dashboards remain possible future decisions. Do not automatically extend the tracker or reopen accepted UI.
