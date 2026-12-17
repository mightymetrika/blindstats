# v58 Implementation 01a — Research Unit Foundation and Collection Continuity

Released December 16, 2026. See the acceptance record below.

## Researcher experience

Study administrators can open **Research units** from the Study page. This is the initial lifecycle workspace, not a new independent registry. The overview reports Study-wide registered units, scheduled Collection assessments and assessments with at least one recorded response. All unit types are counted; these are not participant-enrollment totals. A corrected response does not increase the recorded assessment count.

Search matches pseudonymous research ID or unit type, case insensitively and literally. Filter by assessment activity (all, no assessments scheduled, at least one unrecorded, all scheduled responses recorded). A selected unit can be inspected independently of the current registry page/filter, including parent identity and paginated Collection task activity. Open task uses the existing Collection task screen, including its usual pinned instrument version and response workflow. No scheduled dates, actual assessment dates, or participation status are inferred. The existing Collection task creation timestamp is not an assessment date.

The registration form is shared with Collection, including optional Protocol unit type recommendations, single compatible default and explicit parent selection. Both forms call the same existing registration RPC. Existing UUIDs, unique identifiers, immutability, quota accounting and Collection behavior are preserved. No mandatory Protocol or enrollment steps. A successful registration resets the search and opens the registered unit, including idempotent retries.

## Data and authorization

One additive migration creates `public.research_units_overview_v1(uuid,text,text,integer,uuid,integer)`. No table, stored event, trigger, or additional registration mechanism is introduced. The RPC is stable, security definer with empty search path, granted only to authenticated. It requires the existing Collection management capabilities, membership and the established Protocol administrator access classification (including isolated analyst restriction), plus managed-at-rest protection. Archived Studies can be read; the existing registration RPC refuses archived writes. Recipient-only encrypted Studies cannot open this workspace. Existing Collection permission semantics are not widened or changed.

Projection is limited to registry metadata, parent identities, registration and task creation timestamps, task labels/version, and latest revision number. No answers, correction reasons, actor IDs, allocations, strata or enrollment decisions are projected. Opening the linked Collection task intentionally enters the existing authorized response workflow. No standalone assignment identity matching, lifecycle status inference or analysis inclusion is added.

Study-wide totals and matching count are computed in the database, independent of the 50-row list page. Task counts use existence of response revisions, not the number of revisions. The selected unit and task lookup remain Study-scoped. Offset pagination is not a historical snapshot: concurrent registrations can change subsequent pages. No new dependency or visualization library is added.

## Production release and acceptance

The owner authorized release of application 243ab1739482aa943309e1fcd12a00b7576d44ac
from v57 closeout 673424f6e8c9681b7c6fc711485a386365d8c05e.
Production dpl_DaBAeicKKvSPqKsQEbifr9eM1ciw was created December 16, 2026
at 16:37:17 PST and verified Ready at https://blindstats.com.
Deployment URL https://blindstats-5f276fgm3-blindstats.vercel.app
Previous Production dpl_5Gx17svWFQTmA3wwbCuu4bpn9Nxo
Protected Preview dpl_25jxB6zYgDksynzwWkwfQMDrcfyQ
Preview URL https://blindstats-m2f57tgdh-blindstats.vercel.app

Study administrators can register and inspect units through the existing
Collection registry. The workspace retains parent links, offers Protocol
unit type recommendations and counts each task with a recorded response
once across corrections. Registration and task counts establish neither
enrollment nor actual assessment dates, attrition or analysis inclusion.

Local acceptance included 787/787 tests in 97 files with two workers and a
20-second timeout before the final JSX correction. After correction, 6/6
focused tests, lint, TypeScript and local build passed. Development ran
seven rollback SQL suites. DevTools v0.6.2 Implementation 03a verified
33/33 hosted steps and 13/13 approved writes across reconciled runs.
The interrupted run was retained. Completed writes were not replayed.
Independent review confirmed 71/71 normalized source hashes, 9/9 screenshot
hashes and visual states, unchanged committed Protocol and archived fixture.
Hosted testing used one account. Isolated analyst access was not separately
exercised in the browser. Development SQL covered unauthorized access.
Preview server-side mapping relied on operator evidence. No authenticated
Production workflow or synthetic Production fixture was run.

