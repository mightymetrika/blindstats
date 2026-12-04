"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { studyChangeError } from "@/lib/membership/presentation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function changeStudyLifecycle(studyId: string, _previous: { error: string } | null, data: FormData): Promise<{ error: string } | null> {
  void _previous;
  const next = data.get("lifecycle");
  if (!UUID.test(studyId) || (next !== "active" && next !== "archived")) return { error: "Invalid Study lifecycle request." };
  const restoring = next === "active";
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claimsData?.claims?.sub) redirect("/login");
  const { data: permitted, error: permissionError } = await supabase.rpc("has_study_capability", {
    target_study_id: studyId, target_capability: "study.manage",
  });
  if (permissionError || permitted !== true) return { error: "You are not authorized to manage this Study." };
  // Session-bound RLS is authoritative. Compare-and-set avoids overwriting a
  // concurrent lifecycle change; the existing DB trigger enforces sponsor quota.
  const { data: changed, error } = await supabase.from("studies").update({ lifecycle: next })
    .eq("id", studyId).eq("lifecycle", restoring ? "archived" : "active").select("id").maybeSingle();
  if (error) return { error: restoring ? studyChangeError(error.code, true) : "Unable to archive the Study. Check your access and try again." };
  if (!changed) return { error: "The Study status or your access may have changed. Refresh the page before trying again." };
  revalidatePath("/studies");
  revalidatePath("/membership");
  revalidatePath(`/studies/${studyId}`);
  redirect(`/studies/${studyId}`);
}
