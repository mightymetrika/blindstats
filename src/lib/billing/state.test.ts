import { describe, expect, it } from "vitest";
import { currentSubscription, snapshot, priorPaidPeriod } from "./state";
const start = 1796300000, end = start + 30 * 86400;
function subscription() {
  return {
    id: "sub_fixture", customer: "cus_fixture", livemode: false, status: "active", collection_method: "charge_automatically",
    managed_payments: { enabled: true }, cancel_at: null, cancel_at_period_end: false,
    items: { has_more: false, data: [{ id: "si_fixture", price: { id: "price_fixture" }, quantity: 1, current_period_start: start, current_period_end: end }] },
    latest_invoice: { customer: "cus_fixture", livemode: false, status: "paid", amount_paid: 1000, billing_reason: "subscription_create",
      parent: { subscription_details: { subscription: "sub_fixture" } }, lines: { has_more: false, data: [{ parent: { subscription_item_details: { subscription_item: "si_fixture", proration: false } }, period: { start, end } }] } },
  };
}
describe("verified subscription projection", () => {
  it("grants only a matching paid recurring invoice period", () => {
    const sub = subscription();
    expect(snapshot(sub, "price_fixture").paidUntil).toBe(new Date(end * 1000).toISOString());
    sub.latest_invoice.status = "open";
    expect(snapshot(sub, "price_fixture").paidUntil).toBeNull();
  });
  it("rejects unexpected prices and non-Managed Payments", () => {
    expect(() => snapshot(subscription(), "price_other")).toThrow();
    const sub = subscription(); sub.managed_payments.enabled = false;
    expect(() => snapshot(sub, "price_fixture")).toThrow();
  });
  it("rejects unmatched invoice customer and excludes proration", () => {
    const sub = subscription(); sub.latest_invoice.customer = "cus_other";
    expect(() => snapshot(sub, "price_fixture")).toThrow();
    const adjusted = subscription(); adjusted.latest_invoice.lines.data[0].parent.subscription_item_details.proration = true;
    expect(snapshot(adjusted, "price_fixture").paidUntil).toBeNull();
  });
  it("uses item period end for scheduled cancellation", () => {
    const sub = subscription(); sub.cancel_at_period_end = true;
    expect(snapshot(sub, "price_fixture").cancelAt).toBe(new Date(end * 1000).toISOString());
  });
  it("never treats terminated subscriptions as paid", () => {
    const sub = subscription(); sub.status = "canceled";
    expect(snapshot(sub, "price_fixture")).toMatchObject({ status: "canceled", paidUntil: null });
    expect(snapshot(null, "price_fixture")).toMatchObject({ status: "none", paidUntil: null });
  });
  it("recovers only an adjacent verified paid period for a missed renewal event", () => {
    const sub = subscription(), previous = subscription().latest_invoice;
    previous.lines.data[0].period = {start: start - 30 * 86400, end: start};
    expect(priorPaidPeriod(sub, {data: [previous]})).toBe(new Date(start * 1000).toISOString());
    previous.lines.data[0].period.end = start - 86400;
    expect(priorPaidPeriod(sub, {data: [previous]})).toBeNull();
  });
  it("does not permit multiple nonterminal subscriptions or wrong modes", () => {
    const sub = subscription();
    expect(() => currentSubscription({has_more: false, data: [sub, {...sub,id:"sub_other"}]}, "cus_fixture", false)).toThrow();
    expect(() => currentSubscription({has_more: false, data: [sub]}, "cus_fixture", true)).toThrow();
    expect(() => currentSubscription({has_more: true, data: [sub]}, "cus_fixture", false)).toThrow();
    expect(currentSubscription({has_more: false, data: [{...sub,status:"canceled"}, {...sub,id:"sub_current"}]}, "cus_fixture", false)?.id).toBe("sub_current");
  });
});
