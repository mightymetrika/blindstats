// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {afterEach,describe,expect,it,vi} from "vitest";
import {act,cleanup,render,screen,fireEvent,waitFor,within} from "@testing-library/react";
import {ProtocolWorkspace} from "./ProtocolWorkspace";
import {emptyProtocol,type Workspace} from "@/lib/protocol/model";
import {upgradeProtocol,type Entry} from "@/lib/protocol/structured";
import {exportProtocol,exportReport} from "@/lib/protocol/export";
import {mutateProtocol} from "@/app/studies/[studyId]/protocol/actions";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("@/app/studies/[studyId]/protocol/actions",()=>({mutateProtocol:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks();});

function fixture():Workspace {
  const doc=upgradeProtocol(emptyProtocol());
  const row=(kind:string,name:string,values:Entry["values"]):Entry=>({
    id:crypto.randomUUID(),kind,name,values,notes:"",extras:[]
  });
  doc.background.status=doc.questions.status="specified";
  doc.background.fields.rationale="Current rationale";
  doc.background.records=[row("reference","",{citation:"Study A",url:"https://example.org"})];
  const a=row("question","Attendance",{classification:["Primary"],question:"How often?"});
  const b=row("question","",{question:"Why?"});
  doc.questions.records=[a,b,row("hypothesis","Linked",{questions:[a.id]}),
    row("hypothesis","Shared",{questions:[a.id,b.id]}),row("hypothesis","Separate",{})];
  const old=structuredClone(doc);
  old.background.fields.rationale="Original rationale";
  return {draft:{content:doc,revision:2,updated_at:"2026-12-02",updated_by:"actor",base_version:1},
    versions:[{version:1,content:old,committed_at:"2026-12-01",committed_by:"actor",reason:"",schema_version:2,base_version:0}],
    events:[],observations:[],members:[],admin:true,edit:true,archived:false,
    study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-02"};
}
function setup(state=fixture()){
  render(<ProtocolWorkspace studyId="synthetic" initial={state}/>);
}
const select=(value:string)=>fireEvent.change(screen.getByLabelText("Protocol section"),{target:{value}});
const edit=()=>fireEvent.click(screen.getByRole("button",{name:"Edit draft"}));
const questionSection=()=>within(screen.getByRole("region",{name:"Research questions and hypotheses"}));

it("shows narrative and citation in the working preview without changing v1",()=>{
  const state=fixture();
  setup(state);
  edit();
  fireEvent.change(screen.getByLabelText("Background and rationale",{selector:"textarea"}),{target:{value:"New local text"}});
  const preview=screen.getAllByText(/Preview structured summary/)[0].closest("details")!;
  preview.open=true;
  expect(within(preview).getByText("New local text")).toBeVisible();
  expect(within(preview).getByText("Study A")).toBeVisible();
  expect(state.versions[0].content.background.fields.rationale).toBe("Original rationale");
  expect(mutateProtocol).not.toHaveBeenCalled();
});
it("renders each hypothesis once and keeps both targets for shared links",()=>{
  setup();
  select("questions");
  const section=questionSection();
  expect(section.getByText("Research question (2)")).toBeVisible();
  for(const name of ["Linked","Shared","Separate"])expect(section.getByText("Hypothesis: "+name)).toBeVisible();
  expect(section.getByText("Research question: Attendance, Research question (2)")).toBeVisible();
});
it("finds a collapsed pending field across sections and waits for explicit resolution",async()=>{
  setup();edit();select("questions");
  const input=questionSection().getAllByLabelText("Add classification")[1];
  fireEvent.change(input,{target:{value:"Exploratory"}});
  select("background");
  const save=screen.getByRole("button",{name:"Save draft"});
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:/Find pending tag.*Research question \(2\)/}));
  await waitFor(()=>expect(input).toHaveFocus());
  expect(input).toHaveValue("Exploratory");
  expect(input.closest("details")!.open).toBe(true);
  fireEvent.click(screen.getByText("Clear pending tag"));
  expect(input).toHaveValue("");
  expect(screen.queryByText(/Find pending tag/)).toBeNull();
  expect(mutateProtocol).not.toHaveBeenCalled();
});
it("offers separate choices only for an unambiguous link and respects pending input",()=>{
  setup();edit();select("questions");
  const section=questionSection();
  const linked=section.getAllByLabelText("Hypothesis name")[0];
  const row=within(linked.closest("details")!);
  expect(section.getAllByText(/Use question classification/)).toHaveLength(1);
  expect(row.queryByText(/Use question name/)).toBeNull();
  fireEvent.change(linked,{target:{value:""}});
  fireEvent.click(row.getByText("Use question name: Attendance"));
  expect(linked).toHaveValue("Attendance");
  fireEvent.change(row.getByLabelText("Add classification"),{target:{value:"Secondary"}});
  expect(row.queryByText(/Use question classification/)).toBeNull();
  fireEvent.click(row.getByText("Clear pending tag"));
  fireEvent.click(row.getByText("Use question classification: Primary"));
  expect(row.getByLabelText("Remove tag Primary")).toBeInTheDocument();
  expect(mutateProtocol).not.toHaveBeenCalled();
});
it.each([{edit:false,admin:false},{archived:true}])("keeps committed consultation read only for %o",limits=>{
  setup({...fixture(),...limits});
  expect(screen.getAllByRole("button",{name:"View committed v1"}).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button",{name:"Edit draft"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Commit version"})).toBeNull();
  expect(screen.getByText("Latest committed report")).toHaveAttribute("href",expect.stringContaining("version=1"));
  expect(mutateProtocol).not.toHaveBeenCalled();
});
it("does not imply a commitment for a first draft",()=>{
  setup({...fixture(),versions:[],draft:null});
  expect(screen.queryByText(/View committed/)).toBeNull();
  expect(screen.getByRole("button",{name:"Create draft"})).toBeEnabled();
});

