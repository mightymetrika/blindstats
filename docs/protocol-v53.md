# v53 — Research Protocol (released)

## Production release record — December 12, 2026

Accepted source `d33a92ba617b0d8944ac1ae072a8c942e485760b`; Production
`dpl_8Cp4ot3BYmZSCNfjoMKUBWyhAShh`, Ready at https://blindstats.com,
created 19:49 PST. Protected Preview `dpl_3Bk5KkM2kbeqM1p6t1f1mAsBh3Ff`.
610/610 tests across 86 files, TypeScript, ESLint, local/hosted builds passed.
All 40 accepted source checksums verified. Development and Production 47/47
migrations; five additive v53 migrations applied in Production after exact
dry-run. Seven previously documented Collection warnings only. Three
Development rollback SQL regressions passed. Production read-only schema,
RLS, RPC permissions and immutability-trigger checks passed. Public HTTP 200
and anonymous private-route redirect verified. No authenticated Production
write smoke performed. No environment, dependency, Stripe or OpenPayables
changes. Documentation closeout does not redeploy application source.

The final human Preview review accepted the section-oriented design, including
local edit/save, grouping, context preservation and visible uncommitted state.
Minor intermittent navigator scrollbar appearance deferred, without hiding
necessary scrolling. The earlier automated nine-stage synthetic acceptance
and export review preceded the design continuity pass; the final layout has
full application regression and human visual acceptance, not a repeated full
mutating browser scenario. DevTools v0.2.4 and embedded audit selectors may
need adaptation; separate tooling repository owns that work. Future usability
refinement is incremental and should incorporate external researcher feedback.

The following historical implementation sections preserve the original design
and acceptance plans; candidate/pending and Development-only migration rollout
wording is historical, not a current release gate. Later implementation sections
supersede earlier limits and contracts where explicitly changed. For current
working-draft navigation use the final Design continuity pass section below.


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

## Implementation 02: structured protocol (candidate, acceptance pending)

The structured editor preserves the original narrative fields. Each section adds
optional notes, typed additional fields, and optional repeatable entities. The
shared `structured-spec.ts` definition enumerates supported entity types and
field shapes; the additive 45th migration mirrors these definitions and validates
payloads and typed internal references independently of the application. Full
UUIDs are durable identifiers; shortened IDs are display aids, not keys. Entity
names can change without breaking links. Account links are optional, scoped to
current Study membership at initial selection, and retain unchanged historical
links if the member leaves. Selecting a research role or account never grants
permissions. Instrument version references, external contacts, ratios and
methodological specifications can be entered as narrative; they are not verified
operational links. Operational modules are unchanged.

The v2 draft editor upgrades v1 content only on a deliberate save; v1 committed
snapshots remain unchanged and readable. The existing commitment RPC records the
correct schema version and retains revision, access, archive, and amendment
checks. A legacy save cannot downgrade a v2 draft. Saved documentation status
is derived from actual content and explicit non-applicability; unsaved changes
are separate. The editor rejects malformed typed values, empty added entries,
duplicate IDs, dangling or incompatible internal references, and hidden
substantive content in not-applicable sections. Removing a referenced entity
requires clearing its dependent references before saving. Missing methodological
specifications remain legitimate. Limits: 256 KiB serialized JSON per v2 draft,
100 entries per section, 30 additional fields per section or entry, 50 tags or
references per field, 4,000 characters per narrative value, 200 characters per
name/label/tag, and positive integral sample targets/capacities. PostgreSQL's
JSONB textual serialization can be slightly larger than client JSON; server
limit is authoritative. Existing complete-history retrieval and 100-version
limit remain; unusually large histories may eventually warrant pagination.

The report download is a deterministic Markdown document for a selected saved
draft or committed version, separate from the history exports. It resolves
internal references within that snapshot and includes notes and custom fields;
it never incorporates live observations or the access roster into intentions.
It is not a registry-specific or ethics-approved submission. JSON history retains
raw snapshots with version metadata. Notes and custom-field labels are not
semantic types; no automatic interpretation or operational pre-filling occurs.
Future comparisons should be contextual warnings, not restrictions on research
methodology, while real security restrictions remain mandatory.

UI refinements: voluntary randomization cancellation is neutral sticky feedback;
protocol event version selector is hidden before the first commitment; new Study
Cancel is beside submit; generic subtitles removed; workflow links are specific;
active project save label is visibility-neutral. No permissions or operation
semantics changed. The audit collector opens an unsaved structured protocol
editor; it does not commit or save. Targeted populated-state acceptance remains
required in Development with synthetic records only.

Acceptance: run application tests, TypeScript, lint, build; verify linked
Development, apply only `20261211210000_add_structured_protocol.sql`, confirm
45/45 migrations and only the seven baseline Collection lint warnings, execute
both `tests/sql/protocol-foundation.sql` (using the established deliberate rollback
marker procedure) and `tests/sql/protocol-structured.sql` (BS998 success marker).
The latter tests mixed v1/v2 history, invalid references, typed fields, account
scope, stale revisions, downgrade prevention, reader and archived access.

## Implementation 03: authoring usability (candidate)

Implementation 02 accepted at fd676e5b9a2b4737627d44a21e59d65e7c73ee6e:
588 application tests / 83 files, TypeScript/lint/local and hosted builds,
46/46 Development migrations, only seven historical Collection lint warnings,
foundation and structured rollback regressions passed. Preview
https://blindstats-8bar7y3ey-blindstats.vercel.app (protected). Production unchanged.

