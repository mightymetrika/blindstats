// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import StudyTeamPage from "./page";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/components/SignOutButton", () => ({ SignOutButton: () => null }));
vi.mock("@/components/portfolio/TeamForm", () => ({ TeamForm: ({ study }: { study: string }) => <form aria-label="Add member form"><input type="hidden" name="study_id" value={study} /><button type="submit">Add member</button></form> }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not found"); },
  redirect: (path: string) => { throw new Error(`redirect ${path}`); },
}));

const studyId = "11111111-1111-4111-8111-111111111111";
const workflowId = "22222222-2222-4222-8222-222222222222";
const actor = "33333333-3333-4333-8333-333333333333";
const base = `/studies/${studyId}`;
const admin = ["study.manage", "membership.manage", "capability.manage"];
const analyst = ["analysis.lock", "unblinding.request", "unblinded.receive"];

type Options = {
  capabilities?: string[];
  canAdd?: boolean;
  archived?: boolean;
  strict?: boolean;
  workflow?: boolean;
  signedOut?: boolean;
  denied?: boolean;
  rosterError?: boolean;
  missingStudy?: boolean;
  capabilitiesError?: boolean;
  activity?: unknown;
  activityError?: string;
};

function setup(options: Options = {}) {
  const getClaims = vi.fn().mockResolvedValue({ data: options.signedOut ? null : { claims: { sub: actor } }, error: null });
  const team = {
    can_add: Boolean(options.canAdd),
    members: [
      { id: actor, name: "Synthetic lead", manager: true, email: options.canAdd ? "lead@example.invalid" : null },
      { id: "other", name: "Synthetic colleague", manager: false, email: null },
    ],
  };
  const rosterResult = { data: options.denied || options.rosterError ? null : team, error: options.denied ? { code: "42501" } : options.rosterError ? { code: "unexpected", message: "private diagnostic" } : null };
  const rpc = vi.fn((name: string) => {
    if (name === "get_study_team_v1") return Promise.resolve(rosterResult);
    if (name === "get_study_activity_v1") return Promise.resolve({ data: options.activity === undefined ? [] : options.activity, error: options.activityError ? { code: options.activityError, message: "private diagnostic" } : null });
    throw new Error(`Unexpected RPC: ${name}`);
  });
  const study = options.missingStudy ? null : { name: "Synthetic Study", lifecycle: options.archived ? "archived" : "active", file_protection: options.strict ? "recipient_e2ee_v1" : "managed_at_rest_v1" };
  const queries = new Map<string, { select: ReturnType<typeof vi.fn>; eq: ReturnType<typeof vi.fn> }>();
  const from = vi.fn((table: string) => {
    const result = table === "studies" ? { data: study, error: null }
      : table === "study_capabilities" ? { data: (options.capabilities ?? []).map(capability => ({ capability })), error: options.capabilitiesError ? { message: "private diagnostic" } : null }
      : table === "blinding_workflows" ? { data: options.workflow ? { id: workflowId } : null, error: null }
      : (() => { throw new Error(`Unexpected table: ${table}`); })();
    const query = {
      select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue(result),
      then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    };
    query.select.mockReturnValue(query); query.eq.mockReturnValue(query);
    query.order.mockReturnValue(query); query.limit.mockReturnValue(query);
    queries.set(table, query);
    return query;
  });
  vi.mocked(createClient).mockResolvedValue({ auth: { getClaims }, rpc, from } as unknown as Awaited<ReturnType<typeof createClient>>);
  return { getClaims, rpc, from, queries };
}
function page(view?: string | string[], id = studyId) {
  return StudyTeamPage({ params: Promise.resolve({ studyId: id }), searchParams: Promise.resolve({ view }) });
}
async function show(view?: string | string[]) { render(await page(view)); }
function navigation() { return within(screen.getByRole("navigation", { name: "Team Dashboard sections" })); }
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("Team Dashboard authorization and data minimization", () => {
  it("rejects malformed Study IDs before obtaining a client", async () => {
    await expect(page(undefined, "invalid")).rejects.toThrow("not found");
    expect(createClient).not.toHaveBeenCalled();
  });
  it("redirects an unauthenticated request before retrieving the roster", async () => {
    const { rpc, from } = setup({ signedOut: true });
    await expect(page()).rejects.toThrow("redirect /login");
    expect(rpc).not.toHaveBeenCalled(); expect(from).not.toHaveBeenCalled();
  });
  it.each(["overview", "members", "activity"])("denies %s access if the existing roster RPC denies Study membership", async view => {
    const { rpc, from } = setup({ denied: true });
    await expect(page(view)).rejects.toThrow("not found");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_study_team_v1", { p_study_id: studyId });
    expect(from).not.toHaveBeenCalled();
  });
  it("does not treat a failed roster request as an empty Study", async () => {
    const { from } = setup({ rosterError: true });
    await expect(page()).rejects.toThrow("Unable to load Study team.");
    expect(from).not.toHaveBeenCalled();
  });
  it("fails closed when the Study row is no longer visible", async () => {
    const { from } = setup({ missingStudy: true });
    await expect(page()).rejects.toThrow("not found");
    expect(from).toHaveBeenCalledExactlyOnceWith("studies");
  });
  it("requests only the current actor's capabilities and the current Study's workflow identifier", async () => {
    const { rpc, from, queries } = setup({ capabilities: admin, workflow: true });
    await show();
    expect(rpc.mock.calls).toEqual([["get_study_team_v1", { p_study_id: studyId }], ["get_study_activity_v1", { p_study_id: studyId }]]);
    expect(from.mock.calls.map(([table]) => table)).toEqual(["studies", "study_capabilities", "blinding_workflows"]);
    expect(queries.get("studies")?.select).toHaveBeenCalledExactlyOnceWith("name,lifecycle,file_protection");
    expect(queries.get("studies")?.eq).toHaveBeenCalledExactlyOnceWith("id", studyId);
    expect(queries.get("study_capabilities")?.select).toHaveBeenCalledExactlyOnceWith("capability");
    expect(queries.get("study_capabilities")?.eq.mock.calls).toEqual([["study_id", studyId], ["user_id", actor]]);
    expect(queries.get("blinding_workflows")?.select).toHaveBeenCalledExactlyOnceWith("id");
    expect(queries.get("blinding_workflows")?.eq).toHaveBeenCalledExactlyOnceWith("study_id", studyId);
  });
  it("fails closed on a capability lookup error without exposing the diagnostic", async () => {
    setup({ capabilitiesError: true });
    await expect(page()).rejects.toThrow("Unable to load Study workflow shortcuts.");
  });
});

