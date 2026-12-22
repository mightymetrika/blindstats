# blindstats Product and Technical Vision

- **Project:** blindstats
- **Status:** current pre-release product/technical direction
- **Updated:** 2026-10-05

## 1. Purpose

blindstats is open-source research software for auditable analyst blinding.

Its immediate purpose is to help research teams separate statistical analysis
decisions from knowledge of substantively meaningful study labels while creating
a durable, inspectable record of the workflow.

The current scientific sequence is:

> **Plan → blind → analyze while blinded → lock when required or desired →
> request → authorize → unblind → document**

The first public milestone is a researcher-feedback / research-preview release.

Broader research-management functionality should be added only after this core
workflow is useful, understandable, and reliable in real research practice.

## 2. The problem

Applied statistical analysis frequently involves legitimate choices, including:

- model specification;
- transformations;
- handling of unusual observations;
- sensitivity analyses;
- subgroup analyses;
- variable selection;
- table and figure construction; and
- decisions about which findings to emphasize.

When analysts know the substantive identities of treatment groups, comparison
groups, hypotheses, outcomes, or other important study labels, those choices can
be influenced by whether they produce favorable or unfavorable findings.

Analyst blinding cannot remove all researcher judgment and is not a substitute
for appropriate study design, preregistration when relevant, transparent
reporting, replication, or other research-integrity practices.

It can help separate some analysis decisions from knowledge of their substantive
consequences.

## 3. Product thesis

A useful analyst-blinding system needs more than renamed labels.

It should help research teams answer questions such as:

- What information was intended to be protected?
- How was it blinded?
- Which artifact represented the blinded data?
- Was an AnalysisLock required?
- If a lock was used, which exact analysis artifact was declared before
  unblinding?
- Who requested unblinding?
- Who authorized it?
- Under what policy?
- When was authorized completion registered?
- What mapping was ultimately released locally?

The resulting Audit history is a core product output.

blindstats is therefore not only a transformation utility.

It combines:

- browser-local artifact operations;
- persistent Study/workflow state;
- exact artifact identity;
- capability-based authorization;
- explicit request/authorization separation; and
- durable audit evidence.

## 4. Current product architecture

### 4.1 Study is the durable container

A **Study** is the durable research and collaboration workspace.

A **workflow** is a specific research process operating inside a Study.

Blinding is the first implemented research-specific workflow.

Current product hierarchy:

```text
Studies
  └── Study
        └── Research workflows
              └── Blinding
```

The current application effectively supports one Blinding workflow per Study.

The longer-term direction is closer to a modular Research Management System (RMS)
than to a single-purpose file utility, but that expansion is intentionally
deferred until field feedback supports it.

### 4.2 Two-layer architecture

The current application combines two layers.

**Browser-local artifact operations**

- parse and transform source CSV;
- create the blinded dataset;
- generate/hash artifact bytes;
- encrypt/decrypt the mapping;
- create AnalysisLock receipts when used;
- create the final unblinding receipt.

**Persistent server-backed governance**

- authenticate users;
- maintain Studies and memberships;
- enforce Study-scoped capabilities;
- preserve immutable Blinding plan v1;
- maintain workflow state;
- register exact public receipts;
- register exact AnalysisLock receipts;
- record unblinding requests;
- enforce authorization policy;
- register safe completion metadata; and
- provide durable Audit history with database timestamps.

This architecture deliberately avoids requiring blindstats to take custody of
substantive research-file contents.

## 5. Current Blinding workflow

### 5.1 Plan

During `setup`, the Study defines:

- one protection target;
- optional rationale;
- whether an AnalysisLock is required; and
- whether authorization is independent or permits self-authorization.

The application recommends:

- requiring an AnalysisLock; and
- independent authorization.

Weaker settings are permitted after explicit acknowledgment.

Activation creates immutable Plan v1.

For independent authorization, activation requires a genuine two-actor
configuration.

### 5.2 Blind

A Study member with the appropriate capability selects a local UTF-8 CSV and one
categorical column.

The browser creates:

- blinded CSV;
- public blinding receipt; and
- unblinding secret.

The exact public receipt and safe metadata are registered persistently.

