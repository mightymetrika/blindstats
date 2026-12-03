import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { BillingConflict, createBillingCheckout } from "@/lib/billing/server";
import { billingConfig } from "@/lib/billing/config";
export const runtime = "nodejs";
function response(body: object, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(request: Request) {
  try {
    const c = billingConfig();
    if (request.headers.get("origin") !== c.origin) return response({ error: "Cross-origin Checkout rejected." }, 403);
    const auth = await createClient();
    const { data, error } = await auth.auth.getClaims();
    const user = data?.claims?.sub;
    if (error || typeof user !== "string" || !/^[0-9a-f-]{36}$/i.test(user)) return response({ error: "Authentication required." }, 401);
    return response({ url: await createBillingCheckout(user, c) }, 200);
  } catch (error) {
    if (error instanceof BillingConflict) return response({ error: error.message }, 409);
    return response({ error: "Checkout is temporarily unavailable. Please try again or contact support." }, 503);
  }
}
