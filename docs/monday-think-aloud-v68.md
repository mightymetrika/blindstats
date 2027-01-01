# BlindStats | Monday researcher assessment

28 December 2026 · Revision 17 · v69 released 2027-01-01

## v69 Protocol authoring · Production verified

[Acceptance record](acceptance-v69.md) · Application 8fe7f6f35b182df65840b5493b336ee47a8165fa · Deployment dpl_7SCy1maxapUg4F5jEMyP7sU2yPhf

All ten Development operations and four downloads passed. F02 relationships survived reassignment and renaming. F01 closed after seven local shell checks. During delayed refresh, assess keyboard focus after the transition completes. Native 125% zoom remains unconfirmed. No database changes.

## Historical v69 checkpoints

28 December 2026 · Revision 16 · Updated 30 December 2026

## v69 Protocol authoring · Development checkpoint 07

**M-L · F01.** The independent review of 41 matched pairs recommended Development acceptance with two checks. In offline W03 and W09 on 3a2ebed, DevTools reproduced an invisible rejection and dismissal when the lower Save section button sat 12 CSS pixels above the viewport edge. At 390 px only three pixels of the success cue were visible. Focus fell back to the document. A researcher could miss the result and repeat an edit.

**Correction.** The lower action reveals only the clipped part of the existing status or error container. Rejection restores focus to the available retry button. Dismissal returns there too. Success focuses the saved status without adding a Tab stop. Later interaction while waiting takes priority. Both save locations, wording, tag handling, section scope and revision checks remain intact.

**Evidence.** Eight matched offline Chromium pairs covered edge and centered controls, rejection and explicit retry at 1280 × 900 and 390 × 844. All corrected outcomes and dismissal controls were visible. Centered results required no additional application scroll. The unrelated edit survived and Secondary appeared once after reopening simulated storage. At 320 px the keyboard dismissal and delayed-response checks passed. A jsdom focus assumption failed in the initial test setup. The installer restored the baseline. After modeling browser focus loss explicitly, regression passed 971/971. Windows passed 132/132 Protocol tests including four new cases, lint, route types, TypeScript and all 456 path checks.

**Boundaries.** On the parent, F02 passed simulated reassignment, rename and historical integrity checks. Edge confirmed sidebar clearance at 100% with a reserved scrollbar. Native 125% zoom and overlay rendering remain inconclusive. No sidebar or duplicate-label changes in 07. Retest the corrected lower controls offline in Windows Edge, then use refreshed pins for separately authorized hosted success, access, persistence and export checks. Screen-reader speech and physical mobile keyboards remain unverified. No live acceptance has run.

## Revision 15 · 30 December 2026

## v69 Protocol authoring · Development checkpoint 05 and 06

**M-M · M08.** With one linked question, the existing name and classification actions appear above the hypothesis name. Researchers can reuse either value independently. The original question wording remains visible. Multiple links do not select a source automatically.

**M-C · M27–28.** Analysis entries show the classifications of directly linked questions and hypotheses. A hypothesis does not implicitly add its question. The researcher can copy tags once into an empty analysis when every source has the same nonempty set and no classification input is pending. Missing, unclassified or conflicting sources prevent copying. An intentional Secondary analysis of a Primary question remains valid. No automatic synchronization or warning was introduced. The comparison takes additional space for each link. It reflects working values, so saving Analysis alone does not save edits to Questions.

**M-O · M23.** The desktop sidebar now reserves 1rem for clearance by extending into the existing column gap. All eleven cards retain their measured dimensions and the editor stays in place. Native scrolling, sticky positioning and the compact selector remain available. The observed inner clearance increased from zero to 16 CSS pixels at the default font size.

**Offline evidence.** Each increment passed 967/967 regression tests and 128/128 focused Windows tests. Both Windows installations verified 456 paths, lint, route type generation and TypeScript. Synthetic Chromium views with compiled CSS covered 33 pairs for 05 and 16 for 06. Keyboard traversal in both directions and wheel scrolling passed. Compact views at 320, 390 and 1023 px matched pixel for pixel. The tall desktop view differed by one RGB level at ten edge pixels.

