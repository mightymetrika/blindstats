# v55 — Protocol and Random Assignment integration

## Implementation 01 candidate; not accepted or released

Authoritative baseline: `da986874bb72df99ec856f012b33024c6a7e496d`.
Accepted v54 app `7faef235666361551c6bbbad991430e96c4d6f3c`; 640 tests across
87 files and 48 Development/Production migrations were previously accepted.
No other workflow, dependency, existing migration, DevTools or OpenPayables
changes. No Production authorization. Implementation 01 is prospective only;
no activation provenance is yet persisted or displayed.

### Source and mapping contract

The authenticated `protocol_randomization_defaults_v1` RPC reuses
`blindstats_protocol.require_access` (membership, role exclusion, access and
row locks), also requires `randomization.configure`, active Study, and no
activated randomization workflow. Absence/denial returns SQL NULL. No writes.
The private projection returns one assignment record identity, method tags,
ratio, a flag for other destinations, explicitly linked destination IDs/kinds/
authored names, and linked stratum IDs/names/capacities/allocation targets.
No narrative, account IDs, contact fields, authoring roster, notes, protection
rules, unrelated entities, or operational allocation secrets. It returns NULL
for zero or multiple assignment plans. Unlinked strata are not inferred.
The page calls the RPC only for eligible form state, maps on the server, and
sends only editable form initial values to the client. Unexpected returned RPC
errors also fall back to ordinary defaults because this assistance is optional;
no private diagnostics are exposed. The RPC does not grant operational access.

The current saved working draft takes precedence, including amendments and
incomplete content. When full JSONB content equals its current committed base,
source is `committed` with that version. Otherwise it is `draft` with revision
and baseVersion, even if the relevant fields alone match a commitment. If a
working draft reverts to a version older than its current base, it is still an
amendment. If no draft exists, the latest committed version is eligible; do not
fallback to an older version merely because the saved draft is incompatible.
Unsaved browser edits never participate. Schema v1 narrative-only content
provides no structured defaults. No inference from overall Study design.

Mapping identifier: `blindstats.protocol.randomization.v1`.

| Field | Accepted specification | When unresolved |
| --- | --- | --- |
| Method | Exact engine key or recognized full method label (case insensitive); common unhyphenated block variants and full complete/independent names | Missing method keeps merged-block. Explicit unknown or conflicting method tags suppress integration for the operation. |
| Stratification | Explicitly linked stratum records; `stratified`, `stratification`, `stratified randomization` are modifiers, not methods | Do not infer strata from prose. |
| Arms | Entire linked destination set has 2–32 distinct valid authored names; condition or member; reference order preserved | Ordinary A/B if incomplete, excessive, duplicated, or additional free-text destinations present. No inferred names from accounts. |
| Ratios | Positive integer equal colon vector (e.g. `1:1`, `2:2`) of correct length, or complete semicolon-delimited name/value entries (e.g. `Treatment=2; Control=1`), irrespective of declaration order | Ordinary ratios; never infer which arm gets an unequal positional ratio. No ratio mapping for complete randomization. |
| Strata | Entire explicitly linked set has valid distinct names | Ordinary All if absent/invalid. |
| Capacity | Explicit positive integer within engine limit for non-complete method | Empty for missing/invalid; suppress all mapped capacities if joint minimum exceeds engine limit. |
| Fixed counts | Complete method plus entire mapped arm set; exact named nonnegative integer counts for each stratum, positive sum, compatible with any explicit capacity | Empty if ambiguous, incomplete or inconsistent. Never infer counts from ratios/capacity. |
| Block sizes | No existing typed source field | Ordinary `4` if compatible; empty when the imported permuted-block configuration makes `4` invalid. Never invent a new size. |

Names are trimmed, limited to 128 code units and free of control characters;
member email/UUID labels are not eligible. Names containing semicolons or equals
cannot use named numeric syntax. Unreduced integer ratios are preserved because
the merged-block engine uses the literal basis size. Padded block work and total
capacity bounds are considered with minimum possible unfinished capacities;
existing `buildPlan`, engine validation, sponsorship preflight and transaction
trigger remain authoritative. No new membership limit interpretation.

Important: ordinary fallback values are application defaults, not verified
Protocol specifications. An ambiguous unequal positional ratio, for example,
will not be imported; researcher must inspect/edit the existing ratio fields.
The existing activation confirmation still applies. The initial form receives
no provenance assertion in Implementation 01. This candidate must not be
represented as providing traceability until Implementation 02 is accepted.

Operational visibility is unchanged: activated stratum names and capacities
are visible to authorized assignment operators, arms to configurators and
appropriately authorized allocation recipients, and method to existing workflow
viewers. Authored destination and stratum labels must be suitable as operational
identifiers, not confidential narrative or participant data. Account values,
contacts and underlying rules are not transferred. Previously disclosed values
cannot be made unknown by later permission revocation; subsequent reads use
current permissions. No server request on opening beyond authorized reads.

