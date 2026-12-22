import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { CollectionWorkspace } from "@/components/collection/CollectionWorkspace";
import { canEnterCollection, canManageCollection, type Lists, type SavedDraft, type TaskDetail, type Unit, parseDefinition } from "@/lib/collection/model";
import { collectionProtocolDefaults, type CollectionProtocolDefaults } from "@/lib/collection/protocol-defaults";
import { protocolAccess } from "@/lib/protocol/model";
import { aiConfig } from "@/lib/collection/ai";
import { parseMembership } from "@/lib/membership/presentation";
import { canOpenResearchUnits, isUuid, type Overview } from "@/lib/research-units/model";
import { createClient } from "@/lib/supabase/server";

export default async function CollectionPage({ params, searchParams }: { params: Promise<{ studyId: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { studyId } = await params;
  const client = await createClient();
  const { data: claims, error: authError } = await client.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) redirect("/login");
  const [study, capabilities] = await Promise.all([
    client.from("studies").select("id,name,lifecycle,file_protection").eq("id", studyId).maybeSingle(),
    client.from("study_capabilities").select("capability").eq("study_id", studyId).eq("user_id", userId),
  ]);
  if (study.error || capabilities.error) throw new Error("Unable to load collection access.");
  const caps = new Set<string>((capabilities.data ?? []).map(x => x.capability));
  const admin = canManageCollection(caps);
  if (!study.data || (!admin && !canEnterCollection(caps))) notFound();
  const supported = study.data.file_protection === "managed_at_rest_v1";
  let aiAvailable = false;
  if (supported && admin && study.data.lifecycle === "active" && aiConfig()) {
    try { const membership = await client.rpc("get_my_membership_v1"); aiAvailable = !membership.error && parseMembership(membership.data).planCode === "pro"; } catch { /* Manual editing remains available. */ }
  }
  let protocolDefaults: CollectionProtocolDefaults | null = null;
  if (supported && admin && study.data.lifecycle === "active" && protocolAccess(caps).view) {
    try {
      const protocol = await client.rpc("protocol_get_v1", { p_study_id: studyId });
      if (!protocol.error) protocolDefaults = collectionProtocolDefaults(protocol.data);
    } catch { /* Optional assistance must not interrupt ordinary Collection. */ }
  }
  let initial: Lists | null = null;
  let drafts: SavedDraft[] = [];
  if (supported && admin) {
    const result = await Promise.all((["units", "instruments", "occasions", "tasks"] as const).map(kind => client.rpc("collection_list_v1", { p_study_id: studyId, p_kind: kind, p_offset: 0 })));
    if (result.some(r => r.error || !Array.isArray(r.data))) throw new Error("Unable to load collection workspace. Refresh and try again.");
    initial = { units: result[0].data, instruments: result[1].data, occasions: result[2].data, tasks: result[3].data } as Lists;
    const saved = await client.rpc("collection_list_drafts_v1", { p_study_id: studyId, p_offset: 0 });
    if (saved.error || !Array.isArray(saved.data)) throw new Error("Unable to load saved drafts.");
    drafts = saved.data as SavedDraft[];
  } else if (supported) {
    const tasks = await client.rpc("collection_my_tasks_v1", { p_study_id: studyId, p_offset: 0 });
    if (tasks.error || !Array.isArray(tasks.data)) notFound();
    initial = { units: [], instruments: [], occasions: [], tasks: tasks.data } as Lists;
  }
  const paramsQuery = await searchParams;
  const requestedTask = paramsQuery?.task;
  const requestedUnit = paramsQuery?.unit;
  const canReviewSchedule = canOpenResearchUnits(caps, study.data.file_protection);
  let initialUnit: Unit | null = null;
  // Reuse the same authorized exact-unit overview used by Research Units.
  // No query on ordinary visits or for ineligible viewers.
  if (supported && canReviewSchedule && study.data.lifecycle === "active" && !requestedTask && isUuid(requestedUnit)) {
    try {
      const result = await client.rpc("research_units_overview_v2", {
        p_study_id: studyId, p_query: "", p_progress: "all", p_offset: 0, p_unit_id: requestedUnit,
        p_task_offset: 0, p_focus: "", p_phase: "all", p_parent: null, p_type: "",
      });
      const selected = (result.data as Overview | null)?.selected;
      if (!result.error && selected?.id === requestedUnit) initialUnit = {
        id: selected.id, research_id: selected.research_id, unit_type: selected.unit_type, parent_id: selected.parent_id,
      };
    } catch { /* Keep ordinary Collection available with a clearly unselected unit. */ }
  }
  let initialTask: TaskDetail | null = null;
  if (supported && admin && protocolAccess(caps).admin && isUuid(requestedTask)) {
    const result = await client.rpc("collection_get_task_v1", { p_study_id: studyId, p_task_id: requestedTask });
    if (result.error || !result.data) notFound();
    initialTask = result.data as TaskDetail;
    parseDefinition(initialTask.definition);
  }
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
    <div className="flex flex-wrap items-center justify-between gap-4"><Link className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60" href={`/studies/${studyId}`}>Back to Study</Link><SignOutButton/></div>
    <header className="mt-6"><p className="text-sm text-black/60 dark:text-white/60">{study.data.name}</p><h1 className="mt-1 text-3xl font-semibold">Data collection</h1></header>
    {initial ? <CollectionWorkspace key={`${studyId}:${userId}:${initialTask?.id ?? (isUuid(requestedUnit) ? requestedUnit : "default")}`} studyId={studyId} archived={study.data.lifecycle !== "active"} initial={initial} initialDrafts={drafts} admin={admin} aiAvailable={aiAvailable} protocolDefaults={protocolDefaults} initialTask={initialTask} initialUnit={initialUnit} unitUnavailable={!!requestedUnit && !requestedTask && !initialUnit && canReviewSchedule && study.data.lifecycle === "active"} canReviewSchedule={canReviewSchedule} canConfigureEnrollment={admin && caps.has("randomization.configure")}/> : <p className="mt-6 text-sm">Hosted collection is unavailable for recipient-only encrypted Studies. Existing file protection remains unchanged.</p>}
  </main>;
}