**Pending.** The browser used a persistent scrollbar. Overlay behavior and 125% zoom were simulated. Verify native Windows scrolling and zoom during acceptance. Review 01a–06 together before planning hosted persistence, permissions, recovery and export checks. Midsection save reach and Project publications remain separate decisions. Evidence stays outside the repository.

## Revision 14 · 30 December 2026

## v69 Protocol authoring · Development checkpoint 03 and 04

**M-B · M16–17, M24, M26.** Opening an empty narrative presents one writing area. Where several topics exist, general prose uses the existing section notes value and exports as Notes. Topic-specific fields remain editable and open automatically for saved topic text. No existing values were merged or reclassified. Showing all topics can take more space. In the 320 px synthetic Population example the initial expanded narrative fell from 504 to 203 px.

**M-D · M25.** Timing and Study phase links remain available without choosing a date rule. Opening scheduling creates no data. Existing schedules expand inside the occasion. The anchor, whole-day offset and single-phase requirements still apply when scheduling. Clearing the rule keeps timing and links. Tests open the optional controls before exercising the original scheduling and recovery paths.

**M-A · M12–15, linking portion.** An existing Design component can be selected or deselected while entering a Research unit, Condition or group, or Study phase. Both ends update the component’s original ID list. No second relationship is stored. The control uses existing checkboxes and leaves other disclosures alone. One component added 56 px per expanded entry at each tested width. Longer lists take more room. Midsection save reach remains open. No change to save placement.

**Offline evidence.** 03 passed 956/956 regression and 117/117 focused Windows tests. 04 passed 961/961 regression and 122/122 focused Windows tests. Each Windows run verified 456 paths, lint, route type generation and TypeScript. Compiled-CSS Chromium comparisons covered 33 pairs per increment at 320, 390 and 1280 px. No horizontal page overflow was observed. The 15 comparisons in 04 with no component or showing the original component or exposure entry matched pixel for pixel. Both entry orders passed a separate synthetic exercise with Participants, Nativity, Secular and three phases.

**Pending.** Save responses were simulated. Independent visual review and hosted DevTools checks of persistence, access, exported records and recovery remain outstanding. Keep evidence outside the repository. M-C and M-M are proposed next. M-O, midsection reach and moving Project publications remain separate decisions.

## Revision 13 · 30 December 2026

## v69 Protocol authoring · Development checkpoint 01a and 02

**M-L · M04, M06–07, M15.** Both Save section buttons include valid typed tags from the selected section. Enter, Add and Clear pending tag remain available. Invalid input retains targeted recovery. Save draft still requires explicit resolution of pending tags. Unrelated edits remain local. Section and draft success use a compact ✓ Saved status with accessible context. Errors and commitment confirmations retain dismissal. Save guidance is shorter and the sensitive-data warning remains. No sticky actions were added.

**M-K · M05.** Section and draft saves omit only untouched, newly opened literature reference rows. Partial references remain. Clearing an edited or saved record requires explicit resolution. Existing validation and link checks remain in force. A failed save preserves the visible inputs.

**Evidence.** Offline 01 passed 950/950. Windows 01 failed one retry assertion while the save was still pending. 01a awaited both React transitions with unchanged application code and passed 111/111 focused tests on Windows. Offline 02 passed 953/953 and Windows passed 114/114 focused tests. Both Windows runs verified 456 paths, lint, route types and TypeScript. The revised assertions cover valid section saves and quiet success in place of the old blocking and dismissal expectations. Draft blocking, rejection recovery and commitment feedback remain tested.

Synthetic Chromium comparisons with compiled CSS covered 12 pairs for 01 and 24 for 02 at 320, 390 and 1280 px. The 02 comparisons showed no page overflow. Minor border rendering differences at 390 px did not change error controls. Persistence and refreshed data were simulated. Hosted acceptance and independent visual review remain outstanding. Keep local pictures and researcher material outside the repository.

M-A through M-D, M-M and M-O remain open. Review repetition and optional scheduling before reconsidering midsection reach. Project publications remains a separate decision.

## v68 release · Revision 12 · 30 December 2026

