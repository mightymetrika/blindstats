import { NextResponse } from "next/server";
import { billingConfig } from "@/lib/billing/config";
import { reconcileEvent, verifiedEvent } from "@/lib/billing/server";
export const runtime = "nodejs";
export async function POST(request: Request) {
  let c;
  try { c = billingConfig(); } catch { return NextResponse.json({ error: "Billing unavailable" }, { status: 503 }); }
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  let event;
  try {
    const raw = Buffer.from(await request.arrayBuffer());
    if (raw.length > 2_000_000) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    event = verifiedEvent(raw, signature, c);
  } catch { return NextResponse.json({ error: "Invalid event" }, { status: 400 }); }
  try {
    await reconcileEvent(event, c);
    return NextResponse.json({ received: true });
  } catch {
    // Only an event identifier is safe to log. Stripe retries non-2xx events.
    console.error("Billing event needs retry", event.id);
    return NextResponse.json({ error: "Reconciliation pending" }, { status: 503 });
  }
}
