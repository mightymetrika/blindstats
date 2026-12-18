import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { ResearchUnitsWorkspace } from "@/components/research-units/ResearchUnitsWorkspace";
import { canOpenResearchUnits, parseFilters, type Overview } from "@/lib/research-units/model";
import { collectionProtocolDefaults, type CollectionProtocolDefaults } from "@/lib/collection/protocol-defaults";
import { createClient } from "@/lib/supabase/server";

export default async function ResearchUnitsPage({
  params,
  searchParams,
}: {
  params: Promise<{ studyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { studyId } = await params;
  const filters = parseFilters(await searchParams);
  const client = await createClient();
  const { data: claims, error: authError } = await client.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) redirect("/login");
  const [study, capabilities] = await Promise.all([
    client.from("studies").select("id,name,lifecycle,file_protection").eq("id", studyId).maybeSingle(),
    client.from("study_capabilities").select("capability").eq("study_id", studyId).eq("user_id", userId),
  ]);
  if (study.error || capabilities.error) throw new Error("Unable to load research unit access.");
  if (
    !study.data ||
    !canOpenResearchUnits(
      new Set<string>((capabilities.data ?? []).map((c) => c.capability)),
      study.data.file_protection,
    )
  )
    notFound();
  const result = await client.rpc("research_units_overview_v2", {
    p_study_id: studyId,
    p_query: filters.q,
    p_progress: filters.progress,
    p_offset: filters.offset,
    p_unit_id: filters.unit,
    p_task_offset: filters.taskOffset,
    p_focus: filters.focus ?? "",
    p_phase: filters.phase ?? "all",
    p_parent: filters.parent ?? null,
    p_type: filters.type ?? "",
  });
  if (result.error?.code === "42501") notFound();
  if (result.error || !result.data) throw new Error("Unable to load research units. Refresh and try again.");
  let recommendations: CollectionProtocolDefaults | null = null;
  if (study.data.lifecycle === "active") {
    try {
      const protocol = await client.rpc("protocol_get_v1", { p_study_id: studyId });
      if (!protocol.error) recommendations = collectionProtocolDefaults(protocol.data);
    } catch {
      /* Optional assistance must not interrupt ordinary registration. */
    }
  }
  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60"
          href={`/studies/${studyId}`}
        >
          Back to Study
        </Link>
        <SignOutButton />
      </div>
      <header className="mt-6">
        <p className="text-sm text-black/60 dark:text-white/60">{study.data.name}</p>
        <h1 className="mt-1 text-3xl font-semibold">Research units</h1>
      </header>
      <ResearchUnitsWorkspace
        key={`${studyId}:${userId}`}
        studyId={studyId}
        archived={study.data.lifecycle !== "active"}
        overview={result.data as Overview}
        filters={filters}
        recommendations={recommendations}
      />
    </main>
  );
}