**Production verified.** [Development acceptance record](acceptance-v68.md) · Application bda04c17590124476730b0c9787a85059061df55 · Deployment dpl_13NAzW7XWpZxouMcHpMZ9VRBkF3a

F01 and V68-01 are closed. The functional campaign remains closed. The 390 px follow-up showed harmless vertical variation of 0.01 px. No further correction is indicated.

Monday guides remaining priorities. Sunday provides comparison only. Protocol editing and moving Project publications remain separate decisions.

## Historical Development checkpoints

28 December 2026 · Revision 11 · Protected Development · v67 baseline
**Monday sets the priorities. Sunday supplies comparison only.** The Study dashboard passed functional acceptance on Preview 01. The owner approved the Implementation 04 Development checkpoint and protected Preview 02 only. Hosted retest and Production are pending separate decisions.

## V68-01 · Studies listing · Implementation 04

**Corrected offline. Hosted visual verification remains open.** This finding concerns the list of Studies, separate from the individual Study dashboard. The listing source predates v68. In two 320 px Edge captures the populated list extended to 366 px against a 305 px client width. The creation form crop excluded the affected cards. Synthetic reproduction confirmed the same 61 px excess with the form open or closed. A long token in a name or description can widen the entire grid and push lifecycle badges off screen.

The existing text wrapper now permits long tokens to wrap. The full card remains clickable. The test covers creation open and closed, both lifecycle states and first use. Compiled-CSS Chromium comparison covered 11 states at 305, 320, 375, 390, 1265 and 1280 px. Document overflow went from 36 of 66 cases to zero. All 18 ordinary and empty page comparisons and all 36 creation-form crops matched pixel for pixel. Full offline suite 948/948. Windows confirmed 40/40 focused tests, lint, route generation, type checking and 455 paths. No new hosted claim.

**Preview 01 evidence** · Application a33024d and DevTools 7494a4b. All nine attempts were verified. The extra W04a prerequisite saved a protection target before analyst assignment, without activating a plan. This corrected an assignment assumption. All 23 round trips passed. F01 passed keyboard navigation, registration, refreshed readiness and shortcut removal. Both synthetic Studies were archived. No unauthorized operations, replays, unresolved attempts or paid AI calls were reported. Five continuations were needed. Keep the DevTools execution lessons separate from product defects.

After authorization, request a focused read-only check through the separate DevTools chat. Verify card containment and full-document width with the populated list and creation form open and closed. Preserve all previous acceptance reservations. Avoid collecting unrelated listing contents. Leave Protocol edits and the Publications move outside this checkpoint.

## v68 dashboard · Implementation 03 · F01

Owner-approved wording implemented offline. Applied locally over 02c. Do not reapply. Only the Study dashboard link and its test file changed. The full phrase is clickable, with “Set up encryption” underlined. Eligibility and destination are unchanged. Offline results include 42/42 focused tests, lint, typecheck, a separate mocked form retry and refresh check, and keyboard navigation at 1280, 390 and 320 px. All 30 comparison renders outside the setup-due state matched 02 pixel for pixel. The refreshed ready state was simulated. Hosted verification remains pending.

**Windows 03 PASS** · PowerShell 5.1, Node 24.19.0. The supplied transcript confirms 452 verified paths, 90 LF variants and zero unresolved. Two files updated over 02c. All 42 focused tests in five files passed in 52.12 seconds, followed by dashboard lint, route generation, TypeScript and final snapshot verification. Evidence in `validation/v68-dashboard/20261228_165137_387`. The 943-test Windows result belongs to 02c. The full suite and build were not repeated on 03. The Development checkpoint covers five cumulative source/test paths and documentation.

BlindStats_v68_Implementation_03_F01.zip SHA-256 `7b0d44939842bbdcb9802c7b3db35eb7fab86ad1c3efd69df7bcdc15797885ba`.

## v68 dashboard · Implementation 02

The owner chose Study settings. It groups Study details, File protection and the authorized Archive or Restore control. Candidate 02 supersedes 01 and applies directly to v67. All 18 comparisons above the settings group or on the creation form were pixel-identical to 01.

Offline candidate prepared from the 452-file v67 export. Three application files and two test files changed. The compact rows retain existing links and status sources. A direct setup link keeps outstanding encryption setup reachable after moving File protection. Protocol and the separate Publications move remain pending.

