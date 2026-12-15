# BlindStats v56 — Protocol and Collection integration

Implementation 01 candidate. Baseline `14fe0a553c5a6223c72e8387dbff1a2dc155b8c4` (closed v55). Not accepted or released.

## Scope and design continuity

- Preserve the existing editable unit type, occasion label and instrument title fields. New-entry forms use the same compact native recommendation selector for zero, one or multiple compatible names. Empty selectors are disabled and neutral; they do not distinguish missing from inaccessible Protocols. No new mandatory confirmation or import action.
- Map only `design.unit.name` to unit type (80 UTF-16 code units), `collection.occasion.name` to occasion label (120), and `collection.instrument.name` to new instrument title (200). Trim, reject control characters and overlength/empty names, deduplicate exact names in authoring order. No narrative parsing, IDs, scoring, instrument items or scheduling inference.
- Exactly one unit type initializes the field on mount and after successful registration. Exactly one new instrument title initializes the new editor only. Occasions always start blank and reset blank. Multiple choices never initialize a field. All choices are editable, and selecting a recommendation never writes a record. Existing editor state is not synchronized from changed props.
- A resumed draft or published revision receives no title assistance. A newly opened instrument editor keeps its recommendation control during that editing session, including after a save; on later resumption the ordinary editor is used. Existing AI, imports, saved definitions, and publication paths are unchanged.
- Existing authenticated `protocol_get_v1` is called only for active managed-at-rest Studies and eligible Collection administrators (including the local Protocol isolated-analyst check). Its existing SQL authorization remains authoritative; a returned non-admin or archived workspace, denial, error, missing data or invalid source falls back to ordinary Collection. The full read is server-side only. Only label arrays and the current source descriptor reach the Collection client. No service role or new RPC.
- Compare the saved draft with its base committed version using canonical JSON; equal content is labeled committed, otherwise saved draft. If no draft exists, use highest committed version. Do not fill removed fields from older versions. No persisted provenance or historical traceability claim.
- No database changes, new dependency, AI invocation, research unit registry or Research Unit Lifecycle work. Existing 50 migrations remain unchanged. Full workspace retrieval costs more than a narrow SQL projection; revisit only if measured performance warrants it.

## Acceptance

Local launcher checks exact baseline, file hashes, clean/scope-limited tree, Node 24, Development build environment, full Vitest suite, ESLint, Next build and TypeScript. Commit only after all checks pass. No remote push, database writes or deployment by the launcher. If a validation fails, retain the candidate for diagnosis; use `-Resume` only if all applied files are unchanged. Do not repeat v55 concurrent SQL or Production acceptance.

Hosted Development only: protected Preview targeting `kfrfemqoalzxwzecyjjf`. Use synthetic Studies, never real participant data. Two focused scenarios:

1. Committed Protocol with one unit type, occasion and instrument: verify the same fields/selector layout, unit default and reset, occasion blank until selection, new instrument title initialized with the ordinary blank item, no write on open/selection. Explicitly register a synthetic unit, create an occasion and save a draft. Resume the draft and check its title remains unchanged.
2. Changed saved draft with multiple labels: verify draft source label, blank unit type and instrument title, selection and manual override, preservation on component refresh, no unintended writes. Check existing instrument revision remains unchanged. Empty recommendation state and denied access are covered in application tests; capture a focused empty-state screenshot if convenient.

Confirm no migrations added; no DB migration application or schema changes required. Verify existing Development migration state if releasing, without reopening prior acceptance. Production remains separately authorized. Do not modify BlindStats DevTools from this conversation.

Authoring verification: strict TypeScript compile of the mapping module and its dependencies and independent Node assertions; full project tests/ESLint/Next build and PowerShell execution remain operator checks. Authoring runtime lacks Node 24 and the dependency cache is incomplete.
