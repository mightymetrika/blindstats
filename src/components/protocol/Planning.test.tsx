// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {afterEach,expect,it,vi} from "vitest";
import {cleanup,render,screen,fireEvent,waitFor,within} from "@testing-library/react";
import {ProtocolWorkspace} from "./ProtocolWorkspace";
import {emptyProtocol,type Workspace} from "@/lib/protocol/model";
import {upgradeProtocol,type Entry} from "@/lib/protocol/structured";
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
  fireEvent.change(screen.getByLabelText("Offset in calendar days"),{target:{value:"1.5"}});
  const jump=screen.getByRole("button",{name:"Go to Study phases to add one"});
  expect(jump.closest("fieldset")).toHaveTextContent("Select exactly one phase");
  fireEvent.click(jump);
  fireEvent.click(screen.getByRole("button",{name:"Return to assessment occasion"}));
  expect(screen.getByLabelText("Offset in calendar days")).toHaveValue(1.5);
  expect(mutateProtocol).not.toHaveBeenCalled();
});