Baseline 939/939 tests, candidate 943/943. Lint, production build and standalone typecheck passed after route types were generated. Synthetic component captures with compiled CSS cover 30 image pairs. No horizontal page overflow was measured across 40 candidate cases. In a 1280 px lead view with no packages, all seven row actions share the same right edge. Longer package histories still require scrolling. Hosted verification remains pending. The initial rehearsal used PowerShell 7 on Linux.

**Windows application confirmed · 28 December 2026** — Implementation 02 is applied locally. Do not reapply. Launcher 02c used the 02a ZIP, checked Node 24.19.0 via --version and repeated the full suite with one worker and a temporary 20-second test timeout after eight 5-second timeouts in 02b. Windows PowerShell 5.1 verified 452 paths including 90 LF variants, five updated files, 943/943 tests across 117 files (755.75 seconds), lint, route generation, TypeScript and the final snapshot. Evidence at `validation/v68-dashboard/20261228_160507_944`. The Windows run did not repeat the production build. No Git or hosted action included.

**Independent review 02 · PASS with one targeted correction recommended.** All 30 pairs inspected. No release-blocking visual finding. Retain the layout. F01 (medium) concerns analysts overlooking required setup. The reviewer proposed “Set up encryption so the custodian can send files”. Recommend “Set up encryption to receive files” with the original action underlined, shown only when setup is due. Subsequently approved and addressed in 03.

Offline Chromium wording preview at 320, 390 and 1280 px used static rendered markup and existing compiled CSS. The shorter version fit on one line at all widths. Enter reached File protection, then Tab reached Supporting research files and the passphrase input in turn. Completion and cue removal, live access and package destinations remain unverified. Defer package terminology and guidance width to the Blinding discussion and leave archive styling unchanged. Review source is BlindStats_v68_Independent_Usability_Review_02(1).md.

 The standalone BlindStats_v68_Dashboard_Comparison_02.html includes all 60 pictures. BlindStats_v68_Implementation_02.zip SHA-256 `7774d5f6e98652d232607c51ae93f203da78ce69c275dcf72b6a9c7db9183b3e`.

## Current decisions and next discussion

**Agreed dashboard direction · M-I and M-P**
Keep New Study black. Remove “For example” from the Study name placeholder. Retain the Study title, description and lifecycle. Use compact full-width rows with consistent status and action positions. Remove generic module descriptions. Preserve all role-dependent controls, links, protection setup and readiness, including on narrow screens.

1. Study management — Team Dashboard, Research units, Project publications.
2. Study planning — Research protocol.
3. Research workflows — Data collection, Random assignment, Blinding.
4. Study settings — Study details, File protection, then Archive Study or the applicable restore action.

**Near-term follow-up** — Move Project publications into Team Dashboard soon, separately from the initial dashboard work. Preserve access and existing navigation until that move is reviewed. Package history and creation remain separate decisions. No new status calculations were agreed.

**Protocol authoring · M-L and M-A**
Save valid pending tag text with the selected section. Keep Enter and Add. Preserve unsaved values in other sections and show actionable errors for invalid input. Retain the ordinary section actions at top and bottom. Midsection reach remains open. No floating or sticky action bar has been approved.

Before proposing a new interaction, find the nearest equivalent elsewhere in BlindStats. Prefer the established behavior and styling. Reassess scrolling after simplification. A new control should earn its place through a concrete task benefit and visual evidence.

### Working agreement for subsequent chats

Read the current handoff, vision §§19–22 and this decision log first. Investigate existing behavior. Limit changes to the agreed task. Any removal, hiding, disabling or material restriction of approved functionality requires explicit owner approval. Keep original evidence unchanged. Carry decisions into the repository at an authorized documentation checkpoint.

Use proportionate offline checks first. Pair before and after views of the affected area and neighboring interfaces reached through shared code. Match data, role, state and width. Label hosted evidence and offline compiled-CSS renderings separately. Have an independent reviewer inspect images where practical. Report missing comparisons and unexpected changes. Reserve owner review for consequential choices or researcher judgment. A repeat manual pilot is not a routine dependency.

