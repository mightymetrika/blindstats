// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import StudyPublicationsPage from "./page";

const client=vi.hoisted(()=>({rpc:vi.fn(),from:vi.fn(),auth:{getClaims:async()=>({data:{claims:{sub:"actor"}}})}}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>client}));
vi.mock("./actions",()=>({submitPublication:vi.fn()}));
vi.mock("@/app/profile/actions",()=>({}));
const params=Promise.resolve({studyId:"11111111-1111-4111-8111-111111111111"});
afterEach(()=>{cleanup();vi.resetAllMocks();Reflect.deleteProperty(navigator,"clipboard");});
it("keeps private Study context outside the public destination and clipboard",async()=>{
  client.rpc.mockResolvedValue({data:{can_manage:true,lifecycle:"active",members:[],publications:[],project:{title:"Public summary",slug:"summary",is_public:true}}});
  client.from.mockReturnValue({select:()=>({eq:()=>({maybeSingle:async()=>({data:{name:"Private pilot"}})})})});
  const writeText=vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
  render(await StudyPublicationsPage({params}));
  expect(screen.getByText(/Private Study · Private pilot/)).toBeVisible();
  expect(screen.getByRole("link",{name:"View public project"})).toHaveAttribute("href","/projects/summary");
  fireEvent.click(screen.getByRole("button",{name:"Copy project link"}));
  await screen.findByText(/Link copied/);
  expect(writeText).toHaveBeenCalledWith(window.location.origin+"/projects/summary");
});
it("does not query the private title when workspace access is denied",async()=>{
  client.rpc.mockResolvedValue({error:{code:"42501"}});
  await expect(StudyPublicationsPage({params})).rejects.toThrow();
  expect(client.from).not.toHaveBeenCalled();
});
