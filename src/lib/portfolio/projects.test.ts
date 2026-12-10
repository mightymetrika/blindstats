import {describe,expect,it} from "vitest";
import {validProjectSlug,projectInput,submissionInput,decisionInput,attributionInput,releaseTime,previewContributions,type Attribution} from "./projects";
const id="11111111-1111-4111-8111-111111111111", other="22222222-2222-4222-8222-222222222222";
function form(fields:Record<string,string>){const data=new FormData();for(const [k,v] of Object.entries(fields))data.set(k,v);return data;}
const project={study_id:id,slug:"Example-Study",title:"Public project",description:"Summary",external_url:"https://example.org",ack:"on"};
const submission={study_id:id,title:"Instrument",category:"instrument",description:"Summary",external_url:"",ack:"on",proposed_attribution:"Alex: methodology"};
const tag:Attribution={id,public_id:other,project_slug:"study-example",project_title:"Project",title:"Work",category:"methodology",description:"Summary",external_url:null,version:1,role:"Methodology",consent:true,include_on_profile:true,status:"approved",release_at:"2026-01-01T00:00:00Z",project_public:true,released:true};
describe("governed project publication input",()=>{
  it.each(["a","ab","-abc","abc-","a_b","admin","a".repeat(61)])("rejects invalid slug %s",slug=>expect(validProjectSlug(slug)).toBe(false));
  it("normalizes project address and defaults to private",()=>{expect(projectInput(form(project))).toMatchObject({p_slug:"example-study",p_is_public:false,p_ack:true});});
  it("requires deliberate sharing acknowledgment",()=>{expect(()=>projectInput(form({...project,ack:""}))).toThrow();expect(()=>submissionInput(form({...submission,ack:""}))).toThrow();});
  it("rejects unsafe links and unknown categories",()=>{expect(()=>submissionInput(form({...submission,external_url:"javascript:alert(1)"}))).toThrow();expect(()=>submissionInput(form({...submission,category:"unknown"}))).toThrow();});
  it("supports structured submissions and version replacements",()=>{expect(submissionInput(form(submission))).toMatchObject({p_replaces_id:null,p_category:"instrument",p_proposed_attribution:"Alex: methodology"});expect(submissionInput(form({...submission,replaces_id:other}))).toMatchObject({p_replaces_id:other});});
  it("normalizes scheduled release as UTC and rejects invalid dates",()=>{expect(releaseTime("2027-03-01T13:45")).toBe("2027-03-01T13:45:00.000Z");expect(releaseTime("")).toBeNull();expect(()=>releaseTime("2027-02-30T13:45")).toThrow();});
  it("only approves deliberately selected contributor tags",()=>{expect(decisionInput(form({study_id:id,id:other,decision:"approve",ack:"on",release_at:"",[`role_${id}`]:" Methodology ",[`role_${other}`]:""}))).toMatchObject({p_tags:[{user_id:id,role:"Methodology"}],p_release_at:null,p_ack:true});});
  it("does not accept tags on revocation or approval without consent",()=>{expect(decisionInput(form({study_id:id,id:other,decision:"revoke",[`role_${id}`]:"ignored"}))).toMatchObject({p_tags:[],p_ack:false});expect(()=>decisionInput(form({study_id:id,id:other,decision:"approve"}))).toThrow();});
  it("separates attribution consent from profile inclusion",()=>{expect(attributionInput(form({id,consent:"on"}))).toEqual({p_id:id,p_consent:true,p_include:false});expect(()=>attributionInput(form({id,include:"on"}))).toThrow();});
  it("only previews approved released selected contributions",()=>{expect(previewContributions([tag,{...tag,consent:false},{...tag,include_on_profile:false},{...tag,project_public:false},{...tag,released:false},{...tag,status:"revoked"},{...tag,project_slug:null}])).toEqual([{project_slug:"study-example",project_title:"Project",public_id:other,version:1,title:"Work",category:"methodology",description:"Summary",external_url:null,role:"Methodology"}]);});
});
