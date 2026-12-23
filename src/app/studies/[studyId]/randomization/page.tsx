import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { RandomizationWorkspace } from "@/components/randomization/RandomizationWorkspace";
import { CAPABILITIES, historyOffsets, type Member, type Workflow } from "@/lib/randomization/workspace";
import { conditionChoices, initializationNotice, mapProtocolRandomization } from "@/lib/randomization/protocol-defaults";
import { issueProtocolReference } from "@/lib/randomization/protocol-provenance-server";
import type { ProtocolProvenance } from "@/lib/randomization/protocol-provenance";
import { canManageCollection } from "@/lib/collection/model";
import { createClient } from "@/lib/supabase/server";

export default async function RandomizationPage({ params, searchParams }: {
  params: Promise<{ studyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { studyId } = await params;
  const offsets = historyOffsets(await searchParams);
  const client = await createClient();
  const { data: claims, error: authError } = await client.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) redirect("/login");
  const [study, capabilities] = await Promise.all([
    client.from("studies").select("id,name,lifecycle,file_protection").eq("id", studyId).maybeSingle(),
    client.from("study_capabilities").select("capability").eq("study_id", studyId).eq("user_id", userId),
  ]);
  if (study.error || capabilities.error) throw new Error("Unable to load randomization access.");
  if (!study.data) notFound();
  const current = new Set((capabilities.data ?? []).map(x => x.capability));
  const caps = CAPABILITIES.map(([cap])=>cap).filter(cap=>current.has(cap));
  const canManage = current.has("membership.manage") && current.has("capability.manage");
  if (!caps.length && !canManage) notFound();
  const [workflow, members] = await Promise.all([
    caps.length ? client.rpc("get_randomization_workflow_v1", { p_study_id: studyId, p_assignment_offset: offsets.assignments, p_grant_offset: offsets.grants, p_revelation_offset: offsets.revelations }) : Promise.resolve({ data: null, error: null }),
    canManage || caps.includes("randomization.release") ? client.rpc("list_randomization_members_v1", { p_study_id: studyId }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (workflow.error || members.error) throw new Error("Unable to load the randomization workflow. Refresh and try again.");
  // Only assignment/revelation operators need the opt-in mode flag.
  const mode = workflow.data && (caps.includes("randomization.assign") || caps.includes("randomization.reveal"))
    ? await client.rpc("collection_assignment_mode_v1", { p_study_id: studyId }) : { data: false, error: null };
  if (mode.error || typeof mode.data !== "boolean") throw new Error("Unable to verify enrollment linkage.");
  // Optional assistance is scoped to an unactivated active Study and a configurator.
  // The RPC independently enforces Protocol access and returns no full document.
  const protocol = !workflow.data && study.data.lifecycle === "active" && caps.includes("randomization.configure")
    ? await Promise.resolve().then(() => client.rpc("protocol_randomization_defaults_v1", { p_study_id: studyId })).catch(() => null) : null;
  const initial = protocol && !protocol.error ? mapProtocolRandomization(protocol.data) : null;
  const initialPlan = initial?.form;
  const protocolReference = initial ? issueProtocolReference(studyId, userId, protocol?.data, initial) : undefined;
  const provenance = workflow.data && caps.includes("randomization.configure")
    ? await client.rpc("get_randomization_protocol_provenance_v1", { p_study_id: studyId }) : null;
  const planProvenance = provenance && !provenance.error ? provenance.data as ProtocolProvenance | null : null;
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
    <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
      <Link className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60" href={`/studies/${studyId}`}>Back to Study</Link>
      <SignOutButton />
    </div>
    <header className="mt-6 print:hidden">
      <p className="text-sm text-black/60 dark:text-white/60">{study.data.name}</p>
      <h1 className="mt-1 text-3xl font-semibold">Random assignment</h1>
    </header>
    <RandomizationWorkspace key={`${studyId}:${userId}`} studyId={studyId} studyName={study.data.name} userId={userId} archived={study.data.lifecycle !== "active"} capabilities={caps} canManage={canManage} workflow={workflow.data as Workflow | null} members={(members.data ?? []) as Member[]} offsets={offsets} collectionIntegrated={mode.data} enrollmentPlanning={study.data.file_protection === "managed_at_rest_v1" && canManageCollection(current) && caps.includes("randomization.configure")} choices={protocol && !protocol.error ? conditionChoices(protocol.data) : undefined} initialNotice={initial ? initializationNotice(initial) : undefined} initialPlan={initialPlan} protocolReference={protocolReference} planProvenance={planProvenance}/>
  </main>;
}
