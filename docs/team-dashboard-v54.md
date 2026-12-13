# v54 — Team Dashboard foundation

## Implementation 02 candidate

Baseline: owner-supplied closeout `d26598984316e1e2b2a145b1c2215d1eb7cfd0d9`.
Accepted v53 Production application source: `d33a92ba617b0d8944ac1ae072a8c942e485760b`;
610 application tests; 47 migrations. This patch is not accepted or deployed.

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
