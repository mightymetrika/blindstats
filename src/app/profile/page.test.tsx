// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import type { PrivateProfile } from "@/lib/portfolio/model";
import ProfilePage from "./page";
vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));
vi.mock("@/components/SignOutButton",()=>({SignOutButton:()=>null}));
vi.mock("./actions",()=>({saveProfile:vi.fn(),saveItem:vi.fn(),deleteItem:vi.fn(),saveAttribution:vi.fn()}));
vi.mock("@/app/studies/[studyId]/publications/actions",()=>({saveProject:vi.fn(),submitPublication:vi.fn(),decidePublication:vi.fn(),changeManager:vi.fn()}));
const profile:PrivateProfile={username:"alex",display_name:"Alex",public_name:"Alex",headline:"",affiliation:"",biography:"",website:null,orcid:null,github:null,is_public:true,items:[]};
afterEach(()=>{cleanup();vi.resetAllMocks();});
async function show(is_public:boolean){
 const rpc=vi.fn(async(name:string)=>({data:name==="get_my_research_profile_v1"?{...profile,is_public}:[],error:null}));
 vi.mocked(createClient).mockResolvedValue({auth:{getClaims:vi.fn().mockResolvedValue({data:{claims:{sub:"actor"}},error:null})},rpc} as unknown as Awaited<ReturnType<typeof createClient>>);
 render(await ProfilePage());
}
it("keeps preview collapsed while public sharing actions remain outside it",async()=>{
 await show(true);
 const details=screen.getByText("Show profile preview").closest("details")!;
 expect(details).not.toHaveAttribute("open");
 expect(details.querySelector("h3")?.textContent).toBe("Alex");
 const link=screen.getByRole("link",{name:"View public profile"});
 expect(link).toHaveAttribute("href","/profile/alex");expect(details).not.toContainElement(link);
 expect(details).not.toContainElement(screen.getByRole("button",{name:"Copy profile link"}));
});
it("retains the private preview without public sharing controls",async()=>{
 await show(false);
 expect(screen.getByText("Only you can see this preview; your profile is private.")).toBeVisible();
 expect(screen.getByText("Show profile preview").closest("details")).not.toHaveAttribute("open");
 expect(screen.queryByRole("link",{name:"View public profile"})).not.toBeInTheDocument();
});
