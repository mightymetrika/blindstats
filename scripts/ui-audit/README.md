# BlindStats UI audit

A local development tool, initially pinned to the v51.1 closeout commit (`5cf1583`) and its accepted Preview (`3d2571e`). It captures actual signed-out Production pages and known synthetic Development pages. It does not create Studies, publish content, change settings, submit workflow forms or save authentication state. An isolated Playwright install under LocalAppData uses installed Edge in a fresh browser context, not your existing browser profile. Manual Vercel authentication and sign-in may be required. After sign-in, capture blocks browser non-read HTTP methods; this can limit client-side read RPCs, so skipped/limited states are not evidence of a product defect. Server-side page loads still execute normal application read logic.

Run with Windows PowerShell 5.1 from the repository:

```powershell
& ([scriptblock]::Create([IO.File]::ReadAllText("$HOME\Documents\blindstats\scripts\ui-audit\Run.ps1")))
```

Optional parameters after the script block: `-Role contributor` (test1), `-Role public` (no sign-in), or `-AdditionalStudyId <uuid> -AdditionalStudyName '<exact synthetic Study name>'` for one additional explicitly confirmed synthetic Study. The default is lead (test2). The prior v51 Study is archived and public fixtures were hidden during release closeout; capture does not restore or republish them. Never use a real account, real participant records, client files or genuine confidential research. Only confirm SYNTHETIC if the entire chosen account and Study are suitable for external sharing. The known email and Study-title checks are additional safeguards, not comprehensive redaction. Manually inspect images before external upload. No authentication screenshots, browser state, traces, network dumps, secrets or downloads are exported.

Output in Downloads: master ZIP for local retention or ChatGPT, tracked source ZIP, screenshot manifest, source metadata, review prompt, START_HERE.txt, and Gemini_Batches. Each Batch folder contains up to eight **individual PNGs**, one targeted `ui-source.txt` (literal paths from the captured manifest, extracted from the exact Git archive), and `batch-manifest.txt`. Paste the review prompt once, then attach the ten or fewer files in each folder directly. Gemini's first audit could not read image/source contents inside ZIPs and truncated the whole-repo text dump; do not send either as the primary review input. No Repomix or extra source-export command is needed. Review external-sharing suitability first. No upload is performed by the tool.

For a later release, use the exact verified candidate commit and protected Preview together (from the deployment log):

```powershell
& ([scriptblock]::Create([IO.File]::ReadAllText("$HOME\Documents\blindstats\scripts\ui-audit\Run.ps1"))) -SourceCommit '<40-character commit>' -Preview 'https://blindstats-...-blindstats.vercel.app' -PublicFromPreview
```

This captures signed-out public pages from the same Preview as the private pages, avoiding a mixture of Production baseline and candidate code. Authenticate with the regular Vercel account first, confirm `VERCEL` while still signed out of BlindStats, then authenticate with the synthetic BlindStats account and confirm `SYNTHETIC`. The fresh Edge context is reused only during this run; no cookies or credentials are saved. A docs-only closeout can use `-AppCommit` to name the deployed application source separately; the tool checks local source equivalence. Preview identity must be confirmed from the deployment log; the tool does not independently attest remote source metadata. The original v51.1 pinned defaults are for the original audit only. Maintain source selectors as interfaces evolve. Do not commit generated audit outputs or authentication material.

Development workflow: automated observation, independent AI review, source-level evaluation and surgical implementation. Compare screenshots by route, role and lifecycle state; do not treat missing or archived states as defects. Apply only clear, low-risk improvements; preserve required disclosures and distinct authorization steps. Run functional regressions and review before/after captures; manual browser acceptance should be minimal.
