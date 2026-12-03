import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { verifiedEvent } from "./server";
import type { BillingConfig } from "./config";
const c: BillingConfig = { key: "rk_test_fixture", webhookSecret: "whsec_fixture", account: "acct_fixture", live: false, price: "price_fixture", origin: "http://localhost:3000", supabaseUrl: "https://fixture.supabase.co", serviceKey: "fixture" };
function sign(live: boolean, account?: string, offset = 0) {
  const raw = Buffer.from(JSON.stringify({ id: "evt_fixture", object: "event", type: "invoice.paid", livemode: live, account, data: { object: {} } }));
  const timestamp = Math.floor(Date.now()/1000) + offset;
  const digest = createHmac("sha256", c.webhookSecret).update(`${timestamp}.${raw.toString("utf8")}`).digest("hex");
  return {raw, signature: `t=${timestamp},v1=${digest}`};
}
describe("Stripe webhook verification", () => {
  it("verifies exact signed body and rejects tampering", () => {
    const x = sign(false);
    expect(verifiedEvent(x.raw,x.signature,c).id).toBe("evt_fixture");
    expect(() => verifiedEvent(Buffer.concat([x.raw,Buffer.from(" ")]),x.signature,c)).toThrow();
  });
  it("rejects live, foreign account and stale signatures", () => {
    for (const x of [sign(true), sign(false,"acct_other"), sign(false,undefined,-600)]) expect(() => verifiedEvent(x.raw,x.signature,c)).toThrow();
  });
});
