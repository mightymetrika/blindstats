# Research Unit Planning and Phase Tracking

## v61 Implementation 01 candidate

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

### Acceptance and stopping point

- Run application tests, type checking, lint and build locally. Apply the sole
  new migration in Development before using the new overview RPC. Run
  tests/sql/unit-phase-planning.sql and the six prior rollback suites. Verify
  permissions and archived behavior independently of the UI.
- For protected Preview, use the current DevTools task-authoring guidance in
  PROJECT_HANDOFF.txt. Demonstrate two different unit plans from one shared
  application without retyping phase names or fixed values. Leave an unresolved
  range blank, then individualize one unit. Verify no other unit changes.
  Check reapplication, local reuse, history, a correction and saved-phase
  comparison. Independently verify each persistent operation and archival.
  Distinguish tested roles from untested roles. Do not infer elapsed time savings.
- Proposed v62 completes this first effort with planned assessment timing,
  links to authorized Collection task evidence and a useful progress report.
  Stop when a researcher can plan, record and review unit progress across a
  Study without maintaining a parallel schedule. Reassess further expansion
  alongside other platform priorities.