it("shows exact linked wording and keeps shared questions distinct",()=>{
  setup();edit();select("questions");
  const rows=questionSection().getAllByLabelText("Hypothesis name").map(el=>within(el.closest("details")!));
  expect(rows[0].getByText("How often?")).toBeInTheDocument();
  expect(rows[1].getByText("How often?").closest("details")).toHaveTextContent("Read Research question: Attendance");
  expect(rows[1].getByText("Why?")).toBeInTheDocument();
  expect(rows[1].queryByText(/Use question name/)).toBeNull();
  expect(rows[2].queryByText("How often?")).toBeNull();
});
it("distinguishes absent statements from completed statements without changing the draft",()=>{
  const state=fixture();
  const doc=upgradeProtocol(state.draft!.content);
  doc.questions.records[2].values.hypothesis="More visits.";
  state.draft!.content=doc;
  setup(state);select("questions");
  expect(questionSection().getAllByText("Hypothesis statement not entered")).toHaveLength(2);
  expect(questionSection().getByText("More visits.")).toBeVisible();
  expect(mutateProtocol).not.toHaveBeenCalled();
});
it("offers the phase detour at the empty list and returns with timing intact",()=>{
  setup();edit();select("collection");
  fireEvent.click(screen.getByRole("button",{name:"+ Add assessment occasion"}));
  fireEvent.click(screen.getByText("Schedule by Study phase (optional)"));
  fireEvent.change(screen.getByLabelText("Offset in calendar days"),{target:{value:"1.5"}});
  const jump=screen.getByRole("button",{name:"Go to Study phases to add one"});
  expect(jump.closest("fieldset")).toHaveTextContent("Select exactly one phase");
  fireEvent.click(jump);
  fireEvent.click(screen.getByRole("button",{name:"Return to assessment occasion"}));
  expect(screen.getByLabelText("Offset in calendar days")).toHaveValue(1.5);
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("saves typed classifications once, retaining other edits and pending roles after a rejected attempt",async()=>{
  vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:false,message:"Save rejected."}).mockResolvedValueOnce({ok:true,revision:3});
  setup();edit();
  const rationale=screen.getByLabelText("Background and rationale",{selector:"textarea"});
  fireEvent.change(rationale,{target:{value:"Local only"}});
  select("team");
  fireEvent.click(screen.getByText("+ Add planned team member"));
  const role=screen.getByLabelText("Add research roles");
  fireEvent.change(role,{target:{value:"Coordinator"}});
  select("questions");
  const section=questionSection();
  const [first,second]=section.getAllByLabelText("Add classification");
  fireEvent.change(first,{target:{value:"  Secondary  "}});
  fireEvent.change(second,{target:{value:"Custom"}});
  expect(section.queryByText(/Pending tag\. Press/)).toBeNull();
  expect(screen.getByRole("button",{name:"Save draft"})).toBeDisabled();
  expect(mutateProtocol).not.toHaveBeenCalled();
  // Flush each mocked save transition before checking the next action.
  const top=section.getByRole("button",{name:/^Save section:/});
  const retry=section.getByRole("button",{name:/^Save section at end:/});
  await act(async()=>{fireEvent.click(top);});
  expect(screen.getByText("Save rejected.")).toBeInTheDocument();
  expect(mutateProtocol).toHaveBeenCalledTimes(1);
  expect(first).toHaveValue("  Secondary  ");
  expect(second).toHaveValue("Custom");
  expect(retry).toBeEnabled();
  await act(async()=>{fireEvent.click(retry);});
  expect(first).toHaveValue("");
  expect(second).toHaveValue("");
  expect(section.getByLabelText("Remove tag Secondary")).toBeInTheDocument();
  expect(section.getByRole("button",{name:/^Save section:/})).toBeDisabled();
  expect(mutateProtocol).toHaveBeenCalledTimes(2);
  for(const [,op] of vi.mocked(mutateProtocol).mock.calls){
    if(op.kind!=="save")throw new Error("Expected a save");
    expect(op.revision).toBe(2);
    const doc=upgradeProtocol(op.content);
    expect(doc.background.fields.rationale).toBe("Current rationale");
    expect(doc.team.records).toHaveLength(0);
    expect(doc.questions.records[0].values.classification).toEqual(["Primary","Secondary"]);
    expect(doc.questions.records[1].values.classification).toEqual(["Custom"]);
  }
  select("team");expect(role).toHaveValue("Coordinator");
  select("background");expect(rationale).toHaveValue("Local only");
});

