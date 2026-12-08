export type Membership = {
  planCode: string;
  planLabel: string;
  entitledUntil: string | null;
  limits: { activeStudies: number; storageBytes: number; randomizationCapacity: number };
  usage: { activeStudies: number; readyStorageBytes: number; reservedStorageBytes: number };
};
export type Billing = {
  status: string;
  hasCustomer: boolean;
  paidUntil: string | null;
  graceUntil: string | null;
  cancelAt: string | null;
  reviewRequired: boolean;
};
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid membership response");
  return value as Record<string, unknown>;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid resource count");
  return value;
}
function date(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("Invalid membership date");
  return value;
}
export function parseMembership(value: unknown): Membership {
  const m = object(value), limits = object(m.limits), usage = object(m.usage);
  if (typeof m.planCode !== "string" || !m.planCode || typeof m.planLabel !== "string" || !m.planLabel) throw new Error("Invalid membership plan");
  return { planCode: m.planCode, planLabel: m.planLabel, entitledUntil: date(m.entitledUntil),
    limits: { activeStudies: count(limits.activeStudies), storageBytes: count(limits.storageBytes), randomizationCapacity: count(limits.randomizationCapacity) },
    usage: { activeStudies: count(usage.activeStudies), readyStorageBytes: count(usage.readyStorageBytes), reservedStorageBytes: count(usage.reservedStorageBytes) } };
}
const statuses = new Set(["none", "active", "past_due", "incomplete", "incomplete_expired", "trialing", "paused", "unpaid", "canceled"]);
export function parseBilling(value: unknown): Billing {
  const b = object(value);
  if (typeof b.status !== "string" || !statuses.has(b.status) || typeof b.hasCustomer !== "boolean" ||
      (b.status !== "none" && typeof b.reviewRequired !== "boolean") ||
      (b.reviewRequired !== undefined && typeof b.reviewRequired !== "boolean")) throw new Error("Invalid billing status");
  return { status: b.status, hasCustomer: b.hasCustomer, paidUntil: date(b.paidUntil), graceUntil: date(b.graceUntil), cancelAt: date(b.cancelAt), reviewRequired: b.reviewRequired === true };
}
export function canUpgrade(membership: Membership, billing: Billing): boolean {
  return membership.planCode === "free" && !billing.reviewRequired && ["none", "canceled", "incomplete_expired"].includes(billing.status);
}
export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 MiB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toLocaleString("en-US", { maximumFractionDigits: 2 })} GiB`;
  if (bytes < 1024 ** 2 / 100) return "<0.01 MiB";
  return `${(bytes / 1024 ** 2).toLocaleString("en-US", { maximumFractionDigits: 2 })} MiB`;
}
export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value)) + " UTC";
}
export function usagePercent(used: number, limit: number): number {
  return limit > 0 ? Math.min(100, used / limit * 100) : used > 0 ? 100 : 0;
}
export function studyChangeError(code: string | undefined, restoring = false): string {
  if (code === "BS001") return restoring ? "The Study sponsor has reached the active Study limit. Ask the sponsor to archive another Study when appropriate or increase their membership allowance." : "You have reached your active sponsored Study limit. Archive a Study when appropriate or increase your membership allowance.";
  if (code === "BS002") return "This Study has no sponsoring account. Contact support before adding resources.";
  return restoring ? "Unable to restore the Study. Check your access and try again." : "Unable to create the Study. Please try again.";
}
export function storageQuotaError(code: string | undefined): string | null {
  if (code === "BS001") return "The Study sponsor has insufficient hosted file storage allowance. Ask the sponsor to review their membership usage or increase their allowance. Archiving alone does not release stored-file quota.";
  if (code === "BS002") return "This Study has no sponsoring account. Contact support before adding resources.";
  return null;
}
export function approvedCheckoutUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.origin === "https://checkout.stripe.com" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export type CollectionUsage = { usedBytes: number; limitBytes: number; continuityUsedBytes?: number; continuityLimitBytes?: number };
export function parseCollectionUsage(value: unknown): CollectionUsage {
  const u = object(value);
  return { usedBytes: count(u.usedBytes), limitBytes: count(u.limitBytes), ...(u.continuityUsedBytes !== undefined || u.continuityLimitBytes !== undefined ? { continuityUsedBytes: count(u.continuityUsedBytes), continuityLimitBytes: count(u.continuityLimitBytes) } : {}) };
}