describe("Team Dashboard navigation and overview", () => {
  it("defaults to Overview, presents the Study and count, and links to Members", async () => {
    setup({ canAdd: true }); await show();
    expect(screen.getByRole("heading", { name: "Team Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Synthetic Study")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(navigation().getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    expect(navigation().getByRole("link", { name: "Members" })).toHaveAttribute("href", `${base}/team?view=members`);
    expect(screen.getByRole("link", { name: "View members" })).toHaveAttribute("href", `${base}/team?view=members`);
    expect(screen.queryByText("lead@example.invalid")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add member" })).not.toBeInTheDocument();
    expect(navigation().getByRole("link", { name: "Activity" })).toHaveAttribute("href", `${base}/team?view=activity`);
    expect(screen.queryByRole("link", { name: /conversations/i })).not.toBeInTheDocument();
  });
  it.each([{ view: "unknown" }, { view: ["members", "overview"] }])("uses Overview for an unsupported view: $view", async ({ view }) => {
    setup(); await show(view);
    expect(navigation().getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });
  it("shows the four relevant workflow shortcuts to an authorized administrator", async () => {
    setup({ capabilities: admin, workflow: true }); await show();
    expect(screen.getByRole("link", { name: "Research protocol" })).toHaveAttribute("href", `${base}/protocol`);
    expect(screen.getByRole("link", { name: "Blinding" })).toHaveAttribute("href", `${base}/blinding/${workflowId}`);
    expect(screen.getByRole("link", { name: "Random assignment" })).toHaveAttribute("href", `${base}/randomization`);
    expect(screen.getByRole("link", { name: "Data collection" })).toHaveAttribute("href", `${base}/collection`);
    for (const label of ["Research protocol", "Blinding", "Random assignment", "Data collection"]) {
      const link = screen.getByRole("link", { name: label });
      expect(link.textContent).toBe(label);
      expect(link.querySelector("span, svg")).toBeNull();
    }
  });
  it("shows no restricted workflow shortcuts to a general member without a blinding workflow", async () => {
    setup(); await show();
    expect(screen.getByText("No workflow shortcuts are available to you yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /research protocol|random assignment|data collection|blinding/i })).not.toBeInTheDocument();
  });
  it("preserves the isolated analyst restriction even with protocol and collection capabilities", async () => {
    setup({ capabilities: [...analyst, "protocol.view", "protocol.edit", "collection.enter"], workflow: true }); await show();
    expect(screen.getByRole("link", { name: "Blinding" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /research protocol|random assignment|data collection/i })).not.toBeInTheDocument();
  });
  it("shows delegated protocol, randomization and collection access without requiring administration", async () => {
    setup({ capabilities: ["protocol.view", "randomization.reveal", "collection.enter"] }); await show();
    expect(screen.getByRole("link", { name: "Research protocol" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Random assignment" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Data collection" })).toBeInTheDocument();
  });
  it("omits hosted collection for a recipient-only encrypted Study", async () => {
    setup({ capabilities: admin, strict: true }); await show();
    expect(screen.queryByRole("link", { name: "Data collection" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Research protocol" })).toBeInTheDocument();
  });
});

describe("Team Dashboard Members", () => {
  it("preserves the authorized roster and addition form without fetching workflow context", async () => {
    const { from, rpc } = setup({ canAdd: true }); await show("members");
    expect(navigation().getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Members (2)" })).toBeInTheDocument();
    expect(screen.getByText("Synthetic colleague")).toBeInTheDocument();
    expect(screen.getByText("lead@example.invalid")).toBeInTheDocument();
    expect(screen.getByText("Disclosure manager")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Add member form" }).querySelector("input[name=study_id]")).toHaveValue(studyId);
    expect(screen.getByText("Membership does not grant research workflow or disclosure-management permissions.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Overview" })).not.toBeInTheDocument();
    expect(from).toHaveBeenCalledExactlyOnceWith("studies");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_study_team_v1", { p_study_id: studyId });
  });
  it("does not add email visibility or management controls to an ordinary roster", async () => {
    setup(); await show("members");
    expect(screen.getByText("Synthetic lead")).toBeInTheDocument();
    expect(screen.queryByText("lead@example.invalid")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add member" })).not.toBeInTheDocument();
  });
  it("keeps archived rosters readable and suppresses member addition", async () => {
    setup({ archived: true, canAdd: true }); await show("members");
    expect(screen.getByText("Archived")).toBeInTheDocument();
    expect(screen.getByText("Synthetic colleague")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add member" })).not.toBeInTheDocument();
  });
});

const activity = [
  { kind: "protocol_committed", occurred_at: "2026-12-13T12:00:00Z", detail: "PRIVATE REASON" },
  { kind: "instrument_published", occurred_at: "2026-12-12T12:00:00Z" },
  { kind: "randomization_activated", occurred_at: "2026-12-11T12:00:00Z" },
  { kind: "member_added", occurred_at: "2026-12-10T12:00:00Z" },
];

describe("Team Dashboard Activity", () => {
  it("renders only three recent events on Overview and links to the full view", async () => {
    setup({ activity }); await show();
    expect(screen.getByRole("heading", { name: "Recent activity" })).toBeInTheDocument();
    expect(screen.getByText("Protocol version committed")).toBeInTheDocument();
    expect(screen.getByText("Instrument version published")).toBeInTheDocument();
    expect(screen.getByText("Random assignment plan activated")).toBeInTheDocument();
    expect(screen.queryByText("Current Study member added")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View activity" })).toHaveAttribute("href", `${base}/team?view=activity`);
  });
  it("uses only the roster, Study row and scoped activity RPC for Activity", async () => {
    const { rpc, from } = setup({ activity }); await show("activity");
    expect(rpc.mock.calls).toEqual([["get_study_team_v1", { p_study_id: studyId }], ["get_study_activity_v1", { p_study_id: studyId }]]);
    expect(from).toHaveBeenCalledExactlyOnceWith("studies");
    expect(navigation().getByRole("link", { name: "Activity" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByText(/Up to 20 recent authorized events|Membership entries reflect current members|not a complete audit history/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Overview" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Members/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map(item => item.querySelector("p")?.textContent)).toEqual([
      "Protocol version committed", "Instrument version published", "Random assignment plan activated", "Current Study member added",
    ]);
    expect(screen.getAllByRole("listitem")[0].querySelector("time")).toHaveAttribute("datetime", activity[0].occurred_at);
    expect(screen.getAllByRole("listitem")[0].querySelector("time")).toHaveTextContent(/UTC$/);
    expect(screen.getByRole("link", { name: "Research protocol" })).toHaveAttribute("href", `${base}/protocol`);
    expect(screen.queryByText("PRIVATE REASON")).not.toBeInTheDocument();
  });
  it("presents a valid empty projection rather than inventing events", async () => {
    setup(); await show("activity");
    expect(screen.getByText("No activity is available to you yet.")).toBeInTheDocument();
  });
  it("keeps authorized history available on archived Studies", async () => {
    setup({ archived: true, activity }); await show("activity");
    expect(screen.getByText("Archived")).toBeInTheDocument();
    expect(screen.getByText("Protocol version committed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add member" })).not.toBeInTheDocument();
  });
  it("fails closed when membership is denied by the activity RPC", async () => {
    setup({ activityError: "42501" });
    await expect(page("activity")).rejects.toThrow("not found");
  });
  it("does not disguise an activity query failure as an empty feed", async () => {
    setup({ activityError: "unexpected" });
    await expect(page()).rejects.toThrow("Unable to load Study activity.");
  });
  it.each([
    { label: "unknown kind", data: [{ kind: "first_response", occurred_at: "2026-12-13T12:00:00Z" }] },
    { label: "invalid timestamp", data: [{ kind: "member_added", occurred_at: "private detail" }] },
    { label: "missing response", data: null },
    { label: "over-limit response", data: Array(21).fill(activity[0]) },
  ])("rejects a malformed activity projection: $label", async ({ data }) => {
    setup({ activity: data });
    await expect(page("activity")).rejects.toThrow("Unable to load Study activity.");
  });
});
