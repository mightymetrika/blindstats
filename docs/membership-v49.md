# v49 membership — accepted Development implementation

Implementation 01 and 02 are committed on Development at `3a7504b`.
Implementation 03 + Fix1 passed 422/422 application tests (63 files), TypeScript,
ESLint, Next build and 34/34 synchronized Development migrations. The user
accepted the local interface, archive/restore usage refresh (0 -> 1 -> 0), and
current Free/Pro settings. Commit and hosted release acceptance remain pending.
The original foundation contract and validation sequence below are historical
implementation records, not instructions to reapply migrations or rerun tests.

## Release pricing decision (December 3, 2026)

Retain the current allowances: Free $0 / 3 active sponsored Studies / 100 MiB /
1,000 units per new randomization plan; Pro $10 USD/month plus applicable tax /
20 active sponsored Studies / 1 GiB / 10,000 units. No lifetime Study or
participation limits. Do not require identity verification for commercial quota
purposes in v49. Account identity is not verified human identity. MFA and
anti-abuse controls are candidates for a later scoped security release.

Measure actual resource consumption, egress, spend and conversion before
changing allowances. Storage quota is not a global cost cap. Before release,
review hosted authentication settings and infrastructure spending alerts; keep
research continuity and existing authorization intact. Future hosted data
collection and AI require separate unit economics and explicit resource limits.
Institutional membership and sponsorship remain possible future options, not
v49 features. No direct per-user external database connector is implemented;
file-mediated research workflows can use externally held data.

## Plans and sponsorship

- Free: 3 active sponsored Studies, 100 MiB pooled hosted research storage,
  1,000 units per newly activated randomization plan.
- Pro: 20 active sponsored Studies, 1 GiB pooled hosted research storage,
  10,000 units per newly activated randomization plan. $10/month is configured
  in the accepted sandbox billing integration. All existing scientific methods remain available.
- Plans are data rows, not TypeScript tier switches. New tiers can be introduced
  by controlled configuration without rewriting quota checks. Add a specific
  resource metric when the underlying service is introduced, not beforehand.
  Future Free workflows should remain usable where practical, even with no
  persistent hosting or paid AI/API usage. No speculative AI quotas in v49.
- Every Auth user has one private membership account; existing accounts are
  backfilled Free. Paid entitlements require a finite `entitled_until`; expiry
  dynamically falls back to Free. Billing will own the reconciled expiry,
  including the approved non-extending seven-day failed-renewal grace period.
  No public/admin test-only API for granting paid access is exposed by this slice.
- Sponsorship is assigned to the creator at Study creation; backfill preserves
  existing provenance. A deleted/missing sponsor leaves an orphan sponsorship,
  not a deleted Study. Existing permitted access continues; new quota-consuming
  operations require a sponsor. Transfers of sponsorship are deferred.
- Study membership and capabilities remain the sole research authorization
  mechanism. The actor may be Free while a different sponsor supplies resources.

## Enforcement and continuity

The private `blindstats_membership` schema contains `plans`, `accounts` and
`study_sponsorships`. An account-row revision update serializes new quota
consumption across sponsored Studies, including bulk inserts. Billing writers
must update the same account row transactionally in the next slice. The versioned
`get_my_membership_v1()` RPC returns the authenticated caller's effective plan,
limits and pooled usage. The configurator-only `check_randomization_capacity_v1`
RPC provides an advisory normalized-plan preflight; the workflow INSERT trigger
remains authoritative. `BS001` means quota exhausted; `BS002` means no sponsor.

The Study INSERT/restore, research transfer INSERT and private randomization
workflow INSERT triggers are the authoritative gates. Existing RLS and RPC
permissions are unchanged. Only new usage is gated; downgrades do not archive
Studies, delete data, revoke access, block existing randomization assignments,
block certificates, or prevent already reserved transfers from completing.
Unblinding secret transfers remain outside commercial storage quotas. An exact
existing randomization activation retry can proceed despite a lower allowance.
Existing technical limits (e.g. 4 MiB file bucket, 100,000 randomization units)
remain in force; commercial entitlements do not relax them.

