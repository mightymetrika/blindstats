# v49 billing — Development implementation accepted

Baseline: `39ef768` (Implementation 01 + Fix1 accepted, local/remote development
synchronized; 33 Development migrations). Production remains v48. The user
confirmed the dedicated BlindStats sandbox, Managed Payments setup, catalog,
and restricted application key via guarded local commands. No key values are
included in this package.


## December 3 sandbox acceptance (supersedes candidate validation status below)

Actual Managed Payments Checkout and $10 test invoice succeeded. The correct
BlindStats account became Pro, independent of the billing email. Stripe state
and local paid-through date matched. The original invoice event was delivered
by the CLI and acknowledged; two concurrent deliveries returned HTTP 503.
Authenticated Stripe event retrieval and locally signed replays recovered both;
duplicate replays preserved the original timestamp, exactly three ledger rows
and the paid entitlement. The exact cause of the two 503 responses was not
confirmed. The duplicate Checkout endpoint returned 409 and Stripe confirmed
only one Checkout session and one subscription for this customer. Scheduled
cancellation preserved Pro until the paid-period end; operator termination and
local replay restored Free. Final synthetic subscription is canceled, entitlement
and lease are null, review flag is false. No real payments or Production changes.

SDK 23.2.0 installed; initial 393 tests passed, Fix1 billing tests 12/12,
TypeScript/lint/build passed. cross-spawn updated to 7.1.2; both npm audits
reported zero findings. Development 34/34 migrations, schema lint and rollback
SQL command passed. Final regression passed (394 tests in 56 files, TypeScript,
ESLint, build and both audits); committed/pushed as `3a7504b`.

The local signing secret is now a fresh replay-only secret, NOT the old CLI
listener secret. Keep loopback-only for local replay; do not reuse the exposed
CLI secret or upload local secrets to Vercel. Preview requires a distinct real
endpoint secret and delivery/retry verification. Live Link self-service, live
eligibility and dedicated LIVE account verification remain release gates.
Renewal grace and risk transitions have fixture coverage, not live renewal tests.


## Fixed Development configuration

- Stripe account `acct_1UiRw5DhKReV3uLf`, sandbox only, CLI profile `blindstats-dev`.
- Product `prod_Vk8Kx7B8oxPSba`, price `price_1Uie47DhKReV3uLfecRdYRjP`.
- USD 10/month, tax-exclusive, SaaS business use (`txcd_10103001`).
- Stripe SDK pinned to `23.2.0`, API `2026-11-18.endive`. Run
  `npm install --save-exact stripe@23.2.0` locally to update both dependency
  manifests; the authoring environment has no registry access. Review the
  package-lock diff; do not upgrade unrelated dependencies.
- Local `.env.local` already contains the verified restricted test key as
  `STRIPE_SECRET_KEY`. Later set the following nonsecret entries (do not
  overwrite existing values without verification):
  - `STRIPE_ACCOUNT_ID=acct_1UiRw5DhKReV3uLf`
  - `STRIPE_EXPECTED_MODE=test`
  - `STRIPE_PRO_PRICE_ID=price_1Uie47DhKReV3uLfecRdYRjP`
  - `BLINDSTATS_APP_URL=http://localhost:3000`
  - `STRIPE_WEBHOOK_SECRET` from the intended endpoint/listener, never from chat.
    Current local value is replay-only; do not use it with an actual listener.
  - Existing `SUPABASE_SERVICE_ROLE_KEY` is server-only. Do not create or
    overwrite it for billing if already configured.
- For Preview use a trusted explicit Preview origin and separate webhook
  endpoint secret; use Vercel sensitive environment variables. Do not copy a
  local CLI signing secret to Preview. Production requires independent live
  configuration and explicit authorization.

## Contract