DevTools stays separate. Its UI audit can produce a local side-by-side HTML comparison. The inspected master ZIP path includes comparison JSON and omits that HTML. Verify delivery of the actual pictures. A matched state alone does not establish visual acceptance. Use focused hosted assignments only when authorized and useful. No per-assignment DevTools modifications assumed.

Git operations, database changes, hosted execution, deployments and paid AI calls each require explicit authorization. For Windows execution prefer a checksum-verified PowerShell 5.1 package. No implementation or repository update is authorized by this document.

## What broke down

The researcher had to work out which facts the system already knew, which actions were available and which decisions still mattered. Even experienced use did not resolve that uncertainty. Three moments show why.

- **The system had the action.** The researcher asked for hypothesis-name autofill and unit registration while both were on screen. Adding either again would make the problem worse.
- **The system had the relationship.** After entering Participants, the researcher had to scroll back to the RCT to connect them. Later, the researcher deliberately gave a linked analysis a different classification. The interface makes the mechanical work conspicuous and the scientific difference hard to see.
- **The system had the capability.** Sunday ended before delivery. Monday reached delivery and an unblinded package, yet the researcher still had to wonder whether completing one package unlocked the next. A successful run can conceal that misunderstanding.

**Recommended first design review** — Walk from entering Participants through linking the RCT, saving at the point of work and defining Baseline. Then walk from a generated file to a second package while the first remains blinded. Use these as tests of the design. Neither walk commits a release scope.

## How to read the register

M01–M41 refer to Monday’s embedded images in order, with the adjacent notes. S numbers refer to Sunday’s image filenames, with S23 reused. Priority reflects consequences and repeated effort. P1 merits first review, P2 is material friction, P3 is a preference or bounded polish. IDs stay fixed if priorities change. The decision log governs disposition. The last column describes an observable outcome for a future review.

## P1 | Repeated work, scientific ambiguity and critical actions

| ID | Evidence and diagnosis | Outcome to look for |
|---|---|---|
| M-A | **Link where the fact is entered.** M12–15, S13–15. Recurring. Design owns the links to units, groups and phases. The new item offers no equivalent way back. Saving at section boundaries leaves the middle of a long section out of reach. | Create Participants, Nativity, Secular and three phases after the RCT. Connect each without returning to the top. Edit the same relationship from either end, preserving direction and one stored link. Save from midsection without losing linked edits. Repeat in reverse order. |
| M-B | **Reduce the basic Protocol path.** M04, M16–17, M24–26, S10, S18, S20. Recurring. After entering 100 and a 50/50 rationale, separate prose prompts ask about sample size again. Assignment purpose and Collection repeat the pattern. Extra effort is real even for optional fields. | Enter the rationale once. Offer one optional prose area for the section and additional fields on demand. Preserve prose-only authoring, distinct old fields, exports and historical versions. A simple draft should not require scanning a second copy of the form. |
| M-C | **Make linked classifications comparable.** M27–28, related S9. Newly demonstrated. The researcher deliberately set Secondary on the Card Theme analysis and reported a conflict. The screenshots establish the selection and links. They do not show both source classifications or a committed contradiction. | When a linked source is available, see its classification by the editable analysis value. Reuse when unambiguous. Recognize mixed sources and permit an intentional secondary analysis of a primary question. Never silently synchronize or designate a deviation. |
| M-D | **Separate an occasion from a date rule.** M25, S18. Partial progress. Baseline is already linked. Anchor and offset can both be left blank. The display makes extra work look compulsory. The researcher explicitly declined repetition. | Save Baseline linked to its phase without entering dates. Only ask for anchor and offset when scheduling is chosen. Verify a scheduled example separately. A common name cannot imply day zero, planned versus actual time, or start versus end. |
| M-E | **Make local downloads unmistakable.** M33–35, S33. Partial recovery. The filename is a working download button in source. The private secret has greater visual weight. Monday shows successful copy verification. Missing the local copy still has serious consequences. | A researcher can point to and download each dataset and receipt without reading instructions. Keep the secret visibly separate. Verify saved files before registration. Distinguish receipt retrieval from dataset retrieval after leaving. Preserve delivery recovery. |
| M-F | **Start another package during ongoing work.** M32, M35, M40–41, S33. v67 delivered the capability. Its entry sits below package history on Study, behind a disclosure and three paragraphs plus an acknowledgement. The first package happened to be unblinded when the researcher found it. | From an open, still-blinded package, an authorized lead can find the next action and distinguish it from opening history. Remove the use-case essay from the main path. Review the requested checkbox removal explicitly. Preserve independent mappings, locks, release decisions, history and duplicate prevention. |
| M-G | **Choose assignment IDs reliably.** M31, S25–26. Recurring. A blank roster invites retyping 001 and 002. Enrollment-linked plans already offer eligible roster loading. The image alone cannot tell us whether both IDs were eligible or available to this actor. | Choose authorized IDs or type and add them where permitted. Show the selected list, retain leading zeros, removal and batch paste. Prevent duplicates. Keep enrollment and stratum requirements intact. Registration alone never establishes eligibility, permission or assignment. |
| M-H | **Make responsibility and access intelligible.** M18–22, M32, M36–38, S17, S19, S32. Recurring, with a new question about access before delivery. Membership, planned roles, actual rights and receipt of a particular file are separate. No unauthorized access was demonstrated. | An authorized lead can tell who may do what before sending, reuse an eligible identity and find where to change access. Verify the analyst sees only permitted work. Never grant access from a Protocol link, infer a recipient from a title or expose restricted members in suggestions. |

