// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import StudyPage from "./page";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/components/research-transfer/StudyEncryptionSetup", () => ({ StudyEncryptionSetup: () => null }));
vi.mock("@/components/SignOutButton", () => ({ SignOutButton: () => null }));
vi.mock("@/app/studies/lifecycle-actions", () => ({ changeStudyLifecycle: vi.fn() }));
vi.mock("./blinding/actions", () => ({ createBlindingWorkflow: vi.fn() }));

const studyId = "11111111-1111-4111-8111-111111111111";
const manager = ["membership.manage", "capability.manage", "blinding.configure"];
function setup(capabilities: string[], data: unknown, error: unknown = null, lifecycle = "active") {
  const study = { id: studyId, name: "Synthetic Study", description: null, lifecycle, created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:00:00Z", file_protection: "managed_at_rest_v1" };
  const from = vi.fn((table: string) => {
    const result = { data: table === "studies" ? study : table === "blinding_workflows" ? null : capabilities.map(capability => ({ capability })), error: null };
    const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn().mockResolvedValue(result), then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve) };
    query.select.mockReturnValue(query); query.eq.mockReturnValue(query); query.order.mockReturnValue(query); query.limit.mockReturnValue(query);
    return query;
  });
  const rpc = vi.fn().mockResolvedValue({ data, error });
  vi.mocked(createClient).mockResolvedValue({ auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: "actor" } }, error: null }) }, from, rpc } as unknown as Awaited<ReturnType<typeof createClient>>);
  return rpc;
}
async function show() { render(await StudyPage({ params: Promise.resolve({ studyId }) })); }
function card() {
  const article = screen.getByRole("heading", { name: "Random assignment" }).closest("article");
  if (!article) throw new Error("Randomization card missing");
  return within(article);
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("Study randomization status badge", () => {
  it("does not offer blinding creation on archived Studies, but retains it when active", async () => {
    setup(manager, false, null, "archived"); await show();
    expect(screen.queryByRole("button", { name: "Create workflow" })).not.toBeInTheDocument();
    expect(screen.getByText("Restore the Study to create a blinding workflow.")).toBeInTheDocument();
    cleanup(); setup(manager, false); await show();
    expect(screen.getByRole("button", { name: "Create workflow" })).toBeInTheDocument();
  });
  it("shows Not started to a permission manager before activation, using the status-only RPC", async () => {
    const rpc = setup(manager, false);
    await show();
    expect(card().getByText("Not started")).toBeInTheDocument();
    expect(card().getByRole("link", { name: "Open random assignment" })).toHaveAttribute("href", `/studies/${studyId}/randomization`);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_randomization_activation_status_v1", { p_study_id: studyId });
    const blinding = screen.getByRole("heading", { name: "Blinding" }).closest("article");
    expect(blinding).not.toBeNull();
    expect(within(blinding!).getByText("Not started")).toBeInTheDocument();
  });
  it("shows Active to a permission manager without additional randomization capabilities", async () => {
    setup(manager, true); await show();
    expect(card().getByText("Active")).toBeInTheDocument();
  });
  it("shows Active to a randomization recipient", async () => {
    setup(["randomization.reveal"], true); await show();
    expect(card().getByText("Active")).toBeInTheDocument();
  });
  it("does not request status or show the card to a member without access", async () => {
    const rpc = setup(["analysis.lock"], true); await show();
    expect(screen.queryByRole("heading", { name: "Random assignment" })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("does not mislabel a failed lookup as Not started or break the Study page", async () => {
    setup(manager, null, { message: "private diagnostic" }); await show();
    expect(card().getByText("Status unavailable")).toBeInTheDocument();
    expect(screen.queryByText("private diagnostic")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Blinding" })).toBeInTheDocument();
  });
  it("shows Archived rather than Active for an activated archived Study", async () => {
    setup(manager, true, null, "archived"); await show();
    expect(card().getByText("Archived")).toBeInTheDocument();
  });
});

describe("Study lifecycle controls", () => {
  it("offers archive only to a Study manager", async () => {
    setup(["study.manage"], null); await show();
    expect(screen.getByRole("button", { name: "Archive Study" })).toBeInTheDocument();
  });
  it("offers restore for an archived Study manager", async () => {
    setup(["study.manage"], null, null, "archived"); await show();
    expect(screen.getByRole("button", { name: "Restore Study" })).toBeInTheDocument();
  });
  it("does not show lifecycle controls to ordinary participants", async () => {
    setup(["analysis.lock"], null); await show();
    expect(screen.queryByRole("heading", { name: "Study management" })).not.toBeInTheDocument();
  });
});

describe("Study collection navigation", () => {
  it("shows a standalone collection link to Study administrators", async () => {
    const rpc = setup(["study.manage", "membership.manage", "capability.manage"], false);
    await show();
    const article = screen.getByRole("heading", { name: "Data collection" }).closest("article");
    expect(article).not.toBeNull();
    expect(within(article!).getByRole("link", { name: "Open data collection" })).toHaveAttribute("href", `/studies/${studyId}/collection`);
    const workflows = screen.getByRole("heading", { name: "Research workflows" }).closest("section")!;
    expect(within(workflows).getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual(["Data collection", "Random assignment", "Blinding"]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_randomization_activation_status_v1", { p_study_id: studyId });
  });
  it("does not expose collection to a blinded analyst", async () => {
    setup(["analysis.lock"], null); await show();
    expect(screen.queryByRole("heading", { name: "Data collection" })).not.toBeInTheDocument();
  });
});

it("opens the collection workspace for dedicated task personnel without granting randomization access", async () => {
  const rpc = setup(["collection.enter"], null);
  await show();
  const article = screen.getByRole("heading", { name: "Data collection" }).closest("article");
  expect(within(article!).getByRole("link", { name: "Open data collection" })).toHaveAttribute("href", `/studies/${studyId}/collection`);
  expect(screen.queryByRole("heading", { name: "Random assignment" })).not.toBeInTheDocument();
  expect(rpc).not.toHaveBeenCalled();
});

it("provides general Study team navigation without requesting unrelated workflow access", async () => {
  const rpc=setup([],null); await show();
  expect(screen.getByRole("link",{name:"Open Team Dashboard"})).toHaveAttribute("href",`/studies/${studyId}/team`);
  expect(screen.getByRole("link",{name:"Open publications"})).toHaveAttribute("href",`/studies/${studyId}/publications`);
  expect(rpc).not.toHaveBeenCalled();
});
it("provides the same dashboard entry to membership and capability managers",async()=>{
  setup(manager,false); await show();
  const dashboard = screen.getByRole("link",{name:"Open Team Dashboard"});
  expect(dashboard).toHaveAttribute("href",`/studies/${studyId}/team`);
  expect(dashboard).toHaveClass("bg-foreground", "text-background");
});

describe("Study protocol navigation", () => {
  it("shows protocol to administrators and delegated readers",async()=>{
    setup(["study.manage","membership.manage","capability.manage"],false);await show();
    expect(screen.getByRole("link",{name:"Open protocol"})).toHaveAttribute("href",`/studies/${studyId}/protocol`);
    expect(screen.getByRole("link", {name:"Open Team Dashboard"})).toHaveAttribute("class", screen.getByRole("link", {name:"Open protocol"}).getAttribute("class"));
    cleanup();setup(["protocol.view"],null);await show();
    expect(screen.getByRole("link",{name:"Open protocol"})).toBeInTheDocument();
  });
  it("does not expose protocol navigation to ordinary members or isolated analysts",async()=>{
    setup([],null);await show();expect(screen.queryByRole("link",{name:"Open protocol"})).not.toBeInTheDocument();
    cleanup();setup(["protocol.edit","analysis.lock","unblinding.request","unblinded.receive"],null);await show();
    expect(screen.queryByRole("link",{name:"Open protocol"})).not.toBeInTheDocument();
  });
});


describe("Study research unit navigation",()=>{
  it("offers the workspace to Study administrators",async()=>{
    setup(["study.manage","membership.manage","capability.manage"],false);await show();
    expect(screen.getByRole("link",{name:"Open research units"})).toHaveAttribute("href",`/studies/${studyId}/research-units`);
  });
  it("does not offer the workspace to isolated analysts or collection personnel",async()=>{
    setup(["study.manage","membership.manage","capability.manage","analysis.lock"],false);await show();
    expect(screen.queryByRole("link",{name:"Open research units"})).not.toBeInTheDocument();cleanup();
    setup(["collection.enter"],false);await show();expect(screen.queryByRole("link",{name:"Open research units"})).not.toBeInTheDocument();
  });
});
