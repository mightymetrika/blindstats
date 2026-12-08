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
  identifier prefix. The same in-memory snapshot yields long-format data CSV,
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
