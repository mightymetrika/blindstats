# Assessment scheduling and progress · v62 Implementation 01

Candidate based on v61 closeout 0ae5e7cbda3b210ac22723641530504847126fa9.
Development and hosted validation are pending. No release is implied.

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
