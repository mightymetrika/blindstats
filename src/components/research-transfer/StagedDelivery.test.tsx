// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/blinding/hashing";
import { MultiResearchFileWorkspace } from "./MultiResearchFileWorkspace";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({useRouter: () => ({refresh})}));
vi.mock("@/lib/supabase/client", () => ({createClient: () => { throw new Error("Unexpected write"); }}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const filename = "study.csv";
const contents = new TextEncoder().encode("a,b\n1,B\n");
function localFile(bytes: Uint8Array) {
  const buffer = Uint8Array.from(bytes).buffer;
  const file = new File([buffer], filename, {type:"text/csv"});
  Object.defineProperty(file, "arrayBuffer", {value: async () => buffer});
  return file;
}

async function show(pending = false) {
  const sha256 = await sha256Hex(contents);
  const user = userEvent.setup();
  const id = "00000000-1111-4111-8111-000000000001";
  render(<MultiResearchFileWorkspace studyId="s" userId="custodian" role="custodian" fileProtection="managed_at_rest_v1"
    packageLabel="Package 2" canSend backup={null}
    recipients={[{userId:id, label:"Avery Kim", publicJwk:null},{userId:id.slice(0,-1)+"2", label:"Jordan Lee", publicJwk:null}]}
    packageDelivery={{workflowId:"w",transformationId:"t",datasets:[{datasetId:"d1",blinded:{filename,sha256,byteLength:contents.length}}]}}
    transfers={pending ? [{ id:"attempt", filename, sender_id:"custodian", recipient_id:id, state:"pending",
      file_purpose:"package_dataset", artifact_id:"d1", plaintext_sha256:sha256, plaintext_byte_length:contents.length,
      ciphertext_sha256:null, ciphertext_byte_length:null, envelope:null, transfer_mode:"managed_at_rest_v1",
      created_at:"2026-12-24T12:34:00Z", ready_at:null, abandoned_at:null }] : []} />);
  const select = screen.getByRole("combobox");
  const picker = screen.getByLabelText("Choose registered blinded files");
  const send = screen.getByRole("button",{name:"Send files securely"});
  expect(send).toBeDisabled();
  await user.selectOptions(select,id);
  return {id,user,select,picker,send};
}

it("checks exact bytes and clears a verified selection on analyst change", async () => {
  const {id,user,select,picker,send} = await show();
  await user.upload(picker,localFile(new TextEncoder().encode("a,b\n1,A\n")));
  await screen.findByText(/Will not send/);
  expect(send).toBeDisabled();
  await user.upload(picker,localFile(contents));
  await screen.findByText(/Exact match/);
  expect(send).toBeEnabled();
  await user.selectOptions(select,id.slice(0,-1)+"2");
  expect(screen.queryByText(/Exact match/)).toBeNull();
  expect(send).toBeDisabled();
  expect(screen.getByText(/Confirm recipient · Jordan Lee/)).toBeVisible();
});

it("retains the analyst on refresh and refuses to resend a pending file", async () => {
  const {id,user,select,picker,send} = await show(true);
  await user.upload(picker,localFile(contents));
  await screen.findByText(/Skipped · Pending/);
  expect(send).toBeDisabled();
  await user.click(screen.getByRole("button",{name:"Check delivery status"}));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(select).toHaveValue(id);
  expect(screen.getByText(/Abandonment ends this attempt/)).toBeVisible();
});

it("keeps pending recovery scoped to the recorded recipient after switching analysts", async () => {
  const {id, user, select} = await show(true);
  const recovery = () => screen.queryByRole("link", {name: "Review pending attempt"});
  expect(recovery()).toHaveAttribute("href", "#attempt-attempt");
  const attempt = document.getElementById("attempt-attempt");
  expect(attempt).toHaveTextContent("Package 2");
  expect(attempt).toHaveTextContent(id);
  await user.selectOptions(select, id.slice(0, -1) + "2");
  expect(recovery()).toBeNull();
  expect(attempt).toHaveTextContent(id);
  expect(attempt).not.toHaveTextContent("Jordan Lee");
  await user.selectOptions(select, id);
  expect(recovery()).toHaveAttribute("href", "#attempt-attempt");
});