### Direct answers for the next discussion

**Can packages overlap?** Yes. In an active Study, a member with `blinding.configure` can use **All blinding packages → Start another package → Create separate workflow** after the current acknowledgement. The creation rule does not require completion. Development acceptance exercised B while A remained blinded. Simultaneous unfinished setup drafts and every recipient combination were not demonstrated by that run. Study roles carry across packages. Do not assume codes or identities align across independent packages.

**Can a lead grant everything from Team?** The current controls are distributed. Team adds members, Randomization access edits its own capabilities, Collection can grant individual assessments, and Blinding assigns the analyst separately. v57 offers limited Plan suggestions, not analyst selection from Protocol. Review actual privileges and visibility by role before deciding whether a central editor is justified. A compact view of effective access and a route to each existing control may suffice.

**Why not just remove the checkbox?** M41 explicitly requests removal. The server action currently rejects an additional-package form without that acknowledgement. Decide whether an explicit creation action can carry the decision by itself. A visual-only deletion would break creation. Do not conflate this checkbox with the separate saved-copy confirmation in M34.

## P2 | Make existing work easier to find and finish

| ID | Evidence and diagnosis | Outcome to look for |
|---|---|---|
| M-I | **Study structure.** M03, M19–21, M36, M40, S3–5. Grouping improved, but the switch from stacked rows to columns introduced uneven cards, inconsistent status placement and a growing package list. Team is below work that depends on it. | Agreed order follows the researcher’s proposal of management (Team, Units, Publications), planning (Protocol), workflows, then Archive, details and protection. Check the agreed full-width rows with zero, one and several packages. Keep material protection state accessible. Publications moves to Team in a separate near-term step. |
| M-J | **Registration and task order.** M29–30, S22. Repeated miss. Both sessions show a collapsed Register research unit control. Collection asks for a unit before showing registration. v65 improved choosing the task combination. | Starting with zero units, register once from either location and select the same unit in Collection. Keep the existing-unit route fast. Preserve the shared registry, parent relationships and access restrictions. |
| M-K | **Blank optional reference blocks saving.** M05. New, confirmed validation behavior. An empty reference forces cleanup even though the background is complete. This is a functional obstacle under the current rule. | Save the background with a wholly untouched optional row. Preserve partially filled, linked, previously saved and intentionally edited records. Never silently discard work or treat clearing a saved row as consent to delete. |
| M-L | **Save and tag noise.** M04, M06–07, M15, S12, S14. Partial progress. Save exists at both ends. The pending-tag recovery now competes with typing. The saved panel demands dismissal. A disabled Save can also mean invalid, stale or busy. | Use quiet, accessible saved status. Keep failures actionable. Make adding a tag obvious, show recovery only when needed and never drop pending text. Retain the distinction between saving one section and saving linked work. Keep sensitive-data boundaries at the relevant point. |
| M-M | **Hypothesis reuse.** M08, S9. v64 explicitly added both copies. “Use question name” writes into the empty hypothesis name. The researcher liked the controls yet missed that destination. | Put the related actions together above the name with clear destinations. Copy name or classification independently without overwriting edits. Test one, several and no linked questions. |
| M-N | **Blinding navigation.** M32, M35, M37–39, S32–33. Recurring route discontinuity. The left phase list exists on setup and unblinding. Delivery opens a separate page for both roles. Sunday also shows a separate delivery view. | Retain a recognizable phase position through delivery and return to the same package. Check both roles and narrow screens. Do not expose unavailable phases or replace the surrounding workflow. |
| M-O | **Protocol scrollbar.** M23, S6. Recurring visible defect. The track crosses the selected card’s right edge. The scrollable sidebar is evident in source. Exact browser behavior needs measurement. | Verify clear space between the track and every card with persistent and overlay scrollbars, zoom, keyboard focus and long titles. Keep all sections reachable. |

