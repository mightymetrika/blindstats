import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {ProjectView,ContributionCards} from "./ProjectView";
import type {PublicProject,PublicContribution} from "@/lib/portfolio/projects";
const publication={public_id:"11111111-1111-4111-8111-111111111111",version:2,title:"Public output",category:"instrument" as const,description:"<script>alert(1)</script>",external_url:"javascript:alert(1)",contributors:[{username:"researcher",public_name:"Researcher",role:"Methodology"}]};
const project:PublicProject={slug:"study-example",title:"Public project",description:"Summary",external_url:"https://example.org",publications:[publication]};
describe("public project and contribution views",()=>{
  it("links only public project outputs and consenting profiles, escaping text",()=>{const html=renderToStaticMarkup(<ProjectView project={project}/>);expect(html).toContain(`id="output-${publication.public_id}"`);expect(html).toContain('href="/profile/researcher"');expect(html).toContain("Version 2");expect(html).toContain("&lt;script&gt;");expect(html).not.toContain('href="javascript:');});
  it("links a contribution back to the single project publication",()=>{const item:PublicContribution={...publication,project_slug:project.slug,project_title:project.title,role:"Methodology"};const html=renderToStaticMarkup(<ContributionCards items={[item]}/>);expect(html).toContain(`href="/projects/study-example#output-${publication.public_id}"`);expect(html).toContain("Methodology");expect(html).not.toContain('href="javascript:');});
  it("has a meaningful empty state",()=>{expect(renderToStaticMarkup(<ProjectView project={{...project,publications:[]}}/>)).toContain("No published research outputs.");});
});