Production applied only 20261216190000_create_research_unit_projection.sql.
Development kfrfemqoalzxwzecyjjf and Production nafujgfnylnvmmhpbpot both
verified 51/51. The normalized function definition MD5 matched across both
projects (12a82391994c93b155330d6a0b34a168). Security-definer, stability
and execute privilege checks passed. Only seven historical Collection lint
warnings remained. The repository stayed linked to Development. Production
public Supabase URL, live alias and HTTP 200 on /, /login and /policies
were verified. Release checks covered 72 scoped fingerprints and all 404
archived files. The Production source ZIP matched the hosted evidence.
Source ZIP SHA-256
238a3181aaf8aaa37e3ce33d38f7daeda3a55802bc20b2b5b4008a6968fc995c
Hosted evidence ZIP SHA-256
8a4c339e8fa9467f37939b74bc3770fc4ae98b48a62fb060008c868b1fbd29fb

## Deferred design

Lifecycle phase/event configuration, Protocol-assisted phase recommendations, planned versus actual dates, cohort membership beyond existing parent relationships, enrollment/consent workflows, assignment continuity, bulk workflows, and coordinated dashboard visualizations are subsequent increments. No D3 or other charting dependency has been selected for future work; select the technology based on the actual visualization needs.

## v59 information flow review

The [v59 outcome](protocol-operational-names-v59.md) documents the released
name suggestions. The original review questions below remain historical. Apply the
[coordinated workspace principle](vision.md#19-one-coordinated-study-workspace)
before introducing phases, milestones or additional configuration.

| Starting point | Existing behavior through v58 | Question for the review |
| --- | --- | --- |
| Protocol first | A single compatible unit type can initialize registration. Multiple types are offered as choices. Collection offers occasion labels for explicit selection. | Can the researcher use these names without retyping them while retaining local edits? |
| Research Units first | A school and a child unit registered here are already available in Collection with the same identities. | Can an authorized author reuse the type names in a Protocol draft without copying unit IDs, individual relationships or counts? |
| Collection first | Registering a unit updates the shared registry. An occasion label belongs to Collection. | Can an author choose an existing occasion label in the Protocol draft without implying a planned visit date or a completed assessment? |
| Work has already started | The Protocol preserves committed versions. Collection keeps response revisions. | How can a researcher see a relevant discrepancy, keep the existing wording or explicitly document a change while preserving chronology? |

For example, a researcher who already entered “School” and “Participant”
should be able to choose those names when drafting the design. One observed
parent link does not establish a universal nesting rule. A recorded response
does not establish eligibility, enrollment, attendance or analysis inclusion.
Keep identifiers, responses and allocation details out of these suggestions.

For each candidate, identify its authoritative source, intended audience,
compatible destination, save action and behavior on later edits. Compare the
typing and decisions required in each starting order. Test repeated use,
inaccessible sources and preservation of unsaved edits. A future phase plan
should also distinguish a shared template from a unit-specific schedule and
actual dates. No new schema, automatic synchronization or phase model has
been approved by this review brief.

## v60 structured phase planning

The [v60 Protocol duration increment](protocol-phase-durations-v60.md)
is released. Phase timing can now be recorded as reusable structured data
or narrative. Fixed durations and explicit planned defaults may become
useful downstream starting values. Bounds without a default are not an
individualized plan. No unit schedules, actual phase events, new lifecycle
status or date calculation are implemented yet. The next proposed
increment should reuse the existing registry and committed plan references,
preserve researcher edits and respect allocation, blinding and outcome
access boundaries. See the standing [Protocol-first principle](vision.md#20-protocol-first-flexible-execution).
