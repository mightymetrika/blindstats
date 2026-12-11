# v53 — Research Protocol Foundation (implementation candidate)

Baseline: `00e1efb2f360cd7155eff93ee1461566b7426c87`. Migration:
`20261211160000_create_research_protocol.sql` (43rd migration). This is an
unreleased candidate; do not claim local application, database, Preview or
Production acceptance until observed. No OpenPayables changes or dependencies.

## Scientific model

Protocol is optional, Study-level research metadata. Eleven independently
addressable sections use a fixed schema version, status (unspecified, specified,
not applicable) and lightweight named narrative fields. Partial specification
is encouraged; addressed count is documentation coverage, not readiness or
scientific quality. No design or operational workflow prerequisites.

Distinguish overall study design from reusable research machinery: a single-group
study can randomize participants to data collectors without being an RCT.
Design descriptions remain open-ended. Future design-specific workflows (RCT,
regression discontinuity, other QED, single-case and more) should reuse existing
assignment, matching, collection, blinding and analysis capabilities rather than
duplicate them. Future AI recommendations remain reviewable proposals.

The protocol is the coordinating, not controlling, layer. Preserve intended
research, observed research and documented deviations. The Research Protocol
should evolve with each new research module: consider prospective intentions,
authoritative operational references, historical milestones, researcher autonomy
and existing authorization boundaries. No protocol prerequisite, external
registration, automated compliance judgment, publication or AI assistance here.

## Lifecycle and data contract

`blindstats_protocol` is private; RLS enabled and no direct Data API grants.
Five authenticated SECURITY DEFINER RPCs expose explicitly scoped operations.
`drafts` stores one document per Study, with monotonic revision and committed
base. Save uses compare-and-swap; commit serializes on the Study, checks saved
revision, snapshots the entire validated document, records server timestamp and
actor, and advances draft base/revision atomically. Amendment reason is required
from version 2; unchanged commitments are refused. Historical version and event
rows reject update/delete. A draft is not a commitment and draft changes are not
an immutable audit log. Committed content is never overwritten. A previous
commitment can be amended again; the prior snapshot remains accessible.

Reported events are append-only, with optional researcher-reported calendar date,
server recording timestamp and actor. Deviation links to a committed version in
the same Study; a milestone may optionally link. Correct a reported record with a
new record referring to the earlier record ID. A failed or uncertain network
response should be reconciled by reloading before retrying an event; event RPCs
are not idempotent. Research can be documented retrospectively, but a commitment
cannot be backdated. The timeline orders reported events by recording time and
shows the separate occurrence date, if supplied. No automatic prospective or
exploratory classification. Even an analysis plan documented after the first
recorded response does not establish when data were collected or viewed.

Bounds for this initial release (equal across Free/Pro): 4,000 characters per
field, 32 KiB PostgreSQL JSONB text per snapshot, 100 committed versions, 500
reported events per Study; 200-character event title, 4,000-character event
description, 1,000-character amendment reason. The browser also checks a compact
JSON size; PostgreSQL canonical serialization and Unicode counting can differ,
so the database is authoritative. Complete bounded history is returned in one
RPC, progressively displayed in the UI. This is intentionally not true
server-side pagination; reconsider before raising limits. Protocol metadata is
not billed as hosted research-file bytes. No participant-level data, allocation
secrets or mappings in protocol prose. Storage is managed database metadata,
including in recipient-only Studies; it is NOT end-to-end encrypted.

## Permission model

