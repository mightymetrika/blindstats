import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProfileView } from "./ProfileView";
import { type PublicProfile } from "@/lib/portfolio/model";

const sample: PublicProfile = {username:"example",public_name:"Alex Example",headline:"Researcher",affiliation:"Institute",biography:"Research biography",website:"https://example.org",orcid:null,github:null,items:[{title:"Example work",category:"software",description:"A public contribution",external_url:"https://example.org/work"}]};
describe("public research profile display",()=>{
  it("renders professional information and public work",()=>{
    const html=renderToStaticMarkup(<ProfileView profile={sample}/>);
    expect(html).toContain("Alex Example");
    expect(html).toContain("Example work");
    expect(html).toContain('href="https://example.org/work"');
    expect(html).toContain("noopener noreferrer nofollow ugc");
  });
  it("escapes user content and refuses unsafe hrefs even if returned by an API",()=>{
    const html=renderToStaticMarkup(<ProfileView profile={{...sample,biography:"<script>alert(1)</script>",website:"javascript:alert(1)",items:[{...sample.items[0],external_url:"data:text/html,test"}]}}/>);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="data:');
  });
});
