import { describe, expect, it } from "vitest";
import { billingConfig } from "./config";
const env = { NODE_ENV: "test" as const, STRIPE_SECRET_KEY: "rk_test_fixture", STRIPE_WEBHOOK_SECRET: "whsec_fixture", STRIPE_ACCOUNT_ID: "acct_1UiRw5DhKReV3uLf", STRIPE_EXPECTED_MODE: "test", STRIPE_PRO_PRICE_ID: "price_fixture", SUPABASE_SERVICE_ROLE_KEY: "fixture", NEXT_PUBLIC_SUPABASE_URL: "https://kfrfemqoalzxwzecyjjf.supabase.co", BLINDSTATS_APP_URL: "http://localhost:3000" };
const liveEnv = { ...env, STRIPE_ACCOUNT_ID: "acct_1Uid8sDRJZvmAJeB",
  STRIPE_EXPECTED_MODE: "live", STRIPE_SECRET_KEY: "rk_live_fixture",
  STRIPE_PRO_PRICE_ID: "price_1Uk64MDRJZvmAJeBym4rRkpy",
  NEXT_PUBLIC_SUPABASE_URL: "https://nafujgfnylnvmmhpbpot.supabase.co",
  VERCEL_ENV: "production", BLINDSTATS_APP_URL: "https://blindstats.com" };
describe("billing environment", () => {
  it("accepts the dedicated BlindStats LIVE account in Production", () => {
    expect(billingConfig(liveEnv)).toMatchObject({ live: true,
      account: "acct_1Uid8sDRJZvmAJeB", origin: "https://blindstats.com",
      supabaseUrl: "https://nafujgfnylnvmmhpbpot.supabase.co" });
  });
  it("rejects cross-environment LIVE configuration", () => {
    for (const overrides of [
      { STRIPE_SECRET_KEY: "rk_test_fixture" },
      { STRIPE_EXPECTED_MODE: "test" },
      { NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL },
      { VERCEL_ENV: "preview" },
      { BLINDSTATS_APP_URL: env.BLINDSTATS_APP_URL },
      { STRIPE_WEBHOOK_SECRET: "" },
    ]) expect(() => billingConfig({ ...liveEnv, ...overrides })).toThrow();
    expect(() => billingConfig({ ...env, STRIPE_ACCOUNT_ID: liveEnv.STRIPE_ACCOUNT_ID })).toThrow();
  });
  it("accepts only the intended Development account and mode", () => {
    expect(billingConfig(env).live).toBe(false);
    for (const overrides of [{ STRIPE_ACCOUNT_ID: "acct_other" }, { STRIPE_SECRET_KEY: "rk_live_fixture" }, { NEXT_PUBLIC_SUPABASE_URL: "https://nafujgfnylnvmmhpbpot.supabase.co" }, { VERCEL_ENV: "production" }, { STRIPE_EXPECTED_MODE: "live" }]) expect(() => billingConfig({...env,...overrides})).toThrow();
  });
  it("rejects both OpenPayables accounts and all unapproved live accounts", () => {
    expect(() => billingConfig({ ...env, STRIPE_ACCOUNT_ID: "acct_1Ucqb8PGvHvd36JR" })).toThrow();
    for (const account of ["acct_1R72guAS9QZRyQE2", "acct_1Ucqb8PGvHvd36JR", "acct_1UiRw5DhKReV3uLf", "acct_unapproved" ]) {
      expect(() => billingConfig({ ...env, STRIPE_ACCOUNT_ID: account,
        STRIPE_EXPECTED_MODE: "live", STRIPE_SECRET_KEY: "rk_live_fixture",
        NEXT_PUBLIC_SUPABASE_URL: "https://nafujgfnylnvmmhpbpot.supabase.co",
        VERCEL_ENV: "production", BLINDSTATS_APP_URL: "https://blindstats.com" })).toThrow();
    }
  });
  it("rejects missing signing secret and untrusted return URL", () => {
    for (const overrides of [{ STRIPE_WEBHOOK_SECRET: "" }, { BLINDSTATS_APP_URL: "https://evil.example" }, { BLINDSTATS_APP_URL: "http://localhost:3000/path" }]) expect(() => billingConfig({...env,...overrides})).toThrow();
  });
});
