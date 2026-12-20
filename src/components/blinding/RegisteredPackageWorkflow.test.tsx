// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as packageApi from "@/lib/blinding/package-v05/package";
import { createDatasetPackage } from "@/lib/blinding/package-v05/package";
import { parsePackageReceipt } from "@/lib/blinding/package-v05/receipt";
import { parsePackageAnalysisLock } from "@/lib/blinding/package-v05/analysis-lock";
import { delimitedAdapter } from "@/lib/datasets/adapters/delimited";
import { sha256Hex } from "@/lib/blinding/hashing";
import { ResearchPackageWorkspace, RegisteredPackageVerification } from "./ResearchPackageWorkspace";
import { AnalysisLockWorkspace } from "./AnalysisLockWorkspace";
import { UnblindingWorkspace } from "./UnblindingWorkspace";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const encode = (s: string) => new TextEncoder().encode(s);
const base64 = (bytes: Uint8Array) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
const decode = (value: FormDataEntryValue | null) => {
  if (typeof value !== "string") throw new Error("Expected receipt text.");
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
};
function file(name: string, bytes: Uint8Array, type = "application/octet-stream") {
  const stable = Uint8Array.from(bytes);
  const f = new File([stable.buffer], name, { type });
  Object.defineProperty(f, "arrayBuffer", { value: async () => stable.buffer });
  return f;
}
const source = encode("arm,id\nControl,1\nActive,2\n");
const followup = encode("study_arm\tscore\nActive\t12\nControl\t18\n");
const generate = () => createDatasetPackage([
  {datasetId:"d1", bytes:source, adapter:delimitedAdapter("csv")},
  {datasetId:"d2", bytes:followup, adapter:delimitedAdapter("tsv")},
], [{members:[{datasetId:"d1",variableId:"v1"},{datasetId:"d2",variableId:"v1"}]}]);
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