it("locates an invalid tag after valid input and preserves explicit Add",async()=>{
  setup();edit();select("questions");
  const section=questionSection();
  const [first,second]=section.getAllByLabelText("Add classification");
  second.closest("details")!.open=true;
  fireEvent.change(second,{target:{value:"Secondary"}});
  fireEvent.click(within(second.closest("details")!).getByRole("button",{name:"Add"}));
  fireEvent.change(first,{target:{value:"Exploratory"}});
  fireEvent.change(second,{target:{value:"Secondary"}});
  second.closest("details")!.open=false;
  expect(section.getByRole("button",{name:/^Save section:/})).toBeDisabled();
  fireEvent.click(section.getAllByText(/Find pending tag/)[0]);
  await waitFor(()=>expect(second).toHaveFocus());
  expect(second).toHaveValue("Secondary");
  expect(first).toHaveValue("Exploratory");
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("saves prose alone without filling topic fields or altering prior exports",async()=>{
  const state=fixture();
  const before=exportReport(state,"synthetic",1);
  vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
  setup(state);edit();select("population");
  const region=within(screen.getByRole("region",{name:"Population and recruitment"}));
  fireEvent.click(region.getByText("Narrative and rationale (optional)"));
  const prose=region.getByLabelText("Population and recruitment narrative");
  expect(prose).toBeVisible();
  expect(region.getByText("Topic-specific fields").closest("details")!.open).toBe(false);
  expect(region.getByLabelText("Recruitment")).not.toBeVisible();
  fireEvent.change(prose,{target:{value:"Invite volunteers from both schools"}});
  select("team");select("population");
  expect(prose).toHaveValue("Invite volunteers from both schools");
  await act(async()=>{fireEvent.click(region.getByRole("button",{name:/^Save section:/}));});
  const op=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(op.kind!=="save")throw Error("Expected save");
  expect(op.content.population).toMatchObject({status:"specified",notes:"Invite volunteers from both schools",fields:{population:"",recruitment:"",sample:""}});
  const next={...state,draft:{...state.draft!,revision:3,content:op.content}};
  expect(exportReport(next,"synthetic",1)).toBe(before);
  for(const output of [exportReport(next,"synthetic","draft"),exportProtocol(next,"synthetic","md"),exportProtocol(next,"synthetic","json")]){
    expect(output?.split("Invite volunteers from both schools")).toHaveLength(2);
  }
});

it("opens existing prose and topics independently and preserves all values on draft save",async()=>{
  const state=fixture(),doc=upgradeProtocol(state.draft!.content);
  Object.assign(doc.population,{status:"specified",notes:"General context",fields:{population:"Adults",recruitment:"By invitation",sample:"Prior calculation"}});
  state.draft!.content=doc;
  vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
  setup(state);edit();select("population");
  const prose=screen.getByLabelText("Population and recruitment narrative");
  expect(prose).toBeVisible();expect(prose).toHaveValue("General context");
  expect(screen.getByLabelText("Sample size and rationale")).toBeVisible();
  expect(screen.getByLabelText("Population and eligibility")).toHaveValue("Adults");
  fireEvent.change(screen.getByLabelText("Recruitment"),{target:{value:"By letter"}});
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Save draft"}));});
  const op=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(op.kind!=="save")throw Error("Expected save");
  expect(op.content.population).toEqual({...doc.population,fields:{...doc.population.fields,recruitment:"By letter"}});
  const report=exportReport({...state,draft:{...state.draft!,content:op.content}},"synthetic","draft");
  for(const value of ["Adults","By letter","Prior calculation","General context"])expect(report).toContain(value);
});

it("links Baseline without a date rule and opening the schedule creates no data",async()=>{
  const state=fixture(),doc=upgradeProtocol(state.draft!.content);
  const id=crypto.randomUUID();
  doc.design.status="specified";
  doc.design.records=[{id,kind:"phase",name:"Baseline",values:{},extras:[],notes:""}];
  state.draft!.content=doc;
  vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
  setup(state);edit();select("collection");
  fireEvent.click(screen.getByRole("button",{name:"+ Add assessment occasion"}));
  fireEvent.change(screen.getByLabelText("Assessment occasion name"),{target:{value:"Baseline"}});
  fireEvent.click(screen.getByRole("checkbox",{name:/Study phase: Baseline/}));
  const toggle=screen.getByText("Schedule by Study phase (optional)");
  expect(screen.getByLabelText("Timing")).toBeVisible();
  expect(screen.getByLabelText("Schedule from")).not.toBeVisible();
  fireEvent.click(toggle);
  expect(screen.getByLabelText("Offset in calendar days")).toBeVisible();
  fireEvent.click(toggle);
  expect(mutateProtocol).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Save section: Data collection plan"}));});
  const op=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(op.kind!=="save")throw Error("Expected save");
  expect(upgradeProtocol(op.content).collection.records[0].values).toEqual({phases:[id]});
});

const designRow=(kind:string,name:string,values:Entry["values"]={}):Entry=>({
  id:crypto.randomUUID(),kind,name,values,notes:"",extras:[]
});
function designFixture(rows:Entry[]){
  const state=fixture(),content=upgradeProtocol(state.draft!.content);
  content.design={...content.design,status:"specified",records:rows};
  state.draft!.content=content;
  return state;
}
function openRow(entry:Entry){
  const node=document.querySelector<HTMLDetailsElement>(`[data-entry-id="${entry.id}"]`)!;
  node.open=true;
  return within(node);
}

it.each([
  ["unit","Participants","Research unit","units"],
  ["condition","Nativity","Condition or group","conditions"],
  ["phase","Baseline","Study phase","phases"]
])("links a new %s from either end and saves one forward relationship",async(kind,name,label,field)=>{
  const design=designRow("design","RCT",{setting:"Community"});
  const state=designFixture([design]);
  const history=exportReport(state,"synthetic",1);
  vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
  setup(state);edit();select("design");
  const owner=openRow(design);
  fireEvent.click(screen.getByText("+ Add "+label.toLowerCase()));
  const input=screen.getByLabelText(label+" name");
  fireEvent.change(input,{target:{value:name}});
  const row=input.closest("details")!;
  const reverse=within(row).getByLabelText("Design component: RCT");
  expect(reverse).toBeVisible();
  expect(reverse.closest("details")).toBe(row);
  if(kind!=="phase")expect(within(row).getByText("Related protocol entries (optional)").closest("details")!.open).toBe(false);
  const forward=owner.getByLabelText(label+": "+name);
  fireEvent.click(reverse);expect(forward).toBeChecked();
  fireEvent.click(forward);expect(reverse).not.toBeChecked();
  fireEvent.click(forward);expect(reverse).toBeChecked();
  fireEvent.click(reverse);expect(forward).not.toBeChecked();
  fireEvent.click(reverse);
  expect(mutateProtocol).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByLabelText("Save section: Study design"));});
  expect(mutateProtocol).toHaveBeenCalledTimes(1);
  const op=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(op.kind!=="save")throw Error("Expected section save");
  const records=upgradeProtocol(op.content).design.records;
  expect(records).toHaveLength(2);
  expect(records[0]).toEqual({...design,values:{setting:"Community",[field]:[row.dataset.entryId]}});
  expect(records[1]).toMatchObject({kind,name,id:row.dataset.entryId});
  expect(records[1].values).toEqual({});
  const refreshed={...state,draft:{...state.draft!,revision:3,content:op.content}};
  expect(exportReport(refreshed,"synthetic",1)).toBe(history);
  cleanup();setup(refreshed);edit();select("design");
  expect(openRow(records[1]).getByLabelText("Design component: RCT")).toBeChecked();
});

