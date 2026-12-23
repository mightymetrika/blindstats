// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {useState} from "react";
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {StructuredEditor} from "./StructuredEditor";
import {InstrumentEditor} from "../collection/InstrumentEditor";
import {emptyProtocol} from "@/lib/protocol/model";
import {upgradeProtocol, type Entry} from "@/lib/protocol/structured";
import {collectionProtocolDefaults} from "@/lib/collection/protocol-defaults";
import {conditionChoices, mapProtocolRandomization} from "@/lib/randomization/protocol-defaults";

afterEach(()=>{cleanup();vi.restoreAllMocks();});
const row=(kind:string,name:string,values:Entry["values"]={}):Entry=>({
  id:crypto.randomUUID(),kind,name,values,notes:"PRIVATE",extras:[]
});
function example(){
  const content=upgradeProtocol(emptyProtocol());
  const variable=row("variable","Visit attended",{definition:"Present?",scale:"Yes = 1, No = 0"});
  content.collection.status="specified";
  content.collection.records=[row("variable","Visit attended"),variable,
    row("outcome","Attendance proportion",{variables:[variable.id]}),
    row("measurement","Baseline",{variables:[variable.id]})];
  return {admin:true,archived:false,draft:{revision:7,base_version:0,content},versions:[]};
}
it("projects only names and direct plan context from a valid source",()=>{
  const w=example();
  expect(collectionProtocolDefaults(w)?.variables).toEqual([
    {name:"Visit attended",context:"Variable 1 of 2"},
    {name:"Visit attended",context:"Variable 2 of 2 · Plan 1: Baseline"}]);
  for(const patch of [{admin:false},{archived:true},{draft:null}])
    expect(collectionProtocolDefaults({...w,...patch})).toBeNull();
  w.draft.content.collection.records.shift();
  expect(collectionProtocolDefaults(w)?.variables?.[0].context).toBe("Plan 1: Baseline");
  w.draft.content.collection.records.shift();
  expect(collectionProtocolDefaults(w)).toBeNull();
});
it("does not backfill a deleted variable from the commitment",()=>{
  const w=example(),versions=[{version:1,content:structuredClone(w.draft.content)}];
  w.draft.base_version=1;
  expect(collectionProtocolDefaults({...w,versions})?.source).toEqual({kind:"committed",version:1});
  w.draft.content.collection.records=[row("instrument","Visits")];
  expect(collectionProtocolDefaults({...w,versions})?.variables).toBeUndefined();
});
it("keeps manual wording on cancel, leaves coding and identifiers alone and never saves on choice",()=>{
  const save=vi.fn(),initial={schemaVersion:1 as const,title:"Original",items:[{id:"visit",label:"Working",type:"integer" as const}]};
  render(<InstrumentEditor initial={initial} version={1} disabled={false} onPublish={save} onSave={save} onCancel={save} wordingChoices={collectionProtocolDefaults(example())}/>);
  fireEvent.click(screen.getByText(/Use a Protocol variable/));
  const choose=screen.getByText(/Plan 1: Baseline/);
  vi.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(choose);
  expect(screen.getByLabelText("Question or field wording")).toHaveValue("Working");
  fireEvent.click(choose);
  expect(screen.getByLabelText("Question or field wording")).toHaveValue("Visit attended");
  expect(screen.getByLabelText("Response type")).toHaveValue("integer");
  expect(screen.getByLabelText("Variable identifier")).toHaveValue("visit");
  expect(initial.items[0].label).toBe("Working");
  expect(save).not.toHaveBeenCalled();
});
it("links by ID and copies only into an empty definition without syncing",()=>{
  const doc=example().draft.content;
  doc.collection.records=doc.collection.records.slice(0,2);
  function Editor(){
    const [section,set]=useState(doc.collection);
    return <StructuredEditor section={section} sectionKey="collection" content={{...doc,collection:section}} disabled={false} members={[]} tags={{}} onChange={set} onTagChange={()=>{}}/>;
  }
  const {container}=render(<Editor/>);
  fireEvent.click(screen.getAllByText(/Add linked outcome/)[1]);
  const input=screen.getByLabelText("Outcome definition");
  expect(input).toHaveValue("");
  fireEvent.click(screen.getByText("Copy as starting outcome definition"));
  expect(input).toHaveValue("Present?");
  fireEvent.change(input,{target:{value:"Proportion of scheduled visits attended"}});
  fireEvent.click(screen.getByText(/Add linked measurement plan/));
  fireEvent.click(screen.getByText(/Link Research variable: Visit attended \(2\)/));
  const checks=container.querySelectorAll('[data-entry-group="measurement"] input[type=checkbox]');
  expect(checks[0]).toBeChecked();
  expect(checks[1]).not.toBeChecked();
  expect(checks[2]).toBeChecked();
  expect(input).toHaveValue("Proportion of scheduled visits attended");
  expect(screen.queryByText("Copy as starting outcome definition")).toBeNull();
});
it("offers only conditions for the generic pilot without initializing a plan",()=>{
  const destinations=[row("condition","Control"),row("condition","Reminder"),row("member","Planner"),row("member","Assistant")];
  const assignment={id:crypto.randomUUID(),method:["Random assignment"],strata:[],destinations,hasOtherDestinations:false};
  const source={kind:"committed",version:2};
  expect(mapProtocolRandomization({source,assignment})).toBeNull();
  expect(conditionChoices({source,assignment})).toEqual({source,names:["Control","Reminder"]});
  for(const patch of [{method:["Matching"]},{method:["Random assignment","Other"]},{hasOtherDestinations:true},{destinations:[...destinations,row("condition","Control")]}])
    expect(conditionChoices({source,assignment:{...assignment,...patch}})).toBeUndefined();
  const explicit={source,assignment:{...assignment,method:["Independent randomization"],destinations:destinations.slice(0,2)}};
  expect(conditionChoices(explicit)).toBeUndefined();
  expect(mapProtocolRandomization(explicit)?.mapped).toEqual({method:"independent",armIds:["Control","Reminder"]});
});
it("leaves ordinary title recommendations available when a draft base is stale",()=>{
  const w=example();
  w.draft.content.collection.records.push(row("instrument","Visit record"));
  const content=structuredClone(w.draft.content);
  w.draft.base_version=1;
  const defaults=collectionProtocolDefaults({...w,versions:[{version:1,content},{version:2,content}]});
  expect(defaults?.instrumentTitles).toEqual(["Visit record"]);
  expect(defaults?.variables).toBeUndefined();
});