## P3 | Small decisions and observations

- **M-P · M01–02, S2.** New Study uses the primary action style, explaining its black appearance in light mode. No evidence of a color bug. Keep unless the hierarchy changes. Drop “For example” from the placeholder.
- **M-Q · M09–11.** Both names use “Short label (optional).” Try “Randomized controlled trial” and “Participants” as examples. Retain the labels and freedom to describe other designs. A component name and a design tag can serve different purposes.
- **M-R · M22, M25–26.** Remove obvious narration first. The membership caveat carries information the later access question shows was unclear. Prefer actual access state near the member. The researcher skipped much of Collection planning for time and explicitly reserved judgment. No conclusion about the value of untried fields.

## What the release record establishes

| Milestone | Preserve | Monday’s remaining question |
|---|---|---|
| v63 | Saved-copy checks, delivery resumption, linked draft saving and phase recovery | Can the action be recognized before recovery is needed? |
| v64 | Committed-version consultation, preview improvements, tag location and optional hypothesis copying | Is the destination clear without reading guidance? |
| v65 | Unit, published instrument and occasion together, exact task matching and enrollment guidance | Can a first-time user get the first unit into the selector? |
| v66 | Linked outcomes, measurement plans, wording reuse and condition-name choices | Do not extrapolate these mappings to analyses, rosters or permissions. Skipped paths remain unassessed. |
| v67 | Multiple histories, file checks and independent disclosure | Can a researcher discover overlap without finishing A or being told where to click? |

The v66 count of 17 of 23 Sunday recommendations substantially addressed was scoped to those recommendations. It is not a usability score. Leave Sunday-only matters, including checkout, outside this register. The evidence establishes a Study layout change, but cannot establish who authorized it. It does not establish a removed download, a deleted phase list across the application, a data-loss incident or an access breach.

## Design continuity for future chats

Use vision §§19–22 as the existing agreement. Record the following in the development handoff for each approved change, outside the product UI.

1. **Name the task and boundary.** List the finding IDs, exact controls allowed to change and neighboring controls that must stay. Include a baseline image and the behavior it protects. Flag any shared component that would alter unrelated screens.
2. **Show what disappears from the work.** Count repeated entries, return scrolls, confirmations and help blocks before and after. Try the task without coaching or reading paragraphs. A new explanation alone cannot close a discovery finding.
3. **Check adjacent states.** Compare the same role, data, viewport and state side by side. Include long labels, narrow widths and relevant empty or populated states. Account for every visible difference outside scope. Preserve capability, keyboard access, failure recovery and historical data.
4. **Close on evidence.** Record functional and visual results separately. A scripted click proves reachability. An unaided task shows discoverability. Reuse focused evidence without requiring another full pilot. Reopen the same ID if the issue returns.

**Maintenance** — Carry this file forward with the unchanged Monday document. Append decisions below. Keep original observations stable, link later evidence and distinguish proposed, agreed, deferred, declined, verified and reopened items. No issue here grants authority to change the application.

