// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RandomizationWorkspace } from "./RandomizationWorkspace";
import type { AssignmentCertificate, Grant, Member, RevelationCertificate, Workflow } from "@/lib/randomization/workspace";
import { RANDOMIZATION_ENGINE_VERSION } from "@/lib/randomization/plan";
import type { ComponentProps, ReactNode } from "react";

const mocks=vi.hoisted(()=>({rpc:vi.fn(),refresh:vi.fn()}));
vi.mock("@/lib/supabase/client",()=>({createClient:()=>({rpc:mocks.rpc})}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:mocks.refresh})}));
vi.mock("next/link",()=>({default:({href,children,className}:{href:string;children:ReactNode;className?:string})=><a href={href} className={className}>{children}</a>}));
const a="e33f8077-3573-4e81-891a-2f3f0f681c81",b="27664867-2b86-4713-83f5-bc13c5a0580a",studyId="b18f9d2e-4550-4a5c-aa4c-5fdb7bd435f1",workflowId="941db62a-ff79-4bf1-8de6-fca5f0a27d34";
const eventId="9a9ac702-8255-4c9a-a91a-08bba33aadba",grantId="e20ba4e9-1e06-46ca-afb8-dc783d3a3433",revelationId="a3f3e9ac-37d1-4c7c-92b4-66a245c411dd";
const ts="2026-12-02T18:00:00Z",commitment="a".repeat(64);
const base={schemaVersion:"blindstats.randomization.certificate.v1",studyId,workflowId,planVersion:1,engineVersion:RANDOMIZATION_ENGINE_VERSION,method:"merged-block" as const,commitment};
const assignment:AssignmentCertificate={...base,kind:"assignment",eventId,assignedAt:ts,assignedBy:a,units:[{unitId:"P1",stratumId:"North"},{unitId:"P2",stratumId:"South"}]};
const grant:Grant={id:grantId,actor_id:a,recipient_id:b,authorized_at:ts,unit_ids:["P1","P2"],revoked_at:null,available:true};
const revelation:RevelationCertificate={...base,kind:"revelation",eventId:revelationId,recipientId:b,grantId,authorizedAt:ts,authorizedBy:a,revealedAt:ts,units:[{unitId:"P1",stratumId:"North",armId:"Treatment X",assignmentEventId:eventId,assignedAt:ts,firstRevealedAt:ts,recipientFirstRevealedAt:ts}]};
const workflow:Workflow={workflowId,studyId,activatedAt:ts,activatedBy:a,planVersion:1,engineVersion:RANDOMIZATION_ENGINE_VERSION,method:"merged-block",commitment,plan:null,strata:[{id:"North",capacity:3,assignedCount:0},{id:"South",capacity:3,assignedCount:0}],assignments:[],grants:[],revelations:[]};
const members:Member[]=[{userId:a,email:"manager@example.test",canReveal:false,capabilities:[]},{userId:b,email:"recipient@example.test",canReveal:true,capabilities:["randomization.reveal"]}];
const defaults:ComponentProps<typeof RandomizationWorkspace>={studyId,studyName:"Synthetic Study",userId:a,archived:false,capabilities:[],canManage:false,workflow,members:[],offsets:{assignments:0,grants:0,revelations:0}};
function show(props:Partial<typeof defaults>={}){return render(<RandomizationWorkspace {...defaults} {...props}/>);}
function change(label:string,value:string){fireEvent.change(screen.getByLabelText(label),{target:{value}});}
function click(name:string){fireEvent.click(screen.getByRole("button",{name}));}
function result(data:unknown){return {data,error:null};}

beforeEach(()=>{vi.clearAllMocks();vi.spyOn(window,"confirm").mockReturnValue(true);vi.stubGlobal("crypto",{randomUUID:vi.fn(()=>eventId)});});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});

