# BlindStats v50 — initial standalone collection implementation

Status: **Implementation 01 locally accepted and validated in Development** at
`556947fe98c0b4abc068f4f806bb9510024ab32f` (442/442 tests; 35 migrations;
explicit SQL regression marker). Remote push deferred due to network access.
Implementation 02 below is a candidate. No Production changes.

## Accepted product direction

- Data collection is independent of random assignment. It must support
  observational, single-arm, quasi-experimental and randomized Studies.
- Authenticated Study personnel initially; participant invitations and public
  forms are later collection channels. Research units are not accounts.
- Immutable pseudonymous Study-scoped research units with optional parent
  units. A parent must already exist in the same Study. Identifiers contain
  ASCII letters, digits, underscores, periods or hyphens and start with a
  letter or digit (1–128 characters). No allocation or stratum is stored here.
- Access-controlled hosted synthetic collection only. No weakening of
  recipient-only encryption. Database records are not end-to-end encrypted.
- Manual instrument development and collection for Free and Pro. AI initially
  Pro-only, optional, and subject to hard per-account and application-wide
  cost controls. No AI provider, calls, keys, or costs introduced in this patch.

## Implemented in the first standalone slice

The Study page adds a single Data collection card for administrators. It uses
existing navigation/styles. All other existing interfaces are untouched.

The private `blindstats_collection` schema separates units, published versions,
occasions, collection tasks and response revisions. Task uniqueness is per
Study/unit/occasion/instrument, with the published version pinned permanently.
Schedule a separate occasion for repeated assessments. A scheduled task without
a response is distinct from a submitted response with explicit missing values.

Authenticated administrators holding `study.manage`, `membership.manage` and
`capability.manage` can manage this standalone workspace. Other Study members
are denied even if they hold randomization or analysis capabilities. Database
RPCs check authorization and protection independently of the UI. Writes lock
the Study and the necessary grants, require an active Study, and charge the
sponsor using the existing account lock. Reads remain possible when archived.
No RPC reads or writes allocation records. All five research record tables are
append-only. Expected publication/response revisions prevent stale writes;
exact immediate retries by the original actor are idempotent. Unit, occasion
and task creation retries are idempotent for identical natural keys. The
service-role and anonymous roles have no collection RPC grants.

The manual editor supports text, integer, decimal, date, single-choice and
multiple-choice items. Likert items are single-choice with ordered labels and
explicit codes. Each observed answer references a stable variable ID; choices
reference option IDs with documented integer codes. Every item must have an
observed value or explicit `not_collected`, `declined` or `not_applicable`
state. An empty multiple-choice selection requires a missing reason or an
explicit choice such as "None". No implicit blanks, arbitrary code, branching
or scores. The initial technical bounds are 100 items, 50 choices/item,
1000-character item labels, 4000-character text answers, and numeric magnitude
at most 10^12. Browser validation aids entry; SQL validation is authoritative.
The server rejects unknown schema properties, duplicate IDs/codes, invalid
answers and attempts to change historical type or option-code mappings. Review
wording changes for scientific equivalence; use new identifiers for new
measurements. Existing tasks retain their original published version.

Drafts are local to the open editor (not durable until publication); validated
JSON import/export and shared preview renderer are included. The investigator
explicitly confirms review before publication. Draft JSON can be exported for
later import. Revisions create immutable new versions; corrections append a
new response revision and justification, recording the staff actor separately
from the observation unit. Individual instrument definitions and response
revisions can be downloaded as JSON, including the pinned definition and
recording metadata. No participant links or public collection endpoints.

The provisional sponsor-wide hosted collection allowance is 25 MiB Free and
250 MiB Pro, charged as UTF-8 JSONB text length plus 1 KiB per new record. All
historical revisions and archived Study records count; this is a logical
accounting metric, **not actual disk consumption** or the file-storage quota.
No new write (including a correction) is permitted above quota in this initial
synthetic-only candidate; read/export and existing exact retries remain
available. Missing sponsor/plan configuration fails closed. Measure realistic
database growth and resolve correction/continuity policy and membership display
before Production. No additional paid tier. No Study deletion or physical
record purge exposed; lifecycle archiving remains the existing mechanism.

## Historical Implementation 01 boundaries