| Date | IDs | Decision and rationale | Allowed change / preserve | Evidence and remaining uncertainty |
|---|---|---|---|---|
| 2026-12-28 | M-A through M-R | Proposed assessment only | None approved | Monday baseline. No live retest. |
| 2026-12-28 | M-I, M-P | Seven dashboard decisions agreed. Compact rows accommodate growing package history. | Design direction only. Preserve permissions and existing workflows. | No implementation or retest. |
| 2026-12-28 | M-I follow-up | Move Project publications to Team Dashboard soon. | Deferred from initial dashboard work. | Entry points and role access need review. |

| 2026-12-28 | M-L | Include valid pending tags on section save. | Preserve explicit entry and section scope. | Agreed behavior, awaiting verification. |
| 2026-12-28 | M-A | Defer sticky bar. Avoid extra visual clutter and one-off controls. | Keep existing actions. | Reassess midsection reach after simplification. |
| 2026-12-28 | M-I, M-P | v68 offline dashboard candidate prepared. | Five changed paths, no repository operations. | Functional checks passed offline. Independent visual review pending. |
| 2026-12-28 | M-I | Study settings agreed and added in 02. | Scoped grouping, heading hierarchy and spacing only. | Offline validation passed. No hosted run. |
| 2026-12-28 | M-I, M-P | Windows application passed with 02c. | Five files updated locally. | Independent visual review pending. |
| 2026-12-28 | M-I / F01 | Independent review passed with one medium recommendation. | Analyst setup cue only proposed. | Wording decision pending. |
| 2026-12-28 | F01 | Approved shorter wording. | Link and tests only. | 03 offline and Windows checks passed. Hosted verification pending. |
| 2026-12-29 | M-I, M-P, F01 | Development checkpoint approved. | Five source/test paths and three documents only. | Verify the Preview receipt separately. Hosted acceptance pending. |
| 2026-12-29 | M-I, F01, V68-01 | Preview 01 functional pass. Corrected listing overflow offline. | Listing text wrapping and regression test only. | Windows passed. Preview 02 visual retest pending. |
| 2026-12-30 | F01, V68-01 | Released v68 after owner authorization. | Dashboard and listing scope preserved. | Functional pass and 6/6 listing states. |
| 2027-01-01 | v69 F01, F02 | Released Protocol authoring changes. | Existing save choices and scientific distinctions preserved. | W01–W10 verified. Local shell 7/7. |

## Evidence notes

Reviewed all 41 Monday images and accompanying annotations, plus the Sunday comparison. Monday source `ThinkAloud - 12.2826.docx` SHA-256 `381147152b8d493c23274ebf437d09a411f1d4b179f0a4db6ecc965d5a435689`. Sunday source `ThinkAloud - 12.20.26(2).docx`. Source snapshot `BlindStats_v67_Codebase_0688338_20261228_083832.zip`. The export label, Production application ae185ff and hosted functional candidate b992690 have distinct roles. The session’s exact deployed bytes were not independently verified.

Read-only references within the export

- `PROJECT_HANDOFF.txt` opening v67 release and v63–66 entries, `docs/vision.md` §§18–22, `docs/protocol-authoring-v64.md`, `docs/study-conduct-v65.md`, `docs/research-definitions-v66.md`, `docs/blinding-stages-v67.md` and `docs/protocol-blinding-v57.md`. The handoff reports 939 tests and 37 hosted attempts. Mobile changes were verified offline. These are historical results.
- Protocol findings use `src/components/protocol/{ProtocolWorkspace,StructuredEditor}.tsx` and `src/lib/protocol/{structured,structured-spec}.ts`. Registration and assignment use `ResearchUnitsWorkspace.tsx`, `CollectionWorkspace.tsx`, `UnitRegistrationForm.tsx` and `RandomizationWorkspace.tsx`.
- Study and delivery findings use `src/app/studies/page.tsx`, the Study, Team, workflow and transfer pages, `PackageStages.tsx`, `ResearchPackageWorkspace.tsx`, `blinding/actions.ts` and `20261224190000_start_blinding_stage_v67.sql`. Original assessment was read-only. Subsequent offline checks are summarized above.
