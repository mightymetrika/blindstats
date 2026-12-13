import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignOutButton";
import { TeamForm } from "@/components/portfolio/TeamForm";
import { canEnterCollection, canManageCollection } from "@/lib/collection/model";
import type { StudyTeam } from "@/lib/portfolio/projects";
import { protocolAccess } from "@/lib/protocol/model";
import { CAPABILITIES } from "@/lib/randomization/workspace";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "members", label: "Members" },
  { id: "activity", label: "Activity" },
] as const;
const panel = "rounded-2xl border border-black/10 p-6 dark:border-white/15";
const muted = "text-sm text-black/60 dark:text-white/60";

// The server projection contains only fixed event kinds and timestamps. Map
// those kinds locally so user-authored workflow content cannot become feed text.
const activityDetails = {
  member_added: { label: "Current Study member added", destination: "team?view=members", link: "Members" },
  protocol_committed: { label: "Protocol version committed", destination: "protocol", link: "Research protocol" },
  randomization_activated: { label: "Random assignment plan activated", destination: "randomization", link: "Random assignment" },
  instrument_published: { label: "Instrument version published", destination: "collection", link: "Data collection" },
} as const;
type Activity = { kind: keyof typeof activityDetails; occurred_at: string };
const activityDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function parseActivity(data: unknown): Activity[] {
  if (!Array.isArray(data) || data.length > 20) throw new Error("Unable to load Study activity.");
  return data.map((row: unknown) => {
    if (!row || typeof row !== "object" || !("kind" in row) || !("occurred_at" in row)
      || typeof row.kind !== "string" || !Object.hasOwn(activityDetails, row.kind)
      || typeof row.occurred_at !== "string" || !Number.isFinite(Date.parse(row.occurred_at))) {
      throw new Error("Unable to load Study activity.");
    }
    return { kind: row.kind as Activity["kind"], occurred_at: row.occurred_at };
  });
}

