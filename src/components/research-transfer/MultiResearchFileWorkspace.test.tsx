// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/blinding/hashing";
import { MultiResearchFileWorkspace } from "./MultiResearchFileWorkspace";
import { sendResearchFile, retrieveResearchFile, type ResearchFileRecord } from "@/lib/research-transfer/research-files";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({useRouter: () => ({refresh})}));
vi.mock("@/lib/supabase/client", () => ({createClient: () => ({})}));
vi.mock("@/lib/research-transfer/research-files", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/research-transfer/research-files")>(), sendResearchFile: vi.fn(), retrieveResearchFile: vi.fn(),
}));
const common = {studyId:"study",userId:"custodian",role:"custodian" as const,fileProtection:"managed_at_rest_v1" as const,
  canSend:true,packageDelivery:null,recipients:[{userId:"analyst",publicJwk:null}],backup:null,transfers:[]};
const content = new TextEncoder().encode("Synthetic document");
function file(name: string) {
  const stable = Uint8Array.from(content);
  const f = new File([stable.buffer], name);
  Object.defineProperty(f,"arrayBuffer",{value:async()=>stable.buffer}); return f;
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("multi-file research delivery workspace", () => {
  it("requires review for supporting files and preserves successful sends after another file fails", async () => {
    const user = userEvent.setup();
    vi.mocked(sendResearchFile).mockResolvedValueOnce("first").mockRejectedValueOnce(new Error("Synthetic upload failure"));
    render(<MultiResearchFileWorkspace {...common}/>);
    await user.upload(screen.getByLabelText("Choose supporting files"),[file("protocol.txt"),file("codebook.txt")]);
    const send = screen.getByRole("button",{name:"Send files securely"}); expect(send).toBeDisabled();
    await user.click(screen.getByLabelText(/I checked that these files/)); await user.click(send);
    await screen.findByText(/Successful files remain available/);
    expect(sendResearchFile).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/protocol.txt/,{selector:"strong"}).parentElement).toHaveTextContent("sent");
    expect(screen.getByText(/codebook.txt/,{selector:"strong"}).parentElement).toHaveTextContent("failed: Synthetic upload failure");
    expect(refresh).toHaveBeenCalled();
  });
  it("matches delivery status to the selected recipient and exact artifact", async () => {
    const sha256 = await sha256Hex(content);
    const filename = "blinded-dataset-1.csv";
    const packageDelivery = {workflowId:"workflow",transformationId:"transformation",datasets:[
      {datasetId:"d1",blinded:{filename,sha256,byteLength:content.length}},
    ]};
    const record:ResearchFileRecord = {id:"transfer",filename,sender_id:"custodian",recipient_id:"analyst",state:"ready",file_purpose:"package_dataset",artifact_id:"d1",plaintext_sha256:sha256,plaintext_byte_length:content.length,ciphertext_sha256:null,ciphertext_byte_length:null,envelope:null,transfer_mode:"managed_at_rest_v1",created_at:"2026-11-26T00:00:00Z",ready_at:null,abandoned_at:null};
    const view = (item:ResearchFileRecord) => <MultiResearchFileWorkspace {...common} packageDelivery={packageDelivery} transfers={[item]}/>;
    const {rerender} = render(view(record));
    expect(screen.getByText(/Send to assigned analyst/)).toBeVisible();
    expect(screen.getByText("· Ready")).toBeVisible();
    rerender(view({...record,state:"pending"}));
    expect(screen.getByText("· Pending")).toBeVisible();
    for (const change of [{recipient_id:"other"},{artifact_id:"other"},{plaintext_sha256:"x"},{plaintext_byte_length:999},{abandoned_at:record.created_at}]) {
      rerender(view({...record,...change}));
      expect(screen.getByText("· Not sent")).toBeVisible();
      expect(screen.getByText(/0 of 1 files ready/)).toBeVisible();
    }
  });
  it("uses the registered manifest for multiple datasets, with no implicit supporting upload", async () => {
    const user = userEvent.setup(); const sha256 = await sha256Hex(content);
    const packageDelivery = {workflowId:"workflow",transformationId:"transformation",datasets:[
      {datasetId:"d1",blinded:{filename:"blinded-dataset-1.csv",sha256,byteLength:content.length}},
      {datasetId:"d2",blinded:{filename:"blinded-dataset-2.csv",sha256,byteLength:content.length}},
    ]};
    vi.mocked(sendResearchFile).mockResolvedValue("transfer");
    render(<MultiResearchFileWorkspace {...common} packageDelivery={packageDelivery}/>);
    await user.upload(screen.getByLabelText("Choose registered blinded files"),[file("blinded-dataset-1.csv"),file("blinded-dataset-2.csv")]);
    await user.click(screen.getByRole("button",{name:"Send files securely"}));
    await waitFor(()=>expect(sendResearchFile).toHaveBeenCalledTimes(2));
    expect(vi.mocked(sendResearchFile).mock.calls.map(call=>call[2].artifactId)).toEqual(["d1","d2"]);
    await screen.findByText("All selected files are available to the assigned analyst.");
  });
  it("shows download progress and feedback only for the active file", async () => {
    const user = userEvent.setup();
    const record = (id:string):ResearchFileRecord => ({id,filename:`${id}.txt`,sender_id:"custodian",recipient_id:"analyst",state:"ready",file_purpose:"supporting",artifact_id:null,plaintext_sha256:"0".repeat(64),plaintext_byte_length:content.length,ciphertext_sha256:null,ciphertext_byte_length:null,envelope:null,transfer_mode:"managed_at_rest_v1",created_at:"2026-11-26T00:00:00Z",ready_at:"2026-11-26T00:00:00Z",abandoned_at:null});
    let finish!: (bytes:Uint8Array)=>void;
    vi.mocked(retrieveResearchFile).mockImplementationOnce(()=>new Promise<Uint8Array>(resolve=>{finish=resolve;}));
    const OriginalURL = URL;
    class TestURL extends OriginalURL { static createObjectURL = vi.fn(() => "blob:synthetic"); static revokeObjectURL = vi.fn(); }
    vi.stubGlobal("URL", TestURL);
    const click = vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
    try {
      render(<MultiResearchFileWorkspace {...common} userId="analyst" role="analyst" transfers={[record("first"),record("second")]}/>);
      await user.click(screen.getAllByRole("button",{name:"Download file"})[0]);
      expect(screen.getByRole("button",{name:"Downloading…"})).toBeDisabled();
      expect(screen.getByRole("button",{name:"Download file"})).toBeEnabled();
      finish(content);
      expect(await screen.findByText("Verified; download requested")).toBeInTheDocument();
      expect(screen.getAllByRole("button",{name:"Download file"})).toHaveLength(2);
    } finally { vi.unstubAllGlobals(); click.mockRestore(); }
  });
  it("retains an encrypted download passphrase for the current page and allows explicit clearing", async () => {
    const user = userEvent.setup();
    const record = (id:string):ResearchFileRecord => ({id,filename:`${id}.txt`,sender_id:"custodian",recipient_id:"analyst",state:"ready",file_purpose:"supporting",artifact_id:null,plaintext_sha256:"0".repeat(64),plaintext_byte_length:content.length,ciphertext_sha256:null,ciphertext_byte_length:null,envelope:null,transfer_mode:"recipient_e2ee_v1",created_at:"2026-11-26T00:00:00Z",ready_at:"2026-11-26T00:00:00Z",abandoned_at:null});
    const backup = {wrappedPrivateKey:"synthetic",salt:"synthetic",iv:"synthetic"};
    vi.mocked(retrieveResearchFile).mockResolvedValue(content);
    const OriginalURL = URL;
    class TestURL extends OriginalURL { static createObjectURL = vi.fn(() => "blob:synthetic"); static revokeObjectURL = vi.fn(); }
    vi.stubGlobal("URL", TestURL);
    const click = vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
    try {
      render(<MultiResearchFileWorkspace {...common} fileProtection="recipient_e2ee_v1" userId="analyst" role="analyst" backup={backup} transfers={[record("first"),record("second")]}/>);
      const password = screen.getByLabelText(/Recovery passphrase/);
      expect(screen.queryByText(/Enter once to enable downloads/)).not.toBeInTheDocument();
      expect(screen.getByText("Download help").closest("details")).not.toHaveAttribute("open");
      expect(screen.getAllByRole("button",{name:"Download file"})[0]).toBeDisabled();
      await user.type(password,"synthetic passphrase");
      await user.click(screen.getAllByRole("button",{name:"Download file"})[0]);
      await screen.findByText("Verified; download requested");
      expect(password).toHaveValue("synthetic passphrase");
      expect(screen.getAllByRole("button",{name:"Download file"})[1]).toBeEnabled();
      await user.click(screen.getAllByRole("button",{name:"Download file"})[1]);
      await waitFor(()=>expect(retrieveResearchFile).toHaveBeenCalledTimes(2));
      await waitFor(()=>expect(screen.getByRole("button",{name:"Clear passphrase"})).toBeEnabled());
      await user.click(screen.getByRole("button",{name:"Clear passphrase"}));
      expect(password).toHaveValue("");
      expect(screen.getAllByRole("button",{name:"Download file"})[1]).toBeDisabled();
    } finally { vi.unstubAllGlobals(); click.mockRestore(); }
  });
  it("requires a recipient key for strict Studies and does not offer downgrade", async () => {
    const user = userEvent.setup();
    render(<MultiResearchFileWorkspace {...common} fileProtection="recipient_e2ee_v1"/>);
    await user.upload(screen.getByLabelText("Choose supporting files"),file("protocol.txt"));
    await user.click(screen.getByLabelText(/I checked that these files/));
    expect(screen.getByText("Waiting for analyst encryption setup.")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Send files securely"})).toBeDisabled();
  });
});
