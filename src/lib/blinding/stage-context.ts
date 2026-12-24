import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudyTeam } from "@/lib/portfolio/projects";

export function stageTime(value: string) {
  return Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC"
    : "Time unavailable";
}

export function packageTitle(id: string, started?: string, position?: number) {
  return [position ? "Package " + position : "Package", started && "Created " + stageTime(started), "ID ending " + id.slice(-6)].filter(Boolean).join(" · ");
}

// Mirror the Study card ordering. Never use the display position for routing.
export async function stageTitle(client: SupabaseClient, studyId: string, id: string, started?: string) {
  if (started) {
    try {
      const { data, error, count } = await client.from("blinding_workflows")
        .select("id", { count: "exact" }).eq("study_id", studyId)
        .order("created_at", { ascending: false }).order("id", { ascending: false });
      if (!error && data && count === data.length) {
        const index = data.findIndex(row => row.id === id);
        if (index >= 0) return packageTitle(id, started, count - index);
      }
    } catch { /* Exact identity remains available when numbering is unavailable. */ }
  }
  return packageTitle(id, started);
}

export async function rosterNames(client: SupabaseClient, studyId: string) {
  const names = new Map<string, string>();
  try {
    const { data, error } = await client.rpc("get_study_team_v1", { p_study_id: studyId });
    if (!error && Array.isArray(data?.members)) {
      for (const member of (data as StudyTeam).members) {
        const name = member.name?.trim();
        if (name && !name.includes("@") && name !== member.email && name !== "Study member " + member.id.slice(0, 8)) {
          names.set(member.id, name);
        }
      }
    }
  } catch { /* Roster names are optional. Never change recipient eligibility. */ }
  return names;
}