This patch intentionally does not grant collection access to ordinary Study
personnel yet. The next bounded implementation must add explicit, scoped
instrument/occasion/task permissions and auditable membership handling before
any allocation-linked collection is enabled. Do not treat administrator access
as an acceptable blinded outcome assessor model. Preserve analyst capability
replacement boundaries and historical exposure. Add persistent drafts if needed,
reproducible multi-record CSV/codebook exports and resource display; test
concurrent submissions and quota enforcement with distinct sessions. Then
integrate committed enrollment/stratification inputs and existing allocation
release, with standalone workflows remaining independently usable. Complete
optional Pro-only structured AI generation after the manual workflow passes.
No changes to recipient-only custody without explicit approval.

## Development acceptance

1. Confirm the clean baseline `260ad9a` on development. Apply the path-preserving
   patch and verify its checksum. Run `npm test`, `npx tsc --noEmit`,
   `npm run lint`, `npm run build` and `git diff --check`. No dependency update.
2. Verify the linked Supabase project is Development `kfrfemqoalzxwzecyjjf`,
   not Production `nafujgfnylnvmmhpbpot`. Migration list and dry-run must show
   exactly one pending migration `20261207183000_create_collection_foundation.sql`.
   Apply only to Development; expect 35/35 matched. Run linked database lint.
3. As the Development DB operator, execute `tests/sql/collection-foundation.sql`
   (`supabase db query --linked --file` if supported, otherwise verified Dev
   SQL Editor). It deliberately rolls back synthetic fixtures on success;
   inspect the success notice. It does not modify existing global plan limits.
4. Consolidate browser usability acceptance later, rather than repeating full
   randomization/blinding flows. A short local smoke now may create a disposable
   managed-storage synthetic Study, register a school/student, publish a
   two-item instrument, add Baseline and Follow-up, schedule both, record and
   correct a response, and export a revision. No randomization needed. Archive
   the disposable Study when no longer needed; no legitimate research changes.

Authoring validation: standalone strict TypeScript compilation and 10 Node
assertions of the instrument model, syntax transpilation of seven TS/TSX
files, patch inventory and baseline comparison. The actual application
package dependencies, PostgreSQL/Supabase instance and required Node 24 runtime
were unavailable in the authoring container; full Vitest, ESLint, Next.js
build, migration execution and real browser validation remain pending.

## Implementation 02 — standalone completion candidate

The new additive migration `20261208180000_complete_standalone_collection.sql`
introduces the following capabilities without editing applied migrations or
changing the randomization engine, file delivery, blinding package or Stripe
implementation. Existing collection administrators retain their access.

- Explicit **Save draft**, **Resume draft**, **Discard draft**: one shared
  draft per instrument, optimistic non-reused draft revisions. Blank wording
  is allowed; identifiers, option codes and schema shape must be valid.
  Save is explicit (not autosave). Published versions are still immutable.
  Publication consumes the draft in the same transaction and uses the original
  historical definition validator. The previous publish RPC cannot bypass a
  durable draft. Current draft logical bytes are refunded on replacement,
  discard or publication. No refund for published definitions or responses.
- Administrators grant/revoke access by existing account email on a scheduled
  task, using the `collection.enter` capability plus private task scopes.
  Granting a task can create Study membership, but not randomization,
  blinding or other permissions. Personnel see only their assigned assessments,
  pinned instrument and latest answers. They may record and correct responses,
  but not read historical revisions, manage instruments or export a Study.
  No actor identity or historical correction reason is returned to scoped
  personnel. Active scopes block incompatible analyst-role assignment until
  explicitly revoked. Removing membership/capability cascades scope deletion
  and records a revocation event; regranting the capability alone cannot
  resurrect a scope. A member with no active tasks may see an empty workspace.
  Grant/revoke events are private audit records. Revocation remains possible
  over quota and when archived. These grants are not a blinded-assessor
  certification; integration must separately enforce historical allocation
  exposure and allocation-safe instrument/occasion access. No bulk grants in
  this slice.
- Analysis export: administrator prepares one consistent snapshot of a
  published instrument version, optionally filtered by occasion and research
  units. As of v50.1, search the Study registry by literal ID substring and
  select any combination of up to 1,000 exact IDs across result pages. Search
  does not itself filter exports; only checked IDs do. No selection means all
  units. The snapshot records the exact selected IDs (`research_ids`, null for
  all); registered units without scheduled assessments may produce zero rows.
  The legacy prefix RPC remains available for older clients. Changing a
  selection or occasion invalidates the prepared downloads. The same in-memory
  snapshot yields long-format data CSV,
  codebook CSV and exact JSON (includes Study, version, unit hierarchy,
  task IDs and revision numbers). Unrecorded scheduled assessments have
  revision 0 and `not_recorded`; explicit missing values carry their reason.
  Choice values use integer codes; multiple-choice values are JSON arrays of
  codes ordered by published option order, with option IDs separately retained.
  CSV formula-like text is apostrophe-prefixed; JSON preserves original values
  and permits exact CSV reconstruction using the pure export function. No
  allocation data is joined. Each request is bounded to 1,000 assessments and
  8 MiB of row payload; larger datasets require explicit slices (each snapshot
  has its own timestamp). No silent truncation. Cross-slice atomicity and
  direct blinding-package handoff remain future integration work.
