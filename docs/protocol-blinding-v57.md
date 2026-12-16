# v57 — Protocol and Blinding integration

Baseline: `fe53ff9b02d6bc09877caabea892f8bec150d5ee` (v56 closed). Implementation 01 is a candidate, not a release.

## Behavior and limits

On an active Study's editable setup Plan view, use the existing authenticated `protocol_get_v1` reader RPC only when the actor has `blinding.configure` and `protocolAccess(...).view`. The RPC independently checks reader access. No read for isolated analysts, other views, archived Studies or activated plans. Both file protection modes are supported; Protocol and plan metadata are not end-to-end encrypted. A failure leaves the ordinary form usable.

The server maps one structured protection record in the current saved Protocol. A draft equal to its committed base is labeled by that version; otherwise label the saved revision. If there is no draft, use the latest committed version. No recovery from earlier versions. Multiple, invalid or narrative-only specifications are not mapped. No notes, role assignments, disclosure conditions, IDs or history are passed into the form. Information to conceal must fit the existing 200-character target and must not contain control/line separator characters. Never truncate.

An empty target shows the compatible text as a placeholder (not a form value). Tab to **Use Protocol target** and press Enter, or click it, to fill the ordinary editable field; Tab itself retains normal navigation. The action does not submit or write. Saved plan text is member-readable: users must not include concealed values or mappings. Existing nonempty targets and manual edits are not overwritten. The existing Save draft action remains the only way to persist the selection. The field remounts on changed saved draft timestamp, not a change in Protocol suggestion.

The existing stronger operational defaults remain unchanged. Affirmative requirements receive brief inline source labels; if the saved plan is weaker, the label says so. No warning for Protocol No or unspecified, or a stronger operational configuration. Comparison refers to saved plan only and updates after saving; it is not a historical deviation finding. No target string comparison, provenance, new activation condition, schema changes, dependency changes, or new permissions. Existing cryptography, analysis lock artifacts and unblinding enforcement are unchanged.

## Local acceptance

Use the external Implementation 01 launcher; it verifies the exact baseline, clean tree, origin, normalized source and replacement hashes, scope and the unchanged inventory of 50 migrations. It runs the full suite, lint, TypeScript and build. No remote writes, migration commands or hosted deployment. New tests cover mapping, source classification, permission gates, optional failure, ghost text, explicit keyboard acceptance, preserved edits and page wiring.

Authoring checks: isolated strict TypeScript compilation of the mapping and its dependencies, direct Node smoke assertions, and syntax checks. Full Vitest, Next build and PowerShell execution require the user's Node 24 workspace; not verified in authoring environment.

## Focused hosted Development acceptance (after local pass)

Development Supabase `kfrfemqoalzxwzecyjjf`; use only a protected Preview tied to the accepted candidate. DevTools is separately maintained. Provision one synthetic Study, create one protection specification (information: Intervention condition identity; both governance booleans Yes), save and commit. Create a Blinding workflow and open Plan. Verify committed source label; empty actual target and ghost text; required/independent defaults; unchanged saved draft on open and on explicit autofill; editable wording and ordinary Save draft persistence. Save a changed Protocol draft, reopen Plan explicitly if roles view is recommended, verify draft source and preservation of saved target. Deliberately save weaker settings and check both saved-plan warnings, then restore stronger settings. If practical check isolated analyst without exposing protected content; otherwise record that hosted gap and rely on focused application tests. Archive synthetic Study. No full cryptographic or unblinding exercise. Do not modify DevTools here. Production `nafujgfnylnvmmhpbpot` remains untouched pending explicit release authorization.
