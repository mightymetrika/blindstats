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
function setup(capabilities: string[], data: unknown, error: unknown = null, lifecycle = "active", packages = 0, protection = "managed_at_rest_v1", keyReady = false) {
  const study = { id: studyId, name: "Synthetic Study", description: null, lifecycle, created_at: "2026-12-02T00:00:00Z", updated_at: "2026-12-02T00:00:00Z", file_protection: protection };
  const rows = Array.from({ length: packages }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`, state: "blinded", created_at: study.created_at,
  }));
  const from = vi.fn((table: string) => {
    const result = { data: table === "studies" ? study : table === "blinding_workflows" ? rows : table === "research_transfer_key_backups" ? (keyReady ? { user_id: "actor" } : null) : capabilities.map(capability => ({ capability })), error: null };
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
    const settings = screen.getByRole("heading", {name:"Study settings"}).closest("section")!;
    expect(within(settings).getByRole("button", { name: "Restore Study" })).toBeInTheDocument();
  });
  it("does not show lifecycle controls to ordinary participants", async () => {
    for (const lifecycle of ["active", "archived"]) {
      setup(["analysis.lock"], null, null, lifecycle); await show();
      expect(screen.queryByRole("button", { name: /^(Archive|Restore) Study$/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Archive a Study when|Restoring uses/)).not.toBeInTheDocument();
      cleanup();
    }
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

describe("Study overview order and preservation", () => {
  it("groups the existing destinations in researcher order and keeps administration last", async () => {
    setup([...manager, "study.manage"], false); await show();
    expect(screen.getAllByRole("heading", { level: 2 }).map(h => h.textContent)).toEqual([
      "Study management", "Study planning", "Research workflows", "Study settings",
    ]);
    expect(screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual([
      "Team Dashboard", "Research units", "Project publications", "Research protocol",
      "Data collection", "Random assignment", "Blinding", "File protection",
    ]);
    const settings = within(screen.getByRole("heading", {name:"Study settings"}).closest("section")!);
    expect(settings.getByText("Study details")).toBeInTheDocument();
    expect(settings.getByRole("button", {name:"Archive Study"})).toBeInTheDocument();
    const protection = settings.getByRole("heading", {name:"File protection"});
    expect(screen.getByText("Study details").compareDocumentPosition(protection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(protection.compareDocumentPosition(screen.getByRole("button", {name:"Archive Study"})) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Auditable analyst blinding.")).not.toBeInTheDocument();
    const statuses = screen.getAllByText("Not started");
    expect(statuses).toHaveLength(2);
    expect(statuses[0].className).toBe(statuses[1].className);
  });
  it("preserves both package links and the active creation path", async () => {
    setup(manager, true, null, "active", 2); await show();
    const links = within(screen.getByRole("list", {name:/Blinding packages/})).getAllByRole("link");
    expect(links.map(a => a.getAttribute("href"))).toEqual([0,1].map(i =>
      `/studies/${studyId}/blinding/00000000-0000-4000-8000-00000000000${i}`
    ));
    expect(screen.getByText("Start another package")).toBeInTheDocument();
  });
  it("keeps history without creation for an archived Study", async () => {
    setup(manager, true, null, "archived", 2); await show();
    expect(screen.getByText("Open package 1")).toBeInTheDocument();
    expect(screen.queryByText("Start another package")).not.toBeInTheDocument();
  });
  it("keeps encryption setup reachable without granting analyst management controls", async () => {
    setup(["analysis.lock","unblinding.request","unblinded.receive"], null, null, "active", 1, "recipient_e2ee_v1");
    await show();
    expect(screen.getByRole("link", { name: "Set up encryption to receive files" })).toHaveAttribute("href", "#file-protection");
    expect(document.getElementById("file-protection")).toHaveTextContent("Recipient-only encryption required");
    expect(screen.getByRole("link", {name:"Supporting research files"})).toHaveAttribute("href", `/studies/${studyId}/files`);
    expect(screen.queryByText("Start another package")).not.toBeInTheDocument();
    expect(screen.queryByText("Study planning")).not.toBeInTheDocument();
  });
  it("removes the shortcut on a refreshed ready Study and preserves package access", async () => {
    setup(["analysis.lock","unblinding.request","unblinded.receive"], null, null, "active", 1, "recipient_e2ee_v1", true);
    await show();
    expect(screen.getByText("Encryption ready")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Set up encryption/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open package 1/ })).toHaveAttribute("href", `/studies/${studyId}/blinding/00000000-0000-4000-8000-000000000000`);
  });
  it("does not prompt a managed-storage analyst or a strict-protection custodian", async () => {
    setup(["analysis.lock","unblinding.request","unblinded.receive"], null, null, "active", 1);
    await show();
    expect(screen.getByText("Role: Blinded analyst")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Set up encryption/ })).not.toBeInTheDocument();
    cleanup();
    setup(["blinding.configure","blinding.create","unblinding.authorize"], null, null, "active", 1, "recipient_e2ee_v1");
    await show();
    expect(screen.getByText("Role: Blinding custodian")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Set up encryption/ })).not.toBeInTheDocument();
  });
});
