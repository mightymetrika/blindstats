# v59 Implementation 01 — Operational recommendations in Protocol

Development candidate based on 8c4b5b9e099384f0560344a0c8e89c5226c92c35.
The [workspace principle](vision.md#19-one-coordinated-study-workspace) applies in both directions.

## Authoring

In Study design, choose a registered unit type alongside Add research unit.
In Data collection plan, choose a Collection occasion or the latest published
title of an instrument. A choice adds one ordinary, editable entry to the
current draft in memory. The existing Save section and Save draft actions
control persistence. Only choose names suitable for Protocol readers and
exports. A selection copies the name alone. It establishes no historical
intent, identity link, parent rule, measurement plan, version or timing.

For example, for School, Student, Baseline and Survey already set up during
a pilot, four selections replace four blank additions and four typed labels.
Save actions stay the same. This is an interaction target, not measured time.
Protocol-first work retains the existing editable recommendations. A saved
name can flow back through that path. No new operational records are created
by editing the Protocol. Later renames in either workspace stay independent.

## Scope

The new stable function protocol_collection_names_v1(uuid) requires an active,
managed-at-rest Study, Collection administration and Protocol administrator
access. It returns distinct trimmed labels only. No registry IDs, answers,
instrument items, staff identities or assignments are selected for output.
The server supplies separate authoring props to eligible administrators.
Ordinary editing remains available if suggestions are unavailable. Only
deliberately added and saved entries enter Protocol history and exports.
Names themselves may be sensitive. The interface warns about the wider audience.

Each kind has a deterministic 100-name suggestion window plus an overflow
indicator. Four appear inline, with additional choices under More names.
Invalid or overlength labels are skipped without truncation. Exact trimmed
matches in that record kind are hidden, including unsaved entries. Case is
preserved. Manual additions remain available under the existing section limit.
No new stored state, dependencies, automatic synchronization or model calls.

## Acceptance

Local checks use the complete application suite, lint, type checking and build.
For Development only, verify the 51 baseline migrations and single pending
20261217030000_protocol_collection_names.sql before applying. Run
tests/sql/protocol-collection-names.sql and related regressions on Development.
Never run these fixtures on Production.

On a protected Preview, use an isolated synthetic Study. Start with Collection
or Research Units. Register two types, create an occasion and publish an
instrument. Verify no persistent writes on opening or selecting. Check local
focus, manual edits, duplicate suppression, cancellation and section save with
unrelated unsaved work. Reload, compare authorized exports, verify committed
history is unchanged and check forward recommendations. Confirm no extra
registrations, occasions or publications. Check restricted roles where feasible,
record coverage gaps and archive the fixture. DevTools remains separately owned.