- Membership shows the authoritative self-scoped collection allowance and
  charged bytes separately from file storage. Existing plan values remain
  25/250 MiB provisional, and current draft bytes plus all immutable research
  history count. Grants include a fixed charged overhead; revoke does not
  release historical audit accounting. Over-quota data are readable/exportable;
  new responses and corrections remain blocked. Resolve continuity and measure
  physical usage before Production; no AI allowance or cost incurred.

### Validation and next actions

Local validation uses the accepted `556947f` baseline. Run the installed
application test suite, TypeScript, lint, Next.js build and Git whitespace
check without fetching dependencies. Do not perform hosted actions on the
restricted café network. Once reliable connectivity returns, verify GitHub
account routing, fetch and synchronize only Development, verify Supabase Dev
`kfrfemqoalzxwzecyjjf`, dry-run only the new migration, apply and verify 36/36,
lint and run both rollback-only SQL tests (`collection-foundation.sql`,
`collection-standalone.sql`). Notices can be suppressed; use the established
explicit BS998 marker technique if needed. Sequence values can advance during
rolled-back synthetic SQL tests, but research/account fixtures do not persist.
Real multi-session concurrency, quota/correction continuity and consolidated
browser acceptance remain pending. Do not apply to Production.

Authoring verification for Implementation 02: exact baseline commit/comment
and SHA256 verified; three pure TypeScript modules compiled in strict mode;
ten standalone Node assertion groups passed; syntax transpilation of all 14
changed TS/TSX files passed. Full Vitest, full project type checking, ESLint,
Next.js build and PostgreSQL execution are not available in the authoring
environment. The new migration is statically reviewed, not DB-validated.

## Implementation 03 — enrollment-linked randomization candidate

Implementation 02 local closeout passed at `47c2cb42e58a9587309fba11cf66bc5f8796dc23`
(454/454 application tests with temporary two-worker/15-second settings;
TypeScript, lint and build passed). Implementation 02's migration and SQL
regression are **not yet accepted on Development**. The last verified remote
Development database has 35 migrations; the local source has 36. Local Git
is two commits ahead of the last known origin/development at `260ad9a`.

### Scientific workflow and scope

- Collection remains independent of randomization. Use a normal managed-storage
  Study, publish an enrollment instrument and schedule a task for a root
  research unit (e.g. participant or school). Record its synthetic response.
- Separately activate the existing randomization plan with its intended strata.
  Open the enrollment task, select **Enrollment linkage**, and explicitly
  enable linkage before assigning the first unit. This fixes one root unit
  type, occasion and published instrument version for the entire plan. The
  collection administrator must also have randomization configuration access
  to enable linkage. No conversion after standalone assignments and no automatic
  activation or mode change. Root units can be individual or cluster assignment
  units. Direct children can have their own independently scheduled assessments;
  deeper hierarchies are not automatically mapped to clusters in this candidate.
- Review the saved enrollment response, select eligible/not eligible, select
  the committed stratum when eligible, and record a justification. This is an
  explicit researcher decision, not an automated eligibility or stratification
  algorithm. For cluster enrollment, use an assessment of the root cluster;
  eligibility derived across multiple instruments/child responses must be
  summarized and reviewed by the investigator. Do not invent or change source
  measurements to correct an eligibility decision. A decision can be revised
  or withdrawn with a new immutable decision revision against the same saved
  response before assignment. A changed response requires recommitment; unsaved
  edits cannot be committed through the UI. Each commitment references the
  exact published instrument and immutable response revision through its task.
- The existing assignment UI can explicitly load the first 1,000 ready
  pseudonymous IDs and committed strata, without receiving source responses or
  justifications. Review selection/order/capacity; remove units if needed before
  assignment. The database enforces the current eligible decision and matching
  stratum for **every** row in the original assignment transaction, even for
  direct calls to the existing assignment RPC. Study, workflow and current
  assignment-capability locks coordinate with corrections, configuration and
  permission changes. A failing unit rolls back the entire assignment batch.
  The existing sequence generation, certificates, idempotent assignment retries
  and disclosure workflow are unchanged. Later corrections never change the
  consumed decision or stratum, and cannot cause rerandomization. The selected
  task displays its latest 50 immutable decision records with assignment link.