Study membership plus all three Study management capabilities provides admin
access (read, edit, commit, delegate); protocol.edit grants edit/read/event
recording; protocol.view grants read/export. Ordinary membership alone does not
grant access. An account with any analyst-side capability and without the full
custodian trio is restricted, even if protocol capabilities remain. Existing
creator/admin accounts with both operational roles retain access. Direct
protocol capability insertion requires an active Study administrator and an
eligible member. Role changes are checked on every RPC. Existing analyst role
assignment replaces capabilities; previous knowledge cannot be erased.
Administrators control sharing and should not grant conflicting operational roles
or transcribe sensitive content into the protocol. Access does not confer other
workflow permissions. Archived Studies are readable with existing access but
cannot be edited, committed or delegated through the protocol RPCs. Existing
capability revocation can still remove access. Application and database role
checks mirror each other; DB is authoritative. Private no-store export route
re-authenticates and reloads the same authorized workspace each time. Exports
include saved content, not unsaved browser changes; exclude the admin access roster.

## Narrow module integration

No automatic synchronization or copying into intended plans. Live current roster
observations use membership creation time and display names, not account emails;
removed members are not a complete historical roster. Random assignment first
activation is shown only with an existing randomization workflow capability.
Collection first instrument publication and earliest recorded response are shown
only to an existing collection administrator in managed-storage Studies. No
participant IDs, answers, configurations, allocation secrets, or randomization
preimages are copied. Observations are filtered on every view/export, including
after role changes. They retain source, reference and original timestamp; export
also includes the time the observation view was generated. A researcher can
manually incorporate appropriate observations into a later draft, not as an
automatic prospective commitment. Manual text is visible to authorized protocol
readers and must not contain information they cannot receive. No general history
snapshot or automatic backfill engine in v53.

## Acceptance

1. Verify the supplied package SHA-256, exact clean Development baseline,
   repository remote and Development environment. Run the supplied local
   launcher (Node 24, existing dependencies). It copies only explicit files and
   runs full Vitest, TypeScript, ESLint, Next.js build, Git whitespace checks.
   It performs no database, Stripe, Vercel, Git push or dependency changes.
2. Once local checks pass, verify linked Supabase reference
   `kfrfemqoalzxwzecyjjf` and local public URL. Production is
   `nafujgfnylnvmmhpbpot`; never use it during Development acceptance.
   `npx supabase migration list --linked` and `npx supabase db push --dry-run`
   must show only this new migration pending. Apply to verified Development
   only after review; confirm 43/43 matched and linked DB lint.
3. As the Development DB operator, run `tests/sql/protocol-foundation.sql`
   (CLI `supabase db query --linked --file` if supported or verified Dev SQL
   Editor). Expected notice: `V53 PROTOCOL FOUNDATION SQL VALIDATION PASSED
   (fixtures rolled back)`. Synthetic accounts and scientific records are
   created inside a rolled-back subtransaction. No global plan modifications.
   The regression covers empty state, partial plans, protected storage,
   stale revisions, immutable versions/events, amendment reason, ordinary
   members, reader/editor/admin separation, retained analyst grant, cross-Study
   reads, revocation, archived writes and viewer-scoped observations. Concurrent
   transactions are serialized by row locks; stale-revision regression is
   included, but a true multi-session race has not been executed here.
4. Deploy a verified protected Development Preview after local and DB acceptance.
   Extend existing read-only audit on the known synthetic fixture; capture empty
   or saved protocol, unsaved editor, version history, combined timeline and
   unsaved event editor. Archived fixture shows read-only when authorized.
   Capture committed/amended/deviation states when synthetic records exist;
   creating persistent synthetic protocol data is not automated in this package.
   A short, separately authorized fixture setup is needed for populated captures.
   Reuse the existing audit tool; no public or real research data.
5. Independent Gemini review and surgical changes where justified. Explicit
   Production authorization required; no deployment in this candidate.

Authoring evidence: dependency-free model/export strict TypeScript compilation
and 23 executable Node assertions passed; TS/TSX syntax transpilation and audit
collector Node syntax checks passed. Node 24, application dependencies, PostgreSQL,
Supabase, PowerShell 5.1 and a hosted browser were unavailable in the authoring
container. Full app, SQL migration/regression, concurrency and browser acceptance
remain pending. No hosted operation performed.
