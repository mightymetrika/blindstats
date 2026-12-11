# BlindStats UI audit

Reusable Development audit: automated observation → independent AI review → source-level evaluation → surgical implementation → automated visual acceptance. Routine changes must be clearly beneficial, low-risk and supported by screenshots and source; no change quota. Preserve research, permission, privacy, billing and disclosure boundaries. Reserve human input for natural use, product direction and consequential decisions.

## Run

Use Windows PowerShell 5.1, with the repository at `Documents\blindstats`. The default is the accepted v52 closeout and protected Preview; a later candidate requires its exact source commit and verified Preview. The application source must be clean and equivalent to the deployed application. Audit-only local edits are allowed until committed.

```powershell
& ([scriptblock]::Create([IO.File]::ReadAllText("$HOME\Documents\blindstats\scripts\ui-audit\Run.ps1"))) -Focus active -PublicFromPreview
```

The tool uses a dedicated persistent local Edge profile under `%LOCALAPPDATA%\BlindStats-UIAudit\playwright-1.56.1\edge-profile-lead` (separate directories for contributor/public). It is **not** your everyday browser profile. Sign into Vercel only if required, then into the synthetic BlindStats account test2 (test1 for contributor). The collector detects the Studies page automatically, verifies the exact account on Profile, and requests one `SYNTHETIC` confirmation. Sessions are retained by Edge locally; never enable sync or save passwords. On a new Preview origin or expiry, login may still be required. Do not copy, share or commit the profile; close its browser before another run. To discard retained sessions, close the audit browser and delete only that dedicated profile folder. No credentials, authentication screenshots, browser state exports, traces, network dumps or downloads are packaged. Public Preview screenshots use a fresh isolated context with only the same-origin Vercel protection cookie in memory; if unavailable they are skipped without a second login. Public Production capture is available for the pinned baseline only. No deployment protection is changed.

## Synthetic fixture

`-Focus active` prioritizes active forms; `-Focus all` also includes the previous archived Study and longer public pages. The dedicated active Study is identified by exact name `[UI AUDIT] Synthetic Study`, exact synthetic description and UUID. `-SeedFixture` is opt-in, allowed only on the previously verified v52 Development Preview for test2, with the single explicit confirmation authorizing the exact synthetic materials and actions. It creates the Study if missing, creates an empty blinding workflow if missing, grants only randomization configuration to the existing synthetic lead when no randomization capabilities are assigned, and saves an explicitly private synthetic project if not configured. It verifies each action before proceeding and never retries an uncertain mutation; no real data, assignments, plan activation, external links, file uploads or publication. All other capabilities and settings are preserved. On subsequent runs omit `-SeedFixture`; reuse the fixture without writing. Do not archive it unless intentionally retiring it. Fixture setup may fail or be incomplete because of permissions, limits or browser changes. Inspect `setupActions` and skipped states; no automatic retry. Captures after setup block non-read browser requests; that can limit client-side read RPCs, so skipped states are not evidence of a defect. Server-side page reads follow normal application behavior. Use only synthetic accounts and Studies, inspect all images before external sharing; title/email checks are not comprehensive redaction. Optional `-AdditionalStudyId <uuid> -AdditionalStudyName '<exact synthetic name>'` captures one extra explicitly verified fixture; `-Role contributor` or `-Role public` are available.

## Review and comparison

Output is in Downloads: master ZIP for local retention or ChatGPT, manifest, source metadata, targeted UI source, START_HERE.txt and Gemini_Batches. Each Batch folder has at most eight individual PNGs, `ui-source.txt` from exact Git paths, and `batch-manifest.txt`. Attach those files directly, not ZIPs; paste the review prompt once. Ask Gemini to wait until all batches are supplied, and return no more than seven new low-risk screenshot-supported findings, with no minimum. No external upload is automated.

For a later candidate:

```powershell
& ([scriptblock]::Create([IO.File]::ReadAllText("$HOME\Documents\blindstats\scripts\ui-audit\Run.ps1"))) -SourceCommit '<40-character commit>' -Preview 'https://blindstats-...-blindstats.vercel.app' -PublicFromPreview -Focus active -CompareTo '<prior audit folder in Downloads>'
```

A docs-only commit can use `-AppCommit` to specify the deployed app source separately. The collector does not attest remote deployment source; use verified deployment logs. `-CompareTo` generates a self-contained local `comparison.html` and a machine-readable `comparison.json`, matching IDs, route, role, viewport, state and lifecycle, with missing or truncated states marked separately. This is a visual review aid, not an automatic pass/fail verdict. Dynamic data, environment and page splits can differ. The comparison JSON is included in the master ZIP; the HTML remains local. Do not commit screenshots or browser profiles. Keep the same fixture, role and focus for before/after capture. Active captures also exercise a cancelled randomization activation with all non-read requests blocked. The viewport screenshot is recorded only if the cancellation alert is visible after scrolling; no plan is activated. A missing screenshot is reported as skipped, not a pass.

## v53 Protocol capture

On a verified v53 Development Preview, the collector additionally captures the
Research protocol overview, unsaved editor, expanded version history, combined
timeline and unsaved event form for eligible active synthetic Studies. Archived
Studies retain read-only captures; unauthorized routes are skipped. Existing
non-read network blocking remains unchanged; no protocol save, commitment,
amendment, delegation or event write is automated. For populated history and
deviation screenshots, first create only explicitly authorized synthetic protocol
records in the dedicated fixture; do not alter real Studies or repurpose the
legacy `-SeedFixture` switch for this task. Check the manifest for skips. Review
all images before sharing; the audit is not a security or redaction guarantee.

Implementation 02: the protocol edit capture fills only unsaved synthetic
narrative and a planned team entry. Randomization voluntary cancellation is
checked as a neutral sticky status, not an error. No persistent writes.
