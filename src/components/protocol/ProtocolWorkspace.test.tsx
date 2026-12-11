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
    expect(within(details).getByText("Unspecified · Unsaved changes")).toBeInTheDocument();
    expect(within(details).getByLabelText("Not applicable")).toBeDisabled();
    expect(screen.getByRole("button",{name:"Save draft"})).toBeEnabled();
  });
  it("saves a named structured team entry with notes without granting access",async()=>{
    vi.mocked(mutateProtocol).mockResolvedValue({ok:true});
    render(<ProtocolWorkspace studyId={study} initial={fixture()}/>);
    fireEvent.click(screen.getByRole("button",{name:"Create draft"}));
    const add=screen.getByText("+ Add planned team member",{exact:true});
    const section=add.closest("details")!;section.open=true;
    fireEvent.click(add);
    const name=within(section).getByLabelText("Planned team member name");name.closest("details")!.open=true;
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
});