function ActivityList({ events, base }: { events: Activity[]; base: string }) {
  return events.length ? <ul className="mt-2 divide-y divide-black/10 dark:divide-white/15">
    {events.map((event, index) => {
      const detail = activityDetails[event.kind];
      return <li key={`${event.kind}-${event.occurred_at}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div>
          <p className="text-sm font-medium">{detail.label}</p>
          <time dateTime={event.occurred_at} className={muted}>{activityDate.format(new Date(event.occurred_at))} UTC</time>
        </div>
        <Link href={`${base}/${detail.destination}`} className="text-sm underline underline-offset-4">{detail.link}</Link>
      </li>;
    })}
  </ul> : <p className={`${muted} mt-2`}>No activity is available to you yet.</p>;
}

export default async function StudyTeamPage({ params, searchParams }: {
  params: Promise<{ studyId: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { studyId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studyId)) notFound();
  const requestedView = (await searchParams).view;
  const view = requestedView === "members" || requestedView === "activity" ? requestedView : "overview";
  const client = await createClient();
  const { data: claims, error: authError } = await client.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) redirect("/login");

  // The existing RPC is the authoritative roster and membership gate. Do not
  // retrieve workflow context before this gate succeeds.
  const { data, error } = await client.rpc("get_study_team_v1", { p_study_id: studyId });
  if (error?.code === "42501") notFound();
  if (error || !data) throw new Error("Unable to load Study team.");
  const team = data as StudyTeam;
  const study = await client.from("studies").select("name,lifecycle,file_protection").eq("id", studyId).maybeSingle();
  if (study.error) throw new Error("Unable to load Study dashboard.");
  if (!study.data) notFound();
  const archived = study.data.lifecycle !== "active";
  const base = `/studies/${studyId}`;
  const shortcuts: { label: string; href: string }[] = [];

  if (view === "overview") {
    const [capabilities, workflow] = await Promise.all([
      client.from("study_capabilities").select("capability").eq("study_id", studyId).eq("user_id", userId),
      // The existing Study page exposes the latest blinding workflow to Study
      // members. Only retrieve its identifier here, not plans or workflow state.
      client.from("blinding_workflows").select("id").eq("study_id", studyId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (capabilities.error || workflow.error) throw new Error("Unable to load Study workflow shortcuts.");
    const caps = new Set<string>((capabilities.data ?? []).map(entry => entry.capability));
    if (protocolAccess(caps).view) shortcuts.push({ label: "Research protocol", href: `${base}/protocol` });
    if (workflow.data) shortcuts.push({ label: "Blinding", href: `${base}/blinding/${workflow.data.id}` });
    if ((caps.has("membership.manage") && caps.has("capability.manage")) || CAPABILITIES.some(([cap]) => caps.has(cap))) {
      shortcuts.push({ label: "Random assignment", href: `${base}/randomization` });
    }
    if (study.data.file_protection === "managed_at_rest_v1" && (canManageCollection(caps) || canEnterCollection(caps))) {
      shortcuts.push({ label: "Data collection", href: `${base}/collection` });
    }
  }

  let activity: Activity[] = [];
  if (view !== "members") {
    const { data: events, error: activityError } = await client.rpc("get_study_activity_v1", { p_study_id: studyId });
    if (activityError?.code === "42501") notFound();
    if (activityError) throw new Error("Unable to load Study activity.");
    activity = parseActivity(events);
  }

  return <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-10">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <Link href={base} className="text-sm font-medium text-black/60 underline underline-offset-4 dark:text-white/60">Back to Study</Link>
      <SignOutButton />
    </div>
    <header className="mt-6">
      <p className={`${muted} break-words`}>{study.data.name}</p>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold">Team Dashboard</h1>
        <span className="rounded-full border border-black/10 px-2.5 py-1 text-xs font-medium text-black/60 dark:border-white/15 dark:text-white/60">{archived ? "Archived" : "Active"}</span>
      </div>
    </header>
    <div className="mt-8 grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-8 lg:self-start">
        <nav aria-label="Team Dashboard sections" className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {sections.map(section => <Link
            key={section.id}
            href={`${base}/team?view=${section.id}`}
            aria-current={view === section.id ? "page" : undefined}
            className={`min-w-40 rounded-xl border px-4 py-3 text-sm font-medium transition lg:min-w-0 ${view === section.id ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black" : "border-black/10 hover:border-black/30 dark:border-white/15 dark:hover:border-white/35"}`}
          >{section.label}</Link>)}
        </nav>
      </aside>
      <div className="min-w-0">
        {view === "overview" ? <section aria-labelledby="team-overview-heading" className={panel}>
          <h2 id="team-overview-heading" className="text-xl font-semibold">Overview</h2>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 p-4 dark:border-white/15">
            <div>
              <p className={muted}>Team members</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{team.members.length}</p>
            </div>
            <Link href={`${base}/team?view=members`} className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/20">View members</Link>
          </div>
          <h3 className="mt-6 font-semibold">Research workflows</h3>
          {shortcuts.length ? <ul className="mt-2 divide-y divide-black/10 dark:divide-white/15">
            {shortcuts.map(shortcut => <li key={shortcut.href}>
              <Link href={shortcut.href} className="flex items-center justify-between gap-3 py-3 text-sm font-medium underline underline-offset-4">{shortcut.label}<span aria-hidden="true">›</span></Link>
            </li>)}
          </ul> : <p className={`${muted} mt-2`}>No workflow shortcuts are available to you yet.</p>}
          <div className="mt-6 border-t border-black/10 pt-5 dark:border-white/15">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Recent activity</h3>
              <Link href={`${base}/team?view=activity`} className="text-sm underline underline-offset-4">View activity</Link>
            </div>
            <ActivityList events={activity.slice(0, 3)} base={base} />
          </div>
        </section> : view === "activity" ? <section aria-labelledby="team-activity-heading" className={panel}>
          <h2 id="team-activity-heading" className="text-xl font-semibold">Activity</h2>
          <p className={`${muted} mt-2`}>Up to 20 recent authorized events. Membership entries reflect current members. This is a coordination summary, not a complete audit history.</p>
          <ActivityList events={activity} base={base} />
        </section> : <section aria-labelledby="team-members-heading" className={panel}>
          <h2 id="team-members-heading" className="text-xl font-semibold">Members <span className="text-sm font-normal text-black/60 dark:text-white/60">({team.members.length})</span></h2>
          <ul className="mt-4 divide-y divide-black/10 dark:divide-white/15">
            {team.members.map(member => <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 break-words">
                <p className="font-medium">{member.name}</p>
                {member.email && member.email !== member.name && <p className={muted}>{member.email}</p>}
              </div>
              {member.manager && <span className="rounded-full border border-black/15 px-3 py-1 text-xs dark:border-white/20">Disclosure manager</span>}
            </li>)}
          </ul>
          {team.can_add && !archived && <div className="mt-5 border-t border-black/10 pt-5 dark:border-white/15">
            <h3 className="mb-3 font-semibold">Add member</h3>
            <TeamForm study={studyId} />
            <p className="mt-3 text-xs text-black/60 dark:text-white/60">Membership does not grant research workflow or disclosure-management permissions.</p>
          </div>}
          {archived && <p className={`${muted} mt-4`}>Restore the Study before adding members.</p>}
        </section>}
      </div>
    </div>
  </main>;
}