`POST /api/billing/checkout` requires a verified Supabase account and matching
Origin; accepts no client-selected price, customer, return URL or account ID.
Returns a hosted Stripe Checkout URL. Explicit Managed Payments enabled; never
falls back to ordinary Billing. The redirect back to Studies is not evidence
of entitlement. The accepted Implementation 03 membership interface consumes this endpoint.

`POST /api/billing/webhook` verifies the raw body with the Stripe SDK, account
and mode, and retrieves current Stripe state after taking a per-customer lease.
No browser session is used. Only the event ID, type and disposition are stored;
no raw events or payment instruments. Events are deduplicated transactionally
with membership updates. Fencing tokens prevent stale leases from applying
older snapshots. Failure returns non-2xx for Stripe retry. Risk events trigger
an operator review flag (not automatic refunds or revocations); an unmappable
risk event without a customer is retryable, not silently accepted.

The customer mapping is established before any Checkout creation. Durable
attempt UUIDs act as Stripe idempotency keys. An open session is reused, a
completed session cannot be replaced until its subscription is confirmed
terminal, and a nonterminal subscription blocks another purchase. A request
with an unknown outcome older than 20 hours fails closed for operator review
rather than reuse an expired idempotency key. This includes customer creation.
The sandbox has one price, one subscription per account, no trials or coupons.

A matching paid recurring invoice and approved Managed Payments subscription
are required for paid access. Payment failure after a previously paid period
has a maximum seven-day grace anchored to the paid-through date. Repeated
failures cannot extend grace. A prior paid recurring invoice can establish the
adjacent paid period if an earlier event was missed. Canceled/unpaid/paused
subscriptions do not grant new paid entitlements. Cancel-at-period-end is
capped at the verified paid period. Membership and research authorization
remain independent; no research records or capabilities are altered. Billing
account updates lock the same membership account row as quota consumption.
The private billing mapping is retained on account deletion (user ID becomes
null); account closure/cancellation and financial retention procedures must
be documented and verified before real paid account deletion is supported.

The self-only `get_my_billing_v1()` RPC returns status, dates, review flag and
whether a billing customer exists. It does not expose other accounts or Stripe
credentials. Only service-role RPCs can mutate billing state. The application
restricted key has Checkout Sessions and Customers Write; nine Read grants
cover own Account, Balance, Products, Prices, Subscriptions, Invoices, Charges
and Refunds, Payment Intents, and Payment Disputes. No payout, transfer, refund,
subscription mutation or webhook administration permission is granted.

## Validation sequence

1. Install the pinned Stripe SDK locally, run `npm test`, `npx tsc --noEmit`,
   `npm run lint`, `npm run build`. The authoring environment has not installed
   the repository dependencies or run the full tests/build. No hosted writes.
2. Verify linked Development and `npx supabase db push --linked --dry-run`.
   Only `20261203180000_create_stripe_billing.sql` should be pending (34 total).
   Return output before applying, then run db lint and the rollback-only
   `tests/sql/billing-foundation.sql` on Development. Do not modify old migrations.
3. Configure local webhook listener, verified test-mode env, and actual checkout
   acceptance with a synthetic account. Confirm paid subscription and invoice
   projection, duplicate/out-of-order event delivery, concurrent Checkout reuse,
   cancellation and downgrade. Verify restricted-key sufficiency; no real cards.
   SQL fixtures test service-role grants, lease fencing, event idempotency,
   grace, initial failed payment, cancellation and authorization isolation.
4. Test the real Stripe API response schema, including Managed Payments,
   adaptive pricing and invoice lines; the authoring fixtures are not proof of
   actual sandbox behavior. Test clocks may not be supported with Managed
   Payments; use synthetic lifecycle fixtures plus supported sandbox operations.
   A Preview deployment and UI acceptance remain outstanding.