it("describes duplicate variables before linking, including after reordering",()=>{
  const doc=example().draft.content;
  const renderEditor=()=> <StructuredEditor section={doc.collection} sectionKey="collection" content={doc} disabled={false} members={[]} tags={{}} onChange={vi.fn()} onTagChange={()=>{}}/>;
  const {container,rerender}=render(renderEditor());
  const boxes=()=>container.querySelectorAll('[data-entry-group="outcome"] input[type="checkbox"]');
  expect(boxes()[1]).toHaveAccessibleDescription(/Baseline.*Present.*Yes/);
  doc.collection.records.reverse();
  rerender(renderEditor());
  expect(boxes()[0]).toBeChecked();
  expect(boxes()[0]).toHaveAccessibleDescription(/Baseline.*Present.*Yes/);
  expect(boxes()[1]).not.toBeChecked();
  expect(screen.getByText(/specify the calculation and time window/)).toBeInTheDocument();
});

it("focuses the first blank wording, then previews without writing or exporting hints",async()=>{
  const save=vi.fn().mockResolvedValue(true);
  const initial={schemaVersion:1 as const,title:"Visits",items:[
    {id:"intro",type:"text" as const,label:"Intro"},
    {id:"visit",type:"single_choice" as const,label:"",options:[{id:"yes",label:"Yes",code:1},{id:"no",label:"No",code:0}]}]};
  render(<InstrumentEditor initial={initial} version={0} disabled={false} onPublish={vi.fn()} onSave={save} onCancel={vi.fn()} wordingChoices={collectionProtocolDefaults(example())}/>);
  fireEvent.click(screen.getByText("Preview instrument"));
  const wording=screen.getAllByLabelText("Question or field wording")[1];
  expect(wording).toHaveFocus();
  expect(wording).toHaveAccessibleDescription(/Item 2 needs wording/);
  fireEvent.click(screen.getByText(/Go to item 2/));
  expect(wording).toHaveFocus();
  fireEvent.click(screen.getAllByText(/Use a Protocol variable/)[1]);
  fireEvent.click(screen.getAllByText(/Plan 1: Baseline/)[1]);
  fireEvent.click(screen.getAllByText(/Use a Protocol variable/)[1]);
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.change(wording,{target:{value:"Were you present?"}});
  fireEvent.click(screen.getAllByText("Remove item")[0]);
  expect(screen.getByRole("status")).toHaveTextContent(/Baseline.*response type/);
  fireEvent.click(screen.getByText("Preview instrument"));
  expect(screen.getByText("Close preview")).toBeVisible();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Save draft"));
  expect(save).toHaveBeenCalledWith({...initial,items:[{...initial.items[1],label:"Were you present?"}]});
  await screen.findByText("Save draft");
});

it("identifies mapped fields independently of coincident defaults",async()=>{
  const {initializationNotice}=await import("@/lib/randomization/protocol-defaults");
  const source={kind:"draft",revision:8,baseVersion:2};
  const assignment={id:crypto.randomUUID(),method:["Independent randomization"],strata:[],
    destinations:[row("condition","A"),row("condition","B")],hasOtherDestinations:false};
  const manual=mapProtocolRandomization({source,assignment})!;
  const specified=mapProtocolRandomization({source:{kind:"committed",version:2},assignment:{...assignment,ratio:"1:1"}})!;
  expect(manual.form).toEqual(specified.form);
  expect(initializationNotice(manual)).toMatch(/Revision 8.*method, arm names\./);
  expect(initializationNotice(manual)).not.toContain("ratios");
  expect(initializationNotice(specified)).toMatch(/version 2.*arm names, ratios/);
});
