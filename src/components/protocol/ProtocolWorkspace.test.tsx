// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {afterEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,render,screen,fireEvent,waitFor,within} from "@testing-library/react";
import {ProtocolWorkspace} from "./ProtocolWorkspace";
import {emptyProtocol,type Workspace} from "@/lib/protocol/model";
import {mutateProtocol} from "@/app/studies/[studyId]/protocol/actions";
const refresh=vi.fn();
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("@/app/studies/[studyId]/protocol/actions",()=>({mutateProtocol:vi.fn()}));
const fixture=(overrides:Partial<Workspace>={}):Workspace=>({draft:null,versions:[],events:[],observations:[],members:[],admin:true,edit:true,archived:false,study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-11T12:00:00Z",...overrides});
const study="11111111-1111-4111-8111-111111111111";
const sectionNav=(label:string)=>screen.getByRole("button",{name:`Open section: ${label}`});
const openSection=(label:string)=>{fireEvent.click(sectionNav(label));return screen.getByRole("region",{name:label});};
const backgroundInput=()=>screen.getByLabelText("Background and rationale",{exact:true,selector:"textarea"});
const owningSection=(element:HTMLElement)=>element.closest<HTMLElement>("[data-protocol-section]")!;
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
    const detail=owningSection(backgroundInput());
    const input=within(detail).getByLabelText("Background and rationale",{exact:true,selector:"textarea"});fireEvent.change(input,{target:{value:"Initial rationale"}});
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
    const input=backgroundInput();
    const details=owningSection(input);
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
    const section=openSection("Research team");
    const add=within(section).getByRole("button",{name:"+ Add planned team member"});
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
    const background=backgroundInput();
    const teamNavigation=sectionNav("Research team");
    const backgroundSection=owningSection(background);
    const transitionWait={timeout:5000};
    const team=openSection("Research team");fireEvent.click(within(team).getByRole("button",{name:"+ Add planned team member"}));
    openSection("Background and rationale");fireEvent.change(background,{target:{value:"Saved rationale"}});
    // The unrelated empty team entry must not prevent saving the background.
    fireEvent.click(screen.getByRole("button",{name:"Save section: Background and rationale"}));
    await waitFor(()=>expect(within(backgroundSection).getByRole("status")).toHaveTextContent("Background and rationale saved."),{...transitionWait,container:backgroundSection});
    expect(mutateProtocol).toHaveBeenNthCalledWith(1,study,expect.objectContaining({kind:"save",revision:0,content:expect.objectContaining({team:expect.objectContaining({records:[]}),background:expect.objectContaining({fields:{rationale:"Saved rationale"}})})}));
    const feedback=within(backgroundSection).getByRole("status");
    expect(feedback.parentElement).not.toHaveClass("sticky");
    expect(feedback.parentElement).not.toHaveClass("fixed");
    await waitFor(()=>expect(teamNavigation).toBeEnabled(),transitionWait);openSection("Research team");
    const name=within(team).getByLabelText("Planned team member name");expect(name).toHaveValue("");expect(name).toBeVisible();await waitFor(()=>expect(name).toBeEnabled(),{...transitionWait,container:team});fireEvent.change(name,{target:{value:"Analyst"}});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const saveTeam=within(team).getByRole("button",{name:"Save section: Research team"});
    await waitFor(()=>expect(saveTeam).toBeEnabled(),{...transitionWait,container:team});
    fireEvent.click(saveTeam);
    await waitFor(()=>expect(within(team).getByRole("status")).toHaveTextContent("Research team saved."),{...transitionWait,container:team});
    expect(mutateProtocol).toHaveBeenNthCalledWith(2,study,expect.objectContaining({kind:"save",revision:1,content:expect.objectContaining({background:expect.objectContaining({fields:{rationale:"Saved rationale"}}),team:expect.objectContaining({records:[expect.objectContaining({name:"Analyst"})]})})}));
    // The success message can render before the async transition has settled.
    await waitFor(()=>expect(screen.getByRole("button",{name:"Done editing"})).toBeEnabled(),transitionWait);
    expect(within(team).getByRole("status")).toHaveTextContent("Research team saved.");
    expect(within(team).queryByRole("button",{name:"Dismiss feedback"})).toBeNull();
    expect(within(team).getByText("✓ Saved")).toBeVisible();
    openSection("Background and rationale");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(name).toHaveValue("Analyst");
    expect(mutateProtocol).toHaveBeenCalledTimes(2);
  });
  it("clears a section success on a button-driven edit without another write",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:1});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const background=backgroundInput();
    fireEvent.change(background,{target:{value:"Saved rationale"}});
    fireEvent.click(screen.getByRole("button",{name:"Save section: Background and rationale"}));
    await waitFor(()=>expect(screen.getByRole("status")).toHaveTextContent("Background and rationale saved."));
    const add=screen.getByRole("button",{name:"+ Add literature reference"});
    await waitFor(()=>expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Literature reference name")).toHaveFocus();
    expect(mutateProtocol).toHaveBeenCalledTimes(1);
  });
  it("keeps rejected section feedback inline and dismissible without losing edits",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:false,message:"Draft changed."});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const background=backgroundInput();
    const section=owningSection(background);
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
    const section=openSection("Research questions and hypotheses");fireEvent.click(within(section).getByRole("button",{name:"+ Add research question"}));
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
    const background=backgroundInput();fireEvent.change(background,{target:{value:"Other edit"}});
    const team=openSection("Research team");fireEvent.click(within(team).getByRole("button",{name:"+ Add planned team member"}));
    fireEvent.change(within(team).getByLabelText("Planned team member name"),{target:{value:"Analyst"}});
    const tag=within(team).getByLabelText("Add research roles");fireEvent.change(tag,{target:{value:"Custom research role"}});
    expect(tag).toHaveAttribute("placeholder",expect.stringContaining("Principal investigator"));
    expect(screen.getByRole("button",{name:"Save section: Research team"})).toBeEnabled();
    expect(screen.getByRole("button",{name:"Save draft"})).toBeDisabled();
    openSection("Background and rationale");
    expect(screen.getByRole("button",{name:"Save section: Background and rationale"})).toBeEnabled();
    openSection("Research team");
    expect(tag).toBeVisible();expect(tag).toHaveValue("Custom research role");
    fireEvent.keyDown(tag,{key:"Enter"});expect(within(team).getByRole("button",{name:"Remove tag Custom research role"})).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"Save section: Research team"})).toBeEnabled();
    fireEvent.click(screen.getByRole("button",{name:"Cancel section changes: Research team"}));
    expect(confirm).toHaveBeenCalled();expect(within(team).queryByLabelText("Planned team member name")).not.toBeInTheDocument();openSection("Background and rationale");expect(background).toBeVisible();expect(background).toHaveValue("Other edit");
    expect(mutateProtocol).not.toHaveBeenCalled();confirm.mockRestore();
  });

  it("keeps one selected section through read, edit, section save and done editing",async()=>{
    const content=emptyProtocol();content.design.status="specified";content.design.fields.design="Original rationale";
    const initial=fixture({draft:{content,revision:2,base_version:0,updated_at:"2026-12-12",updated_by:"actor"}});
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
    const {rerender}=render(<ProtocolWorkspace studyId={study} initial={initial}/>);
    const nav=screen.getByRole("navigation",{name:"Protocol sections"});
    expect(within(nav).getAllByRole("button")).toHaveLength(11);
    const design=openSection("Study design");
    expect(sectionNav("Study design")).toHaveAttribute("aria-current","true");
    expect(screen.queryByRole("region",{name:"Background and rationale"})).not.toBeInTheDocument();
    expect(within(design).getByText("Original rationale")).toBeVisible();
    fireEvent.click(within(design).getByRole("button",{name:"Edit draft"}));
    expect(screen.getByRole("region",{name:"Study design"})).toBe(design);
    const narrative=within(design).getByLabelText("Design and rationale");
    expect(narrative).toBeVisible();fireEvent.change(narrative,{target:{value:"Revised rationale"}});
    expect(within(design).getByRole("button",{name:"Save section: Study design"})).toBeEnabled();
    fireEvent.click(within(design).getByRole("button",{name:"Save section at end: Study design"}));
    await waitFor(()=>expect(within(design).getByRole("status")).toHaveTextContent("Study design saved."));
    expect(within(design).getByRole("status").parentElement?.parentElement).toContainElement(within(design).getByRole("button",{name:"Save section at end: Study design"}));
    expect(mutateProtocol).toHaveBeenCalledTimes(1);
    expect(mutateProtocol).toHaveBeenCalledWith(study,expect.objectContaining({kind:"save",revision:2,content:expect.objectContaining({design:expect.objectContaining({fields:{design:"Revised rationale"}})})}));
    const saved=emptyProtocol();saved.design.status="specified";saved.design.fields.design="Revised rationale";
    rerender(<ProtocolWorkspace studyId={study} initial={{...initial,draft:{...initial.draft!,content:saved,revision:3}}}/>);
    await waitFor(()=>expect(screen.getByRole("button",{name:"Done editing"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Done editing"}));
    expect(sectionNav("Study design")).toHaveAttribute("aria-current","true");
    expect(within(design).getByText("Revised rationale")).toBeVisible();
    expect(within(design).getByRole("button",{name:"Edit draft"})).toBeVisible();
    expect(screen.getByText("Saved draft not committed")).toBeVisible();
    expect(screen.getByRole("button",{name:"Commit version"})).toBeEnabled();
  });
  it("keeps nonsequential navigation read-only for readers and supports the compact selector",()=>{
    render(<ProtocolWorkspace studyId={study} initial={fixture({admin:false,edit:false})}/>);
    fireEvent.change(screen.getByLabelText("Protocol section",{selector:"select"}),{target:{value:"analysis"}});
    expect(screen.getByRole("region",{name:"Analysis plan"})).toBeVisible();
    expect(sectionNav("Analysis plan")).toHaveAttribute("aria-current","true");
    expect(screen.getByRole("heading",{name:"Analysis plan"})).toHaveFocus();
    expect(screen.queryByRole("button",{name:"Edit draft"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Create draft"})).not.toBeInTheDocument();
    expect(mutateProtocol).not.toHaveBeenCalled();
  });
  it("contains record-group actions within their labeled groups",()=>{
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    const design=openSection("Study design");
    fireEvent.click(within(design).getByRole("button",{name:"Create draft"}));
    const phaseGroup=within(design).getByRole("heading",{name:"Study phases"}).closest("section")!;
    const add=within(phaseGroup).getByRole("button",{name:"+ Add study phase"});
    fireEvent.click(add);
    expect(within(phaseGroup).getByLabelText("Study phase name")).toHaveFocus();
    expect(within(phaseGroup).getByRole("button",{name:"+ Add entry field"})).toBeInTheDocument();
    expect(within(phaseGroup).queryByRole("button",{name:"+ Add section field"})).not.toBeInTheDocument();
    const extraGroup=within(design).getByRole("heading",{name:"Additional section fields"}).closest("section")!;
    expect(within(extraGroup).getByRole("button",{name:"+ Add section field"})).toBeInTheDocument();
    expect(mutateProtocol).not.toHaveBeenCalled();
  });
  it("does not mistake an in-memory legacy upgrade for an uncommitted saved draft",()=>{
    const content=emptyProtocol();content.background.status="specified";content.background.fields.rationale="Committed rationale";
    const initial=fixture({draft:{content,revision:2,base_version:1,updated_at:"2026-12-12",updated_by:"actor"},versions:[{version:1,base_version:0,schema_version:1,content,committed_at:"2026-12-12",committed_by:"actor",reason:""}]});
    render(<ProtocolWorkspace studyId={study} initial={initial}/>);
    expect(screen.queryByText("Saved draft not committed")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Edit draft"}));
    expect(screen.queryByText("Saved draft not committed")).not.toBeInTheDocument();
    expect(screen.getByText("Version 1 committed")).toBeVisible();
    expect(mutateProtocol).not.toHaveBeenCalled();
  });

});

it("saves a bounded phase with its rationale only on explicit section save",async()=>{
  vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:true,revision:1});
  render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
  fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
  const design=within(openSection("Study design"));
  fireEvent.click(design.getByRole("button",{name:"+ Add study phase"}));
  const change=(label:string,value:string)=>fireEvent.change(design.getByLabelText(label),{target:{value}});
  change("Study phase name","Observation");
  change("Timing or description","Based on site availability");
  change("Duration specification","Range");
  change("Time unit","Weeks");
  change("Minimum duration","2");
  change("Maximum duration","6");
  expect(mutateProtocol).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Save section: Study design"}));
  await waitFor(()=>expect(mutateProtocol).toHaveBeenCalledTimes(1));
  const action=vi.mocked(mutateProtocol).mock.calls[0][1];
  expect(action).toMatchObject({kind:"save",revision:0,content:{design:{records:[{
    kind:"phase",name:"Observation",values:{durationMode:"Range",durationUnit:"Weeks",minimum:2,maximum:6,description:"Based on site availability"}
  }]}}});
  expect(JSON.stringify(action)).not.toContain("plannedDefault");
});

it("recovers Baseline through Study design and explicitly saves both linked edits", async()=>{
  vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:true,revision:1});
  render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
  const click=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
  const change=(name:string,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}});
  click("Create draft");
  openSection("Data collection plan");
  click("+ Add assessment occasion");
  change("Assessment occasion name","Baseline");
  fireEvent.click(screen.getByText("Schedule by Study phase (optional)"));
  change("Schedule from","Planned start");
  expect(screen.getByLabelText("Offset in calendar days")).toHaveAttribute("aria-invalid","true");
  change("Offset in calendar days","0");
  expect(screen.getByRole("button",{name:"Save draft"})).toBeDisabled();
  click("Go to Study phases");
  click("+ Add study phase");
  change("Study phase name","Intervention");
  click("Return to assessment occasion");
  expect(screen.getByLabelText("Assessment occasion name")).toHaveValue("Baseline");
  expect(screen.getByLabelText("Offset in calendar days")).toHaveValue(0);
  fireEvent.click(screen.getByRole("checkbox",{name:/Intervention/}));
  expect(screen.getByRole("button",{name:"Save section: Data collection plan"})).toBeDisabled();
  const jump = screen.getByRole("link",{name:"Go to Save draft"});
  expect(jump).toHaveAttribute("href","#"+screen.getByRole("button",{name:"Save draft"}).id);
  expect(mutateProtocol).not.toHaveBeenCalled();
  click("Save draft");
  await waitFor(()=>expect(mutateProtocol).toHaveBeenCalledTimes(1));
  const action=vi.mocked(mutateProtocol).mock.calls[0][1];
  expect(action).toMatchObject({kind:"save",content:{design:{records:[{name:"Intervention"}]},collection:{records:[{name:"Baseline",values:{assessmentAnchor:"Planned start",offsetDays:0,phases:[expect.any(String)]}}]}}});
});