React initializes the existing PlanEditor on mount only. Subsequent server
props do not reset method, arm edits, capacities, counts or block sizes. Existing
page remount behavior (navigation away and return) is unchanged, with no new
client persistence. Activated plans and archived views remain unchanged.

### Implementation 02 transaction and provenance contract (not implemented)

The baseline activation route checks authentication/configure capability,
request shape, engine validation, capacity preflight, server-generated sequences
and service-only `activate_randomization_v1`. The latter locks active Study,
checks actor, returns an existing exact workflow/actor/plan retry without
inserting, rejects another workflow, and inserts workflow and positions in one
transaction; the quota trigger applies to the workflow insert. Protocol saves
and commits lock the same Study row, so provenance validation can serialize
with them. Do not change engine commitments, certificates, actual configuration,
quota trigger, existing API retry semantics or allocation generation.

Implementation 02 should capture the initialization source on the same mount
as the form (not on a refresh). Extend the existing request with an optional
bounded source evidence envelope, issued by the server at initialization and
bound to the actor, Study, assignment ID, mapping version, source identity and
canonical mapped-value digest. Server authentication of the envelope (e.g.
purpose-specific HMAC key) establishes issuance, not that a person read it.
Do not use a browser-trusted claim or store whole Protocol content. Verify the
envelope and rederive the exact mapping from the original committed version
or still-current draft revision, using current intersection authorization.
A stale/missing/invalid optional envelope must not block independent activation
or silently substitute a later source. Persist only server-verified mapped
values (not ordinary fallback values); the activated plan already contains the
actual operational configuration. Differences may be inspected without an
adherence judgement. For mutable drafts, keep the verified values themselves.

Use a service-only additive transaction wrapper or equivalent: take existing
Study lock, detect pre-existing workflow before attempting provenance creation,
recheck Protocol access for the verified actor and verify source identity and
projection under that lock (including draft revision and full-document/base
classification). Validate any precomputed mapping against the exact server-read
source fingerprint; do not introduce a race between the server mapping and SQL
persistence. Reuse the trusted existing activation function and insert one
immutable, private, workflow-associated provenance row in the same transaction
only for the first successful activation with eligible verified evidence. No
backfill on exact retries, no provenance on failed/cancelled activations,
no updates/deletes, no write on initialization. A retry returns existing activation
regardless of changed optional source; existing workflow/actor/plan identity
remains authoritative. Source and actual plan are distinct. View only through
intersection-authorized narrow read inside existing collapsed Plan details;
not in certificates or ordinary assignment/review/reveal payloads. No claim
of adherence. Implementation 02 tests must cover permissions, source drift,
retries, concurrent writes, rollback, and ordinary activation without provenance.
Choose exact token key/transaction implementation in package 02; no secret or
new infrastructure added in 01.

### Acceptance sequence

1. Apply candidate using the packaged PS 5.1 launcher. It verifies branch,
   exact HEAD, clean worktree, all source blob IDs and SHA-256 replacement files.
   It then runs TypeScript first, the focused tests, full test suite, lint and
   build. No Git commits or remote operations. If a test fails, review output
   before applying anything else; candidate files remain for inspection.
2. Development only: verify explicit linked project `kfrfemqoalzxwzecyjjf`,
   migration inventory 48 baseline + 1 new. Review `supabase db push --dry-run`
   and the one new migration before applying to Development. Use the existing
   Development-only operator SQL regression workflow to run
   `tests/sql/protocol-randomization-defaults.sql`. Success is intentional
   SQLSTATE BS998 with the exact message `V55 PROTOCOL RANDOMIZATION DEFAULTS SQL
   VALIDATION PASSED (fixtures rolled back)`. Any other failure is a failure.
   Re-run existing relevant Protocol and Randomization regressions, inspect
   lint against baseline seven historical Collection warnings.
3. Protected Development Preview only after local and SQL acceptance.
   Prepare a synthetic Study (no participant data) with an explicit assignment
   plan: linked `Control` and `Treatment` conditions, `Independent randomization`,
   `Treatment=2; Control=1`, linked stratum `North` capacity 12. Save Protocol,
   do not commit if testing draft defaults. Open ordinary Random assignment:
   expected method, labels, ratios 1/2 and capacity 12; no additional approval
   interface. Edit one value and use ordinary Refresh to confirm retention.
   Do not activate merely to verify prefill. Prefer automated fixture and
   screenshot evidence in the separate DevTools workflow if available.
4. Package 02 remains pending. No Production deployment or live database change.

Authoring evidence: strict standalone TypeScript compilation of mapper, plan,
workspace and 33 standalone Node assertions passed. Six changed TS/TSX files
syntax-transpiled. Full Next.js typecheck, Vitest, lint, build, PowerShell,
PostgreSQL and browser checks not run here (no installed app dependencies,
Node 24, PowerShell or PostgreSQL). These are required local/Development gates.
