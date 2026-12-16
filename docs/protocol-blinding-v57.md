# v57 — Protocol and Blinding integration

Baseline: `fe53ff9b02d6bc09877caabea892f8bec150d5ee` (v56 closed). Implementation 01 was accepted and released on December 16, 2026. See the final acceptance record below.

## Behavior and limits

On an active Study's editable setup Plan view, use the existing authenticated `protocol_get_v1` reader RPC only when the actor has `blinding.configure` and `protocolAccess(...).view`. The RPC independently checks reader access. No read for isolated analysts, other views, archived Studies or activated plans. Both file protection modes are supported; Protocol and plan metadata are not end-to-end encrypted. A failure leaves the ordinary form usable.

The server maps one structured protection record in the current saved Protocol. A draft equal to its committed base is labeled by that version; otherwise label the saved revision. If there is no draft, use the latest committed version. No recovery from earlier versions. Multiple, invalid or narrative-only specifications are not mapped. No notes, role assignments, disclosure conditions, IDs or history are passed into the form. Information to conceal must fit the existing 200-character target and must not contain control/line separator characters. Never truncate.

An empty target shows the compatible text as a placeholder (not a form value). Tab to **Use Protocol target** and press Enter, or click it, to fill the ordinary editable field; Tab itself retains normal navigation. The action does not submit or write. Saved plan text is member-readable: users must not include concealed values or mappings. Existing nonempty targets and manual edits are not overwritten. The existing Save draft action remains the only way to persist the selection. The field remounts on changed saved draft timestamp, not a change in Protocol suggestion.

The existing stronger operational defaults remain unchanged. Affirmative requirements receive brief inline source labels; if the saved plan is weaker, the label says so. No warning for Protocol No or unspecified, or a stronger operational configuration. Comparison refers to saved plan only and updates after saving; it is not a historical deviation finding. No target string comparison, provenance, new activation condition, schema changes, dependency changes, or new permissions. Existing cryptography, analysis lock artifacts and unblinding enforcement are unchanged.

## Local acceptance

Use the external Implementation 01 launcher; it verifies the exact baseline, clean tree, origin, normalized source and replacement hashes, scope and the unchanged inventory of 50 migrations. It runs the full suite, lint, TypeScript and build. No remote writes, migration commands or hosted deployment. New tests cover mapping, source classification, permission gates, optional failure, ghost text, explicit keyboard acceptance, preserved edits and page wiring.

Authoring checks: isolated strict TypeScript compilation of the mapping and its dependencies, direct Node smoke assertions, and syntax checks. Full Vitest, Next build and PowerShell execution require the user's Node 24 workspace; not verified in authoring environment.

## Focused hosted Development acceptance (after local pass)

Development Supabase `kfrfemqoalzxwzecyjjf`; use only a protected Preview tied to the accepted candidate. DevTools is separately maintained. Provision one synthetic Study, create one protection specification (information: Intervention condition identity; both governance booleans Yes), save and commit. Create a Blinding workflow and open Plan. Verify committed source label; empty actual target and ghost text; required/independent defaults; unchanged saved draft on open and on explicit autofill; editable wording and ordinary Save draft persistence. Save a changed Protocol draft, reopen Plan explicitly if roles view is recommended, verify draft source and preservation of saved target. Deliberately save weaker settings and check both saved-plan warnings, then restore stronger settings. If practical check isolated analyst without exposing protected content; otherwise record that hosted gap and rely on focused application tests. Archive synthetic Study. No full cryptographic or unblinding exercise. Do not modify DevTools here. Production `nafujgfnylnvmmhpbpot` was excluded from this Development acceptance exercise.

## Accepted release — December 16, 2026

Accepted application: `497499e3076b268f6836ce7d527e2f6ba13e5067`.
Production deployment: `dpl_5Gx17svWFQTmA3wwbCuu4bpn9Nxo`, Ready at
https://blindstats-3cos2bnq7-blindstats.vercel.app, aliased to https://blindstats.com.
Previous deployment: `dpl_TUy5XU7Zcs8GZGzRL52RBJ8J4v1K`.
Protected Preview: `dpl_9661G5RG5ZvWajbnFB7VqzF7jPwF`.

Local acceptance: 773/773 tests (95 files), including 48 new tests; lint,
TypeScript, local and hosted builds passed. Three existing test timeouts
resolved with two workers and no source or timeout changes.
Hosted DevTools v0.6.1 Implementation 03c acceptance: 36/36 steps, 9/9 authorized
persistent operations, 44/44 source fingerprints, 6/6 screenshots reviewed,
six Protocol export hashes verified. Exact eight-file implementation matched
baseline diff; all 50 migrations unchanged. Synthetic Study archived.
All focused behaviors specified above were verified, except hosted isolated
analyst access (covered locally). Source precedence: saved draft revision 3
superseded committed version 1; operational target and committed snapshot
preserved. Weaker governance warnings appeared and disappeared on restoration.

Acceptance used reconciled continuation after blocked workflow creation, not
one uninterrupted execution. Workflow nonactivation was verified via server UI,
not direct DB inspection. Deployment/backend mapping relies on operator evidence
and release checks. No authenticated Production workflow test or new schema lint.
Evidence ZIP SHA-256:
`8c2764e47f13b2ac22cce2301030db980b660424a40c66d01d1e31ca3afc78b4`.

Owner explicitly authorized release. Exact accepted candidate archive SHA-256:
`87e4f105f5ad209a8f38b6cd40692680b59ec4feea1adf9ee89f77dcb1627c5e`.
Both databases verified 50/50 migrations; Production URL and live deployment
verified, public /, /login, /policies HTTP 200. No database migration, credential
change or Git push during deployment. Documentation closeout is separate from
application deployment; no redeployment is required.
