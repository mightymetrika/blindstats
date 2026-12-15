# BlindStats v56 — Protocol and Collection integration

Released and accepted December 15, 2026. Baseline `14fe0a553c5a6223c72e8387dbff1a2dc155b8c4` (closed v55). Accepted application `f50df034b56930f2b73c8aa903d775573453a6c4`. The acceptance plan below is historical; see the final release record for actual results.

## Scope and design continuity

- Preserve the existing editable unit type, occasion label and instrument title fields. New-entry forms use the same compact native recommendation selector for zero, one or multiple compatible names. Empty selectors are disabled and neutral; they do not distinguish missing from inaccessible Protocols. No new mandatory confirmation or import action.
- Map only `design.unit.name` to unit type (80 UTF-16 code units), `collection.occasion.name` to occasion label (120), and `collection.instrument.name` to new instrument title (200). Trim, reject control characters and overlength/empty names, deduplicate exact names in authoring order. No narrative parsing, IDs, scoring, instrument items or scheduling inference.
- Exactly one unit type initializes the field on mount and after successful registration. Exactly one new instrument title initializes the new editor only. Occasions always start blank and reset blank. Multiple choices never initialize a field. All choices are editable, and selecting a recommendation never writes a record. Existing editor state is not synchronized from changed props.
- A resumed draft or published revision receives no title assistance. A newly opened instrument editor keeps its recommendation control during that editing session, including after a save; on later resumption the ordinary editor is used. Existing AI, imports, saved definitions, and publication paths are unchanged.
- Existing authenticated `protocol_get_v1` is called only for active managed-at-rest Studies and eligible Collection administrators (including the local Protocol isolated-analyst check). Its existing SQL authorization remains authoritative; a returned non-admin or archived workspace, denial, error, missing data or invalid source falls back to ordinary Collection. The full read is server-side only. Only label arrays and the current source descriptor reach the Collection client. No service role or new RPC.
- Compare the saved draft with its base committed version using canonical JSON; equal content is labeled committed, otherwise saved draft. If no draft exists, use highest committed version. Do not fill removed fields from older versions. No persisted provenance or historical traceability claim.
- No database changes, new dependency, AI invocation, research unit registry or Research Unit Lifecycle work. Existing 50 migrations remain unchanged. Full workspace retrieval costs more than a narrow SQL projection; revisit only if measured performance warrants it.

## Original acceptance plan

Local launcher checks exact baseline, file hashes, clean/scope-limited tree, Node 24, Development build environment, full Vitest suite, ESLint, Next build and TypeScript. Commit only after all checks pass. No remote push, database writes or deployment by the launcher. If a validation fails, retain the candidate for diagnosis; use `-Resume` only if all applied files are unchanged. Do not repeat v55 concurrent SQL or Production acceptance.

Hosted Development only: protected Preview targeting `kfrfemqoalzxwzecyjjf`. Use synthetic Studies, never real participant data. Two focused scenarios:

1. Committed Protocol with one unit type, occasion and instrument: verify the same fields/selector layout, unit default and reset, occasion blank until selection, new instrument title initialized with the ordinary blank item, no write on open/selection. Explicitly register a synthetic unit, create an occasion and save a draft. Resume the draft and check its title remains unchanged.
2. Changed saved draft with multiple labels: verify draft source label, blank unit type and instrument title, selection and manual override, preservation on component refresh, no unintended writes. Check existing instrument revision remains unchanged. Empty recommendation state and denied access are covered in application tests; capture a focused empty-state screenshot if convenient.

Confirm no migrations added; no DB migration application or schema changes required. Verify existing Development migration state if releasing, without reopening prior acceptance. Production remains separately authorized. Do not modify BlindStats DevTools from this conversation.

Authoring verification: strict TypeScript compile of the mapping module and its dependencies and independent Node assertions; full project tests/ESLint/Next build and PowerShell execution remain operator checks. Authoring runtime lacks Node 24 and the dependency cache is incomplete.

## Final release record


Accepted application source: f50df034b56930f2b73c8aa903d775573453a6c4.
Production dpl_TUy5XU7Zcs8GZGzRL52RBJ8J4v1K, Ready; released December 15.
https://blindstats-3r5v2ckwk-blindstats.vercel.app; live https://blindstats.com.
Previous Production dpl_GRTfuRRt9WEV9BCDzVNBmAwqdFo5.
Protected Preview dpl_3x9uoYy7hkUA68AEoUYmnp2vy12x:
https://blindstats-ouw80zvqh-blindstats.vercel.app.
Closed v55 baseline 14fe0a553c5a6223c72e8387dbff1a2dc155b8c4.

Scope: prospective Protocol and Collection integration for research unit type,
occasion label and new instrument title. Consistent editable fields and compact
recommendation selectors in empty, single and multiple states. Single unit type
and new title initialize; occasion selection is explicit. Saved drafts and
committed sources distinguished, researcher edits and existing instruments
preserved. No inferred items, persisted provenance, new registry, dependencies,
AI integration or database changes. See scope above.

Acceptance: 725/725 tests in 92 files, ESLint, TypeScript, local and hosted
builds passed. Two earlier timeouts in unchanged Protocol tests resolved by a
full run with two workers and 15-second timeout; no test source changes.
DevTools v0.6.0 Implementation 04a reported 21/21 hosted checks, eight authorized
persistent operations, synthetic Study archival, zero blocked non-read requests
and no OpenAI calls. Independent archive review: 34/34 scoped source files,
13/13 screenshots reviewed, 19/19 declared evidence hashes verified; committed
Protocol snapshot unchanged. Evidence SHA-256:
 a20bd2fd49bfef1792db0e81e4e7b0b1aa24e10c4af0d4c1059decb9cac40cb0.
Deployment/backend mapping operator supplied; authentication bootstrap precedes
request guard. Restricted roles, changed-prop refresh, instrument publication,
response collection and concurrency not hosted-tested. Instrument preservation
relies on runner assertions; no paired instrument exports. No authenticated
Production workflow test. Owner explicitly authorized release.

Development read-only migration inventory confirmed 50/50; Production 50/50
at v55 closeout, not re-inventoried for migration-free v56. Historical seven
Collection lint warnings from v55; no new lint inventory. Exact archived
Preview source SHA-256 matched Production release archive:
 308dce77d86fb9bd0d2911d48a97946c8a0c0b008b8eff79792e97f8471391f4.
Preview HTTP 302 redirected to vercel.com/sso-api. Production public Supabase
URL verified (nafujgfnylnvmmhpbpot); Development linkage preserved
(kfrfemqoalzxwzecyjjf). Ready live alias and public / and /login HTTP 200.
No database mutations, relinking or Git pushes during release. No redeployment
required. Documentation-only closeout synchronizes main and development by
fast-forward, verifies all four refs, live alias and clean development active.

Next initiative: Research Unit Lifecycle, in a separate conversation. Review
existing Collection registry as a potential Study-level foundation; avoid a
duplicate registry. No architecture decision made in v56. DevTools remains
separately owned; bounded AI-assisted task execution may reduce the effort of
supporting each new task, while retaining deterministic safety boundaries.