it("offers links when the design is added last and retains the original unit on cancel",()=>{
  const unit=designRow("unit","Participants");
  setup(designFixture([unit]));edit();select("design");
  const row=openRow(unit);
  expect(row.queryByText("Design components")).toBeNull();
  fireEvent.click(screen.getByText("+ Add design component"));
  fireEvent.change(screen.getByLabelText("Design component name"),{target:{value:"RCT"}});
  const reverse=row.getByLabelText("Design component: RCT");
  expect(reverse).toBeVisible();
  fireEvent.click(screen.getByLabelText("Research unit: Participants"));
  expect(reverse).toBeChecked();
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
  try{fireEvent.click(screen.getByLabelText("Cancel section changes: Study design"));}finally{confirm.mockRestore();}
  expect(row.queryByText("Design components")).toBeNull();
  expect(row.getByLabelText("Research unit name")).toHaveValue("Participants");
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("unlinks only the chosen same-name component, preserves siblings and retries a rejected save",async()=>{
  const unit=designRow("unit","Participants"),other=designRow("unit","Schools");
  const a=designRow("design","RCT",{units:[unit.id]}),b=designRow("design","RCT",{units:[unit.id,other.id]});
  const state=designFixture([a,b,unit,other]);
  vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:false,message:"Save rejected."}).mockResolvedValueOnce({ok:true,revision:3});
  setup(state);edit();
  fireEvent.change(screen.getByLabelText("Background and rationale",{selector:"textarea"}),{target:{value:"Keep local"}});
  select("design");
  const row=openRow(unit);
  fireEvent.click(row.getByLabelText("Design component: RCT (1)"));
  const save=screen.getByLabelText("Save section at end: Study design");
  await act(async()=>{fireEvent.click(save);});
  expect(screen.getByText("Save rejected.")).toBeVisible();
  expect(row.getByLabelText("Design component: RCT (1)")).not.toBeChecked();
  expect(row.getByLabelText("Design component: RCT (2)")).toBeChecked();
  fireEvent.click(row.getByLabelText("Design component: RCT (2)"));
  await act(async()=>{fireEvent.click(save);});
  const op=vi.mocked(mutateProtocol).mock.calls[1][1];
  if(op.kind!=="save")throw Error("Expected section save");
  expect(upgradeProtocol(op.content).design.records).toEqual([{...a,values:{}},{...b,values:{units:[other.id]}},unit,other]);
  expect(op.content.background.fields.rationale).toBe("Current rationale");
  select("background");
  expect(screen.getByLabelText("Background and rationale",{selector:"textarea"})).toHaveValue("Keep local");
});

