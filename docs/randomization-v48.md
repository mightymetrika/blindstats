# Random assignment — v48

## Implementation 01: engine contract

The statistical engine is deliberately independent of participant enrollment, database access,
UI and disclosure. `src/lib/randomization/plan.ts` validates untrusted JSON and returns a
new serializable plan. `engine.ts` implements generation using an injected bounded integer
source. Production code must call `server.ts::generateSecureRandomization`, which uses
Node's unbiased cryptographic `randomInt` and accepts no seed or RNG override. Never return
the concealed result to a research client. No persistence or authorization is implemented
in Implementation 01; do not use it as a standalone production randomization workflow.

Plan example (arm IDs and stratum IDs are stable identifiers; labels belong to later metadata):

```json
{
  "engineVersion": "blindstats.randomization.v1",
  "armIds": ["intervention", "comparison"],
  "method": { "kind": "merged-block", "ratio": [1, 1] },
  "strata": [{ "id": "all", "capacity": 68 }]
}
```

- `complete`: fixed-count complete randomization, uniform permutation of a multiset.
  Each stratum supplies `fixedCounts` in arm-ID order summing to its capacity. Explicit
  zero counts are permitted (e.g. small strata); no automatic rounding or allocation
  count inference. Exact counts only if all capacity is used; earlier prefixes need not
  be balanced. A zero count or a deterministic design should receive a UI warning later.
- `independent`: independent categorical assignments, probabilities proportional to
  positive integer `ratio`; no fixed final counts or imbalance guarantee.
- `permuted-block`: uniform permutation within each block, independently chosen sizes
  uniformly from distinct configured `blockSizes` (one size for fixed blocks). Each
  size is a multiple of the literal ratio sum. A final partial block is the prefix of
  a fully generated block, not a forced balanced remainder. Variable block boundaries
  are not stored or disclosed to research users.
- `merged-block`: two independently generated PBR sequences with basis block size
  equal to the sum of the literal integer ratio, interleaved by independent fair
  binary draws, preserving each basis order. No final balance adjustment.
- Stratification: one independent sequence per predeclared stratum, each with its own
  capacity. A single stratum represents an unstratified design. Operational batches
  consume a continuous stratum sequence; only an explicit design stratum restarts it.

The ratio is deliberately not silently reduced: [2,2] MBR uses basis blocks of four,
not two. The later UI should default to reduced ratios and accurately identify the
basis size. MBR(2) at [1,1] guarantees absolute difference <= 2 at every prefix.
For a general ratio vector r with sum R, each arm's count C_i(t) in an MBR prefix
satisfies |R*C_i(t) - r_i*t| <= 2*r_i*(R-r_i); this follows from adding the deviations
of two PBR prefixes. This is not a universal bound of two on raw group count differences.
Stratum imbalances can accumulate across strata. Fixed/variable PBR can use a partial
final block; exact counts are only promised at complete boundaries.

Operational v1 limits: 2–32 arms, 1–1000 strata, total capacity <= 100,000,
ratio sum and block size <= 10,000, <= 100 distinct block sizes, IDs <= 128 characters,
and a conservative maximum of 1,000,000 padded block-generation slots. These are
resource safeguards, not recommended trial sizes. MBR is particularly motivated by
small samples/strata; the engine does not enforce a statistical sample-size cutoff.

The validated plan preserves arm and stratum order and sorts block sizes. The engine
returns the validated plan and an ordered sequence per stratum (array index 0 is
position 1). No participant has been assigned by generation alone. No internal basis
lanes, block boundaries or random seed are returned. The sequence itself remains highly
sensitive, even after some allocations have been disclosed.

## Validation

Reference: S. L. van der Pas (2019). Merged block randomisation: A novel randomisation
procedure for small clinical trials. Clinical Trials 16(3), 246–252.
https://doi.org/10.1177/1740774519827957. Supplement, Algorithm 1.
The attached mergedblocks R package v1.1.1 (GPL-3) is a methodological reference only;
no package code was incorporated and there is no R or other new runtime dependency.

