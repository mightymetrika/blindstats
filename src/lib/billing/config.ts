// Server-only configuration. Never pass any of these values to the client.
export const STRIPE_API_VERSION = "2026-11-18.endive" as const;
const DEV_PROJECT = "kfrfemqoalzxwzecyjjf";
const PROD_PROJECT = "nafujgfnylnvmmhpbpot";
const DEV_ACCOUNT = "acct_1UiRw5DhKReV3uLf";
// Dedicated BlindStats LIVE account, independently verified via the Stripe API.
// Production deployment remains a separately authorized release operation.
const APPROVED_LIVE_ACCOUNT = "acct_1Uid8sDRJZvmAJeB";
export type BillingConfig = {
  key: string; webhookSecret: string; account: string; live: boolean;
  price: string; origin: string; supabaseUrl: string; serviceKey: string;
};
export function billingConfig(env: NodeJS.ProcessEnv = process.env): BillingConfig {
  const key = env.STRIPE_SECRET_KEY ?? "";
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET ?? "";
  const account = env.STRIPE_ACCOUNT_ID ?? "";
  const price = env.STRIPE_PRO_PRICE_ID ?? "";
  const live = env.STRIPE_EXPECTED_MODE === "live";
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
  if (!live && env.STRIPE_EXPECTED_MODE !== "test") throw new Error("Billing mode not configured");
  if (!new RegExp(`^rk_${live ? "live" : "test"}_[A-Za-z0-9_]+$`).test(key) ||
      !/^whsec_[A-Za-z0-9_]+$/.test(webhookSecret) || !/^acct_[A-Za-z0-9]+$/.test(account) ||
      !/^price_[A-Za-z0-9]+$/.test(price) || !serviceKey) throw new Error("Billing configuration incomplete");
  if (supabaseUrl !== `https://${live ? PROD_PROJECT : DEV_PROJECT}.supabase.co` ||
      account !== (live ? APPROVED_LIVE_ACCOUNT : DEV_ACCOUNT)) throw new Error("Billing environment mismatch");
  if ((env.VERCEL_ENV === "production") !== live && env.VERCEL_ENV) throw new Error("Deployment mode mismatch");
  const origin = new URL(env.BLINDSTATS_APP_URL ?? "");
  if (origin.origin !== env.BLINDSTATS_APP_URL || origin.username || origin.password ||
      (live ? origin.origin !== "https://blindstats.com" :
        !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)) &&
        !(origin.protocol === "https:" && origin.hostname.endsWith(".vercel.app")))) throw new Error("Invalid billing return origin");
  return { key, webhookSecret, account, live, price, origin: origin.origin, supabaseUrl, serviceKey };
}
