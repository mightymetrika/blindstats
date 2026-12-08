import Link from "next/link";
import { canUpgrade, formatBytes, formatDate, usagePercent, type Billing, type Membership, type CollectionUsage } from "@/lib/membership/presentation";
import { UpgradeButton } from "./UpgradeButton";

const card = "rounded-2xl border border-black/10 p-6 dark:border-white/15";
function Resource({ label, used, limit, storage = false }: { label: string; used: number; limit: number; storage?: boolean }) {
  const format = storage ? formatBytes : (n: number) => n.toLocaleString("en-US");
  return <div>
    <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{label}</span><span>{format(used)} / {format(limit)}</span></div>
    <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/15"><div className="h-full rounded-full bg-foreground" style={{ width: `${usagePercent(used, limit)}%` }} /></div>
    {used >= limit && <p className="mt-1 text-sm text-black/65 dark:text-white/65">{used > limit ? "Above allowance" : "Allowance reached"}. Existing research is not automatically removed.</p>}
  </div>;
}
const statusLabels: Record<string, string> = { none: "No subscription", active: "Active", past_due: "Payment overdue", incomplete: "Payment incomplete", incomplete_expired: "Checkout expired", trialing: "Trial", paused: "Paused", unpaid: "Unpaid", canceled: "Canceled" };
export function MembershipOverview({ membership, billing, checkoutAvailable, collectionUsage }: { membership: Membership; billing: Billing | null; checkoutAvailable: boolean; collectionUsage?: CollectionUsage | null }) {
  const { limits, usage } = membership;
  const upgrade = billing !== null && canUpgrade(membership, billing);
  return <>
    <section className={`mt-8 ${card}`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Current membership</h2><span className="rounded-full border border-black/15 px-3 py-1 text-sm font-medium dark:border-white/20">{membership.planLabel}</span></div>
      {membership.entitledUntil && <p className="mt-2 text-sm">Current access through {formatDate(membership.entitledUntil)}.</p>}
      <div className="mt-6 space-y-5">
        <Resource label="Active sponsored Studies" used={usage.activeStudies} limit={limits.activeStudies} />
        <Resource label="Hosted research storage" used={usage.readyStorageBytes + usage.reservedStorageBytes} limit={limits.storageBytes} storage />
        <p className="-mt-3 text-sm text-black/60 dark:text-white/60">Stored: {formatBytes(usage.readyStorageBytes)} · Pending reservations: {formatBytes(usage.reservedStorageBytes)}</p>
        {collectionUsage ? <><Resource label="Hosted collection data" used={collectionUsage.usedBytes} limit={collectionUsage.limitBytes} storage /><p className="-mt-3 text-sm text-black/60 dark:text-white/60">Logical collection bytes, separate from research-file storage; historical responses and archived records count.</p>{collectionUsage.continuityLimitBytes !== undefined && collectionUsage.continuityUsedBytes !== undefined && <><Resource label="Collection continuity reserve" used={collectionUsage.continuityUsedBytes} limit={collectionUsage.continuityLimitBytes} storage/><p className="-mt-3 text-sm text-black/60 dark:text-white/60">One-time sponsor-wide reserve for recording or correcting existing assessments after the ordinary allowance is reached. It is not replenished by archiving or membership changes.</p></>}</> : collectionUsage === null ? <p className="text-sm">Collection usage temporarily unavailable.</p> : null}
        <p className="text-sm"><span className="font-medium">New randomization plan capacity:</span> {limits.randomizationCapacity.toLocaleString("en-US")} units per plan</p>
      </div>
      <p className="mt-5 text-sm text-black/60 dark:text-white/60">Allowances apply to Studies you sponsor, not all Studies you participate in. Archiving frees an active Study slot but does not release stored-file quota. Existing research and authorized access are not automatically removed when membership changes.</p>
      <Link href="/studies" className="mt-3 inline-block text-sm font-medium underline underline-offset-4">View Studies</Link>
    </section>
    <section className={`mt-6 ${card}`}>
      <h2 className="text-xl font-semibold">Subscription</h2>
      {!billing ? <p role="status" className="mt-3 text-sm">Billing information is temporarily unavailable. Refresh before starting a purchase.</p> : <div className="mt-3 space-y-2 text-sm">
        <p>Status: {statusLabels[billing.status]}</p>
        {billing.paidUntil && <p>Paid through: {formatDate(billing.paidUntil)}</p>}
        {billing.cancelAt && <p>Scheduled cancellation: {formatDate(billing.cancelAt)}. Paid access remains subject to the verified entitlement above.</p>}
        {billing.graceUntil && <p>Payment grace period ends: {formatDate(billing.graceUntil)}.</p>}
        {billing.reviewRequired && <p role="status">Billing needs review. Contact support if you need assistance.</p>}
        {membership.planCode === "free" && !upgrade && !billing.reviewRequired && <p>Paid access is not currently verified. Check the subscription in Link and refresh this page after payment verification.</p>}
        {billing.hasCustomer && billing.status !== "none" && <div className="pt-2"><a href="https://app.link.com/" className="inline-block rounded-lg border border-black/15 px-4 py-2 font-medium dark:border-white/20">Manage subscription through Link</a><p className="mt-2 text-black/60 dark:text-white/60">Use the email from Checkout to find your subscription in Link’s Recurring section.</p></div>}
      </div>}
    </section>
    <section className="mt-8">
      <h2 className="text-xl font-semibold">Compare memberships</h2>
      <p className="mt-2 text-sm text-black/60 dark:text-white/60">Both plans include the same core research workflows. Pro increases the resource allowances and may include optional budget-limited instrument assistance when enabled.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <article className={card}><h3 className="text-lg font-semibold">Free</h3><p className="mt-2 text-2xl font-semibold">$0</p><ul className="mt-4 space-y-2 text-sm"><li>3 active sponsored Studies</li><li>100 MiB hosted research storage</li><li>1,000 units per new randomization plan</li><li>25 MiB hosted collection data</li></ul></article>
        <article className={card}><h3 className="text-lg font-semibold">Pro</h3><p className="mt-2 text-2xl font-semibold">$10 <span className="text-sm font-normal">USD/month + applicable tax</span></p><ul className="mt-4 space-y-2 text-sm"><li>20 active sponsored Studies</li><li>1 GiB hosted research storage</li><li>10,000 units per new randomization plan</li><li>250 MiB hosted collection data</li></ul>
          {upgrade && checkoutAvailable ? <UpgradeButton /> : upgrade ? <p className="mt-4 text-sm">Checkout is currently unavailable.</p> : membership.planCode === "pro" ? <p className="mt-4 text-sm font-medium">Your current plan</p> : null}
          <p className="mt-3 text-sm text-black/60 dark:text-white/60">Renews monthly until canceled. Manage payment details and cancellation through Link.</p>
        </article>
      </div>
    </section>
  </>;
}
