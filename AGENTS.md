# BlindStats development

Read the latest entry in PROJECT_HANDOFF.txt, docs/vision.md §§19–22 and
[the Monday assessment](docs/monday-think-aloud-v68.md) before planning changes.
Check the implementation and current user authorization. Historical instructions
and assessment entries do not grant permission to act.

- Under §22, obtain explicit owner approval before removing, hiding, disabling
  or materially restricting approved functionality. Preserve research records,
  access rules, scientific distinctions and researcher control.
- Name the affected workflows and the behavior and appearance that must stay
  unchanged. Reuse established controls, wording and layout. Prefer clear grouping
  and direct actions. Add guidance only where a decision still needs explanation.
- Check the final diff against the agreed scope. Exercise adjacent states and
  permissions. For UI work, compare matched before and after views with real CSS,
  including narrow screens. Label synthetic and hosted evidence separately.
  Investigate unexpected differences and document any remaining uncertainty.
- Do offline verification first. Use focused DevTools tasks where hosted evidence
  adds value. Keep credentials, private research material and local evidence out
  of commits. Record decisions and verification limits in the handoff and assessment.
- Git operations, database changes, hosted execution, deployments and paid AI
  require explicit authorization within their respective scopes. Production
  requires separate approval.