The source/blinded file contents, plaintext mapping, and plaintext secret are not
persisted.

Successful registration moves:

```text
setup -> blinded
```

### 5.3 Analyze while blinded

The substantive analysis is performed outside blindstats.

The blinded analyst works with the blinded dataset and their normal research
software.

### 5.4 AnalysisLock when required or desired

An AnalysisLock identifies one exact local analysis artifact by SHA-256 and byte
length under the exact public receipt.

The lock receipt can be registered persistently without uploading the substantive
analysis file.

Multiple AnalysisLocks may exist.

The Plan determines whether a lock is required before an unblinding request.

### 5.5 Request

The unblinding request is a durable event.

It is bound to:

- active Plan;
- registered transformation;
- requester; and
- selected AnalysisLock when one is supplied/required.

Request does not equal authorization.

### 5.6 Authorize

Authorization is a separate durable event.

Under independent policy, a different authenticated Study member must authorize.

Under self-authorization, the requester may authorize only when the Plan permits
it and capability requirements are satisfied.

Successful authorization moves:

```text
blinded -> unblinding_authorized
```

Authorization does not itself release the mapping.

### 5.7 Unblind locally and document

After authorization, the intended recipient obtains the saved unblinding secret
outside blindstats and selects it locally.

The browser authenticates/decrypts the sealed mapping and creates the final
unblinding receipt.

When the request used an AnalysisLock, the receipt includes the lock and analysis
artifact identities.

When the Plan permitted no lock and none was selected, those fields remain
explicitly null rather than being invented.

The user saves the final receipt and registers safe completion metadata.

Successful registration moves:

```text
unblinding_authorized -> unblinded
```

The plaintext secret, released mapping, and final readable receipt are not
persisted by blindstats.

## 6. Current persistent states and events

Workflow states:

```text
setup
  ↓
blinded
  ↓
unblinding_authorized
  ↓
unblinded
```

Important durable events/artifacts include:

- Plan activation;
- blinding transformation registration;
- zero or more AnalysisLocks;
- unblinding request;
- unblinding authorization; and
- unblinding completion.

An AnalysisLock is not a universal workflow state.

The governing distinction remains:

> **Request ≠ authorization ≠ exposure**

## 7. Current custody boundary

### Persisted by blindstats

- authenticated user and Study records;
- Study membership and capabilities;
- Plan draft and immutable Plan v1;
- workflow state;
- exact public blinding receipt;
- safe transformation metadata/hashes;
- exact AnalysisLock receipt and safe lock metadata when used;
- unblinding request;
- unblinding authorization;
- safe completion metadata;
- database registration timestamps.

### Browser-local or external

- source dataset contents;
- blinded dataset contents;
- substantive analysis artifact contents;
- plaintext unblinding secret;
- plaintext original-to-neutral mapping;
- final readable unblinding receipt.

This is a deliberate product boundary, not an accidental absence of storage.

## 8. What blindstats currently establishes

For actions completed through the application, blindstats can establish durable
relationships among:

- Study;
- active immutable Plan;
- transformation;
- exact registered receipt identities;
- AnalysisLock when used;
- request;
- authorization; and
- completion.

It can also provide database-generated registration chronology for those persistent
events.

blindstats does **not** prove:

- that nobody learned protected information outside the application;
- that the blinded dataset was the only data used;
- that a locked artifact was the only analysis performed;
- that an external handoff was secure;
- that the unblinding secret was never copied; or
- that a methodological choice was scientifically appropriate merely because it
  was enforced.

The product provides auditable workflow evidence rather than certification of
researcher behavior.

## 9. Product direction: Study as an RMS container

The current Study abstraction is intentionally broader than the Blinding
workflow.

A plausible long-term direction is a modular Research Management System in which
additional research-integrity or coordination workflows operate inside the same
Study.

Possible future modules might include:

- preregistration/freeze workflows;
- randomization/allocation;
- study documentation;
- other research-governance tools.

These are examples, not commitments.

The near-term product goal is to learn from researchers before choosing which
modules deserve implementation.

## 10. Near-term release path

The core Blinding workflow is substantially feature-complete for the first
researcher-feedback release.

The remaining near-term work is:

1. finish technical documentation refresh;
2. perform deployment hardening;
3. configure production authentication/redirect behavior;
4. deploy a research-preview environment;
5. perform a focused production smoke test, including a meaningful two-account
   independent workflow;
6. create lightweight researcher-facing walkthrough material; and
7. collect field feedback before expanding the feature set.

The product should be described as a **researcher-feedback / research-preview**
release.

It should not yet be described as production-hardened infrastructure for
sensitive, confidential, regulated, or client research.

## 11. Questions for field feedback

The first release should help answer:

- Is the workflow understandable without extensive explanation?
- Does the custodian/analyst separation match real research practice?
- Does the AnalysisLock concept make sense?
- Does allowing a documented no-lock Plan serve legitimate workflows?
- Are the warnings useful or distracting?
- Are external blinded-dataset handoffs awkward?
- Are external secret handoffs awkward?
- Would temporary in-app handoff materially improve usability?
- What prevents adoption?
- Which additional Study workflows would be most valuable?
- Is the broader RMS direction useful to researchers?

## 12. Ephemeral handoff as a possible post-feedback feature

One potential future feature is an ephemeral in-app handoff layer for objects such
as:

- blinded dataset; or
- post-authorization unblinding secret.

A plausible design could include:

- authenticated intended recipient;
- short expiration;
- delete after successful claim/download;
- expiration cleanup backstop; and
- retained safe audit metadata only.

If pursued, existing Supabase infrastructure is a more natural first candidate
than adding a separate database solely for handoff.

A stronger version could use browser-side recipient encryption so temporary
storage receives ciphertext only.

This feature is deferred until field testing establishes whether external transfer
is a real usability barrier and what custody/security model researchers would
accept.

## 13. Security, privacy, and open-source principles

Security and privacy are product constraints, not post hoc implementation details.

Development should continue to favor:

- least-privilege access;
- explicit authorization;
- private handling of substantive files;
- cryptographically appropriate secret handling;
- clear state transitions;
- exact artifact identity;
- durable registration records;
- careful logs that avoid protected values;
- explicit claim boundaries; and
- minimal infrastructure consistent with the actual requirement.

Open-source development is part of the trust strategy because it enables scrutiny
from researchers, statisticians, security practitioners, privacy practitioners,
and software engineers.

Open source is not a security control by itself.

Suitability for sensitive or regulated research depends on architecture,
deployment, governance, institutional requirements, and operational practices.

## 14. AI boundary

Generative AI may eventually assist with optional educational or administrative
tasks.

Integrity-critical operations should remain deterministic and inspectable.

AI should not be required to:

- generate cryptographic randomness;
- compute artifact hashes;
- authorize unblinding;
- decide access control;
- establish artifact identity; or
- determine whether a protected mapping may be released.

## 15. Deliberately deferred for the first release

Do not add these merely because they fit the long-term vision:

- Teams / Organizations hierarchy;
- multiple transformed variables;
- multiple protection targets;
- simultaneous multiple active Blinding workflows per Study;
- broad role-editor UI;
- billing;
- general cloud research-file storage;
- long-term server custody of substantive research data;
- server storage of plaintext mapping;
- in-app plaintext secret storage;
- encrypted in-app secret transfer before field evidence;
- generic exposure ledger;
- Plan amendment UI beyond v1;
- emergency/partial unblinding;
- multi-party/quorum authorization;
- arbitrary R/Python execution;
- electronic data capture;
- comprehensive project management;
- preregistration, randomization, or other RMS modules without user evidence.

These are deferred rather than permanently prohibited.

## 16. Current technical foundation

The current application uses:

- Next.js;
- React;
- TypeScript;
- Tailwind CSS;
- Supabase PostgreSQL;
- Supabase Auth;
- Supabase Row Level Security and PostgreSQL functions/RPCs;
- Papa Parse;
- Web Crypto; and
- Vitest/Testing Library.

No ORM is currently used.

The current validation baseline is:

```text
Test files: 20 passed
Tests:      117 passed
Lint:       clean
Build:      clean
DB lint:    no schema errors
```

## 17. Success criterion for the current phase

The current phase succeeds if researchers can use and understand one complete,
auditable Blinding workflow and provide actionable feedback about:

- scientific fit;
- governance fit;
- usability;
- handoff/custody friction; and
- which Study-level modules would create additional value.

The immediate direction is therefore:

> **stabilize → document → harden deployment → field test → learn → expand only
> where evidence supports expansion**

## 18. Research Protocol and reusable methodological capabilities (v53 direction)

BlindStats is evolving into an open-source Research Management System. The
Research Protocol is an optional Study-level coordinating layer, not an enforced
sequence of operational activities. Distinguish intended research, observed
research and documented deviations; preserve immutable commitments, timing and
provenance. Partial specification is valuable. Methodological changes and
exploration are legitimate when transparently documented. A protocol does not
certify compliance or scientific quality.

Overall study design and reusable methodological machinery are independent.
Randomized trials, single-group designs, regression discontinuity, other QEDs,
single-case designs, qualitative and other research may combine capabilities in
unexpected ways. For example, randomizing participants to data collectors in a
single-group study does not make it an RCT. Future design-specific workflows
should reuse rather than duplicate existing operations. Future AI assistance
should propose useful combinations without forcing researchers into design
categories; researchers retain methodological decisions.

Whenever a new research module is introduced, consider how its planned
configuration, authoritative operational records and relevant historical
milestones should integrate with the Research Protocol. Preserve prospective
specification, historical integrity, researcher autonomy and authorization
boundaries. Do not silently turn actual conduct into a previously committed plan.
See `docs/protocol-v53.md` for the initial implementation candidate; the earlier
sections describe historical product stages, not restrictions on this direction.

### Extensible research specification

Research intentions combine optional typed, repeatable entities, stable internal
references, narrative and researcher-defined fields. Notes preserve nuance and
exceptions for future intelligent assistance. Standard fields may support
reviewable defaults and contextual consistency warnings; custom labels alone do
not establish scientific semantics. Structural validity and authorization are
enforced independently of methodological judgment. Preserve committed content
and schema versions, and render deterministic reports from selected snapshots.
Study design and reusable methodological operations remain independent.

## 19. One coordinated Study workspace

Agreed December 16, 2026. Apply this principle to new modules and changes to
existing workflows. A researcher who has supplied a fact once should be able
to reuse it wherever its meaning, permissions and timing allow. A researcher
may start with a Protocol, start with operational work or alternate between
them. Keep each workflow usable on its own.

### Decide what can travel

- **Shared definitions.** Reuse the same record and stable identity when two
  views describe the same thing. Research Units and Collection already share
  one registry. A matching label alone cannot establish identity.
- **Plans and commitments.** Use compatible structured information in existing
  editable controls. Keep the source and version clear. Preserve unsaved
  edits, saved drafts and committed snapshots. A change to a commitment uses
  the existing amendment process and retains the earlier version.
- **Operational evidence.** Show what was actually recorded. An authorized
  researcher may choose to reuse a definition in a working draft after work
  has begun. Preserve when it was added and the original operational history.
  Later documentation cannot establish prior intent.

### Minimize the work of staying aligned

Prefer a shared view when possible. For separate records, offer useful
defaults or choices at the point of entry. Use deterministic mappings when
the meaning is clear. If values differ, show the relevant difference beside
the editable field and let the researcher keep their value. Do not silently
propagate edits, create duplicate records on repeated use or require a
separate synchronization task. Avoid extra confirmation for ordinary edits.
Keep consequential decisions explicit.

Check access to the source and what the destination's readers may see,
including exports and history. Preserve Study boundaries, analyst isolation,
blinding, storage protections and archived read-only behavior. Do not reveal
restricted values through suggestions, counts or warnings. Opening, searching
or previewing must not create persistent records.

### Acceptance questions for each proposed integration

1. Walk through both starting orders. What can the researcher now omit?
   Record a concrete before-and-after example, including any new clicks,
   confirmations or reconciliation work. If neither effort nor a specific
   error risk improves, leave the workflows independent.
2. Show that an existing Study still works with no source data, inaccessible
   data, multiple candidates and conflicting edits. Reuse must be optional.