Hosted file quota counts every registered ready object's verified byte length,
including archived Studies and each recipient copy. Each pending transfer
reserves the existing 4 MiB bucket maximum, even if its declared file size is
smaller, to avoid client-size bypasses in historical and current upload paths.
After verified completion the reservation becomes the actual byte length.
Abandoned pending uploads without an object release their reservation; the
restrictive Storage INSERT policy locks the transfer row to serialize registration
against abandonment. Stored abandoned objects remain reserved until removed;
confirmed terminal cleanup also releases the pending reservation. Historical
non-abandoned pending transfers without confirmed cleanup remain conservatively
reserved. No new physical deletion or automatic cleanup is implemented. Quotas
account for registered application objects, not provider backups, out-of-band
operator uploads, unregistered orphan objects or bandwidth. Retained ready
records count even if an operator has removed their object outside the workflow.
The migration verifies the existing bucket is private and capped at 4 MiB.

The database-only archive/restore path already existed. Membership UI, archive
and restore controls, actionable Study creation/storage errors and subscription
controls are planned for Implementation 03; no existing Study UI is redesigned
in this slice. Avoid deploying the UI-facing application to Production until all
v49 slices have passed acceptance. No changes to OpenPayables.

## Development validation

Apply the single forward migration `20261203000000_create_membership_entitlements.sql`
only to linked Development (`kfrfemqoalzxwzecyjjf`) after inspecting the dry-run.
Expected migration count: 33. No modification to the prior 32 migrations.

1. Run ordinary application tests, TypeScript, ESLint and Next build locally.
2. Run `tests/sql/membership-foundation.sql` as Development DB operator. It is
   one DO statement with an intentional success rollback of its synthetic Auth,
   Study, plan, transfer and randomization fixtures. Any unexpected exception
   propagates as a failure. It does not create physical storage objects. Use
   supported Supabase CLI `db query --linked --file` when available, otherwise
   the explicitly verified Development SQL Editor. Do not run in Production.
3. Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-development-membership-test.ps1`.
   Use two existing distinct synthetic Free accounts; A needs at least two
   available active Study slots and 8 MiB remaining storage. Do not archive or
   remove legitimate research to make room. The suite races direct Study and
   cross-Study file reservations, tests real authenticated uploads, and abandons
   its unused pending files and archives only the Studies it creates. It leaves
   one small synthetic ready object and immutable audit records by design.
4. Prior live authz, transfer, randomization, and cleanup regressions remain
   required for release; use synthetic accounts with sufficient allowances.
   Do not change global limits or delete research records to make tests pass.

No Stripe or hosted environment access was used to prepare this patch. TypeScript
syntax transpilation was run in the authoring container; full type checking,
application tests, SQL execution, lint/build, and hosted integration are pending
on the user's Development environment. No browser acceptance is needed yet.


## Implementation 03 interface

Open Membership from Studies. The current membership and resource usage are
loaded from `get_my_membership_v1()`; payment state comes from
`get_my_billing_v1()`. Both use the authenticated session, not a client-supplied
account identifier. The usage bars cap visually at 100% but retain actual
over-limit counts; pending storage reservations are included. The plan comparison
reflects the two v49 plan rows and verified $10 monthly price, excluding tax.

The upgrade button invokes the existing Checkout route; a returned URL is
accepted only at the HTTPS Stripe Checkout origin. The return message on Studies
is informational and does not grant membership. Nonterminal subscriptions,
review flags or unavailable membership/billing configuration do not show a
new purchase control. A subscriber manages billing in Link's Recurring section
(https://app.link.com/) using the Checkout email. See
https://support.link.com/questions/how-do-i-manage-a-subscription-through-link.
Sandbox purchases do not appear in Link; live self-service is a release gate.

Study detail exposes archive and restore with confirmation only to Study
managers. Session RLS and the existing restore quota trigger remain authoritative.
The action compares the expected prior lifecycle, and a missing updated row
is not treated as success. Archiving is not deletion or storage reclamation;
active-only operations may be unavailable until restored. Creation retains form
fields after a quota error. Research file initiation errors identify the sponsor
resource allowance. Existing randomization capacity guidance remains unchanged.

No new migrations, dependencies, Stripe mutations or OpenPayables changes.
Run full application regression and a single targeted synthetic browser pass;
verify 34/34 Development migrations without a push. The new interface is not
production acceptance.

## Implementation 03 acceptance and remaining gates

Fix1 preserves all draft values, including the immutable file protection policy,
after a returned error; the retry test asserts the selected policy in both
submissions. The final full regression and local browser usability acceptance
passed. The upgrade button was observed but a new Checkout was deferred to the
protected Preview hosted-webhook test. No new migration, dependency or research
workflow change is needed. Production and actual LIVE Link acceptance remain
pending.
