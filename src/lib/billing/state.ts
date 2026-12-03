// Narrow, runtime-checked projection of Stripe responses; no customer payment
// instruments, billing address, email, or raw event payload is persisted.
export type RecordValue = Record<string, unknown>;
export function record(value: unknown): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid billing object");
  return value as RecordValue;
}
export function id(value: unknown, prefix: string): string {
  const s = typeof value === "string" ? value : record(value).id;
  if (typeof s !== "string" || !s.startsWith(prefix) || !/^[A-Za-z0-9_]+$/.test(s)) throw new Error("Invalid billing identifier");
  return s;
}
export function iso(value: unknown): string {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) throw new Error("Invalid Stripe timestamp");
  return new Date(value * 1000).toISOString();
}
export const TERMINAL = new Set(["canceled", "incomplete_expired"]);
const STATUSES = new Set(["incomplete", "incomplete_expired", "trialing", "active", "past_due", "canceled", "unpaid", "paused"]);
export type Snapshot = { subscription: string | null; status: string; price: string | null; paidUntil: string | null; cancelAt: string | null };
export function currentSubscription(list: unknown, customer: string, live: boolean): RecordValue | null {
  const page = record(list);
  if (page.has_more !== false || !Array.isArray(page.data)) throw new Error("Unbounded subscription list; operator review required");
  const all = page.data.map(record);
  for (const s of all) {
    if (id(s.customer, "cus_") !== customer || s.livemode !== live || typeof s.status !== "string" || !STATUSES.has(s.status)) throw new Error("Unexpected subscription state");
  }
  const current = all.filter(s => !TERMINAL.has(String(s.status)));
  if (current.length > 1) throw new Error("Multiple nonterminal subscriptions; operator review required");
  return current[0] ?? all[0] ?? null;
}
export function snapshot(subscription: RecordValue | null, approvedPrice: string): Snapshot {
  if (!subscription) return { subscription: null, status: "none", price: null, paidUntil: null, cancelAt: null };
  const sub = id(subscription, "sub_");
  const status = String(subscription.status);
  if (!STATUSES.has(status)) throw new Error("Unknown subscription status");
  if (TERMINAL.has(status)) return { subscription: sub, status, price: null, paidUntil: null, cancelAt: null };
  const items = record(subscription.items);
  if (items.has_more !== false || !Array.isArray(items.data) || items.data.length !== 1) throw new Error("Unsupported subscription items");
  const item = record(items.data[0]);
  if (id(item.price, "price_") !== approvedPrice || item.quantity !== 1 || record(subscription.managed_payments).enabled !== true || subscription.collection_method !== "charge_automatically") throw new Error("Unapproved subscription configuration");
  const end = iso(item.current_period_end);
  const start = iso(item.current_period_start);
  if (start >= end) throw new Error("Invalid subscription period");
  const paidUntil = subscription.latest_invoice && (status === "active" || status === "past_due")
    ? paidInvoicePeriod(subscription.latest_invoice, subscription, item, start, end) : null;
  const cancelAt = subscription.cancel_at != null ? iso(subscription.cancel_at) : subscription.cancel_at_period_end === true ? end : null;
  return { subscription: sub, status, price: approvedPrice, paidUntil, cancelAt };
}

// Match the recurring subscription item and service period, not merely a paid
// invoice on the same customer. A prior paid period can establish grace even
// if the first successful-payment notification was delayed or lost.
function paidInvoicePeriod(value: unknown, subscription: RecordValue, item: RecordValue, start: string | null, end: string): string | null {
  const invoice = record(value);
  const parent = record(record(invoice.parent).subscription_details);
  if (id(parent.subscription, "sub_") !== id(subscription, "sub_") || id(invoice.customer, "cus_") !== id(subscription.customer, "cus_") || invoice.livemode !== subscription.livemode) throw new Error("Invoice mismatch");
  if (invoice.status !== "paid" || typeof invoice.amount_paid !== "number" || invoice.amount_paid <= 0 || !["subscription_create", "subscription_cycle"].includes(String(invoice.billing_reason))) return null;
  const lines = record(invoice.lines);
  if (lines.has_more !== false || !Array.isArray(lines.data)) throw new Error("Unbounded invoice lines");
  const matching = lines.data.map(record).some(line => {
    const period = record(line.period);
    const details = line.parent && record(line.parent).subscription_item_details;
    return !!details && record(details).subscription_item != null && id(record(details).subscription_item, "si_") === id(item, "si_") &&
      record(details).proration === false && (start === null || iso(period.start) === start) && iso(period.end) === end;
  });
  return matching ? end : null;
}
export function priorPaidPeriod(subscription: RecordValue, invoices: unknown): string | null {
  const items = record(subscription.items);
  if (!Array.isArray(items.data) || items.data.length !== 1) throw new Error("Invalid subscription items");
  const item = record(items.data[0]), end = iso(item.current_period_start);
  const page = record(invoices);
  if (!Array.isArray(page.data)) throw new Error("Invalid invoice list");
  for (const invoice of page.data) {
    if (paidInvoicePeriod(invoice, subscription, item, null, end)) return end;
  }
  return null;
}