Tests include the published ten-assignment worked example (p. 248), exact enumeration
of all 256 equally likely draws for MBR(2) at n=4, deterministic-third probability 1/4,
fixed-count permutation frequencies, weighted draws, block constraints, every-prefix
bounds, multiple arms, unequal ratios, stratum separation, invalid plans, deterministic
reproducibility, and secure server generation. Note an apparent typo in the paper's
n=4 reference set on p. 248: AAAB and BBBA violate MTI=2 at prefix 3; enumeration gives
ABBB and BAAA instead. The cardinality of 12 and the probability of deterministic third
assignment are correct. This is a discrepancy in the illustrative list, not a change
to the published algorithm.

Fixed-seed comparison (2,000 sequences per method, n=50, tie guesses scored as 0.5):

| Method | Correct guess probability | Prefixes with abs. imbalance >=2 |
|---|---:|---:|
| MBR(2) | 0.68508 | 0.12485 |
| PBR(4) | 0.703165 | 0.08683 |
| Independent 1:1 | 0.49954 | 0.71673 |

These compare qualitatively with the article/supplement figures S1 and S2; they are
not a reproduction of the original random draws or a formal statistical equivalence
study. Exact mathematical checks are primary. The R package was inspected but not
executed. Tests use deterministic injected draws except an invariant-only secure
randomness smoke test. Never use the test RNG in production.

## Next implementation: persistence and governance (approved direction)

- Activate a plan with prespecified finite capacities; freeze the validated design and
  generation version, persist concealed allocation sequences transactionally and bind
  them to a salted integrity commitment. No seed or future allocation exposure.
- Separate generation/activation, irrevocable unit assignment, recipient-specific
  disclosure authorization, and recorded allocation revelation. One unit assignment
  per workflow; individual and atomic batch assignments consume the next positions,
  with no reallocation of withdrawn units. Preserve roster order, idempotency and
  concurrency safety. Operational cohorts are not statistical blocks.
- Five separate capabilities: `randomization.configure`, `randomization.assign`,
  `randomization.release`, `randomization.reveal`, `randomization.review`. Assignment,
  authorization and review do not implicitly grant outcome access. Reveal requires
  both capability and recipient-specific grant; immediate authorized disclosure may
  combine operations in UI but must preserve separate records. Reconcile the existing
  blinded-analyst capability replacement carefully; avoid silent cross-workflow access.
- Immutable assignment events, unit allocations, disclosure authorizations and
  recipient-specific revelation events for individual units or batches. Keep the
  first assignment, authorization, first system-recorded revelation and first
  recipient-specific revelation timestamps distinct. Retries cannot advance sequences
  or overwrite event times. Record disclosure as server-authorized retrieval, not
  proof of human receipt, participant notification or actual knowledge. Revocation
  prevents later access, not historical knowledge.
- Assignment certificates contain event/roster metadata without outcomes; revelation
  certificates contain only the allocations disclosed in that event to that recipient.
  Both support individual/batch events and controlled repeated downloads. Auditing and
  exports must enforce disclosure restrictions; review alone must not expose outcomes.
- Ordinary research users must not access future assignments or concealed outcomes;
  trusted infrastructure administrators may access private data. Study file protection
  modes do not automatically encrypt the randomization module end-to-end.
- Add the module within existing Study research workflows. Preserve all existing UI,
  styling, layout and interactions unless necessary for v48. Reuse existing components.
- Defer capacity extension, scheduled disclosures, data collection, attrition calculations,
  external notification tracking, adaptive methods and analyst-unblinding integration.

Implementation 02 must validate database role enforcement, transactions, concurrency,
retries and disclosure boundaries before the new UI is connected in Implementation 03.

## Implementation 02: persistence and governance candidate

Implementation 01 was accepted locally on 2026-12-02: all 46 native Vitest tests,
TypeScript, ESLint and Git whitespace validation passed on Node v24.19.0. This
candidate adds one forward-only migration, `20261202180000_create_randomization_workflows.sql`.
The 29 historical migrations and existing UI, engine and dependency files are unchanged.

### Persistence and transaction boundaries