- Use separate collection-only personnel accounts for scoped outcome entry in
  linked Studies. They may see and record only the assigned task, not assignment
  histories, plan parameters, enrollment decisions or allocations. They cannot
  hold other Study capabilities while actively scoped; prior system-recorded
  allocation revelation precludes a new task grant even after reveal capability
  removal. Incompatible existing scopes block opt-in. Grant operations wait for
  in-flight revelation before checking exposure. Administrators are not a
  blinded-assessor role. Intervention staff receive allocations only through
  the original recipient-specific authorization and revelation functions.
  This conservative separation is Study-wide in the linked mode; ordinary
  standalone collection roles are unchanged. The researcher still has to ensure
  instrument names, question text, task selection, response content and external
  communication do not reveal allocations. Software cannot erase human knowledge.
- In linked Studies the existing collection data CSV and exact JSON snapshot
  include `assignment_unit_research_id` (root's own ID or direct parent's ID;
  null for a unit outside that structure). It is a prospective identity link,
  not proof of random assignment, and contains no allocation or stratum. The
  snapshot additionally identifies the linked workflow. Standalone exports keep
  their existing format. An authorized recipient can download an allocation CSV
  directly from a revelation certificate, including the same join key, committed
  stratum, arm and event provenance. The exact certificate JSON is retained;
  spreadsheet-formula-like text is escaped in CSV as in existing collection
  exports. Match workflow identifiers and use a custodian to prepare the existing
  multi-file blinding package; do not give an unblinded allocation CSV to an
  analyst. Join on assignment-unit key rather than observation-unit ID for
  clusters. The handoff is intentionally file-mediated, not automatic cross-page
  transfer or server-side unblinded merging. Preserve original exports and
  certificates; the independent files are not one atomic combined snapshot.
- Link configuration and enrollment decisions use the existing logical collection
  quota. Eligible decisions also reserve logical bytes for consumption linkage
  before assignment so a subsequent downgrade cannot block consumption of an
  already committed decision. Superseded decision reservations remain charged
  conservatively. No new AI cost, provider, billing, dependency or file custody
  behavior. Existing over-quota response/correction continuity remains a release
  qualification: resolve before Production.

### Validation to complete

1. Verify and apply the path-preserving patch at clean local `47c2cb4`. Run all
   application tests with the previously successful temporary worker/timeout
   settings, installed TypeScript, ESLint, Next build, and whitespace check.
2. When connectivity returns, verify GitHub account and repository independently;
   verify Development project `kfrfemqoalzxwzecyjjf`. The migration inventory must
   reflect both pending migrations `20261208180000_complete_standalone_collection.sql`
   and `20261208190000_link_collection_randomization.sql` if neither was pushed.
   Validate Implementation 02 on its own before applying Implementation 03 if
   possible. Expect 36 then 37 matched migrations. Do not modify applied migrations.
3. Execute all three rollback-only collection SQL regression files against
   Development. The new `tests/sql/collection-randomization.sql` covers direct
   RPC bypass, stale response/decision, withdrawal, atomic mixed-batch rollback,
   idempotent assignment, separate assign/reveal/collector roles, historical
   disclosure, individual and cluster exports, and standalone randomization.
   Its success notice is `V50 COLLECTION RANDOMIZATION SQL VALIDATION PASSED
   (fixtures rolled back)`. Use explicit completion confirmation if the CLI
   suppresses the notice, as for Implementation 01.
4. Run the existing Development-only randomization integration suite via
   `scripts/run-development-randomization-test.ps1` with the existing verified
   synthetic accounts and local credentials (never share secrets). A new
   two-session test races enrollment correction against assignment and disclosure
   against capability removal/task grant. The test archives only its synthetic
   Study using the established integration convention. It is not part of ordinary
   local `npm test` and must not be run against Production.
5. Consolidate browser acceptance later: standalone and integrated Study,
   explicit linkage, root cluster and child outcomes, authorization/revelation,
   scope-limited collector, exports with shared identity, existing multi-dataset
   blinding/file delivery/analysis locking/unblinding. No need for a full browser
   pass at this intermediate checkpoint.

