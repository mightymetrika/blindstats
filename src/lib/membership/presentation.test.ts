import { describe, expect, it } from "vitest";
import { approvedCheckoutUrl, canUpgrade, formatBytes, parseBilling, parseMembership, storageQuotaError, studyChangeError, usagePercent } from "./presentation";

const free = { planCode: "free", planLabel: "Free", entitledUntil: null,
  limits: { activeStudies: 3, storageBytes: 104857600, randomizationCapacity: 1000 },
  usage: { activeStudies: 5, readyStorageBytes: 1024, reservedStorageBytes: 4194304 } };
describe("membership presentation", () => {
  it("preserves actual over-limit usage and caps the visual indicator only", () => {
    expect(parseMembership(free)).toEqual(free);
    expect(usagePercent(5, 3)).toBe(100);
    expect(usagePercent(1, 0)).toBe(100);
    expect(formatBytes(1024)).toBe("<0.01 MiB");
    expect(formatBytes(1073741824)).toBe("1 GiB");
  });
  it("does not silently infer Free or zero usage from malformed data", () => {
    expect(() => parseMembership(null)).toThrow();
    expect(() => parseMembership({ ...free, usage: { activeStudies: 0 } })).toThrow();
    expect(() => parseBilling({ status: "unknown", hasCustomer: false })).toThrow();
    expect(() => parseBilling({ status: "active", hasCustomer: true })).toThrow();
  });
  it("allows purchases for Free without nonterminal billing or a review flag", () => {
    const none = parseBilling({ status: "none", hasCustomer: false });
    expect(canUpgrade(free, none)).toBe(true);
    expect(canUpgrade(free, { ...none, status: "canceled" })).toBe(true);
    for (const status of ["active", "past_due", "incomplete", "trialing", "paused", "unpaid"]) expect(canUpgrade(free, { ...none, status })).toBe(false);
    expect(canUpgrade(free, { ...none, reviewRequired: true })).toBe(false);
    expect(canUpgrade({ ...free, planCode: "pro" }, none)).toBe(false);
  });
  it("accepts only the HTTPS Stripe Checkout origin", () => {
    expect(approvedCheckoutUrl("https://checkout.stripe.com/c/pay/test")).toBe("https://checkout.stripe.com/c/pay/test");
    for (const value of ["http://checkout.stripe.com/", "https://checkout.stripe.com.evil.test/", "https://user@checkout.stripe.com/", "https://checkout.stripe.com:8443/", "javascript:alert(1)", null]) expect(approvedCheckoutUrl(value)).toBeNull();
  });
  it("distinguishes quota errors from unknown failures and correctly attributes sponsor usage", () => {
    expect(studyChangeError("BS001")).toContain("your active sponsored Study limit");
    expect(studyChangeError("BS001", true)).toContain("Study sponsor");
    expect(studyChangeError("BS002", true)).toContain("no sponsoring account");
    expect(storageQuotaError("BS001")).toContain("Archiving alone does not release stored-file quota");
    expect(storageQuotaError("other")).toBeNull();
  });
});