- An activated workflow contains immutable plan version 1, the statistical engine
  version, independent concealed stratum sequences and a SHA-256 commitment. The
  exact UTF-8 preimage is the PostgreSQL JSONB textual representation of the ordered
  array `["blindstats.randomization.commitment.v1", workflow UUID, Study UUID,
  256-bit random salt in hex, normalized plan, generated sequences]`. The exact
  preimage is stored privately so future verification does not depend on PostgreSQL
  JSON formatting remaining unchanged. This is a commitment to the plan and sequence,
  not a public signature or proof of externally observed trial conduct.
- The server activation endpoint is `POST /api/studies/{studyId}/randomization/activate`
  with exactly `{workflowId, plan}`. Supply a new client-generated UUID for a new
  activation and reuse the same ID and normalized plan for retries. Only the server
  can supply a sequence, actor and salt to the activation RPC. The route verifies the
  authenticated actor, prechecks configuration capability, uses the v1 Node CSPRNG
  generator, calls the service-only RPC, and returns allowlisted activation metadata
  with `Cache-Control: private, no-store`. The database independently checks actor
  capability, locks the Study and atomically persists the committed plan and slots.
  A repeated identical activation returns the original commitment, not a newly
  generated one; a second activation or changed design is rejected. The MVP supports
  one activated workflow per Study through the RPC, not a permanent unique constraint.
  The setup form may hold an uncommitted draft locally until activation; persistent
  draft editing and plan amendments are not implemented in this candidate.
- All ordinary mutations serialize on the workflow row, including authorization,
  assignment, revelation and revocation. A roster is an ordered array of
  `{unitId, stratumId}`. Every unit consumes the next slot in its own stratum.
  UUID retries require the same actor and identical request; a conflicting payload,
  duplicate unit, unknown stratum or exhausted stratum rejects the entire batch.
  A single unit ID is unique within a workflow across all strata. IDs are literal,
  case-sensitive and pseudonymous; Study staff must use stable canonical identifiers.
  Individual and batch operations use the same RPC, with 1–1000 units per call.
- Disclosure authorization is an immutable grant to an explicit recipient for a
  selected set of already-assigned units. It has no treatment outcomes. A reveal
  call selects one or more units covered by one current grant, checks current
  recipient capability and records a distinct disclosure event. Overlapping grants
  and repeated disclosures do not consume additional slots. A new event ID denotes
  a deliberate new disclosure operation; retries use the same ID and payload.
- Revocation is an appended event, not an edit. The original grant, events and first
  timestamps remain. Revocation and loss of capability block later retrieval under
  that grant; re-granting a capability does not revive earlier grants (authorization
  must postdate the current reveal capability). A new grant can permit a new revelation.
  No server action can retract information already disclosed or downloaded.
- `assignedAt`, `authorizedAt`, `revealedAt`, per-unit global `firstRevealedAt` and
  `recipientFirstRevealedAt` are stored/derived from immutable event records. UTC
  timestamps document a committed server authorization or retrieval operation,
  not actual human reading, external notification, or an attrition reference sample.
- A Study archive prevents new activation, assignment, authorization and revelation.
  Historical certificate reads remain available subject to current access, and
  revocation remains possible. No participant deletion/reallocation or capacity
  extension is provided. The Study cannot be physically deleted through a normal
  cascade once an immutable randomization workflow exists.

### RPC contract for Implementation 03

All RPCs below except activation run under the signed-in research account. The
private schema is not an exposed Data API schema; its tables have RLS enabled, no
research-user grants, and append-only triggers. All public RPCs return explicit JSON
or UUID results, not private table records. A trusted infrastructure/database operator
can inspect stored allocations. Study file delivery E2EE does not apply to this module.
Do not use the service role to perform ordinary assignment or disclosure.

