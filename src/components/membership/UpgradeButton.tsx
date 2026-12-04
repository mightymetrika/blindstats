"use client";

import { useRef, useState } from "react";
import { approvedCheckoutUrl } from "@/lib/membership/presentation";

export function UpgradeButton() {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upgrade() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    let navigating = false;
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", cache: "no-store" });
      const result = await response.json();
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : "Unable to open Checkout. Try again.");
        return;
      }
      const url = approvedCheckoutUrl(result.url);
      if (!url) throw new Error("Unexpected Checkout response");
      window.location.assign(url);
      navigating = true;
    } catch {
      setError("Unable to open Checkout. Try again or contact support.");
    } finally {
      if (!navigating) { inFlight.current = false; setPending(false); }
    }
  }

  return <div className="mt-4 space-y-2">
    <button type="button" disabled={pending} onClick={upgrade} className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:cursor-wait disabled:opacity-60">
      {pending ? "Opening Checkout…" : "Upgrade to Pro"}
    </button>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
  </div>;
}
