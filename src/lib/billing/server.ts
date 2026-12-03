import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { billingConfig, STRIPE_API_VERSION, type BillingConfig } from "./config";
import { currentSubscription, id, record, snapshot, priorPaidPeriod, TERMINAL, type RecordValue } from "./state";

export const BILLING_EVENTS = new Set([
  "checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed",
  "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed",
  "invoice.paid", "invoice.payment_failed", "charge.refunded", "charge.dispute.created", "radar.early_fraud_warning.created",
]);
const RISK = new Set(["charge.refunded", "charge.dispute.created", "radar.early_fraud_warning.created"]);
const MAX_ATTEMPT_AGE = 20 * 60 * 60 * 1000;
export class BillingConflict extends Error {}
function recent(value: unknown) {
  const started = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(started) || Date.now() - started >= MAX_ATTEMPT_AGE) throw new BillingConflict("An earlier billing request needs operator review.");
}
function admin(c: BillingConfig) {
  return createClient(c.supabaseUrl, c.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
export function stripeClient(c: BillingConfig) {
  return new Stripe(c.key, { apiVersion: STRIPE_API_VERSION, timeout: 10000, maxNetworkRetries: 0 });
}
async function verifyStripe(s: Stripe, c: BillingConfig) {
  // null retrieves the account that owns this client credential (GET /v1/account).
  const account = await s.accounts.retrieve(null);
  if (account.id !== c.account) throw new Error("Stripe identity mismatch");
  const balance = await s.balance.retrieve();
  if (balance.livemode !== c.live) throw new Error("Stripe mode mismatch");
}
async function verifyPrice(s: Stripe, c: BillingConfig) {
  const price = await s.prices.retrieve(c.price);
  if (!price.active || price.livemode !== c.live || price.currency !== "usd" || price.unit_amount !== 1000 ||
      price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 || price.tax_behavior !== "exclusive") throw new Error("Unexpected subscription price");
  const product = await s.products.retrieve(id(price.product, "prod_"));
  if (!product.active || product.livemode !== c.live || id(product.tax_code, "txcd_") !== "txcd_10103001" || product.metadata.membership_plan !== "pro") throw new Error("Unexpected subscription product");
}
class Lease {
  constructor(private db: ReturnType<typeof admin>, public row: RecordValue, readonly token: string) {}
  async checkpoint(action: string, value: string | null = null) {
    const { data, error } = await this.db.rpc("billing_checkpoint_v1", { p_id: this.row.id, p_token: this.token, p_action: action, p_value: value });
    if (error) throw new Error("Billing checkpoint failed");
    this.row = record(data);
  }
  async apply(s: ReturnType<typeof snapshot>, event: Stripe.Event | null, review: boolean) {
    const { error } = await this.db.rpc("billing_apply_v1", { p_id: this.row.id, p_token: this.token, p_event: event?.id ?? null, p_type: event?.type ?? null,
      p_subscription: s.subscription, p_status: s.status, p_price: s.price, p_paid_until: s.paidUntil, p_cancel_at: s.cancelAt, p_review: review });
    if (error) throw new Error("Billing reconciliation failed");
  }
  async release() {
    // An expired lease can be replaced. A stale token cannot release it.
    await this.db.rpc("billing_release_v1", { p_id: this.row.id, p_token: this.token });
  }
}
async function begin(c: BillingConfig, user: string | null, customer: string | null, event: Stripe.Event | null) {
  const db = admin(c), token = randomUUID();
  const { data, error } = await db.rpc("billing_begin_v1", { p_account: c.account, p_live: c.live, p_user: user, p_customer: customer, p_event: event?.id ?? null, p_type: event?.type ?? null, p_token: token });
  if (error) throw new Error("Billing lease acquisition failed");
  const row = record(data);
  if (row.result === "duplicate" || row.result === "unmapped") return null;
  if (row.result === "busy") throw new BillingConflict("Billing operation already in progress. Try again shortly.");
  if (row.result !== "acquired") throw new Error("Invalid billing lease");
  return new Lease(db, row, token);
}
async function listCurrent(s: Stripe, c: BillingConfig, customer: string) {
  return currentSubscription(await s.subscriptions.list({ customer, status: "all", limit: 100, expand: ["data.latest_invoice"] }), customer, c.live);
}
function checkoutUrl(session: Stripe.Checkout.Session, c: BillingConfig, customer: string) {
  if (session.livemode !== c.live || session.mode !== "subscription" || id(session.customer, "cus_") !== customer || record(session).managed_payments == null || record(record(session).managed_payments).enabled !== true || session.status !== "open" || !session.url) throw new Error("Unexpected Checkout session");
  const url = new URL(session.url);
  if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com") throw new Error("Unexpected Checkout URL");
  return url.href;
}
export async function createBillingCheckout(user: string, c = billingConfig()) {
  const s = stripeClient(c);
  await verifyStripe(s, c);
  await verifyPrice(s, c);
  const lease = await begin(c, user, null, null);
  if (!lease) throw new Error("Missing billing lease");
  try {
    if (!lease.row.customer_id) {
      recent(lease.row.customer_started_at);
      const customer = await s.customers.create({ metadata: { blindstats_account_id: user } }, { idempotencyKey: `blindstats-customer-${lease.row.customer_attempt}` });
      if (customer.livemode !== c.live) throw new Error("Customer mode mismatch");
      await lease.checkpoint("customer", id(customer, "cus_"));
    }
    const customer = id(lease.row.customer_id, "cus_");
    const current = await listCurrent(s, c, customer);
    if (current && !TERMINAL.has(String(current.status))) {
      throw new BillingConflict("A subscription already exists. Manage your subscription through Link.");
    }
    if (lease.row.checkout_id) {
      const existing = await s.checkout.sessions.retrieve(id(lease.row.checkout_id, "cs_"));
      if (existing.livemode !== c.live || id(existing.customer, "cus_") !== customer) throw new Error("Checkout ownership mismatch");
      if (existing.status === "open") return checkoutUrl(existing, c, customer);
      // A completed session may have created a subscription after the list
      // request. Re-read before permitting another session.
      if (existing.status === "complete") {
        const again = await listCurrent(s, c, customer);
        if (!again || !TERMINAL.has(String(again.status)) || id(existing.subscription, "sub_") !== id(again, "sub_")) throw new BillingConflict("Previous Checkout is awaiting reconciliation.");
      } else if (existing.status !== "expired") throw new Error("Unknown Checkout status");
      await lease.checkpoint("rotate_checkout", existing.id);
    }
    if (!lease.row.checkout_started_at) await lease.checkpoint("start_checkout");
    recent(lease.row.checkout_started_at);
    const params = {
      mode: "subscription", customer, line_items: [{ price: c.price, quantity: 1 }],
      managed_payments: { enabled: true }, integration_identifier: "blindstats-v49-jqkmrxva",
      success_url: `${c.origin}/studies?billing=returned`, cancel_url: `${c.origin}/studies?billing=canceled`,
    } as const;
    const session = await s.checkout.sessions.create(params as unknown as Stripe.Checkout.SessionCreateParams, { idempotencyKey: `blindstats-checkout-${lease.row.checkout_attempt}` });
    const url = checkoutUrl(session, c, customer);
    await lease.checkpoint("checkout", session.id);
    return url;
  } finally { await lease.release(); }
}
export function verifiedEvent(raw: Buffer, signature: string, c: BillingConfig) {
  const event = stripeClient(c).webhooks.constructEvent(raw, signature, c.webhookSecret);
  if (event.livemode !== c.live || (event.account && event.account !== c.account)) throw new Error("Webhook environment mismatch");
  return event;
}
async function eventCustomer(s: Stripe, event: Stripe.Event, c: BillingConfig) {
  const object = record(event.data.object);
  if (!RISK.has(event.type)) return id(object.customer, "cus_");
  const charge = event.type === "charge.refunded" ? id(object, "ch_") : id(object.charge, "ch_");
  const current = await s.charges.retrieve(charge);
  if (current.livemode !== c.live) throw new Error("Charge mode mismatch");
  if (current.customer) return id(current.customer, "cus_");
  if (current.payment_intent) {
    const pi = await s.paymentIntents.retrieve(id(current.payment_intent, "pi_"));
    if (pi.livemode !== c.live) throw new Error("Payment mode mismatch");
    if (pi.customer) return id(pi.customer, "cus_");
  }
  // Dedicated account: risk events with no customer need operator review; do
  // not guess identity from the email or event metadata.
  throw new Error("Unmapped risk event");
}
export async function reconcileEvent(event: Stripe.Event, c: BillingConfig) {
  if (!BILLING_EVENTS.has(event.type)) return;
  const s = stripeClient(c);
  await verifyStripe(s, c);
  const customer = await eventCustomer(s, event, c);
  const lease = await begin(c, null, customer, event);
  if (!lease) return;
  try {
    // Fetch AFTER acquiring the per-customer fence; never apply a stale event
    // object, even if its timestamp appears newer than the last event.
    const current = await listCurrent(s, c, customer);
    const next = snapshot(current, c.price);
    if (current && next.status === "past_due" && next.paidUntil === null && next.subscription) {
      // Recover the adjacent paid period if an earlier paid webhook did not arrive.
      // The immutable period boundary (not the retry timestamp) anchors grace.
      next.paidUntil = priorPaidPeriod(current, await s.invoices.list({ subscription: next.subscription, status: "paid", limit: 10 }));
    }
    await lease.apply(next, event, RISK.has(event.type));
  } finally { await lease.release(); }
}