function comparisonFixture(){
  const state=fixture(),doc=upgradeProtocol(state.draft!.content);
  const [question,other,hypothesis]=doc.questions.records;
  question.name="Card Theme";
  hypothesis.name="Card Theme";
  hypothesis.values.classification=["Primary"];
  const analysis:Entry={id:crypto.randomUUID(),kind:"analysis",name:"Card Theme",notes:"",extras:[],
    values:{questions:[question.id],hypotheses:[hypothesis.id],estimand:"Difference in means"}};
  doc.analysis.status="specified";doc.analysis.records=[analysis];
  state.draft!.content=doc;
  return {state,question,other,hypothesis,analysis};
}
function editAnalysis(state:Workspace,analysis:Entry){
  setup(state);edit();select("analysis");
  return openRow(analysis);
}

it("places independent question actions above the hypothesis name and preserves the wording",()=>{
  const {state,hypothesis}=comparisonFixture();
  hypothesis.name="";delete hypothesis.values.classification;
  setup(state);edit();select("questions");
  const row=openRow(hypothesis);
  const name=row.getByLabelText("Hypothesis name");
  const useName=row.getByText("Use question name: Card Theme");
  const useClass=row.getByText("Use question classification: Primary");
  for(const action of [useName,useClass]){
    expect(action).toBeVisible();
    expect(action.compareDocumentPosition(name)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  fireEvent.click(useClass);
  expect(name).toHaveValue("");
  fireEvent.click(useName);
  expect(name).toHaveValue("Card Theme");
  expect(row.getByLabelText("Remove tag Primary")).toBeVisible();
  expect(row.getByText("How often?")).toBeVisible();
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("copies matching tag sets once on request and never synchronizes later source edits",async()=>{
  const {state,question,hypothesis,analysis}=comparisonFixture();
  question.values.classification=["Primary","Custom"];
  hypothesis.values.classification=["Custom","Primary"];
  vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
  const row=editAnalysis(state,analysis);
  expect(row.getByLabelText("Add classification")).toHaveValue("");
  fireEvent.click(row.getByText("Use linked classification"));
  expect(row.queryByText("Use linked classification")).toBeNull();
  select("questions");
  fireEvent.click(openRow(question).getByLabelText("Remove tag Primary"));
  select("analysis");
  expect(row.getByLabelText("Remove tag Primary")).toBeVisible();
  expect(row.getByLabelText("Remove tag Custom")).toBeVisible();
  expect(mutateProtocol).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByLabelText("Save section: Analysis plan"));});
  const op=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(op.kind!=="save")throw Error("Expected save");
  expect(upgradeProtocol(op.content).analysis.records[0].values).toEqual({...analysis.values,classification:["Primary","Custom"]});
  expect(op.content.questions).toEqual(state.draft!.content.questions);
});

it("shows both linked sources and accepts an intentional Secondary classification",async()=>{
  const {state,analysis}=comparisonFixture();
  vi.mocked(mutateProtocol).mockResolvedValue({ok:true,revision:3});
  const row=editAnalysis(state,analysis);
  for(const label of ["Research question: Card Theme","Hypothesis: Card Theme"]){
    expect(row.getByText(label,{selector:"span"}).parentElement).toHaveTextContent("Primary");
  }
  fireEvent.change(row.getByLabelText("Add classification"),{target:{value:"Secondary"}});
  expect(row.queryByText("Use linked classification")).toBeNull();
  await act(async()=>{fireEvent.click(screen.getByLabelText("Save section: Analysis plan"));});
  expect(row.getByLabelText("Remove tag Secondary")).toBeVisible();
  expect(row.queryByText("Use linked classification")).toBeNull();
  const op=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(op.kind!=="save")throw Error("Expected save");
  expect(op.content.questions).toEqual(state.draft!.content.questions);
  expect(upgradeProtocol(op.content).analysis.records[0].values.classification).toEqual(["Secondary"]);
  expect(exportReport({...state,draft:{...state.draft!,content:op.content}},"synthetic","draft")).toContain("Secondary");
});

it("keeps mixed and unclassified same-name sources separate and updates on unlink",()=>{
  const {state,question,other,hypothesis,analysis}=comparisonFixture();
  other.name=question.name;
  analysis.values.questions=[question.id,other.id];
  hypothesis.values.classification=["Exploratory"];
  const row=editAnalysis(state,analysis);
  expect(row.getByText("Research question: Card Theme (1)",{selector:"span"}).parentElement).toHaveTextContent("Primary");
  expect(row.getByText("Research question: Card Theme (2)",{selector:"span"}).parentElement).toHaveTextContent("Unclassified");
  expect(row.getByText("Hypothesis: Card Theme",{selector:"span"}).parentElement).toHaveTextContent("Exploratory");
  expect(row.queryByText("Use linked classification")).toBeNull();
  fireEvent.click(row.getByLabelText("Research question: Card Theme (2)"));
  expect(row.queryByText("Use linked classification")).toBeNull();
  fireEvent.click(row.getByLabelText("Hypothesis: Card Theme"));
  expect(row.getByText("Use linked classification")).toBeVisible();
  fireEvent.click(row.getByLabelText("Research question: Card Theme (1)"));
  expect(row.queryByText("Use linked classification")).toBeNull();
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("uses direct links only and protects pending source classifications",()=>{
  const {state,hypothesis,analysis}=comparisonFixture();
  delete analysis.values.questions;
  const row=editAnalysis(state,analysis);
  expect(row.queryByText("Research question: Card Theme",{selector:"span"})).toBeNull();
  expect(row.getByText("Use linked classification")).toBeVisible();
  select("questions");
  fireEvent.change(openRow(hypothesis).getByLabelText("Add classification"),{target:{value:"Exploratory"}});
  select("analysis");
  expect(row.getByText(/Pending: Exploratory$/)).toBeVisible();
  expect(row.queryByText("Use linked classification")).toBeNull();
  expect(mutateProtocol).not.toHaveBeenCalled();
});

it("withholds reuse if a matching source is missing its classification or removed",()=>{
  const {state,hypothesis,analysis}=comparisonFixture();
  delete hypothesis.values.classification;
  const row=editAnalysis(state,analysis);
  expect(row.getByText("Hypothesis: Card Theme",{selector:"span"}).parentElement).toHaveTextContent("Unclassified");
  expect(row.queryByText("Use linked classification")).toBeNull();
  select("questions");
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
  try{fireEvent.click(openRow(hypothesis).getByText("Remove entry"));}finally{confirm.mockRestore();}
  select("analysis");
  expect(row.getByText("Hypothesis",{selector:"span"}).parentElement).toHaveTextContent("Unavailable");
  expect(row.queryByText("Use linked classification")).toBeNull();
  expect(screen.getByRole("button",{name:"Save draft"})).toBeDisabled();
  expect(mutateProtocol).not.toHaveBeenCalled();
});

describe("lower section save feedback",()=>{
  function begin(){
    setup();edit();
    const background=screen.getByLabelText("Background and rationale",{selector:"textarea"});
    fireEvent.change(background,{target:{value:"Keep this local"}});
    select("questions");
    const input=questionSection().getAllByLabelText("Add classification")[0];
    input.closest("details")!.open=true;
    fireEvent.change(input,{target:{value:"Secondary"}});
    const save=questionSection().getByRole("button",{name:/^Save section at end:/});
    save.focus();
    return {save,input,background,area:within(save.parentElement!.parentElement!)};
  }
  afterEach(()=>vi.restoreAllMocks());

  it("reveals the full rejection and clipped success, restores focus and saves typed text once",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:false,message:"Save rejected."}).mockResolvedValueOnce({ok:true,revision:3});
    const {save,input,background,area}=begin();
    const scroll=vi.spyOn(window,"scrollBy").mockImplementation(()=>{});
    vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockImplementation(function(this:HTMLElement){
      const extra=this.getAttribute("role")==="status"?17:this.querySelector('[role="alert"]')?113:0;
      return new DOMRect(0,window.innerHeight-10,180,10+extra);
    });
    await act(async()=>{fireEvent.click(save);});
    expect(area.getByRole("alert")).toHaveTextContent("Save rejected.");
    expect(scroll).toHaveBeenCalledWith(0,113);
    expect(save).toHaveFocus();
    expect(input).toHaveValue("Secondary");
    const dismiss=area.getByRole("button",{name:"Dismiss feedback"});
    dismiss.focus();fireEvent.click(dismiss);
    expect(save).toHaveFocus();
    await act(async()=>{fireEvent.click(save);});
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith(0,17);
    expect(area.getByRole("status")).toHaveFocus();
    expect(input).toHaveValue("");
    expect(background).toHaveValue("Keep this local");
    expect(mutateProtocol).toHaveBeenCalledTimes(2);
    for(const [,op] of vi.mocked(mutateProtocol).mock.calls){
      if(op.kind!=="save")throw Error("Expected a section save");
      expect(op.revision).toBe(2);
      expect(op.content.background.fields.rationale).toBe("Current rationale");
      expect(upgradeProtocol(op.content).questions.records[0].values.classification).toEqual(["Primary","Secondary"]);
    }
  });

  it("leaves visible results in place",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:true,revision:3});
    const {save,area}=begin();
    const scroll=vi.spyOn(window,"scrollBy").mockImplementation(()=>{});
    vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockReturnValue(new DOMRect(10,250,180,38));
    await act(async()=>{fireEvent.click(save);});
    expect(area.getByRole("status")).toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
  });

  it.each(["focus","wheel"])("yields to later %s activity while a save is pending",async activity=>{
    let finish!:()=>void;
    vi.mocked(mutateProtocol).mockImplementationOnce(()=>new Promise(resolve=>{
      finish=()=>resolve({ok:false,message:"Save rejected."});
    }));
    const {save,area,input}=begin();
    const scroll=vi.spyOn(window,"scrollBy").mockImplementation(()=>{});
    vi.spyOn(HTMLElement.prototype,"getBoundingClientRect").mockReturnValue(new DOMRect(0,window.innerHeight,200,80));
    // jsdom keeps focus when disabling a button. Simulate the browser fallback first.
    if(activity==="wheel")save.blur();
    fireEvent.click(save);
    const link=area.getByText("Back to draft and version actions");
    if(activity==="focus")link.focus();
    else {expect(document.body).toHaveFocus();fireEvent.wheel(window);}
    await act(async()=>{finish();});
    expect(area.getByRole("alert")).toHaveTextContent("Save rejected.");
    expect(input).toHaveValue("Secondary");
    expect(scroll).not.toHaveBeenCalled();
    expect(activity==="focus"?link:document.body).toHaveFocus();
  });
});