3. Verify that revisiting the workflow preserves edits, creates no duplicates
   and leaves prior commitments and operational evidence intact. Check the
   relevant permissions from both sides, including downstream readers.

Use these questions during design and focused acceptance. Researchers should
never have to complete a checklist to use the feature. See the
[Research Units review examples](research-units-v58.md#v59-information-flow-review).

## 20. Protocol first, flexible execution

Encourage prospective planning by making later work easier. A formal
Protocol remains optional. Prefer structured values where the next workflow
can use them. Keep explanatory text for rationale, sources and exceptions.
Offer an appropriate choice of types for custom information. Constrain types
where calculations or consistent interpretation require it.

- **From Protocol to operations**, offer compatible starting values,
  autocomplete and defaults with their source. Preserve local edits.
  A permissible range alone supplies no individual default.
- **From operations to Protocol**, offer deliberate reuse and, where
  comparisons are reliable, flag differences for authorized review.
  A difference may be expected individual variation. Never automatically
  classify a deviation or rewrite the plan. A recurring change may prompt a
  proposed draft amendment. Preserve the original commitment, the reason,
  the later commitment and the operational record separately.
- **Before disclosure**, check role, Study scope, allocation reveal authority,
  blinding and decisions that should precede outcome access. Review indirect
  clues in labels, timing, filters, counts, exports and even discrepancy
  messages. Enforce restrictions before sending data to a viewer. Permission
  to schedule a unit alone does not justify showing assignments or outcomes.

For each increment, identify both an action saved and an inference the
system must avoid. These are design criteria. Automated comparison and
amendment assistance remain prospective.

## 21. Evidence-based visual acceptance and scope discipline

Agreed during v62 (December 2026). Maintain accepted design continuity.
Change only the controls or behavior needed for the specific increment.
Preserve previously approved neighboring workflows, layouts and styling.
An unrelated observation is a separate decision, not permission for a
general redesign. Escalate material confidentiality and integrity concerns.

For substantive UI changes, use DevTools to capture synthetic task states,
including relevant narrow and wide views and representative long labels.
Collect focused before/after evidence, measured control reach and layout
where useful, and task outcomes. Ask independent reviewers to inspect the
actual images using neutral tasks before sharing implementation opinions
or functional verdicts. A second independent reviewer/model is useful
where practical; absence of one is a stated limit, not a fabricated review.
Keep objective observations distinct from usability judgments. Screenshot
hash verification and functional test success are not visual acceptance.

Record each finding and its researcher consequence, severity, scope,
disposition (fix, defer or reject), reason and verification. Fix material
in-scope problems, check the changed behavior and preserve successful
workflows. Focused retests should not replay completed writes or restore
archived fixtures. Avoid automatic rounds of redesign after material
findings are resolved. DevTools remains a separate repository; consult
its current TASK_AUTHORING.md for supported operations.

The v62 review improved contradictory scheduling feedback, mobile layout,
date labels, phase-link guidance, comparison context and report scope
without changing unrelated approved views. See
[assessment scheduling v62](assessment-scheduling-v62.md) for the evidence,
limitations and decisions. A bounded initial Research Unit Lifecycle
effort can now rest; choose subsequent increments by researcher value
and platform priorities, not by a requirement to fill every conceivable
lifecycle gap.

## 22. Preserve approved functionality

Preserve approved workflows, entry points, integrations, data compatibility,
permissions and availability for eligible users. Get explicit owner approval
before removing, hiding, disabling or materially restricting a capability or
weakening tests that protect it. Implementation difficulty, time pressure and
automation limitations do not grant that approval. Keep authorization, privacy,
scientific integrity and cost controls intact. Surface conflicts to the owner.

For each affected capability, compare the accepted baseline and candidate.
Check the eligible path and the appropriate unavailable or unauthorized path.
Distinguish missing code, role restrictions, configuration, expired prerequisites
and untested behavior. Record changes, evidence gaps and authorized exceptions
in the release handoff. Review changes to preservation tests independently.

Use local browser rehearsals for interaction and responsive checks. Label
simulated dependencies. Reserve hosted evidence for actual persistence, roles,
deployment integration and artifact delivery. Reconcile uncertain effects
before resuming. Keep model suggestions separate from authority to act.