it("clears optional scheduling without deleting Baseline or descriptive timing",()=>{
  render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
  fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
  const collection=within(openSection("Data collection plan"));
  fireEvent.click(collection.getByRole("button",{name:"+ Add assessment occasion"}));
  fireEvent.click(collection.getByText("Schedule by Study phase (optional)"));
  for(const [label,value] of [["Assessment occasion name","Baseline"],["Timing","At entry"],["Offset in calendar days","1.5"]])
    fireEvent.change(collection.getByLabelText(label),{target:{value}});
  expect(collection.getByLabelText("Offset in calendar days")).toHaveAttribute("aria-invalid","true");
  fireEvent.click(collection.getByRole("button",{name:"Clear schedule only"}));
  expect(collection.getByLabelText("Timing")).toHaveValue("At entry");
  expect(collection.getByLabelText("Assessment occasion name")).toHaveValue("Baseline");
  expect(collection.getByLabelText("Offset in calendar days")).toHaveValue(null);
  expect(screen.getByRole("button",{name:"Save draft"})).toBeEnabled();
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("counts authorized observations separately and preserves the source timestamp",()=>{
  const occurred_at="2026-12-11T12:00:00.123456Z";
  render(<ProtocolWorkspace studyId={study} initial={fixture({observations:[{kind:"team_member",label:"Member added",occurred_at,source:"Team",reference:"actor"}]})}/>);
  screen.getByText(/0 researcher reports · 1 total entry/).closest("details")!.open=true;
  fireEvent.click(screen.getByRole("button",{name:"Exact time"}));
  expect(screen.getByText(occurred_at)).toBeVisible();
});

describe("optional literature references",()=>{
  const add=()=>fireEvent.click(screen.getByText("+ Add literature reference"));
  const begin=()=>{
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    fireEvent.change(backgroundInput(),{target:{value:"Background text"}});
  };
  const sectionSave=()=>screen.getByRole("button",{name:"Save section: Background and rationale"});
  const draftSave=()=>screen.getByRole("button",{name:"Save draft"});
  it("keeps placeholders on failure, then saves only entered references and keeps other edits",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:false,message:"Try again."}).mockResolvedValueOnce({ok:true,revision:1});
    begin();add();add();add();
    fireEvent.change(screen.getAllByLabelText("Citation")[1],{target:{value:"Author, 2026"}});
    openSection("Research team");
    fireEvent.click(screen.getByText("+ Add planned team member"));
    openSection("Background and rationale");
    expect(draftSave()).toBeDisabled();
    const save=sectionSave();
    await act(async()=>{fireEvent.click(save);});
    expect(screen.getByRole("alert")).toHaveTextContent("Try again.");
    expect(screen.getAllByLabelText("Citation")).toHaveLength(3);
    expect(backgroundInput()).toHaveValue("Background text");
    await act(async()=>{fireEvent.click(save);});
    expect(screen.getByLabelText("Citation")).toHaveValue("Author, 2026");
    expect(save).toBeDisabled();
    expect(screen.getByRole("status").parentElement).toContainElement(save);
    expect(screen.queryByText("Dismiss feedback")).toBeNull();
    expect(mutateProtocol).toHaveBeenCalledTimes(2);
    for(const [,op] of vi.mocked(mutateProtocol).mock.calls){
      expect(op).toMatchObject({kind:"save",revision:0,content:{team:{records:[]},background:{
        fields:{rationale:"Background text"},records:[{values:{citation:"Author, 2026"}}]}}});
    }
    openSection("Research team");expect(screen.getByLabelText("Planned team member name")).toHaveValue("");
  });
  it("omits an untouched reference on draft save and preserves the background",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:1});
    begin();add();
    await act(async()=>{fireEvent.click(draftSave());});
    expect(mutateProtocol).toHaveBeenCalledWith(study,expect.objectContaining({content:expect.objectContaining({
      background:expect.objectContaining({status:"specified",fields:{rationale:"Background text"},records:[]})})}));
    expect(screen.getByRole("status")).toHaveTextContent("Draft saved.");
    expect(screen.getByText("✓ Saved")).toBeVisible();
    expect(screen.queryByText("Dismiss feedback")).toBeNull();
  });
  it("requires explicit resolution when an edited reference is cleared before or after saving",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:1});
    begin();add();
    const url=screen.getByLabelText("DOI or URL");
    const change=(value:string)=>fireEvent.change(url,{target:{value}});
    change("example");change("");
    expect(sectionSave()).toBeDisabled();expect(draftSave()).toBeDisabled();
    change("https://example.org");
    await act(async()=>{fireEvent.click(sectionSave());});
    expect(screen.getByText("✓ Saved")).toBeVisible();
    change("");
    expect(screen.queryByRole("status")).toBeNull();
    expect(sectionSave()).toBeDisabled();expect(draftSave()).toBeDisabled();
    expect(screen.getByLabelText("DOI or URL")).toHaveValue("");
    expect(mutateProtocol).toHaveBeenCalledTimes(1);
  });
});