Authoring checks: baseline archive SHA256 verified, five related pure TypeScript
modules compiled in strict mode, direct Node assertions exercised roster parsing,
CSV safety and linkage, TS/TSX syntax checked, and prior migrations compared
byte-for-byte. The container does not have the repository dependencies, Node 24
or PostgreSQL; full application, migration, actual concurrency, hosted and
browser validation remain pending.

## Implementation 04 — final planned feature candidate (December 8, 2026)

Implementation 03 local acceptance: `0c383ad409bb9c44c407e5b99f46094af8fba6aa`,
460/460 tests across 69 files, TypeScript, ESLint and Next build passed. Clean
local development, three commits ahead of last-known origin/development.
Development still last verified at 35 migrations; Implementation 02 and 03
migrations and hosted tests are pending. This candidate adds one migration.

### Optional instrument assistance

Manual instruments, JSON import, saving, publication and collection remain
available to both plans. An active Pro **actor** who holds all three collection
administrator capabilities in an active managed Study may request assistance.
The actor's entitlement, not the Study sponsor's plan, controls AI. The server
verifies session claims and the service-only reservation RPC checks the Study,
current grants and effective membership transactionally. No anonymous calls,
scoped-collector AI access, encrypted-Study AI or direct browser reservation.

The editor discloses OpenAI processing before an explicit per-request consent.
Only the entered synthetic instruction (maximum 2,000 characters) and optional
current instrument definition are sent; maximum request body 24,000 UTF-8 bytes.
No collection responses, allocation records, Study/account IDs, authentication
credentials, or provider tools are automatically included in the provider body.
The instruction and instrument text are researcher-supplied: the application
cannot reliably detect all sensitive text pasted into them. Never enter real
participant information, confidential content, allocation information or secrets.
The provider key is used only for server-to-provider authentication.

GPT-6 Luna, Chat Completions, standard service, no tools, no automatic retries,
store=false, one completion, max 4,096 output tokens. Strict JSON schema on the
wire, with nullable options normalized to the existing version-1 definition,
then independent local validation. AI suggestions are limited to 20 items and
10 options per item; larger or more complicated instruments remain manual.
No suggestion is persisted automatically. Inspect every item and option; accept
explicitly to replace the unsaved editor draft, or discard. A changed editor
blocks applying a stale suggestion. Existing review, save/publish concurrency,
and historical type/code safeguards remain authoritative. AI is not a validated
scale or a substitute for methodological/ethical review.

### Cost and failure policy

Private `blindstats_ai` ledger and singleton settings row. Migration inserts
`enabled=false`. Both this database switch and explicit server configuration
must be enabled before paid use. Proposed initial ceiling: USD 1 per requesting
Pro account and USD 10 total per UTC calendar month per deployment/database;
settings can be lowered, not increased above these ceilings without a reviewed
migration. No new tier, paid add-on, or direct charge to the member.

Current model documentation (checked December 8, 2026):
https://developers.openai.com/api/docs/models/gpt-6-luna
https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat
https://developers.openai.com/api/docs/pricing
The model lists a 1,050,000-token context and standard text rates $0.10/$0.50
per million input/output tokens, with higher long-context/cache-write rates.
Accounting uses conservative $0.30/$1.00 per million input/output, without
credit for discounts. Reserve 350,000 integer USD millionths ($0.35) before
any dispatch, covering 1,050,000 input and 4,096 output at these rates. Settle
only when trusted usage is valid and the expected model/tier is returned:
ceil(0.30 * input tokens) + output tokens in USD millionths. Invalid/truncated
content with verifiable usage is charged; no valid proposal is returned.
A timeout, unknown provider result, missing/unverifiable usage, or failed
settlement keeps the entire reservation. Never automatically retry or refund
an ambiguous request. Pending reservations from prior months continue to count
until reconciled; settled requests are attributed to their reservation month.
The singleton row is updated in every reservation/settlement transaction, so
simultaneous requests cannot race past the application limits. Actor account
lock serializes with entitlement changes. No raw prompt/output is in the ledger.
These are hard **application accounting** ceilings under the reviewed pricing
and model bounds, not guarantees about external billing (price changes, taxes,
other traffic on the provider project or billing timing). Use dedicated isolated
provider projects/keys; verify actual usage and rates before enabling and monitor
provider charges independently. Do not rely on a provider alert as a hard stop.

### Operator configuration — deliberately not performed in this patch

