// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {afterEach,expect,it,vi} from "vitest";
import {act,cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react";
import {ProtocolWorkspace} from "./ProtocolWorkspace";
import {CollectionNameChoices} from "./CollectionNameChoices";
import {collectionNames} from "@/lib/protocol/collection-names";
import type {Workspace} from "@/lib/protocol/model";
import {mutateProtocol} from "@/app/studies/[studyId]/protocol/actions";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("@/app/studies/[studyId]/protocol/actions",()=>({mutateProtocol:vi.fn()}));
const workspace:Workspace={draft:null,versions:[],events:[],observations:[],members:[],admin:true,edit:true,archived:false,study_name:"Synthetic",protection:"managed_at_rest_v1",observed_at:"2026-12-17T00:00:00Z"};
const study="11111111-1111-4111-8111-111111111111";
const options=collectionNames({unit:["School","Student"],occasion:["Baseline"],instrument:["Survey"]});
function click(name:string){fireEvent.click(screen.getByRole("button",{name}));}
function start(){
  const view=render(<ProtocolWorkspace initial={workspace} studyId={study} suggestions={options}/>);
  expect(screen.queryByText("School")).toBeNull();
  click("Create draft");
  click("Open section: Study design");
  return view;
}
afterEach(()=>{cleanup();vi.resetAllMocks();});

it("adds a local editable entry without writing and preserves edits across navigation and refresh",()=>{
  const view=start();
  click("Add name School");
  const field=screen.getByLabelText("Research unit name");
  expect(field).toHaveValue("School");
  expect(field).toHaveFocus();
  expect(screen.queryByRole("button",{name:"Add name School"})).toBeNull();
  fireEvent.change(field,{target:{value:"Local school"}});
  click("Open section: Data collection plan");
  click("Add name Survey");
  click("Add name Baseline");
  expect(screen.getByLabelText("Instrument name")).toHaveValue("Survey");
  expect(screen.getByLabelText("Assessment occasion name")).toHaveValue("Baseline");
  view.rerender(<ProtocolWorkspace initial={{...workspace}} studyId={study}/>);
  click("Open section: Study design");
  expect(screen.getByLabelText("Research unit name")).toHaveValue("Local school");
  expect(mutateProtocol).not.toHaveBeenCalled();
});
it("saves only selected names through the existing section save and preserves other local entries",async()=>{
  vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:true,revision:1});
  start();
  click("Add name Student");
  click("Open section: Data collection plan");
  click("Add name Baseline");
  // Flush the asynchronous save transition before inspecting navigation.
  await act(async()=>{click("Save section: Data collection plan");});
  expect(mutateProtocol).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Data collection plan saved.")).toBeInTheDocument();
  expect(mutateProtocol).toHaveBeenCalledWith(study,expect.objectContaining({kind:"save",revision:0,
    content:expect.objectContaining({design:expect.objectContaining({records:[]}),
      collection:expect.objectContaining({records:[{id:expect.any(String),name:"Baseline",kind:"occasion",notes:"",values:{},extras:[]}]})})}));
  expect(screen.getByRole("button",{name:"Open section: Study design"})).toBeEnabled();
  click("Open section: Study design");
  expect(screen.getByLabelText("Research unit name")).toHaveValue("Student");
});
it("suppresses names already entered manually while keeping manual additions",()=>{
  start();
  click("+ Add research unit");
  fireEvent.change(screen.getByLabelText("Research unit name"),{target:{value:" School "}});
  expect(screen.queryByRole("button",{name:"Add name School"})).toBeNull();
  click("Add name Student");
  expect(screen.queryByRole("group",{name:"Registered unit types"})).toBeNull();
  expect(screen.getByRole("button",{name:"+ Add research unit"})).toBeEnabled();
});
it("respects kind, section limit, busy state and additional options",()=>{
  const onAdd=vi.fn();
  const props={options:collectionNames({unit:["A","B","C","D","E"],occasion:[],instrument:[]}),kind:"unit",disabled:false,onAdd,records:[]};
  const {rerender}=render(<CollectionNameChoices {...props}/>);
  fireEvent.click(screen.getByText("More names (1)"));
  click("Add name E");
  expect(onAdd).toHaveBeenCalledWith("E");
  rerender(<CollectionNameChoices {...props} disabled/>);
  expect(screen.getByRole("button",{name:"Add name A"})).toBeDisabled();
  rerender(<CollectionNameChoices {...props} records={Array(100).fill({kind:"phase",name:"A"})}/>);
  expect(screen.getByRole("button",{name:"Add name A"})).toBeDisabled();
  rerender(<CollectionNameChoices {...props} kind="phase"/>);
  expect(screen.queryByRole("group")).toBeNull();
});

it("adds both collection kinds to an ordinary draft without copying unselected options or operational metadata",async()=>{
  vi.mocked(mutateProtocol).mockResolvedValueOnce({ok:true,revision:1});
  start();
  click("Add name School");
  click("Open section: Data collection plan");
  click("Add name Survey");
  click("Add name Baseline");
  click("Save draft");
  await waitFor(()=>expect(mutateProtocol).toHaveBeenCalledTimes(1));
  const operation=vi.mocked(mutateProtocol).mock.calls[0][1];
  if(operation.kind!=="save") throw new Error("Expected an ordinary save");
  const payload=JSON.stringify(operation.content);
  expect(payload).not.toContain("Student");
  expect(payload).not.toContain("limited");
  const {collectionProtocolDefaults}=await import("@/lib/collection/protocol-defaults");
  expect(collectionProtocolDefaults({...workspace,draft:{content:operation.content,revision:1,base_version:0}})).toEqual({
    source:{kind:"draft",revision:1,baseVersion:0},unitTypes:["School"],instrumentTitles:["Survey"],occasionLabels:["Baseline"]
  });
});
