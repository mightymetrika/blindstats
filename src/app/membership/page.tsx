import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { MembershipOverview } from "@/components/membership/MembershipOverview";
import { parseMembership, parseBilling, parseCollectionUsage, type Membership, type Billing, type CollectionUsage } from "@/lib/membership/presentation";
import { billingConfig } from "@/lib/billing/config";
import { createClient } from "@/lib/supabase/server";

export default async function MembershipPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");
  const [membershipResult, billingResult, collectionResult] = await Promise.all([
    supabase.rpc("get_my_membership_v1"), supabase.rpc("get_my_billing_v1"), supabase.rpc("get_my_collection_usage_v1"),
  ]);
  let membership: Membership | null = null;
  let billing: Billing | null = null;
  let checkoutAvailable = false;
  let collectionUsage: CollectionUsage | null = null;
  try { if (!collectionResult.error) collectionUsage = parseCollectionUsage(collectionResult.data); } catch { /* Do not invent resource counts. */ }
  try { if (!membershipResult.error) membership = parseMembership(membershipResult.data); } catch { /* Fail closed, not Free. */ }
  try { if (!billingResult.error) billing = parseBilling(billingResult.data); } catch { /* No purchase if status is unknown. */ }
  try { billingConfig(); checkoutAvailable = true; } catch { /* No configuration or secrets leave the server. */ }
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
    <div className="flex flex-wrap items-center justify-between gap-4"><Link href="/studies" className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60">Back to Studies</Link><SignOutButton /></div>
    <header className="mt-6"><h1 className="text-3xl font-semibold">Membership</h1><p className="mt-2 text-sm text-black/60 dark:text-white/60">Your account’s plan, resource allowances and subscription.</p></header>
    <p className="mt-3 text-sm text-black/60 dark:text-white/60"><Link href="/policies" className="font-medium underline underline-offset-4">About, pricing, terms and privacy policy</Link></p>
    {membership ? <MembershipOverview membership={membership} billing={billing} checkoutAvailable={checkoutAvailable} collectionUsage={collectionUsage} /> : <section role="alert" className="mt-8 rounded-2xl border border-black/10 p-6 dark:border-white/15"><h2 className="text-lg font-semibold">Membership information unavailable</h2><p className="mt-2 text-sm">Refresh this page to try again. Your current access has not been changed.</p><Link href="/membership" className="mt-3 inline-block text-sm underline">Try again</Link></section>}
  </main>;
}
