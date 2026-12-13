// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,render,screen,fireEvent,waitFor,within} from "@testing-library/react";
import {ProtocolWorkspace} from "./ProtocolWorkspace";
import {emptyProtocol,type Workspace} from "@/lib/protocol/model";
import {mutateProtocol} from "@/app/studies/[studyId]/protocol/actions";
const refresh=vi.fn();
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("@/app/studies/[studyId]/protocol/actions",()=>({mutateProtocol:vi.fn()}));
const fixture=(overrides:Partial<Workspace>={}):Workspace=>({draft:null,versions:[],events:[],observations:[],members:[],admin:true,edit:true,archived:false,study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-11T12:00:00Z",...overrides});
const study="11111111-1111-4111-8111-111111111111";
afterEach(()=>{cleanup();vi.resetAllMocks();});
describe("protocol workspace",()=>{
  it("does not create persistent records merely by opening an empty protocol",()=>{
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    expect(screen.getByText("Not started")).toBeInTheDocument();expect(mutateProtocol).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));expect(mutateProtocol).not.toHaveBeenCalled();
  });
  it("saves a partial document with the original revision and retains rejected edits",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:false,message:"Draft changed."});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const detail=screen.getByLabelText("Background and rationale",{exact:true}).closest("details")!;
    detail.open=true;
    const input=within(detail).getByLabelText("Background and rationale",{exact:true});fireEvent.change(input,{target:{value:"Initial rationale"}});
    fireEvent.click(screen.getByRole("button",{name:"Save draft"}));
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Draft changed."));
    expect(input).toHaveValue("Initial rationale");expect(mutateProtocol).toHaveBeenCalledWith(study,expect.objectContaining({kind:"save",revision:0}));
    expect(refresh).not.toHaveBeenCalled();
  });
  it("hides unavailable version selector and saves a milestone with null version",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    const details=screen.getByText("Research timeline and deviations",{exact:false}).closest("details")!;details.open=true;
    screen.getByText("Record milestone or deviation").closest("details")!.open=true;
    expect(screen.queryByLabelText(/Related committed version/)).not.toBeInTheDocument();
    expect(screen.getByRole("option",{name:"Deviation"})).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Title",{exact:true}),{target:{value:"Milestone"}});
    fireEvent.change(screen.getByLabelText("Description",{exact:true}),{target:{value:"Reported"}});
    fireEvent.click(screen.getByRole("button",{name:"Record event"}));
    await waitFor(()=>expect(mutateProtocol).toHaveBeenCalledWith(study,expect.objectContaining({kind:"record",eventKind:"milestone",version:null})));
  });
  it("derives saved status independently of unsaved edits",()=>{
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const input=screen.getByLabelText("Background and rationale",{exact:true});
    const details=input.closest("details")!;details.open=true;
    expect(within(details).getByText("Unspecified",{exact:true})).toBeInTheDocument();
    fireEvent.change(input,{target:{value:"Research rationale"}});
    expect(within(details).getByText("Saved: Unspecified · Unsaved changes")).toBeInTheDocument();
    expect(within(details).getByLabelText("Not applicable")).toBeDisabled();
    expect(screen.getByRole("button",{name:"Save draft"})).toBeEnabled();
  });
  it("saves a named structured team entry without granting access",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:1});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const add=screen.getByText("+ Add planned team member",{exact:true});
    const section=add.closest("details")!;section.open=true;
    fireEvent.click(add);
    const name=within(section).getByLabelText("Planned team member name");expect(name.closest("details")!.open).toBe(true);expect(name).toHaveFocus();
    fireEvent.change(name,{target:{value:"Future analyst"}});
    fireEvent.change(within(section).getByLabelText("Responsibilities"),{target:{value:"Analyze study outcomes"}});
    fireEvent.click(screen.getByRole("button",{name:"Save draft"}));
    await waitFor(()=>expect(mutateProtocol).toHaveBeenCalledWith(study,expect.objectContaining({kind:"save",revision:0,content:expect.objectContaining({team:expect.objectContaining({status:"specified",records:[expect.objectContaining({kind:"member",name:"Future analyst",values:{responsibilities:"Analyze study outcomes"}})]})})})));
  });
  it("retains downloads but suppresses writes for readers and archived administrators",()=>{
    for(const initial of [fixture({admin:false,edit:false}),fixture({archived:true})]){
      render(<ProtocolWorkspace studyId={study} initial={initial}/>);
      expect(screen.queryByRole("button",{name:/Create draft|Edit draft|Commit version|Record event/})).not.toBeInTheDocument();
      expect(screen.getByRole("link",{name:"JSON"})).toHaveAttribute("href",`/studies/${study}/protocol/export?format=json`);cleanup();
    }
  });
  it("requires a saved amendment reason and administrator authority to commit",()=>{
    const old=emptyProtocol();old.background.status="specified";old.background.fields.rationale="First";
    const next=emptyProtocol();next.background.status="specified";next.background.fields.rationale="Second";
    const initial=fixture({draft:{content:next,revision:3,base_version:1,updated_at:"2026-12-11",updated_by:"actor"},versions:[{version:1,base_version:0,schema_version:1,content:old,committed_at:"2026-12-10",committed_by:"actor",reason:""}]});
    render(<ProtocolWorkspace studyId={study} initial={initial}/>);
    expect(screen.getByRole("button",{name:"Commit version"})).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Amendment reason"),{target:{value:"Clarification"}});
    expect(screen.getByRole("button",{name:"Commit version"})).toBeEnabled();cleanup();
    render(<ProtocolWorkspace studyId={study} initial={{...initial,admin:false}}/>);
    expect(screen.queryByRole("button",{name:"Commit version"})).not.toBeInTheDocument();
  });
  it("saves only the selected section and uses the returned revision on the next save",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:true,revision:1}).mockResolvedValueOnce({ok:true,revision:2});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const background=screen.getByLabelText("Background and rationale",{exact:true});background.closest("details")!.open=true;
    const add=screen.getByText("+ Add planned team member",{exact:true});const team=add.closest("details")!;team.open=true;fireEvent.click(add);
    fireEvent.change(background,{target:{value:"Saved rationale"}});
    // The unrelated empty team entry must not prevent saving the background.
    fireEvent.click(screen.getByRole("button",{name:"Save section: Background and rationale"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Background and rationale saved."));
    expect(mutateProtocol).toHaveBeenNthCalledWith(1,study,expect.objectContaining({kind:"save",revision:0,content:expect.objectContaining({team:expect.objectContaining({records:[]}),background:expect.objectContaining({fields:{rationale:"Saved rationale"}})})}));
    const backgroundSection=background.closest("details")!;
    const feedback=within(backgroundSection).getByRole("status");
    expect(feedback.parentElement).not.toHaveClass("sticky");
    expect(feedback.parentElement).not.toHaveClass("fixed");
    const name=within(team).getByLabelText("Planned team member name");expect(name).toHaveValue("");await waitFor(()=>expect(name).toBeEnabled());fireEvent.change(name,{target:{value:"Analyst"}});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await waitFor(()=>expect(screen.getByRole("button",{name:"Save section: Research team"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Save section: Research team"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Research team saved."));
    expect(mutateProtocol).toHaveBeenNthCalledWith(2,study,expect.objectContaining({kind:"save",revision:1,content:expect.objectContaining({background:expect.objectContaining({fields:{rationale:"Saved rationale"}}),team:expect.objectContaining({records:[expect.objectContaining({name:"Analyst"})]})})}));
    // The success message can render before the async transition has settled.
    await waitFor(()=>expect(screen.getByRole("button",{name:"Done editing"})).toBeEnabled());
    expect(within(team).getByRole("status")).toHaveTextContent("Research team saved.");
    fireEvent.click(within(team).getByRole("button",{name:"Dismiss feedback"}));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(name).toHaveValue("Analyst");
    expect(mutateProtocol).toHaveBeenCalledTimes(2);
  });
  it("clears a section success on a button-driven edit without another write",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:1});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const background=screen.getByLabelText("Background and rationale",{exact:true});
    background.closest("details")!.open=true;
    fireEvent.change(background,{target:{value:"Saved rationale"}});
    fireEvent.click(screen.getByRole("button",{name:"Save section: Background and rationale"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Background and rationale saved."));
    const add=screen.getByText("+ Add planned team member",{exact:true});add.closest("details")!.open=true;
    await waitFor(()=>expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Planned team member name")).toHaveFocus();
    expect(mutateProtocol).toHaveBeenCalledTimes(1);
  });
  it("keeps rejected section feedback inline and dismissible without losing edits",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:false,message:"Draft changed."});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const background=screen.getByLabelText("Background and rationale",{exact:true});
    const section=background.closest("details")!;section.open=true;
    fireEvent.change(background,{target:{value:"Retain this"}});
    fireEvent.click(screen.getByRole("button",{name:"Save section: Background and rationale"}));
    await waitFor(()=>expect(within(section).getByRole("alert")).toHaveTextContent("Draft changed."));
    expect(within(section).getByRole("alert").parentElement).not.toHaveClass("sticky");
    await waitFor(()=>expect(background).toBeEnabled());
    fireEvent.change(background,{target:{value:"Retain this correction"}});
    expect(within(section).getByRole("alert")).toHaveTextContent("Draft changed.");
    fireEvent.click(within(section).getByRole("button",{name:"Dismiss feedback"}));
    expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
    expect(background).toHaveValue("Retain this correction");
    expect(mutateProtocol).toHaveBeenCalledTimes(1);
  });
  it("keeps a commitment confirmation visible in the working draft without an overlay",async()=>{
    const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:2});
    const content=emptyProtocol();content.background.status="specified";content.background.fields.rationale="Reason";
    const initial=fixture({draft:{content,revision:1,base_version:0,updated_at:"2026-12-11",updated_by:"actor"}});
    const {rerender}=render(<ProtocolWorkspace studyId={study} initial={initial}/>);
    fireEvent.click(screen.getByRole("button",{name:"Commit version"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Protocol version committed."));
    rerender(<ProtocolWorkspace studyId={study} initial={{...initial,draft:{...initial.draft!,revision:2,base_version:1},versions:[{version:1,base_version:0,schema_version:1,content,committed_at:"2026-12-11",committed_by:"actor",reason:""}]}}/>);
    expect(screen.queryByRole("button",{name:"Commit version"})).not.toBeInTheDocument();
    const panel=screen.getByRole("heading",{name:"Working draft"}).closest("section")!;
    expect(within(panel).getByRole("status")).toHaveTextContent("Protocol version committed.");
    expect(within(panel).getByRole("status").parentElement).not.toHaveClass("sticky");
    fireEvent.click(within(panel).getByRole("button",{name:"Dismiss feedback"}));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    confirm.mockRestore();
  });
  it("keeps narrative optional, avoids empty Notes controls, and explicitly links a hypothesis",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:1});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const add=screen.getByText("+ Add research question",{exact:true});const section=add.closest("details")!;section.open=true;fireEvent.click(add);
    const name=within(section).getByLabelText("Research question name");expect(name).toHaveFocus();fireEvent.change(name,{target:{value:"Bias"}});
    expect(within(section).queryByLabelText("Notes (optional)")).not.toBeInTheDocument();
    expect(within(section).getByText("Narrative and rationale (optional)").closest("details")!.open).toBe(false);
    fireEvent.click(within(section).getByRole("button",{name:"+ Add linked hypothesis"}));
    const hypothesis=within(section).getByLabelText("Hypothesis name");expect(hypothesis).toHaveFocus();fireEvent.change(hypothesis,{target:{value:"Positive bias"}});
    const h=hypothesis.closest("details")!;expect(within(h).getByRole("checkbox",{name:"Research question: Bias"})).toBeChecked();
    expect(within(h).getByRole("button",{name:"+ Add entry field"})).toBeInTheDocument();expect(within(section).getByRole("button",{name:"+ Add section field"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Save section: Research questions and hypotheses"}));
    await waitFor(()=>expect(mutateProtocol).toHaveBeenCalled());
    const operation=vi.mocked(mutateProtocol).mock.calls[0][1];if(operation.kind!=="save")throw Error("Expected save");
    const records=(operation.content.questions as import("@/lib/protocol/structured").StructuredSection).records;
    expect(records[1].values.questions).toEqual([records[0].id]);
    expect(operation.content.questions.fields).toEqual({questions:"",hypotheses:""});
  });
  it("does not silently discard typed tag text and retains another section on cancel",async()=>{
    const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const background=screen.getByLabelText("Background and rationale",{exact:true});background.closest("details")!.open=true;fireEvent.change(background,{target:{value:"Other edit"}});
    const add=screen.getByText("+ Add planned team member",{exact:true});const team=add.closest("details")!;team.open=true;fireEvent.click(add);
    fireEvent.change(within(team).getByLabelText("Planned team member name"),{target:{value:"Analyst"}});
    const tag=within(team).getByLabelText("Add research roles");fireEvent.change(tag,{target:{value:"Custom research role"}});
    expect(tag).toHaveAttribute("placeholder",expect.stringContaining("Principal investigator"));
    expect(screen.getByRole("button",{name:"Save section: Research team"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Save draft"})).toBeDisabled();
    expect(screen.getByRole("button",{name:"Save section: Background and rationale"})).toBeEnabled();
    fireEvent.keyDown(tag,{key:"Enter"});expect(within(team).getByRole("button",{name:"Remove tag Custom research role"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Save section: Research team"})).toBeEnabled();
    fireEvent.click(screen.getByRole("button",{name:"Cancel section changes: Research team"}));
    expect(confirm).toHaveBeenCalled();expect(within(team).queryByLabelText("Planned team member name")).not.toBeInTheDocument();expect(background).toHaveValue("Other edit");
    expect(mutateProtocol).not.toHaveBeenCalled();confirm.mockRestore();
  });

});