| Public RPC | Arguments (in addition to required Study/workflow ID) | Result |
|---|---|---|
| `set_randomization_capabilities_v1` | `p_study_id`, `p_email`, `p_capabilities` | Member UUID; replaces only randomization caps |
| `activate_randomization_v1` | `p_study_id`, `p_actor_id`, `p_workflow_id`, `p_plan`, `p_sequences`, `p_salt` | Activation metadata; service-role only |
| `assign_randomization_v1` | `p_workflow_id`, `p_event_id`, `p_roster` | Assignment certificate, no outcomes |
| `authorize_randomization_disclosure_v1` | `p_workflow_id`, `p_grant_id`, `p_recipient_id`, `p_unit_ids` | Grant metadata, no outcomes |
| `revoke_randomization_disclosure_v1` | `p_workflow_id`, `p_grant_id` | Immutable revocation metadata |
| `reveal_randomization_v1` | `p_workflow_id`, `p_event_id`, `p_grant_id`, `p_unit_ids` | Recipient-specific revelation certificate |
| `get_randomization_certificate_v1` | `p_workflow_id`, `p_event_id`, `p_kind` (`assignment` or `revelation`) | Original authorized certificate |
| `get_randomization_workflow_v1` | `p_study_id`, optional `p_assignment_offset`, `p_grant_offset`, `p_revelation_offset` (default 0) | Role-filtered status and recent metadata, or null before activation |

`get_randomization_workflow_v1` returns the full plan only for configurators; safe
stratum IDs/capacity/assigned counts for assigners/configurators; assignment receipts
for the assigner, releaser or reviewer as applicable; grant metadata for the releaser,
reviewer or named reveal-capable recipient; and revelation metadata (no outcomes) for
the reviewer or named recipient. Each history list has its own offset and a 25-event
page size. A grant's `available` flag reflects current recipient capability and an
unrevoked grant issued during that capability's tenure; a Study archive independently
blocks new events. Do not infer outcomes from metadata. Only the recipient can retrieve
a revelation certificate with current entitlement to its original grant. Assignment
certificates use schema `blindstats.randomization.certificate.v1`; outcome-free
assignment metadata is also available to the releaser for selecting disclosures.
Both certificate types contain identifiers, engine/method/plan versions and plan
commitment. JSON download and printable certificate rendering are UI work in 03.

No existing Study is silently granted new permissions. A member with both membership
and capability management can provision an existing account (including themself)
using the capability RPC; UI setup should integrate this into the new workflow rather
than alter the existing Study controls. Explicitly choose the five capabilities;
configuration/review/release alone does not grant outcomes. The existing exact
blinded-analyst role replacement is preserved, with a surgical guard: it rejects
selecting a target with randomization responsibilities or prior recorded revelation.
Resolve responsibilities explicitly rather than silently removing them; previously
revealed information cannot be undone. A narrow blinded analyst (analysis.lock
without blinding.configure) cannot be granted/use randomization.reveal in v48.
This is conservative; coordinated post-analysis-lock revelation to such an analyst
is deferred until the existing blinding authorization workflow can be integrated.
Permission managers are trusted to allocate responsibilities consistently with their
protocols; the system cannot detect external disclosures or malicious collusion.

### Validation and deployment

The 12 standalone activation smoke checks exercised the delivered route with a
substitute NextResponse and mocked Auth/Supabase clients; real Node CSPRNG/engine
code was used. All seven involved TypeScript source/test/config files transpiled
without syntax diagnostics. This is not full repository typechecking or native
Vitest. No local PostgreSQL, installed project dependency tree or live Development
credentials were available here; SQL execution and live tests have not occurred.
The four opt-in integration scenarios use synthetic Studies and two signed-in
Development accounts, with the existing server secret used ONLY for plan activation.
They cover service-only activation, immutable retry/commitment, private schema,
unauthorized/cross-Study access, ordered atomic batches, rollback, concurrency,
capacity, exact committed sequence consumption, recipient-specific disclosure,
first timestamps, redownload, revocation, capability removal/re-grant, archived
Study, and analyst role guards. The launcher requires the linked Development project
and Development URL in ignored .env.local; it clears ephemeral credentials afterward.
Existing integration launchers remain unchanged. The test archives (does not delete)
the synthetic Studies to preserve immutable audit history.

Acceptance requires native activation tests, full tsc and ESLint, a guarded migration
list and dry-run, application of only the new migration to Development, db lint and
the live randomization suite. A migration dry-run checks the migration plan, not SQL
execution. No Production database, Vercel deployment or Git remote changes authorized.
Implementation 03 is next only after the live acceptance gate passes.