- `BLINDSTATS_AI_ENABLED=true` is server-only; omit/false to keep disabled.
- Separate `OPENAI_API_KEY` and `OPENAI_PROJECT_ID` for Development/Production.
  Project ID is explicitly sent as the OpenAI-Project header. No key in source,
  NEXT_PUBLIC settings, browser, logs or chat. Verify the project/key and standard
  model access before enabling; use an appropriately restricted project key.
- `BLINDSTATS_AI_PRICE_REVIEW_UNTIL=YYYY-MM-DD` (UTC end of day) must be in the
  future, no more than 31 days ahead; verify model context, output cap and all
  applicable input/output rates against the conservative bounds first. Expiry
  disables AI until renewed by the operator. Never enable if rates exceed bounds.
- Existing `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and
  `BLINDSTATS_APP_URL` must agree with Development/Production routing. Vercel
  deployment mode is checked when present. Browser requests require exact origin.
- The private `blindstats_ai.settings.enabled` is a second operator kill switch.
  Keep false until the rollback-only SQL tests and pricing/config review pass.
  Development alone may then be enabled for a bounded synthetic provider smoke
  and concurrency acceptance; Production configuration/release needs separate
  explicit authorization. Disable after testing if not continuing.
- Inspect the ledger privately for pending/settled counts and sums, not prompts.
  Uncertain reservations require operator review against actual provider evidence;
  no automatic expiry. Do not change accounting rows without verified evidence.

### Collection continuity

Both plans retain existing normal allowances (25/250 MiB). An additional
cumulative 10 MiB logical-byte reserve **per sponsoring account**, not per Study,
can cover only responses/corrections to existing scheduled tasks when ordinary
capacity is insufficient. Every response still counts in total logical usage;
only the part above ordinary remaining capacity consumes reserve. Reserve usage
never resets on a plan change, archive, or calendar boundary. It also works
if a downgrade leaves ordinary usage above the current plan allowance. The
same sponsor account lock protects ordinary and reserve accounting; exact retries
remain free and stale/unauthorized/archived writes remain denied. No new units,
instruments, tasks, drafts, grants, or enrollment decisions may draw reserve.
At exhaustion, reads and exports remain available; contact sponsor/support.
This is finite continuity protection, not a guarantee that all future entries
or corrections fit. Keep independent copies and plan capacity. Membership and
public policy describe the separate reserve and optional provider processing.

### Validation and release freeze

1. Apply on clean `0c383ad` and verify exact ZIP inventory; full local application
   tests, installed tsc, ESLint, build and whitespace check. No dependencies added.
2. Once connected, verify intended GitHub account/remote and Development project.
   Validate pending migrations in order (36, 37, then 38) and run linked DB lint.
   New migration `20261208200000_add_instrument_ai_and_continuity.sql`.
   Run all four rollback-only collection SQL tests, explicitly confirming markers.
   `tests/sql/collection-ai-continuity.sql` covers ordinary quota denial, initial
   entry/correction reserve, exact retries, exhaustion, read preservation, service
   privileges, disabled/Free/nonmember/encrypted denial, per-account/global
   reservation caps, prior-month holds, and idempotent usage settlement.
   Run it while Development AI remains disabled. It rolls back settings/fixtures.
3. Run the previously added real two-session randomization integration suite.
   Also test simultaneous AI reservations against a deliberately bounded
   Development account/platform budget before enabling real requests; SQL
   regression is single-session, so concurrent execution is still a release gate.
   No provider expenditure for reservation-only tests. Reconcile synthetic test
   reservations based on known test activity, not speculative refunds.
4. Review actual provider pricing, project-specific credentials and configuration,
   then explicitly authorize one bounded synthetic Development call and verify
   reserve/settle, output parsing, no secret disclosure, and manual fallback.
   If the provider contract or usage differs, remain disabled and correct only
   the failing boundary. Do not set Production AI configuration yet.
5. One consolidated browser usability pass covering independent collection,
   linkage, scoped collector, exports and the AI review/fallback. Keep synthetic
   data only. Freeze new features; correct validation defects, not unrelated UI.
   Production release requires separate explicit approval. AI may remain disabled
   at release if live-provider qualification is not completed.

Authoring validation: authoritative archive checksum matched; three pure
TypeScript modules compiled in strict mode; 17 direct Node assertions passed;
13 changed/new TS/TSX files transpiled with no syntax diagnostics. Full
application tests, lint, Next build, database execution and actual provider
acceptance cannot be claimed in the authoring environment (project dependencies,
Node 24 and PostgreSQL are not installed). Expected suite count: 473 tests in
72 files. No provider calls or hosted changes were made.
