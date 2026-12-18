# Research Unit Planning and Phase Tracking

## v61 Implementation 01a | Released December 18, 2026

The Study creator can plan across existing registered units, adjust exceptions,
record actual dates and compare progress without a separate tracking sheet.
The Collection unit ID and its existing parent link remain authoritative.
Opening the workspace, filtering, selecting, previewing and cancelling are read-only.

### Plan together and adjust individually

1. In Research units, select one unit or select multiple units from the registry.
   Type and direct-parent filters help find units. Only explicitly selected units
   receive plans. Parent membership never assigns a phase.
2. Choose applicable named phases from the latest committed, specified Protocol
   design. Add all when appropriate. A fixed duration or a stated default fills
   the editor. A range by itself leaves the duration undecided. Timing prose
   stays in Protocol. Dates and duration can be omitted.
3. Without a committed phase, add a reusable Study phase. Saving its first plan
   creates the definition. The name and any defined time unit are fixed.
   Only designate a duration as reusable when it applies beyond this selection.
   Use neutral names and avoid sensitive facts in labels or reasons.
4. Review dates before applying. Each entered date applies to all selected units.
   For whole days and weeks the suggested last day counts the start as day one.
   Accept it explicitly or supply a different date. No rounding, sequencing,
   calendar-month conversion or automatic end date is assumed.
5. Edit exceptions on each unit. A duration outside the committed specification
   raises a review message. It does not amend Protocol or adjudicate a deviation.
   Dates and duration are independent. A discrepancy between these fields is
   possible. A saved plan retains its original version after an amendment.

One application is atomic and supports up to 50 units, 100 phases and 500
unit-phase combinations, subject to payload and Collection allowance limits.
Each unit has one occurrence per source phase ID, even across amendments.
Reapplying skips existing and removed plans. A new Protocol ID or separately
created Study phase is a distinct definition even if the names match.
There are at most 100 local definitions per Study. Repeated cycles and editing
shared definitions are outside this increment.

### Record what happened

Enter actual calendar dates separately. The server rejects future actual dates
using the UTC day, an end before a start and an actual end without a start.
Correcting or clearing an existing actual date requires a reason. Removing an
unstarted plan or restoring a removed one also requires a reason. Each change
appends a revision. History shows changes and recording times. A stale edit
requires review. A planned date passing never records an event.

The overview counts distinct units with plans, starts without ends and recorded
ends across the Study. Categories can overlap. Choose a saved phase and source
version for row-level comparisons. Search and filter to narrow the registry.
Collection task activity remains separate. No count establishes enrollment,
participation, withdrawal, eligibility, missingness or analysis inclusion.

### Access and data boundaries

Phase details, filters, counts and history require the original Study creator
with both Collection and Protocol administrator access in a managed-storage
Study. Archived Studies are read-only. Other authorized administrators retain
the existing registry view. There is no new analyst or encrypted-Study access.
Timing itself can reveal allocation. This narrow scope does not establish
that every creator is unblinded. Do not use sensitive phase data where creator
blinding must be preserved. Review delegation separately before expanding access.
The phase projection excludes Protocol drafts, assignment and outcome data.
Local definitions and revisions consume Collection allowance.

### Release and evidence

- Accepted application `829f70b58e9a345448dd6666459696fa3d0f340a` on parent `8239290b0ec194dfd20a9e8400f404e6229bb757`.
- Protected Preview `dpl_3raxzFJUkgyuM7NJrUYUdZGkRang` at https://blindstats-n7uuurcy5-blindstats.vercel.app.
- Production `dpl_3TNiQaWCxCoRnZbBSJFCbnYfkSnu` at https://blindstats-ecb3xq5sd-blindstats.vercel.app, verified Ready on https://blindstats.com. Public requests to /, /login and /policies returned HTTP 200. Authenticated workflows were exercised on Preview only.
- The release applied only `20261218010000_unit_phase_planning.sql` and `20261218020000_type_unit_phase_seen_array.sql`. The latter explicitly types the duplicate-check array and cleared the new lint warning. Retain both in order.
- Development `kfrfemqoalzxwzecyjjf` and Production `nafujgfnylnvmmhpbpot` reached 55/55. Checks covered nine phase functions, access grants, two RLS tables with immutability triggers and the unchanged Protocol validator. Seven historical Collection lint warnings remain.
- Windows passed 867/867 tests in 104 files, type checking, lint and build. Development passed 7/7 rollback suites and 20 duration probes.

The creator workflow passed 15/15 reviewed steps across two Edge sessions.
An initial DevTools permission assumption interrupted verification after
Study creation. The second session reconciled that same fixture before
continuing. No creation replay or paid model call was recorded.

One application created six plans for two children while excluding their
parent. A planned six-day Observation for A left B unresolved. Reapplication
kept all six without a new revision. Correcting the actual end from January
14 to January 15 preserved both the earlier observation and January 8–13
plan. Both children reused one local Review definition. The archived fixture
retained eight plans and twelve revisions. Protocol exports stayed identical
from commitment through archival. Nine filter results and three reloads
matched expectations. Shared phase names and durations required no retyping
for B. No elapsed-time or comprehension claim is supported.

Independent review checked 426 source fingerprints, 70 evidence hashes,
seven prior-session hashes and 16 screenshots. The exercise involved a
single creator with managed storage. Restricted roles, encrypted Studies,
concurrency, scale, repeated cycles and amendments were outside hosted
coverage. Preview backend mapping relied on operator verification.

SHA-256 references

- Accepted Git archive `18b4d19f57c6dbf8e23bbba47c5dbdc89e6f474e0e2ecefc65efc3a7a040e9c9`
- Original hosted evidence `25b0ebc7a2d4a64ad56376843d374db7db7d6a6686870bdf58c1c9270bbfa229`
- Prior session `50cad4e5c280e8cdce48d95d0585f2dacdd8032913a016a29fa3a65ddee76a5e`

### Proposed v62 completion criteria

In comparison.png, Search shrank to about 47 pixels and Saved phase clipped
the selected entry. Wrap filters across responsive rows, give Search usable
width and show the full selected phase, version and entry beside results.
Check narrow and wide layouts with long, similar names. Preserve filter
semantics, focus and Study-wide denominators.

Connect planned assessment timing to authorized Collection tasks without
copying responses or inferring missingness. Include a usable progress report
and export. Recheck indirect disclosure through counts, dates and exports.
Stop this first initiative when researchers can plan, record and review
unit progress without maintaining a parallel schedule.
