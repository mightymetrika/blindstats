// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {AttributionForm,ProjectForm,SubmissionForm,ApproveForm,DecisionForm} from "./ProjectForms";
import {ProfileForm,RemoveItem} from "./ProfileForms";
import {saveProfile,saveAttribution,deleteItem} from "@/app/profile/actions";
import {saveProject,decidePublication} from "@/app/studies/[studyId]/publications/actions";
import type {Attribution,Member,Submission} from "@/lib/portfolio/projects";
import type {PrivateProfile} from "@/lib/portfolio/model";
vi.mock("@/app/profile/actions",()=>({saveProfile:vi.fn(),saveItem:vi.fn(),deleteItem:vi.fn(),saveAttribution:vi.fn()}));
vi.mock("@/app/studies/[studyId]/publications/actions",()=>({saveProject:vi.fn(),submitPublication:vi.fn(),decidePublication:vi.fn(),changeManager:vi.fn()}));
const study="11111111-1111-4111-8111-111111111111";
const member="22222222-2222-4222-8222-222222222222";
const members:Member[]=[{id:member,name:"Jamie Chen",manager:false}];
const project={slug:"test-project",title:"Saved project",description:"Summary",external_url:null,is_public:true};
const attribution:Attribution={id:study,public_id:member,project_slug:project.slug,project_title:project.title,title:"Research output",category:"methodology",description:"Summary",external_url:null,version:1,role:"Methodology",consent:true,include_on_profile:true,status:"approved",release_at:"2026-01-01T00:00:00Z",project_public:true,released:true};
const submission:Submission={id:study,title:"Output",category:"methodology",version:1,status:"pending",release_at:null,own:false,submitter:null,description:"",external_url:null,proposed_attribution:"",suggested_tags:[{user_id:member,role:"Methodology"}],tags:[]};
const profile:PrivateProfile={username:"alex",display_name:"Alex",public_name:"Alex",headline:"",affiliation:"",biography:"",website:null,orcid:null,github:null,is_public:false,items:[]};
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe("portfolio acceptance refinements",()=>{
 it("aligns profile, project and attribution actions and cancels without saving",()=>{
  vi.mocked(saveProfile).mockClear(); vi.mocked(saveProject).mockClear(); vi.mocked(saveAttribution).mockClear();
  const cases = [
   {component:<ProfileForm profile={profile}/>, edit:"Edit profile", submit:"Save profile"},
   {component:<ProjectForm study={study} project={project} archived={false}/>, edit:"Edit project", submit:"Save public project"},
   {component:<AttributionForm item={attribution} profilePublic/>, edit:"Edit sharing", submit:"Save sharing"},
  ];
  for(const item of cases){
   const {unmount}=render(item.component);
   fireEvent.click(screen.getByRole("button",{name:item.edit}));
   const save=screen.getByRole("button",{name:item.submit}), cancel=screen.getByRole("button",{name:"Cancel"});
   expect(cancel).toHaveAttribute("type","button"); expect(cancel.parentElement).toBe(save.parentElement);
   expect(save.parentElement).toHaveClass("flex","flex-wrap"); expect(cancel.closest("fieldset")).toBe(save.closest("fieldset"));
   fireEvent.click(cancel); expect(screen.getByRole("button",{name:item.edit})).toBeInTheDocument();
   unmount();
  }
  expect(saveProfile).not.toHaveBeenCalled(); expect(saveProject).not.toHaveBeenCalled(); expect(saveAttribution).not.toHaveBeenCalled();
 });
 it("disables Save and Cancel together during a pending action and retains the username in form data",async()=>{
  let finish!: (value:{error:string})=>void;
  vi.mocked(saveProfile).mockClear();
  vi.mocked(saveProfile).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  render(<ProfileForm profile={profile}/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit profile"}));
  fireEvent.click(screen.getByRole("button",{name:"Save profile"}));
  await waitFor(()=>expect(saveProfile).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("button",{name:"Saving..."})).toBeDisabled();
  expect(screen.getByRole("button",{name:"Cancel"})).toBeDisabled();
  expect(vi.mocked(saveProfile).mock.calls[0][1].get("username")).toBe("alex");
  finish({error:"Could not save"});
  await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Could not save"));
  expect(screen.getByRole("button",{name:"Cancel"})).toBeEnabled();
 });
 it("distinguishes a fixed username from an editable new username",()=>{
  const first=render(<ProfileForm profile={profile}/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit profile"}));
  const fixed=screen.getByLabelText("Username (profile address)");
  expect(fixed).toHaveAttribute("readonly"); expect(fixed).toHaveClass("bg-black/5"); expect(fixed).not.toBeDisabled();
  expect(screen.getByLabelText(/Display name/)).toHaveClass("bg-transparent");
  first.unmount();
  render(<ProfileForm profile={{...profile,username:null}}/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit profile"}));
  const editable=screen.getByLabelText("Username (profile address)");
  expect(editable).not.toHaveAttribute("readonly"); expect(editable).toHaveClass("bg-transparent");
 });
 it("does not repeat the fallback public name but retains a distinct public name",()=>{
  const {rerender}=render(<ProfileForm profile={{...profile,display_name:"",public_name:"Alex Morgan"}}/>);
  expect(screen.getByText("Alex Morgan")).toBeInTheDocument();
  expect(screen.queryByText(/Public name:/)).not.toBeInTheDocument();
  rerender(<ProfileForm profile={{...profile,display_name:"Alex",public_name:"Alex Morgan"}}/>);
  expect(screen.getByText("Public name: Alex Morgan")).toBeInTheDocument();
 });
 it("uses secondary destructive controls and keeps confirmation before actions",async()=>{
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);
  vi.mocked(decidePublication).mockClear(); vi.mocked(deleteItem).mockClear(); vi.mocked(saveAttribution).mockClear();
  render(<><DecisionForm study={study} id={study} decision="revoke"/><DecisionForm study={study} id={study} decision="reject"/><DecisionForm study={study} id={study} decision="withdraw"/><RemoveItem id={study}/><AttributionForm item={attribution} profilePublic/></>);
  for(const name of ["Revoke publication","Reject submission","Withdraw submission","Remove item","Withdraw attribution"]){
   const button=screen.getByRole("button",{name});
   expect(button).toHaveClass("border"); expect(button).not.toHaveClass("bg-foreground"); fireEvent.click(button);
  }
  expect(confirm).toHaveBeenCalledTimes(5); expect(decidePublication).not.toHaveBeenCalled(); expect(deleteItem).not.toHaveBeenCalled(); expect(saveAttribution).not.toHaveBeenCalled();
  confirm.mockReturnValue(true); vi.mocked(decidePublication).mockResolvedValueOnce({error:""});
  fireEvent.click(screen.getByRole("button",{name:"Revoke publication"}));
  await waitFor(()=>expect(decidePublication).toHaveBeenCalledTimes(1));
  expect(vi.mocked(decidePublication).mock.calls[0][1].get("decision")).toBe("revoke");
 });
 it("shows the saved project summary, then an explicitly opened editor with no manual address",()=>{
  render(<ProjectForm study={study} project={project} archived={false}/>);
  expect(screen.getByRole("heading",{name:"Saved project"})).toBeInTheDocument();
  expect(screen.getByRole("link",{name:"View public project"})).toHaveAttribute("href","/projects/test-project");
  expect(screen.queryByLabelText("Public project title")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Edit project"}));
  expect(screen.getByLabelText("Public project title")).toHaveValue("Saved project");
  expect(screen.queryByLabelText(/Project address/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Cancel"}));
  expect(screen.queryByLabelText("Public project title")).not.toBeInTheDocument();
 });
 it("closes the project editor and confirms success at the point of action",async()=>{
  vi.mocked(saveProject).mockResolvedValueOnce({error:""});
  render(<ProjectForm study={study} project={project} archived={false}/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit project"}));
  fireEvent.click(screen.getByRole("checkbox",{name:/I have permission/}));
  fireEvent.click(screen.getByRole("button",{name:"Save public project"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Edit project"})).toBeInTheDocument());
  expect(screen.getByText("✓ Saved")).toHaveAttribute("role","status");
 });
 it("offers a selectable member and contribution role instead of free-text names",()=>{
  render(<SubmissionForm study={study} members={members}/>);
  expect(screen.queryByLabelText("Contribution role")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox",{name:"Jamie Chen"}));
  expect(screen.getByLabelText("Contribution role")).toHaveAttribute("name",`role_${member}`);
  fireEvent.click(screen.getByRole("checkbox",{name:"Jamie Chen"}));
  expect(screen.queryByLabelText("Contribution role")).not.toBeInTheDocument();
 });
 it("preselects submitted suggestions for manager review",()=>{
  render(<ApproveForm study={study} item={submission} members={members}/>);
  expect(screen.getByRole("checkbox",{name:"Jamie Chen"})).toBeChecked();
  expect(screen.getByLabelText("Contribution role")).toHaveValue("Methodology");
 });
 it("shows saved attribution and actual hidden state, with separate edit and withdrawal controls",()=>{
  render(<AttributionForm item={attribution} profilePublic={false}/>);
  expect(screen.getByText(/Attribution accepted/)).toBeInTheDocument();
  expect(screen.getByText(/Selected for profile/)).toBeInTheDocument();
  expect(screen.getByText("Hidden · Profile private")).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"Save sharing"})).not.toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Withdraw attribution"})).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Edit sharing"}));
  expect(screen.getByRole("checkbox",{name:"Also include on my profile"})).toBeChecked();
 });
 it("never prechecks consent for new attribution and preserves state on error",async()=>{
  vi.mocked(saveAttribution).mockResolvedValueOnce({error:"Could not save"});
  render(<AttributionForm item={{...attribution,consent:false,include_on_profile:false}} profilePublic/>);
  fireEvent.click(screen.getByRole("button",{name:"Review attribution"}));
  const consent=screen.getByRole("checkbox",{name:"Accept public attribution on the project"});
  expect(consent).not.toBeChecked();
  fireEvent.click(consent);
  fireEvent.click(screen.getByRole("button",{name:"Save sharing"}));
  await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Could not save"));
  expect(consent).toBeChecked();
 });
 it("closes the attribution editor after successful saving",async()=>{
  vi.mocked(saveAttribution).mockResolvedValueOnce({error:""});
  render(<AttributionForm item={attribution} profilePublic/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit sharing"}));
  fireEvent.click(screen.getByRole("button",{name:"Save sharing"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Edit sharing"})).toBeInTheDocument());
  expect(screen.getByText("✓ Saved")).toHaveAttribute("role","status");
 });
 it("defaults the public name to the display name but supports a distinct name",()=>{
  render(<ProfileForm profile={profile}/>);
  fireEvent.click(screen.getByRole("button",{name:"Edit profile"}));
  const same=screen.getByRole("checkbox",{name:"Use display name on my public profile"});
  expect(same).toBeChecked();
  expect(screen.queryByRole("textbox",{name:"Public name"})).not.toBeInTheDocument();
  fireEvent.click(same);
  expect(screen.getByRole("textbox",{name:"Public name"})).toHaveValue("Alex");
 });
});
