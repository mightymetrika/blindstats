import { describe, expect, it } from "vitest";
import { itemInput, itemId, previewProfile, profileInput, safeLink, validUsername, type PrivateProfile } from "./model";

function profileForm(values: Record<string,string> = {}) {
  const form = new FormData();
  for (const [key,value] of Object.entries({display_name:"Private name",username:"",public_name:"",headline:"",affiliation:"",biography:"",website:"",orcid:"",github:"",...values})) form.set(key,value);
  return form;
}
function itemForm(values: Record<string,string> = {}) {
  const form = new FormData();
  for (const [key,value] of Object.entries({id:"",title:"Example",category:"publication",description:"",external_url:"",...values})) form.set(key,value);
  return form;
}
describe("research profile validation",()=>{
  it("permits private drafts without a username or public name",()=>{
    expect(profileInput(profileForm())).toMatchObject({p_display_name:"Private name",p_username:null,p_public_name:"",p_is_public:false});
  });
  it("normalizes usernames without copying private display names",()=>{
    expect(profileInput(profileForm({username:" Alex-01 ",public_name:"Alex",is_public:"on"}))).toMatchObject({p_username:"alex-01",p_public_name:"Alex",p_is_public:true});
  });
  it.each(["aa","-alex","alex_","admin","a/b","a b","a".repeat(31),"áléx"])("rejects invalid username %s",(username)=>{
    expect(validUsername(username)).toBe(false);
    expect(()=>profileInput(profileForm({username}))).toThrow();
  });
  it("uses the display name only when the sharing preference is selected",()=>{expect(profileInput(profileForm({username:"alex",use_display_name:"on",is_public:"on"}))).toMatchObject({p_public_name:"Private name",p_is_public:true});});
  it("requires both explicit publication fields",()=>{
    expect(()=>profileInput(profileForm({username:"alex",is_public:"on"}))).toThrow();
    expect(()=>profileInput(profileForm({public_name:"Alex",is_public:"on"}))).toThrow();
  });
  it("validates professional links and lengths",()=>{
    expect(profileInput(profileForm({orcid:"https://orcid.org/0000-0002-1825-0097",github:"https://github.com/alex"})).p_github).toBe("https://github.com/alex");
    expect(()=>profileInput(profileForm({orcid:"https://example.org/0000-0002-1825-0097"}))).toThrow();
    expect(()=>profileInput(profileForm({github:"https://github.com/alex/repo"}))).toThrow();
    expect(()=>profileInput(profileForm({biography:"a".repeat(2001)}))).toThrow();
  });
  it.each(["javascript:alert(1)","data:text/html,a","http://example.org","//example.org","https://a.example@evil.org","https://example.org\\@evil.org","https://example.org/a\nb","https://example.org:8080","https://localhost","https://example.org/ a"])("rejects unsafe or unsupported link %s",(url)=>{
    expect(safeLink(url)).toBeNull();
    expect(()=>itemInput(itemForm({external_url:url}))).toThrow();
  });
  it("permits normal HTTPS publication links",()=>{
    expect(safeLink("https://doi.org/10.1234/example?x=1#section")).toBe("https://doi.org/10.1234/example?x=1#section");
  });
  it("defaults new items to private and validates mutations",()=>{
    expect(itemInput(itemForm())).toMatchObject({p_id:null,p_is_public:false,p_title:"Example"});
    expect(()=>itemInput(itemForm({category:"__proto__"}))).toThrow();
    expect(()=>itemInput(itemForm({title:" "}))).toThrow();
    expect(()=>itemInput(itemForm({id:"not-a-uuid"}))).toThrow();
    expect(itemId("12345678-1234-1234-1234-123456789abc")).toBe("12345678-1234-1234-1234-123456789abc");
  });
  it("projects only selected public fields into owner preview",()=>{
    const p: PrivateProfile = {username:"alex",display_name:"Private name",public_name:"Alex",headline:"",affiliation:"",biography:"",website:null,orcid:null,github:null,is_public:false,items:[
      {id:"private-id",title:"Hidden",category:"other",description:"secret",external_url:null,is_public:false},
      {id:"public-id",title:"Visible",category:"software",description:"description",external_url:null,is_public:true},
    ]};
    const preview=previewProfile(p);
    expect(preview.items).toEqual([{title:"Visible",category:"software",description:"description",external_url:null}]);
    expect(preview).not.toHaveProperty("display_name");
    expect(preview).not.toHaveProperty("is_public");
  });
});