Enter information once, represent it in multiple useful ways. Structured entries
come first where appropriate. Every section still supports narrative-only,
structured-only or hybrid specification. Existing narrative and Notes are never
discarded or automatically overwritten; blank legacy Notes controls are hidden.
Add entry/section field supports multiline text for new notes and retains typed
values. The generated section summary is an optional read-only preview, not a
second editable copy. Standalone Markdown reports render structured facts before
narrative (except Background), with readable labels; historical JSON retains
exact IDs and committed content. No AI-generated or inferred facts.

Section Save submits the last confirmed full snapshot with only the selected
section replaced through the existing revision-checked RPC. The returned server
revision is used for subsequent saves; other edits remain local. A newly created
link across unsaved sections requires saving the target first or using Save draft
for one atomic full snapshot. Deletions that would leave dangling references are
rejected. Section Cancel restores only that section to its last confirmed state.
The saved status is labeled explicitly when edits are pending; errors identify
section, entry and field where possible. Pending tag text must be added or cleared
before saving its section, without blocking an unrelated section. No auto-save,
auto-commit, permission changes or automatic downstream configuration.

New entries open and focus their optional name. Named entries and ordinal
labels replace opaque UUID fragments in authoring; IDs remain stable. The
optional related-entries disclosure groups references, including direct
research-question-to-hypothesis and assignment-plan-to-stratum creation shortcuts.
Stratum definition, capacity and allocation targets must apply to every linked
plan; use separate strata for distinct plan-specific parameters. Design components
can reference units, conditions, exposures and phases; questions, populations,
assignments, outcomes, measurements and analyses may reference design components.
These are optional additions to v2, so old snapshots need no rewrite. A new
scoped roster RPC exposes published usernames first, administrator-authorized
email second, then display name or readable placeholder. Private usernames and
unauthorized emails are not exposed. The roster is authoring-only, not inserted
into historical observations or reports. Selecting a link does not grant access.

The instrument editor confirms discard of unsaved changes on Close draft;
unchanged or successfully saved definitions close without a prompt. Other
independent audit findings outside the protocol authoring scope are deferred.

Acceptance: application tests with two Vitest workers, tsc, lint, build; apply
20261211230000_refine_protocol_authoring.sql (47th migration) in Development only;
strict lint (seven baseline Collection warnings only), both earlier rollback
regressions and tests/sql/protocol-authoring.sql. No previous migration modified.
Do not use the older Preview to edit newly extended protocol records; deploy the
matching candidate after Development migration acceptance.

### Automated browser scenario contract (external tooling)

Developer tooling is a separate repository, blindstats-devtools, owned by its
own chat. Keep the embedded tool unchanged until replacement is operational.
New/updated accessible labels: Create draft / Edit draft; Save section: <section
label>; Cancel section changes: <section label>; Save draft; Done editing;
Narrative and rationale (optional); Preview structured summary; + Add entry field;
+ Add section field; Add research roles; + Add linked hypothesis; + Add linked
stratum. New records auto-open, so do not click a summary to close them. Use
human-readable record names and field labels, not raw UUIDs.

Focused scenario (synthetic Development only; explicit write authorization):
create a disposable Study or use an explicitly designated synthetic fixture;
enter a background rationale, add an incomplete team entry, save background and
verify the team entry is retained locally but absent in the saved report. Complete
team entry and add a custom text/number field and role; save it. Create a design
component and unit, then question and linked hypothesis, an outcome and analysis
with linked design/outcome; verify a dependency cannot be saved alone until its
target is saved, then save both. Commit once, download report and JSON history,
verify snapshot provenance, references, Notes/narrative and the absence of live
roster values. Capture only Protocol states relevant to the task. Report results
and fixture disposition; never run mutating scenarios against Production or real
Studies. Human evaluation should assess comprehensibility of a prepared state,
not repeat exhaustive synthetic data entry.

### Design continuity pass (candidate)

The working draft now follows the Blinding module's responsive navigation and
focused-content convention without adopting its sequential stage restrictions.
All eleven sections are available in any order. On desktop the navigator is
sticky beside the selected section; on narrower screens use the section selector.
The selected section persists across read/edit transitions and saves. Unsaved
entries, disclosure state and pending tag text remain in memory when navigating.
The existing section-save and whole-draft revision/validation rules are unchanged.
Record groups contain their Add actions; section-level custom fields and narrative
have their own containers. Section Save/Cancel is available at either end, with
non-overlapping feedback at the invoked action. The draft header distinguishes
unsaved changes, saved-but-uncommitted content and the latest committed version.
History, events, access, permissions, reports and persisted data are unchanged.

External browser tooling compatibility: the former outer section `details` and
summary clicks no longer apply to the working draft. Navigate by the exact button
accessible name `Open section: <section label>` (desktop), or `Protocol section`
select (narrow viewport, option value is section key). Each section has a named
region and stable `data-protocol-section` attribute (e.g. `design`, `team`,
`background`, `questions`, `analysis`); only the selected region is visible.
Scope field queries to the visible region, not hidden editor controls. Existing
`Create draft` / `Edit draft`, `Save section: <section label>` and
`Cancel section changes: <section label>` labels remain. End-of-section actions
have names `Save section at end: <section label>` and
`Cancel section changes at end: <section label>`. Add buttons/entry names are
unchanged; Version history and timeline are still disclosures. The old embedded
audit and DevTools v0.2.4 selectors may require adapting; no tooling is modified
here. Do not treat selector incompatibility as application failure. Use the
separate tooling chat to inspect the new exact source and capture relevant prepared
states. Prefer read-only captures and local, nonpersistent edit/navigation checks;
if any writes are needed, require explicit synthetic Development authorization.

Acceptance: focused Protocol tests and full suite, TypeScript, lint and build;
verify selected section persists through editing, navigation preserves unsaved
work, Save/Cancel is scoped, grouping is understandable, and commitment status
is visible. A brief inspection of the prepared synthetic Study replaces another
long think-aloud or full mutating scenario. No changes to applied migrations.
