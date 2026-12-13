# v54 — Team Dashboard foundation

## Implementation 02 local acceptance

Baseline: owner-supplied closeout `d26598984316e1e2b2a145b1c2215d1eb7cfd0d9`.
Accepted v53 Production application source: `d33a92ba617b0d8944ac1ae072a8c942e485760b`;
610 application tests; 47 migrations. Implementation 02 passed local acceptance
(629/629, 87 files, TypeScript, ESLint and build) and was checkpointed at
`3a9b85f5344520010f38f5cb89bac52b6d3129e9`. Hosted acceptance remains pending.

The dashboard extends `/studies/[studyId]/team`. The Study landing page retains
its existing team card location and destination, relabeled Team Dashboard.

- Overview (default, `?view=overview`): Study name and lifecycle, roster count,
  link to Members, and capability-appropriate links to existing workflows.
- Members (`?view=members`): existing roster, disclosure-manager labels,
  RPC-authorized email visibility and existing account addition form. Archived
  Studies remain readable, with no add-member control.
- Use the existing Blinding workspace responsive section navigator (horizontal
  links on small screens, sticky sidebar at large widths), with exactly one
  selected section and accessible current-page navigation. Deep links and
  browser history work through ordinary Next.js navigation. Navigating away
  from Members does not preserve an unfinished add-member form.

The existing `get_study_team_v1` RPC remains the membership gate and source of
roster visibility. `add_study_member_v1`, its server action, form, and database
policies are unchanged. No role inference from the roster and no new grants.
The route authenticates and checks the roster before reading any Study context.
All additional reads use the authenticated client's existing RLS, scoped by
Study ID and (for capabilities) current user ID. Only Overview requests workflow
context; it reads the latest blinding workflow identifier, not state, plans,
allocation, data, protocol content or audit records. The Blinding link follows
the existing Study page's member-visible workflow link when a workflow exists.
Protocol and collection reuse the existing access helpers; randomization uses
the existing route's known capability list or membership/capability management
pair. Collection is omitted for recipient-only encrypted Studies. Destinations
retain their existing independent authorization checks. Failed reads are not
represented as empty or unauthorized-success states.

## Boundaries and next checkpoints

- No new dependencies, migrations, role administration, removal operations,
  messaging, cryptographic infrastructure, or changes to other workflows.
- No empty Activity or Conversations tab. Implementation 03 will add a small
  permission-scoped projection of existing Study activity. Secure communication
  remains conditional on a separate bounded candidate evaluation and security
  gate. The dashboard may ship independently; no server-readable fallback chat.
- DevTools remains owned by its separate repository; no changes here. Any
  automation using the former View team / Manage team link name must be updated
  separately if needed. The underlying route is unchanged.

## Candidate acceptance

Run on the clean development branch after applying the patch. Use the installed
Node 24 and existing dependency lockfile. Do not deploy or run migrations.

```powershell
npm.cmd test -- --maxWorkers=2 --testTimeout=15000
& .\node_modules\.bin\tsc.cmd --noEmit
npm.cmd run lint
npm.cmd run build
```

Expected test inventory: 629 cases (610 retained baseline cases, including two
updated Study landing-page label assertions, plus 19 new dashboard cases).
Require all tests, TypeScript, lint and build to pass. The new route tests use
mocked authenticated queries; they verify authorization-gate behavior and
query scope, not hosted database enforcement. Existing rollback-only
`tests/sql/portfolio-refinements.sql` covers real roster/addition authorization,
email redaction and cross-Study denial. Reuse that regression on Development
only if a hosted database verification is needed; no new SQL is necessary.

A focused protected Preview check after local acceptance: open the Team
Dashboard from a synthetic Study, switch to Members and back, verify the
participant list and existing addition control as an authorized manager, and
check the view under an ordinary member or blinded analyst account. Compare
layout and authorized shortcuts; no need to repeat a complete research workflow.
Any synthetic writes require explicit Development-only authorization. Do not
use Production for testing. Production release remains separately authorized.

Authoring limitation: Node 22 and global TypeScript are available, but Node 24,
installed application dependencies and npm registry DNS resolution are absent.
The full Vitest, Next.js build, lint and hosted acceptance are pending local
execution. No claim of application test or deployment acceptance is made.

## Implementation 03 candidate — Authorized Study Activity

Base: `3a9b85f5344520010f38f5cb89bac52b6d3129e9`. This candidate is not yet
locally or remotely accepted. One additive migration creates
`public.get_study_activity_v1(uuid)`; it does not create or modify event tables,
existing permissions, workflow RPCs or research audit records.

The Overview includes the first three entries in a newest-first list; the
Activity section includes up to 20 entries. Both use the same authenticated
projection. Members does not query activity. The section retains the existing
navigator. Timestamps are displayed in UTC; links target existing workflow
pages, which retain their independent authorization boundaries. No actor names
or IDs, event identifiers, user-authored text, reasons or research data are
returned. Fixed presentation labels are mapped in the route. An unexpected or
failed RPC response is an error, not an empty-success state.

| Source | Visibility |
| --- | --- |
| Current membership creation timestamp (including creator) | Current Study members |
| Committed Protocol versions | Existing Protocol reader, editor or administrator |
| Randomization plan activation | Existing allowed randomization operational capability |
| Instrument version publication | Existing collection administrator in a managed-storage Study |

The existing isolated analyst classification excludes ALL three workflow event
categories, even when earlier workflow grants are retained. The SQL function
uses the current actor and Study membership check; a stable read-only call uses
one statement snapshot. No client-supplied actor ID or capability is accepted.
The new function is granted only to authenticated, and private schema access
and existing RPC grants remain unchanged. This does not promise to erase any
information a formerly authorized viewer already received.