Managed Payments handles supported indirect taxes, but not all jurisdictions or
corporate/research obligations. Do not enable separate automatic_tax or Stripe
Tax registrations for covered transactions without reviewing Stripe guidance.
Stripe documents that test purchases do not appear in Link's customer account;
therefore sandbox acceptance cannot prove real Link self-service cancellation.
Test cancellation through sandbox operator controls and verify Link behavior
with separately authorized go-live acceptance. Do not configure a conventional
Customer Portal by default for Managed Payments. Before real billing, confirm
eligibility, supported markets, tax classification, receipts and cancellation
terms, risk review workflow, account deletion/cancellation, and the outstanding
privacy/retention/backup qualifications from v48. See:
https://docs.stripe.com/payments/managed-payments/set-up
https://docs.stripe.com/payments/managed-payments/how-it-works
https://docs.stripe.com/payments/managed-payments/tax-compliance

## Operator review

Use the guarded Development SQL query tools or Stripe Dashboard. The following
read-only query identifies local records requiring review, not a refund action:

```sql
select customer_id, subscription_id, subscription_status, review_required,
       reconciled_at from blindstats_membership.billing_customers
where review_required or (user_id is null and subscription_status in
  ('active','past_due','unpaid','trialing','paused','incomplete'));
```

No periodic job is included. Inspect failed deliveries in Stripe Workbench and
replay after resolving the cause; the paid-until time bound prevents indefinite
access if renewal events fail. A reconciliation runbook and actual recovery
validation are required before release. No changes to OpenPayables.

## Implementation 02 Fix1 — account isolation and validation

Concurrent Stripe development safeguard (Implementation 02 Fix1):
- BlindStats Development: acct_1UiRw5DhKReV3uLf (TEST).
- OpenPayables Development: acct_1Ucqb8PGvHvd36JR (TEST).
- Mightymetrika existing Connect: acct_1R72guAS9QZRyQE2 (LIVE).
- User reported a misleading shared Stripe CLI context banner during
  OpenPayables acceptance. Do not trust the banner or default CLI profile.
  Use project-specific credentials, reject unexpected environment overrides,
  verify the actual credential owner via GET /v1/account and mode via
  GET /v1/balance before billing work; never change persistent global credentials.
  Keep listener credentials and signing secrets isolated.
- SDK 23.2.0 requires accounts.retrieve(null) for the credential owner's
  account. Do not substitute an expected account ID in this lookup.
- LIVE billing is fail-closed until a dedicated BlindStats LIVE account ID is
  explicitly verified and allowlisted in an authorized release patch.
- User-confirmed Implementation 02 initial results: SDK installed; 393/393
  app tests passed; tsc failed on missing fixture NODE_ENV and account retrieval
  argument. Fix1 addresses both and adds account-isolation coverage. Full
  validation and migration remain pending. npm reported one critical audit
  finding; identify and assess before release, no blind npm audit fix.

## Implementation 03 interface

The `/membership` interface consumes the existing self-only membership and billing
RPCs and the unchanged Checkout endpoint. The Studies return message is not proof
of payment. Link self-service uses https://app.link.com/ with the Checkout email.
No Stripe server code, configuration, dependencies or migrations changed.
Hosted delivery/retry and LIVE acceptance remain outstanding.

## Implementation 03 acceptance / release preparation

The user confirmed the current $10/month Pro price and unchanged Free/Pro
allowances. Implementation 03 + Fix1 passed 422/422 tests, TypeScript, ESLint,
Next build, and 34/34 Development migration synchronization. The local browser
showed Free/canceled, accurate usage, archive/restore count updates, plan
comparison and the upgrade control. No new Checkout was initiated locally;
combine the upgrade interaction with actual hosted Preview webhook acceptance.
No billing server logic, dependency or migration changed.

Before release, review hosted authentication and infrastructure spending alerts,
then verify Preview TEST account/configuration, actual endpoint delivery and
retry/recovery. Retain Preview protection; do not reuse or publish local signing
secrets or disable all deployment protection for webhooks. Production and
actual LIVE Link self-service remain unaccepted and require explicit authority.
Historical setup steps above describe prior work, not instructions to repeat it.
