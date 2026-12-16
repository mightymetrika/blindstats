# v58 Implementation 01 — Research Unit Foundation and Collection Continuity

Candidate against authoritative v57 documentation closeout `673424f6e8c9681b7c6fc711485a386365d8c05e`. Not yet accepted or deployed.

## Researcher experience

Study administrators can open **Research units** from the Study page. This is the initial lifecycle workspace, not a new independent registry. The overview reports Study-wide registered units, scheduled Collection assessments and assessments with at least one recorded response. All unit types are counted; these are not participant-enrollment totals. A corrected response does not increase the recorded assessment count.

Search matches pseudonymous research ID or unit type, case insensitively and literally. Filter by assessment activity (all, no assessments scheduled, at least one unrecorded, all scheduled responses recorded). A selected unit can be inspected independently of the current registry page/filter, including parent identity and paginated Collection task activity. Open task uses the existing Collection task screen, including its usual pinned instrument version and response workflow. No scheduled dates, actual assessment dates, or participation status are inferred. The existing Collection task creation timestamp is not an assessment date.

The registration form is shared with Collection, including optional Protocol unit type recommendations, single compatible default and explicit parent selection. Both forms call the same existing registration RPC. Existing UUIDs, unique identifiers, immutability, quota accounting and Collection behavior are preserved. No mandatory Protocol or enrollment steps. A successful registration resets the search and opens the registered unit, including idempotent retries.

## Data and authorization

One additive migration creates `public.research_units_overview_v1(uuid,text,text,integer,uuid,integer)`. No table, stored event, trigger, or additional registration mechanism is introduced. The RPC is stable, security definer with empty search path, granted only to authenticated. It requires the existing Collection management capabilities, membership and the established Protocol administrator access classification (including isolated analyst restriction), plus managed-at-rest protection. Archived Studies can be read; the existing registration RPC refuses archived writes. Recipient-only encrypted Studies cannot open this workspace. Existing Collection permission semantics are not widened or changed.

Projection is limited to registry metadata, parent identities, registration and task creation timestamps, task labels/version, and latest revision number. No answers, correction reasons, actor IDs, allocations, strata or enrollment decisions are projected. Opening the linked Collection task intentionally enters the existing authorized response workflow. No standalone assignment identity matching, lifecycle status inference or analysis inclusion is added.

Study-wide totals and matching count are computed in the database, independent of the 50-row list page. Task counts use existence of response revisions, not the number of revisions. The selected unit and task lookup remain Study-scoped. Offset pagination is not a historical snapshot: concurrent registrations can change subsequent pages. No new dependency or visualization library is added.

## Acceptance gates

1. Local: exact baseline and normalized source hashes, changed-file allowlist, complete existing/new Vitest suite (`--maxWorkers=2`), lint, TypeScript and local Next build. Historical seven Collection schema lint warnings may remain; investigate new warnings/errors.
2. Development only: confirm linked project `kfrfemqoalzxwzecyjjf`, 50/50 baseline inventory before adding migration, then 51/51 after approved migration. Run `tests/sql/research-units-foundation.sql` and existing Collection foundation, standalone, exact export, AI continuity, randomization and relevant Study activity regressions. The new SQL fixture rolls back synthetic rows, including the usage changes. Test mixed access, protection, pagination and corrected responses. Never run fixture SQL in Production.
3. Protected Preview of exact accepted candidate: use DevTools from its separate repository if supported; otherwise use a minimal authorized browser fallback. Provision only a synthetic Development Study. Verify empty state, register parent and child with explicit parent, verify shared UUID in Collection, register in Collection and observe in Research units, set up and record/correct a synthetic task, confirm counts and direct task link, search/filter, read-only archive, unauthorized access and no scientific writes on opening/filtering. Preserve screenshot evidence and archive the fixture after acceptance when authorized.
4. Review any findings before commit/push/release. Verify GitHub identity `mightymetrika` before remote mutations. Production `nafujgfnylnvmmhpbpot` is explicitly excluded from this checkpoint. Never deploy without separate approval.

## Deferred design

Lifecycle phase/event configuration, Protocol-assisted phase recommendations, planned versus actual dates, cohort membership beyond existing parent relationships, enrollment/consent workflows, assignment continuity, bulk workflows, and coordinated dashboard visualizations are subsequent increments. No D3 or other charting dependency has been selected for future work; select the technology based on the actual visualization needs.
