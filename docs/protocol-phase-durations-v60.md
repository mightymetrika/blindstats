# v60 Implementation 01a — Structured Protocol phase durations

Released December 17, 2026. See [Protocol-first flexible execution](vision.md#20-protocol-first-flexible-execution) and the [Research Units foundation](research-units-v58.md).

## Researcher experience and scope

Study design phase entries retain the existing name, timing or description,
notes and typed extra fields. The planned duration is optional. Researchers
may specify a fixed duration, a range, a minimum only or a maximum only.
The supported units are minutes, hours, days, weeks, months and years.
Positive finite numeric values (including fractions) are validated up to
1 trillion. Applicable bounded specifications can include an explicit
planned default within the stated limits. A range without a default does
not imply any preferred value. No duration is inferred from narrative.

Only applicable controls are exposed. Changing specification can discard
incompatible duration values only after the existing explicit confirmation.
Cancel preserves local values. The existing section/draft saves and
version commitment process control persistence. Historical content and
reports retain the saved narrative and structured values of each version.

The reusable duration representation is a prospective plan, not a
per-unit decision or observed event. This increment does not implement
date arithmetic, phase ordering or dependencies, schedules, unit-specific
duration selection, lifecycle status, allocation or outcome access,
automatic discrepancy classification or amendment assistance. It introduces
no new registry, permissions, dependencies or AI operation.

## Application and Development acceptance

Baseline: `08f3a2431708355a20e02ffd50471e5b957c2742`.
Accepted Implementation 01a: `12f0f3e428110b949281b93184e7e395a8030bcb`.

The authoring environment passed 829/829 tests across 102 files.
The initial Windows full suite passed 828/829; the CollectionNameChoices
test correction then passed all 5 focused tests with one worker and a
20-second timeout. TypeScript, lint and local build passed, and the protected
Preview built successfully. The final Windows focused checkpoint verified 13
candidate fingerprints; it was not a second complete application suite.

Development applied only `20261217170000_protocol_phase_durations.sql`,
extending the private stable v2 validator without rewriting saved documents.
All six rollback regression suites and 20 validation probes (seven accepted,
13 rejected) passed. Seven historical Collection schema warnings remained.
No new warning or error was reported.

## Hosted acceptance and independent review

Protected Preview: `dpl_2nEko7CHqkepyM4EUkQKHuFdx8XL`
(https://blindstats-8661hva2e-blindstats.vercel.app).
Focused DevTools v0.6.4 development-candidate acceptance passed 111/111
reviewed steps and 6/6 independently verified authorized persistent operations
on one synthetic managed-storage Study. Intermediate stops were reconciled
using retained evidence, not replay of completed writes. The original
possibly-dispatched creation was verified as the existing empty fixture.

Independent inspection matched all 417 source fingerprints, 108 nested
evidence inventory hashes, 14 retained Protocol snapshots, 17 screenshot
hashes and visual states, the human-readable report and verified archival.
The 108 hash checks include nested artifact inventories, not distinct tests.

| Phase | Duration specification | Unit | Saved values |
| --- | --- | --- | --- |
| Observation period | Unspecified | — | Narrative only |
| Preparation | Fixed | Hours | 1.5 |
| Intervention | Range | Days | 5–10, no default |
| Recovery | Range | Days | 7–14, default 10 |
| Follow-up observation | Minimum only | Weeks | Minimum 2 |
| Monitoring window | Maximum only | Months | Maximum 3 |

Revision 1 saved the original narrative. Revision 2 committed version 1.
Local preparation, two invalid input trials, restoration and a cancelled
mode switch left revision 2 unchanged. Revision 3 saved only Study design;
revision 4 committed version 2 with reason "Specify planned phase durations".
The original committed version and timestamp, unrelated sections, and
narrative were retained. The final archived export matched the pre-archive
export. No other intended writes, Production access or paid model calls
occurred during hosted acceptance.

Progressive disclosure and optional defaults were visually appropriate.
The top validation feedback was measured 1,231 and 2,249 pixels above
the two invalid fields at the captured states. Nearby field errors are a
non-blocking future usability refinement; keep the section/global feedback.
No elapsed time, comprehension or actual downstream workload savings were
measured. The structured data enables future reuse.

The hosted scope was lead-only synthetic data, not comprehensive restricted
role, encrypted-Study, historical-upgrade or control-plane verification.
Preview server-side database mapping was operator-supplied. Export actor
UUIDs were redacted; current actor consistency was checked by DevTools.
The evidence is not a complete browser startup network audit. No hosted
rerun is required for this candidate.

Source archive SHA-256:
`b616e91fadec0d69548f981fbcae0bc55982b9b12a1667d357a442fd8303b766`

Hosted evidence ZIP SHA-256:
`d3a3da0550b9b91a75f84c29841ebb89d0c0c18d3df99e6f9db59b8baaaa8a56`

Final manifest SHA-256:
`a2064cc71a5968e64ee8d2f25d80d5149b8ca03d43085ef128dcd08673a5c727`

## Production release

Owner authorized exactly the accepted application and the single migration.
The release transcript dated December 17, 2026 (15:02:45 PST start) verified:

- Production deployment `dpl_AXEhP1AZq4hvP59fsUge517HG2pD`, Ready at
  https://blindstats-hlezxobm2-blindstats.vercel.app and https://blindstats.com.
- Previous Production `dpl_CLzbGPWxLdA1i27x6Ck7mm9iXSLY`.
- All 417 accepted source fingerprints and exact source ZIP.
- Production `nafujgfnylnvmmhpbpot`: 52/53 to 53/53, only the authorized migration.
- Development `kfrfemqoalzxwzecyjjf`: 53/53, unchanged.
- Private validator stable, non-security-definer, empty search path,
  restricted execute privileges; normalized body MD5 changed from
  `84c5534afba5c7346213ac7de6d00fb5` to
  `fc239f623afad099da7b882df8376403`, matching Development.
- Seven historical Collection lint warnings, no new warnings or errors.
- Public routes /, /login and /policies returned HTTP 200. No authenticated
  Production workflow or synthetic Production fixture was used.
- Clean development remained linked to Development. Git push and documentation
  closeout were deferred until after successful Production verification.

The documentation closeout is separate from the deployed application;
no redeployment is required.

## Next bounded increment (proposed)

Use the structured phase definitions to reduce entry work in Research Units.
Inspect existing identities, approved source versions and permission boundaries.
Consider an optional per-unit planned duration initialized from fixed duration
or an explicit default, leaving unresolved ranges unresolved. Preserve local
edits, actual events and prior commitments. Review disclosure risks before any
phase information is sent to a viewer. Date calculation, operational phase
relationships and deviations remain separate decisions. No new implementation
is authorized by this proposal.