## Implementation 03: integrated Study workflow

Implementation 02 was user-accepted on December 2, 2026: 58/58 native tests,
full TypeScript and ESLint passed; Development migration 30/30 synchronized,
no schema lint errors, and all four live governance scenarios passed. No change
to Production was authorized or performed in those commands.

The new Study workspace is accessible to a randomization capability holder or
an existing Study membership/capability manager. All routine actions use the
signed-in research account and the existing RPC checks; only the existing
activation route uses the trusted server credential. The sole new migration
`20261202183000_randomization_member_directory.sql` adds an authenticated RPC
`list_randomization_members_v1(p_study_id)`. It checks both management capabilities
or `randomization.release` and only returns Study members: managers receive email,
account ID and randomization capability list; release authorizers receive only
eligible reveal recipients, with no capability list. Other accounts cannot list
members through this RPC. This migration does not access private allocation tables.
The existing membership/capability editor elsewhere in the application is unchanged.

- Access: a manager selects an existing Study account or enters the email of an
  existing BlindStats account. Saving replaces only its randomization capabilities.
  No permission is granted automatically. Server-side analyst restrictions still apply.
- Plan: MBR, A/B and 1:1 are initial form defaults, not scientific recommendations.
  Explicit recruitment capacity or fixed counts are required; one `All` stratum
  represents an unstratified plan. Variable block sizes use a comma-separated list.
  Fixed-count capacity is calculated from entered counts, never inferred by rounding.
  A zero arm count triggers a contextual warning. MBR basis block size is displayed.
  Configuration is validated client-side for usability and independently on the server.
  Drafts are transient; activation commits an immutable plan and concealed sequence.
- Assignment: use a single ID or newline-separated ordered batch. For mixed strata,
  paste unit ID and stratum ID as tab-separated columns without a header. The default
  stratum applies only to rows without a second column. Surrounding whitespace is
  trimmed. No participant names or other identifiers should be entered. Database
  transaction enforces uniqueness, capacity, authorization and immutable assignment.
- Disclosure: choose a named eligible recipient and one or more existing unit IDs.
  Assignment history can populate a batch. Authorization contains no outcomes.
  Reveal-capable recipients see their available grants, select one or more covered
  units and explicitly reveal them. Neither creating an assignment nor opening a
  workspace automatically reveals anything. No combined assign/reveal action in v48.
  After a successful revelation the form leaves the remaining authorized IDs selected;
  the historical certificate button reopens the original record instead of recording
  another revelation. A deliberate new revelation is possible through the grant form.
- History: independent 25-event pagination for assignment, grant and revelation
  histories. Backend-filtered metadata is used, not a complete allocation export.
  On archived Studies new events are blocked; revocation and authorized historical
  certificate retrieval remain available. Stale UI state does not override RPC checks.
- Certificates: show persistent assignment or recipient-specific revelation record,
  including UTC timestamps, identifiers, method/engine/plan versions and commitment.
  JSON is the original record; browser print/save PDF renders a human-readable view.
  The Study display name is current UI metadata, not a signed certificate field.
  No allocation outcome is in assignment certificates. The certificate is held in
  transient component memory, not browser storage. Already received or saved data
  cannot be retracted. Trusted operators can access stored assignments; the Study
  recipient-only file encryption policy does not cover randomization.
- In-page retry IDs: duplicate concurrent UI submissions are blocked by a ref before
  render; identical retries after an unconfirmed result reuse a UUID while mounted.
  After a full reload, inspect history before repeating a disclosure. Persistent RPC
  idempotency and one-assignment-per-unit rules remain the primary safeguards.

Validation: eleven workspace helper tests passed in a standalone assertion harness
and strict helper compilation passed. Ten component tests and one additional live
member-directory scenario are delivered but not executed here (no installed project
framework dependencies or live database). Native full application regression,
TypeScript, lint, build, additive migration, database lint and live suite are required
before protected Preview usability acceptance. No Production changes authorized.
