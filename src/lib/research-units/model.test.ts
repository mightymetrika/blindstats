import { describe, expect, it } from "vitest";
import { canOpenResearchUnits, parseFilters, progressLabel, unitHref } from "./model";
const admin = ["study.manage","membership.manage","capability.manage"];
const id = "11111111-1111-4111-8111-111111111111";
describe("research units foundation",()=>{
  it("requires managed storage and the three administration capabilities",()=>{
    expect(canOpenResearchUnits(new Set(admin),"managed_at_rest_v1")).toBe(true);
    expect(canOpenResearchUnits(new Set(admin.slice(1)),"managed_at_rest_v1")).toBe(false);
    expect(canOpenResearchUnits(new Set(["collection.enter"]),"managed_at_rest_v1")).toBe(false);
    expect(canOpenResearchUnits(new Set(admin),"recipient_e2ee_v1")).toBe(false);
  });
  it("excludes isolated analyst accounts even with management capabilities",()=>{
    expect(canOpenResearchUnits(new Set([...admin,"analysis.lock"]),"managed_at_rest_v1")).toBe(false);
    expect(canOpenResearchUnits(new Set(["analysis.lock","unblinding.request","unblinded.receive"]),"managed_at_rest_v1")).toBe(false);
  });
  it("normalizes invalid query parameters and bounded offsets",()=>{
    expect(parseFilters({q:["a","b"],progress:"unknown",offset:"-50",unit:"bad",taskOffset:"50"})).toEqual({q:"",progress:"all",offset:0,unit:null,taskOffset:0});
    expect(parseFilters({offset:"2147483650"}).offset).toBe(0);
    expect(parseFilters({offset:"51"}).offset).toBe(0);
    expect(parseFilters({q:"x".repeat(130)}).q).toHaveLength(128);
  });
  it("preserves search and selected unit when paging",()=>{
    const filters=parseFilters({q:"  school A ",progress:"unrecorded",offset:"50",unit:id,taskOffset:"100"});
    expect(filters).toEqual({q:"school A",progress:"unrecorded",offset:50,unit:id,taskOffset:100});
    expect(unitHref("s",filters,{offset:100})).toBe(`/studies/s/research-units?q=school+A&progress=unrecorded&offset=100&unit=${id}&taskOffset=100`);
  });
  it("does not equate response counts with participation",()=>{
    expect(progressLabel({scheduled_count:0,recorded_count:0})).toBe("No collection tasks");
    expect(progressLabel({scheduled_count:2,recorded_count:0})).toBe("0 of 2 existing tasks with a response");
    expect(progressLabel({scheduled_count:2,recorded_count:2})).toBe("2 of 2 existing tasks with a response");
  });
});