describe("registered multi-dataset workflow UI", () => {
  it("registers only the public receipt after explicit linking and custody acknowledgement", async () => {
    const user = userEvent.setup();
    const generated = vi.spyOn(packageApi, "createDatasetPackage");
    const registerAction = vi.fn().mockResolvedValue({ok:true,transformationRecordId:"record"});
    render(<ResearchPackageWorkspace registration={{studyId:"study",workflowId:"workflow",deliveryAvailable:true,registerAction}}/>);
    await user.upload(screen.getByLabelText("Research datasets (CSV, TSV, XLSX)"), [file("baseline.csv",source,"text/csv"), file("followup.tsv",followup,"text/tab-separated-values")]);
    await user.click(await screen.findByRole("checkbox", {name:"arm"}));
    await user.click(screen.getByRole("checkbox", {name:"study_arm"}));
    await user.selectOptions(screen.getByLabelText("Mapping group for d2 · followup.tsv: study_arm"), "d1:v1");
    await user.click(screen.getByLabelText(/Linked codes have the same meaning/));
    await user.click(screen.getByRole("button",{name:"Generate package"}));
    const register = await screen.findByRole("button",{name:"Register blinded package"});
    expect(register).toBeDisabled();
    const saved = (await generated.mock.results[0].value as Awaited<ReturnType<typeof createDatasetPackage>>).files;
    const picker = screen.getByLabelText("Check saved datasets");
    const copies = saved.map(f=>file(f.filename,f.bytes));
    await user.upload(picker,[file(saved[0].filename,new Uint8Array(saved[0].bytes.length)),copies[1]]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/integrity/);
    expect(register).toBeDisabled();
    expect(registerAction).not.toHaveBeenCalled();
    await user.upload(picker,copies);
    await screen.findByText(/All saved datasets match/);
    await user.click(screen.getByLabelText(/I saved all blinded files/));
    await user.click(register);
    await waitFor(() => expect(registerAction).toHaveBeenCalledTimes(1));
    const form = registerAction.mock.calls[0][0] as FormData;
    expect(Array.from(form.keys()).sort()).toEqual(["acknowledgeCustody","publicReceiptBase64","studyId","workflowId"]);
    const receipt = await parsePackageReceipt(decode(form.get("publicReceiptBase64")));
    expect(receipt.manifest.datasets).toHaveLength(2);
    expect(receipt.manifest.datasets.map(d=>d.blinded.filename)).toEqual(["baseline_blinded.csv","followup_blinded.tsv"]);
    expect(receipt.manifest.mappingGroups).toEqual([{groupId:"g1",categoryCount:2,members:[{datasetId:"d1",variableId:"v1"},{datasetId:"d2",variableId:"v1"}]}]);
    expect(router.replace).toHaveBeenCalledWith("/studies/study/blinding/workflow/transfer");
    expect(await screen.findByRole("link",{name:"Continue to delivery"})).toHaveAttribute("href","/studies/study/blinding/workflow/transfer");
    expect(screen.queryByRole("button",{name:"Register blinded package"})).toBeNull();
  });
  it("includes unselected datasets automatically but requires at least one selected variable in the package", async () => {
    const user = userEvent.setup();
    const generated = vi.spyOn(packageApi, "createDatasetPackage");
    const registerAction = vi.fn().mockResolvedValue({ok:true,transformationRecordId:"record"});
    render(<ResearchPackageWorkspace registration={{studyId:"study",workflowId:"workflow",registerAction}}/>);
    await user.upload(screen.getByLabelText("Research datasets (CSV, TSV, XLSX)"), [file("baseline.csv",source), file("followup.tsv",followup)]);
    const arm = await screen.findByRole("checkbox", {name:"arm"});
    const generate = screen.getByRole("button", {name:"Generate package"});
    expect(generate).toBeDisabled();
    expect(screen.queryByLabelText("Include without relabeling")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", {name:"study_arm"})).toBeEnabled();
    await user.click(arm);
    await user.click(screen.getByLabelText(/The output is safe to share/));
    expect(generate).toBeEnabled();
    await user.click(arm);
    expect(generate).toBeDisabled();
    expect(screen.getAllByLabelText("Output filename")[0]).toHaveValue("baseline_unchanged.csv");
    await user.click(arm);
    await user.click(screen.getByLabelText(/The output is safe to share/));
    await user.click(generate);
    const register = await screen.findByRole("button",{name:"Register blinded package"});
    const saved = (await generated.mock.results[0].value as Awaited<ReturnType<typeof createDatasetPackage>>).files;
    const picker = screen.getByLabelText("Check saved datasets");
    const copies = saved.map(f=>file(f.filename,f.bytes));
    await user.upload(picker,[file(saved[0].filename,new Uint8Array(saved[0].bytes.length)),copies[1]]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/integrity/);
    expect(register).toBeDisabled();
    expect(registerAction).not.toHaveBeenCalled();
    await user.upload(picker,copies);
    await screen.findByText(/All saved datasets match/);
    await user.click(screen.getByLabelText(/I saved all blinded files/));
    await user.click(register);
    await waitFor(() => expect(registerAction).toHaveBeenCalledTimes(1));
    const form = registerAction.mock.calls[0][0] as FormData;
    const receipt = await parsePackageReceipt(decode(form.get("publicReceiptBase64")));
    expect(receipt.manifest.datasets.map(d=>d.selectedVariables)).toEqual([[{id:"v1",name:"arm"}],[]]);
    expect(receipt.manifest.datasets.map(d=>d.blinded.filename)).toEqual(["baseline_blinded.csv","followup_unchanged.tsv"]);
  });
  it("previews editable names, blocks duplicates and labels unchanged files", async () => {
    const user = userEvent.setup();
    render(<ResearchPackageWorkspace/>);
    await user.upload(screen.getByLabelText("Research datasets (CSV, TSV, XLSX)"),[file("baseline.csv",source),file("demographics.csv",source)]);
    await user.click((await screen.findAllByRole("checkbox",{name:"arm"}))[0]);
    const names=screen.getAllByLabelText("Output filename");
    expect(names[0]).toHaveValue("baseline_blinded.csv");
    expect(names[1]).toHaveValue("demographics_unchanged.csv");
    await user.clear(names[1]); await user.type(names[1],"baseline_blinded.csv");
    expect(screen.getAllByText("Output filenames must be unique.")).toHaveLength(2);
    await user.click(screen.getByLabelText(/The output is safe to share/));
    expect(screen.getByRole("button",{name:"Generate package"})).toBeDisabled();
    await user.clear(names[1]); await user.type(names[1],"neutral.csv");
    await user.click(screen.getByLabelText(/The output is safe to share/));
    await user.click(screen.getByRole("button",{name:"Generate package"}));
    expect(await screen.findByRole("button",{name:"neutral.csv"})).toBeInTheDocument();
  });
  it("shows a category-count error before attempting generation", async () => {
    const user = userEvent.setup();
    render(<ResearchPackageWorkspace/>);
    await user.upload(screen.getByLabelText("Research datasets (CSV, TSV, XLSX)"), file("constant.csv",encode("arm,id\nA,1\nA,2\n")));
    await user.click(await screen.findByRole("checkbox", {name:"arm"}));
    expect(screen.getByRole("alert")).toHaveTextContent("at least two distinct");
    await user.click(screen.getByLabelText(/The output is safe to share/));
    expect(screen.getByRole("button", {name:"Generate package"})).toBeDisabled();
  });
  it("reports the invalid file by name and resets stale selections", async () => {
    const user = userEvent.setup();
    render(<ResearchPackageWorkspace/>);
    const input=screen.getByLabelText("Research datasets (CSV, TSV, XLSX)");
    await user.upload(input,file("baseline.csv",source));
    await user.click(await screen.findByRole("checkbox", {name:"arm"}));
    await user.upload(input,file("invalid.tsv",encode("arm\tid\nA\n")));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid.tsv: TSV row 1");
    expect(screen.queryByRole("checkbox",{name:"arm"})).not.toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Generate package"})).toBeDisabled();
  });
  it("allows same-named variables to link and lets an anchor split away", async () => {
    const user=userEvent.setup();
    render(<ResearchPackageWorkspace/>);
    await user.upload(screen.getByLabelText("Research datasets (CSV, TSV, XLSX)"),[file("baseline.csv",source),file("followup.csv",source)]);
    const boxes=await screen.findAllByRole("checkbox",{name:"arm"});
    await user.click(boxes[0]); await user.click(boxes[1]);
    const first=screen.getByLabelText("Mapping group for d1 · baseline.csv: arm");
    const second=screen.getByLabelText("Mapping group for d2 · followup.csv: arm");
    await user.selectOptions(second,"d1:v1");
    expect(first).toHaveValue("d1:v1");
    await user.selectOptions(first,"independent");
    expect(first).toHaveValue("independent");
    expect(second).toHaveValue("independent");
  });
  it("verifies the complete registered blinded file set locally", async () => {
    const user = userEvent.setup(); const p = await generate();
    render(<RegisteredPackageVerification receiptBase64={base64(p.receiptArtifact.bytes)} receiptSha256={await sha256Hex(p.receiptArtifact.bytes)}/>);
    const input = screen.getByLabelText("Verify blinded dataset files");
    const verify = screen.getByRole("button", {name:"Verify exact file set"});
    await user.upload(input,file(p.files[0].filename,p.files[0].bytes));
    await user.click(verify);
    expect(await screen.findByRole("alert")).toHaveTextContent("File set does not match");
    await user.upload(input,p.files.map((f,i)=>file(i===0 ? f.filename.replace(/(\.[^.]+)$/, " (1)$1") : f.filename,f.bytes)));
    await user.click(verify);
    expect(await screen.findByText("All blinded files match the registered package.")).toBeInTheDocument();
  });
  it("uses a v0.5 lock even when only one nonempty analysis artifact is selected", async () => {
    const user = userEvent.setup(); const p = await generate();
    const registerAction = vi.fn().mockResolvedValue({ok:true,lockRecordId:"lock"});
    render(<AnalysisLockWorkspace registration={{studyId:"study",workflowId:"workflow",transformationId:p.receipt.transformationId,publicReceiptBase64:base64(p.receiptArtifact.bytes),publicReceiptSha256:await sha256Hex(p.receiptArtifact.bytes)}} registerAction={registerAction}/>);
    await user.upload(screen.getByLabelText("Analysis artifact"), file("analysis.R",encode("summary(x)")));
    await user.click(screen.getByRole("button",{name:"Create analysis lock"}));
    await screen.findByText("Analysis lock created successfully.");
    await user.click(screen.getByRole("button",{name:"Register analysis lock"}));
    await waitFor(() => expect(registerAction).toHaveBeenCalledTimes(1));
    const form = registerAction.mock.calls[0][0] as FormData;
    const lock = parsePackageAnalysisLock(decode(form.get("analysisLockReceiptBase64")));
    expect(lock.blinding.schemaVersion).toBe("0.5");
    expect(lock.blinding.datasetCommitmentSha256).toBe(p.receipt.manifestSha256);
    expect(lock.analysisArtifacts).toHaveLength(1);
  });
  it("releases an authorized optional-lock package and registers only commitment metadata", async () => {
    const user = userEvent.setup(); const p = await generate();
    const registerAction = vi.fn().mockResolvedValue({ok:true,completionRecordId:"completion"});
    render(<UnblindingWorkspace registration={{studyId:"study",workflowId:"workflow",requestId:"request",transformationId:p.receipt.transformationId,publicReceiptBase64:base64(p.receiptArtifact.bytes),publicReceiptSha256:await sha256Hex(p.receiptArtifact.bytes),lockId:null,analysisLockReceiptBase64:null,analysisLockReceiptSha256:null}} registerAction={registerAction}/>);
    await user.upload(screen.getByLabelText("Unblinding secret"),file("secret.json",p.secretArtifact.bytes,"application/json"));
    await user.click(screen.getByRole("button",{name:"Verify and unblind"}));
    await screen.findByText("Artifact chain verified. Mapping released.");
    await user.click(screen.getByLabelText(/I saved the unblinding receipt/));
    await user.click(screen.getByRole("button",{name:"Register unblinding completion"}));
    await waitFor(() => expect(registerAction).toHaveBeenCalledTimes(1));
    const form = registerAction.mock.calls[0][0] as FormData;
    expect(form.get("schemaVersion")).toBe("0.5");
    expect(form.get("sourceArtifactSha256")).toBe(p.receipt.manifestSha256);
    expect(form.get("blindedArtifactSha256")).toBe(p.receipt.manifestSha256);
    for(const key of ["selectedColumn","selectedColumns","lockId","analysisArtifactSha256","releasedMappings","manifest","unblindingSecret","receiptText"]) expect(form.has(key)).toBe(false);
    expect(Array.from(form.keys()).sort()).toEqual(["acknowledgeCustody","blindedArtifactSha256","blindingReceiptSha256","receiptCreatedAt","requestId","schemaVersion","sourceArtifactSha256","studyId","transformationId","unblindingId","unblindingReceiptSha256","unblindingSecretSha256","workflowId"].sort());
  });
});