describe("Randomization Study workspace",()=>{
  it("keeps cancelled activation feedback in a sticky region without sending a request",async()=>{
    const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);vi.mocked(window.confirm).mockReturnValueOnce(false);
    show({workflow:null,capabilities:["randomization.configure"]});
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    change("Capacity","12");click("Activate plan");
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Activation cancelled."));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status").parentElement).toHaveClass("sticky","top-0","z-10","bg-background");
    expect(fetcher).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("initializes the existing controls once and preserves researcher edits across refresh",async()=>{
    const initialPlan={method:"independent" as const,arms:[{id:"Control",ratio:"1"},{id:"Treatment",ratio:"2"}],strata:[{id:"North",capacity:"12",counts:["",""]}],blocks:"4"};
    const props={workflow:null,capabilities:["randomization.configure"] as typeof defaults.capabilities,initialPlan};
    const {rerender}=show(props);
    expect(screen.getByLabelText("Method")).toHaveValue("independent");
    expect(screen.getByLabelText("Arm 1")).toHaveValue("Control");
    expect(screen.getByLabelText("Ratio 2")).toHaveValue(2);
    expect(screen.getByLabelText("Stratum 1")).toHaveValue("North");
    expect(screen.getByLabelText("Capacity")).toHaveValue(12);
    expect(screen.queryByRole("button",{name:/accept configuration/i})).not.toBeInTheDocument();
    const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
    change("Arm 1","Researcher control");change("Capacity","15");
    rerender(<RandomizationWorkspace {...defaults} {...props} initialPlan={{...initialPlan,method:"merged-block",strata:[{id:"Changed",capacity:"18",counts:["",""]}]}}/>);
    expect(screen.getByLabelText("Method")).toHaveValue("independent");
    expect(screen.getByLabelText("Arm 1")).toHaveValue("Researcher control");
    expect(screen.getByLabelText("Capacity")).toHaveValue(15);
    expect(screen.getByLabelText("Stratum 1")).toHaveValue("North");
    expect(fetcher).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValueOnce(false);click("Activate plan");
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Activation cancelled."));
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("activates edited Protocol-initialized values through the unchanged endpoint",async()=>{
    const fetcher=vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",fetcher);
    show({workflow:null,capabilities:["randomization.configure"],initialPlan:{method:"complete",arms:[{id:"Control",ratio:"1"},{id:"Treatment",ratio:"1"}],strata:[{id:"North",capacity:"",counts:["4","8"]}],blocks:"4"}});
    expect(screen.getByLabelText("Count: Control")).toHaveValue(4);
    expect(screen.getByLabelText("Count: Treatment")).toHaveValue(8);
    change("Count: Control","5");click("Activate plan");
    await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({workflowId:eventId,plan:{engineVersion:RANDOMIZATION_ENGINE_VERSION,armIds:["Control","Treatment"],method:{kind:"complete"},strata:[{id:"North",capacity:13,fixedCounts:[5,8]}]}});
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Randomization plan activated."));
  });
  it("retains the original signed reference through refresh and submits edited values",async()=>{
    const fetcher=vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",fetcher);
    const initialPlan={method:"independent" as const,arms:[{id:"Control",ratio:"1"},{id:"Treatment",ratio:"2"}],strata:[{id:"North",capacity:"12",counts:["",""]}],blocks:"4"};
    const props={workflow:null,capabilities:["randomization.configure"] as typeof defaults.capabilities,initialPlan,protocolReference:"original.reference"};
    const {rerender}=show(props);change("Capacity","13");
    rerender(<RandomizationWorkspace {...defaults} {...props} protocolReference="new.reference"/>);
    click("Activate plan");await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({protocolReference:"original.reference",plan:{strata:[{id:"North",capacity:13}]}});
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Randomization plan activated."));
  });
  it("shows verified source separately from actual plan only to a configurator",()=>{
    const planProvenance={source:{kind:"draft" as const,revision:1,baseVersion:0},assignmentId:eventId,mappingVersion:"blindstats.protocol.randomization.v1" as const,mapped:{strata:[{id:"North",capacity:12}]}};
    const active={...workflow,plan:{engineVersion:RANDOMIZATION_ENGINE_VERSION,armIds:["A","B"],method:{kind:"merged-block" as const,ratio:[1,1]},strata:[{id:"North",capacity:13}]}};
    const {rerender}=show({workflow:active,capabilities:["randomization.configure"],planProvenance});
    expect(screen.getByText("Protocol initialization source").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("Saved draft revision 1 (base version 0)")).toBeInTheDocument();
    expect(screen.getByText("North: capacity 12")).toBeInTheDocument();
    expect(screen.getByText(/not a statement of adherence/)).toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} workflow={{...active,plan:null}} capabilities={["randomization.review"]} planProvenance={planProvenance}/>);
    expect(screen.queryByText("Protocol initialization source")).not.toBeInTheDocument();
  });
  it("does not render initialized values for activated, archived or non-configurator views",()=>{
    const initialPlan={method:"independent" as const,arms:[{id:"Private A",ratio:"1"},{id:"Private B",ratio:"1"}],strata:[{id:"Private stratum",capacity:"12",counts:["",""]}],blocks:"4"};
    const {rerender}=show({initialPlan,capabilities:["randomization.configure"]});
    expect(screen.queryByLabelText("Arm 1")).not.toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} workflow={null} archived capabilities={["randomization.configure"]} initialPlan={initialPlan}/>);
    expect(screen.queryByLabelText("Arm 1")).not.toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} workflow={null} capabilities={["randomization.assign"]} initialPlan={initialPlan}/>);
    expect(screen.queryByLabelText("Arm 1")).not.toBeInTheDocument();expect(screen.queryByText("Private stratum")).not.toBeInTheDocument();
  });
  it("explains archived empty states without disclosing plan existence to permission-only managers",()=>{
    const {rerender}=show({archived:true,workflow:null,canManage:true});
    expect(screen.getByText("Randomization access not assigned.")).toBeInTheDocument();
    expect(screen.queryByText(/No randomization plan/)).not.toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} archived workflow={null} capabilities={["randomization.configure"]}/>);
    expect(screen.getByText(/No randomization plan was activated/)).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Activate plan"})).not.toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} archived workflow={null} capabilities={["randomization.review"]}/>);
    expect(screen.getByText("No randomization plan is available in this archived Study.")).toBeInTheDocument();
    expect(screen.queryByText(/Waiting for a member/)).not.toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not auto-provision access or expose assignment controls to a permission manager",async()=>{
    mocks.rpc.mockResolvedValueOnce(result(a));show({workflow:null,canManage:true,members});
    expect(mocks.rpc).not.toHaveBeenCalled();expect(screen.queryByRole("button",{name:"Activate plan"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox",{name:"Configure and activate"}));click("Save access");
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledWith("set_randomization_capabilities_v1",{p_study_id:studyId,p_email:"manager@example.test",p_capabilities:["randomization.configure"]}));
    await waitFor(()=>expect(mocks.refresh).toHaveBeenCalled());
  });
  it("activates only the validated plan and stable workflow ID, not a sequence",async()=>{
    const fetcher=vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",fetcher);
    show({workflow:null,capabilities:["randomization.configure"]});change("Capacity","12");click("Activate plan");
    await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
    const [url,options]=fetcher.mock.calls[0];expect(url).toBe(`/api/studies/${studyId}/randomization/activate`);
    expect(JSON.parse(options.body)).toEqual({workflowId:eventId,plan:{engineVersion:RANDOMIZATION_ENGINE_VERSION,armIds:["A","B"],method:{kind:"merged-block",ratio:[1,1]},strata:[{id:"All",capacity:12}]}});
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Randomization plan activated."));
    expect(screen.getByRole("status").parentElement).toHaveClass("sticky","top-0");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("uses a mixed-stratum roster in the submitted order and displays an outcome-free certificate",async()=>{
    mocks.rpc.mockResolvedValueOnce(result(assignment));show({capabilities:["randomization.assign"]});
    change("Randomization-unit identifiers","P1\tNorth\nP2\tSouth");click("Randomly assign");
    await waitFor(()=>expect(screen.getByRole("heading",{name:"Random Assignment Certificate"})).toBeInTheDocument());
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("assign_randomization_v1",{p_workflow_id:workflowId,p_event_id:eventId,p_roster:assignment.units});
    expect(screen.queryByText("Allocation",{exact:true})).not.toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Download JSON"})).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Reveal allocations"})).not.toBeInTheDocument();
  });
  it("rejects a duplicate roster before making any request",async()=>{
    show({capabilities:["randomization.assign"]});change("Randomization-unit identifiers","P1\nP1");click("Randomly assign");
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("unique"));expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("retains the request ID for identical retries after an ambiguous failure",async()=>{
    const uuid=vi.mocked(crypto.randomUUID);uuid.mockReturnValueOnce(eventId).mockReturnValueOnce(revelationId);
    mocks.rpc.mockResolvedValueOnce({data:null,error:{message:"Internal private error"}}).mockResolvedValueOnce(result(assignment));
    show({capabilities:["randomization.assign"]});change("Randomization-unit identifiers","P1\tNorth\nP2\tSouth");click("Randomly assign");
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("could not be confirmed"));
    expect(screen.queryByText("Internal private error")).not.toBeInTheDocument();click("Randomly assign");
    await waitFor(()=>expect(screen.getByRole("heading",{name:"Random Assignment Certificate"})).toBeInTheDocument());
    expect(mocks.rpc.mock.calls[0]).toEqual(mocks.rpc.mock.calls[1]);expect(uuid).toHaveBeenCalledTimes(1);
  });
  it("authorizes an existing batch for a named recipient without retrieving allocations",async()=>{
    mocks.rpc.mockResolvedValueOnce(result({grantId}));show({capabilities:["randomization.release"],members,workflow:{...workflow,assignments:[assignment]}});
    click("Use batch for disclosure");expect(screen.getByLabelText("Assigned unit identifiers")).toHaveValue("P1\nP2");change("Recipient",b);click("Authorize disclosure");
    await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("authorize_randomization_disclosure_v1",{p_workflow_id:workflowId,p_grant_id:eventId,p_recipient_id:b,p_unit_ids:["P1","P2"]}));
    expect(screen.queryByRole("button",{name:"View assignment certificate"})).not.toBeInTheDocument();
    expect(screen.queryByText("Treatment X")).not.toBeInTheDocument();
  });
  it("does not reveal on render; explicitly reveals only the selected authorized units",async()=>{
    mocks.rpc.mockResolvedValueOnce(result(revelation));show({userId:b,capabilities:["randomization.reveal"],workflow:{...workflow,strata:null,grants:[grant]}});
    expect(mocks.rpc).not.toHaveBeenCalled();expect(screen.queryByText("Treatment X")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Units to reveal")).toHaveValue("P1\nP2");change("Units to reveal","P1");click("Reveal allocations");
    await waitFor(()=>expect(screen.getByText("Treatment X")).toBeInTheDocument());
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("reveal_randomization_v1",{p_workflow_id:workflowId,p_event_id:eventId,p_grant_id:grantId,p_unit_ids:["P1"]});
    expect(screen.getByRole("heading",{name:"Allocation Revelation Certificate"})).toBeInTheDocument();
    expect(screen.getByLabelText("Units to reveal")).toHaveValue("P2");
    expect(screen.getByRole("button",{name:"Print / save PDF"})).toBeInTheDocument();
    click("Close certificate");expect(screen.queryByText("Treatment X")).not.toBeInTheDocument();
  });
  it("uses the original certificate RPC for redownload rather than a new revelation",async()=>{
    mocks.rpc.mockResolvedValueOnce(result(revelation));show({userId:b,capabilities:["randomization.reveal"],workflow:{...workflow,strata:null,grants:[grant],revelations:[{id:revelationId,grant_id:grantId,recipient_id:b,revealed_at:ts,unit_ids:["P1"]}]}});
    click("View revelation certificate");await waitFor(()=>expect(screen.getByText("Treatment X")).toBeInTheDocument());
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("get_randomization_certificate_v1",{p_workflow_id:workflowId,p_event_id:revelationId,p_kind:"revelation"});
  });
  it("does not offer revelation for unavailable grants, archived studies or another recipient",()=>{
    const {rerender}=show({userId:b,capabilities:["randomization.reveal"],workflow:{...workflow,grants:[{...grant,available:false,revoked_at:ts}]}});
    expect(screen.queryByRole("button",{name:"Reveal allocations"})).not.toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} userId={b} capabilities={["randomization.reveal"]} archived workflow={{...workflow,grants:[grant]}}/>);
    expect(screen.queryByRole("button",{name:"Reveal allocations"})).not.toBeInTheDocument();
    rerender(<RandomizationWorkspace {...defaults} capabilities={["randomization.review","randomization.reveal"]} workflow={{...workflow,grants:[grant],revelations:[{id:revelationId,grant_id:grantId,recipient_id:b,revealed_at:ts,unit_ids:["P1"]}]}}/>);
    expect(screen.queryByRole("button",{name:"Reveal allocations"})).not.toBeInTheDocument();expect(screen.queryByRole("button",{name:"View revelation certificate"})).not.toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("records revocation rather than deleting assignment history",async()=>{
    mocks.rpc.mockResolvedValueOnce(result({grantId,revokedAt:ts}));show({capabilities:["randomization.release"],workflow:{...workflow,grants:[grant]}});
    click("Revoke authorization");await waitFor(()=>expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("revoke_randomization_disclosure_v1",{p_workflow_id:workflowId,p_grant_id:grantId}));
  });
  it("loads only the ready enrollment roster in a linked workflow and still requires explicit assignment",async()=>{
    mocks.rpc.mockResolvedValueOnce(result(assignment.units)).mockResolvedValueOnce(result(assignment));
    show({capabilities:["randomization.assign"],collectionIntegrated:true});
    click("Load committed enrollment roster");
    await waitFor(()=>expect(screen.getByLabelText("Randomization-unit identifiers")).toHaveValue("P1\tNorth\nP2\tSouth"));
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("collection_ready_roster_v1",{p_study_id:studyId});
    click("Randomly assign");await screen.findByRole("heading",{name:"Random Assignment Certificate"});
    expect(mocks.rpc).toHaveBeenLastCalledWith("assign_randomization_v1",{p_workflow_id:workflowId,p_event_id:eventId,p_roster:assignment.units});
    expect(screen.queryByRole("button",{name:"Download authorized allocation CSV"})).not.toBeInTheDocument();
  });
  it("offers allocation CSV only after an authorized linked revelation",async()=>{
    mocks.rpc.mockResolvedValueOnce(result(revelation));
    show({userId:b,capabilities:["randomization.reveal"],collectionIntegrated:true,workflow:{...workflow,strata:null,grants:[grant]}});
    expect(screen.queryByRole("button",{name:"Download authorized allocation CSV"})).not.toBeInTheDocument();
    change("Units to reveal","P1");click("Reveal allocations");
    expect(await screen.findByRole("button",{name:"Download authorized allocation CSV"})).toBeInTheDocument();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});
