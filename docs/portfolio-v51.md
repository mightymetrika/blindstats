# v51 — Research profiles and governed portfolios

## Implementation 01: personal profile and independent work

Baseline: `ecf733f6727e1b59d08f2f22e1bcd5d021f54e1b` (v50.1 closed).
Implementation 01 passed local application and hosted Development database validation on December 10, 2026. The combined v51 milestone remains a Development candidate, not a deployed release.

- `/profile` is the authenticated account/profile management surface; `/membership`
  remains unchanged. The only change to the existing Studies UI is a Profile link.
- The private account display name is editable; the independently entered public
  name is never populated from it automatically. Email is shown only to its owner.
- `/profile/[username]` is a public, opt-in profile. Usernames are normalized to
  lowercase, unique and fixed once chosen (3–30 ASCII characters, restricted
  reserved names). Profiles and new independent items default to private.
- The public surface uses the anonymous publishable-key client and an explicit
  public JSON projection. It does not use visitor session or service-role credentials.
  The route is dynamic, fetch uses no-store, and metadata requests noindex/nofollow.
  This is not access control or a guarantee against copying or indexing by third parties.
- Independent items are editable text/link cards, capped at 50 per user on both tiers.
  HTTPS links are validated; links are not fetched by BlindStats. Profile/ORCID/GitHub
  links are self-asserted, not verified identities. No native uploads or Study references.
- `blindstats_portfolio` is not exposed by the API. Tables have RLS enabled, no
  client table grants, and are accessed by narrow, empty-search-path definer RPCs.
  Mutations use `auth.uid()`; independent item edits/deletes require ownership.
  A per-account lock serializes profile creation, username selection and item inserts.
- Private display name, internal IDs, billing, Study membership and underlying
  research records are excluded from the public RPC. Hiding/deleting an item or
  making a profile private suppresses subsequent public responses. Previously copied
  information cannot be recalled. Free-text fields cannot be guaranteed confidential-free.
- No automatic profile publication, price changes, AI, Stripe, or OpenPayables changes.

## Development validation

Apply the path-preserving patch against the clean baseline. Run `npm test`,
`npx tsc --noEmit`, `npm run lint`, `npm run build`, `git diff --check` with the
existing Node 24 dependencies. Confirm the linked Supabase project is Development
`kfrfemqoalzxwzecyjjf` (not Production `nafujgfnylnvmmhpbpot`). Only migration
`20261210180000_create_research_profiles.sql` should be pending (40 total). After
applying to Development, run linked database lint and `tests/sql/portfolio-foundation.sql`
using the verified Development operator. The DO block deliberately rolls back all
synthetic fixtures on success and any unexpected exception fails the regression.

Authoring checks: strict standalone TypeScript compilation of the dependency-free
model, 24 standalone Node assertions, and syntax transpilation of nine changed/new
TypeScript/TSX files passed. Full dependency-aware build/test/lint and SQL execution
were not available in the patch-authoring environment; do not treat these as passed.

## Implementation 01 acceptance

Development: 506/506 application tests (74 files, two Vitest workers), TypeScript, ESLint and build passed. Migration `20261210180000` applied; Development 40/40 synchronized; `portfolio-foundation.sql` passed with intentional BS998 rollback confirmation. Warning-level lint showed only existing collection warnings (validate_answers, validate_draft, validate_definition); no new portfolio findings. Production unchanged at 39 migrations (last verified).

## Implementation 02: governed public projects and publications

A public project is a separately curated representation of a private Study.
- `/studies/[studyId]/publications` is an authenticated workspace for members;
  managers configure a private-by-default public project and approve submissions.
  Members see only their own submissions, plus minimal project status; managers
  see the review queue and private member directory.
- `/projects/[slug]` is an anonymous, no-store, noindex public route with a
  permanent normalized slug. A publication has a separate public identifier and
  immutable versioned text/link representation, not an underlying private object.
- Study creators receive `disclosure.manage`; existing members with both
  `study.manage` and `capability.manage` are initially granted it. Capability
  managers can delegate/revoke it; existing role guards continue to apply.
- Members can submit text/link representations and privately suggest contributors
  and roles. Disclosure managers approve exact versions and select current
  Study members and their roles. Approval is not verification of authorship.
- Tags default to no consent. Public attribution and profile inclusion are
  distinct choices; both require a public researcher profile, a public project,
  approved current version and reached release time. The profile inclusion choice
  also requires attribution consent. Contributors retain control after leaving.
- Release dates use UTC and database timestamps. Approving a replacement
  supersedes the prior version immediately, including when the new version is
  embargoed. Each version requires fresh approval and consent. Revocation never
  resurrects an earlier version. Archived Studies retain approved recognition;
  managers may hide the project or revoke publications, but not approve new work.
- Equal-tier provisional limits: 200 stored publication versions per project,
  50 tags per version; bounded titles, descriptions, role strings and links.
- No native file/receipt/instrument/dataset publication or data copying; categories
  describe independently prepared public representations and optional already-public
  external links. Private draft suggestions, account IDs, Study IDs, research
  records, private identities and billing are excluded from anonymous projections.
  Links are not fetched or checked for public availability by BlindStats. Free text
  is explicitly reviewed; confidentiality cannot be guaranteed automatically.
- Existing profile v1 RPC is unchanged. Separate public contribution and project
  RPCs use only the approved projection. No new Stripe, OpenPayables or AI dependencies.
- New migration `20261210183000_create_governed_project_publications.sql`
  (expected Development count 41); new model/rendering tests and rollback-only
  `tests/sql/project-publications.sql` regression; re-run the existing portfolio
  SQL regression after migration. Public terms and privacy text updated.
- Authoring validation: dependency-free model strict compile, 24 standalone Node
  assertions, and syntax transpilation of 14 TS/TSX files passed. Full dependency-
  aware checks and hosted SQL execution pending.

Before Production release: review the updated public terms/privacy information
for opt-in profiles, contributor attribution, and project publication; validate
anonymous/public routes and visibility withdrawal using synthetic profiles and
protected Preview, then obtain explicit Production authorization. Username reuse
following account deletion is not addressed by this initial profile implementation;
consider reservation/tombstones before adding account-deletion self-service.

## Consolidated Preview acceptance refinements

Candidate `6a818b65e443cb3e1edb81f26d16bd91a8e04e9c` passed the original 525 tests and both SQL regressions. Browser inspection found confusing identity fields, no general-purpose Study membership provisioning, inconsistent publication navigation, manually entered project addresses, excessive editing state, free-text contributor suggestions and poorly located save feedback.

The additive refinement migration preserves both accepted migrations, existing project slugs, profile visibility, contribution consent, and all existing research workflow capabilities. New projects generate a stable slug from the explicitly supplied public title, retrying collisions with a random suffix. Study team provisioning adds only a membership record, not capabilities. Managers with both membership and capability authority may add an existing account; all Study members may view internal display names in the Study team and contributor picker, without exposing authenticated email addresses to ordinary members. Workflow-specific permission management remains unchanged; team removal and account invitations are not added here.

Structured suggestions are private to the submission/review workflow. Approvers can change the suggested tags; only approval establishes attribution records and only contributor consent and visibility establish public recognition. Historical free-text suggestions are retained. Saved public project/profile and attribution state are displayed before editing; local success/error feedback replaces the generic page-top notice. Existing public visibility defaults and exact-sharing acknowledgment remain unchanged.

Validation pending: full application suite with two workers, TypeScript/ESLint/build, Development migration and all three rollback-only SQL regressions. Final acceptance will use prepared synthetic records and brief visual inspection, not a full manual workflow replay.