This projection is a coordination summary, not an authoritative audit record.
Current-member entries disappear when membership is removed. No membership
removal, lifecycle-history, response, participant, allocation, unblinding,
blinding, grant, draft or other detailed events are included. No new notifications,
real-time infrastructure, search, filters or messaging. The dashboard can ship
without secure communication.

### Acceptance order

1. Apply to the exact clean Implementation 02 local commit, then full Vitest
   (expected 640 cases across 87 files), TypeScript, ESLint and Next.js build.
   This step makes no remote or database changes. The route tests use mocks.
2. After local success, independently verify linked Development reference
   `kfrfemqoalzxwzecyjjf` (Production `nafujgfnylnvmmhpbpot` is prohibited).
   Review migration history and dry-run; exactly the new
   `20261213160000_create_study_activity_projection.sql` should be pending.
   Apply only to verified Development, then require 48/48 migration alignment
   and DB lint (compare historical warnings to baseline).
3. Run `tests/sql/study-activity.sql` using the verified Development database
   operator. Expected notice: `V54 STUDY ACTIVITY SQL VALIDATION PASSED
   (fixtures rolled back)`. It uses synthetic accounts, actual workflow RPCs
   and a small additional operator-seeded committed-version fixture for the
   limit test; a rollback subtransaction removes all fixtures on success or
   error. Require authorization, projection fields, ordering, cap, isolated
   analyst, revoked/outsider, cross-Study and archived behavior checks to pass.
4. One combined protected Preview acceptance for Overview, Members and Activity.
   Compare a lead and restricted user on synthetic Studies. Evaluate navigation,
   layout, labels, visibility and usefulness; avoid lengthy unrelated workflows.
   Production release and migration require separate authorization.

Authoring validation: 14 mocked route smoke checks and TypeScript transpilation
of both changed TSX files passed. No full app dependencies or Node 24 or
PostgreSQL runtime available here; actual Vitest, typecheck, lint, build and SQL
execution remain pending. No hosted connections or repository writes occurred.

## Combined Preview and presentation refinement candidate

Implementation 03 accepted locally (640/640 tests, 87 files, TypeScript, ESLint
and build). Development migration 48 applied, alignment and final dry run
verified; seven historical Collection lint warnings only. Rollback SQL regression
reached its intentional BS998 success marker; the PowerShell wrapper incorrectly
reported failure, but the database response established the expected regression
completion and rollback. Commit `5506b1f43a047cccda50468083c43a1aa4c16cd9`
synchronized on development and origin/development. Protected Preview:
https://blindstats-j6vmdcm4a-blindstats.vercel.app (Vercel Authentication enabled).
Hosted build passed. Human think-aloud accepted the overall Overview and Members
layout and identified three presentation refinements: make the dashboard entry
consistent with primary module buttons, remove redundant shortcut arrows (each
row remains a single link), and omit the Activity explanatory paragraph. The
20-event cap, authorization and current-member event semantics remain documented
above and unchanged. No expansion panels, additional roles or other functionality.

Presentation candidate changes two route files and strengthens existing test
assertions without increasing the 640-test inventory. No database changes,
new dependencies, permissions or DevTools changes. Full local acceptance and a
focused protected Preview confirmation remain pending. Production is unchanged.

## Production release accepted — December 13, 2026

The historical candidate acceptance sections above are superseded by this record.

- Accepted source: `7faef235666361551c6bbbad991430e96c4d6f3c`.
- Accepted protected Preview: `dpl_CnJedzFgRhWKymgKKQmu78X8x7ba`.
- Production: `dpl_7fnKBi5Q4xUsUBB6PpscbkMZFUnw`, Ready;
  https://blindstats-bunkupa85-blindstats.vercel.app, aliased to https://blindstats.com.
- 640/640 tests across 87 files; TypeScript, ESLint, local and hosted builds passed.
- Development and Production 48/48 migrations; both final dry runs up to date.
  Seven historical Collection lint warnings only. Development rollback regression
  passed (intentional BS998 marker); Production read-only activity function and
  execution grants verified against Development fingerprint
  `2f1992ab108c90b05e0e2a0ca5382aea`.
- Human usability acceptance completed: Overview, Members, Activity and three
  final presentation corrections. No further UI changes required.
- Owner-authorized deployment from isolated Git archive; new live alias verified.
  Public home, login and policies HTTP 200; anonymous Study redirect passed.
  Development link restored. No synthetic Production write tests performed.

The initial dashboard is feature complete. Secure messaging is deferred, not
replaced by server-readable chat. The final bounded Matrix documentation review
did not establish fail-closed cross-system authorization; executable probe was
blocked by the absence of Docker/WSL. The synthetic Node-only ts-mls experiment
passed but used unsafe testing authentication and independently created groups,
not production identity, history, recovery or in-place membership transitions.
OpenMLS integration remains a future candidate; do not build custom browser
bindings or a general-purpose messaging subsystem in v54. Future secure messaging
requires established cryptographic implementation, explicit participation,
trusted devices, recoverable encrypted history, fail-closed revocation and
independent security review. Do not weaken these gates to deliver messaging.

Documentation closeout does not change deployed application source, permissions,
cryptography, database migrations, dependencies or the separate DevTools repo.
Previous v53 Production deployment `dpl_8Cp4ot3BYmZSCNfjoMKUBWyhAShh` is a recovery
reference; application rollback does not reverse the additive migration.
