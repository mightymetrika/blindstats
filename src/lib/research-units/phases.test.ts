import { describe, expect, it } from "vitest";
import {
  applyData,
  changeData,
  difference,
  draftError,
  initialize,
  suggestedEnd,
  type Choice,
  type Rule,
} from "./phases";
import { parseFilters, unitHref } from "./model";
const choice = (rule: Rule): Choice => ({
  source: "protocol",
  name: "Observation",
  source_version: 2,
  phase_id: "stable",
  rule,
  position_index: 1,
});
const base = { ...initialize(choice({ unit: "Days" })), start: "2024-02-28", duration: "2" };
describe("unit phase decisions", () => {
  it.each<[Rule, string]>([
    [{ fixed: 1.5 }, "1.5"],
    [{ min: 2, max: 6 }, ""],
    [{ min: 2, max: 6, suggested: 4 }, "4"],
    [{ min: 2 }, ""],
    [{ max: 4 }, ""],
    [{}, ""],
  ])("only initializes explicit values for %j", (rule, value) => {
    expect(initialize(choice(rule)).duration).toBe(value);
  });
  it("uses just the pinned reference and decisions in a write", () => {
    expect(applyData(base)).toEqual({
      id: "stable",
      version: 2,
      source: "protocol",
      unit: "Days",
      start: "2024-02-28",
      end: null,
      duration: 2,
    });
    expect(changeData("actual", base)).toEqual({ start: "2024-02-28", end: null });
    expect(changeData("remove", base)).toEqual({});
  });
  it("does not turn a unit value into a shared default", () => {
    const draft = { ...base, choice: null };
    expect(applyData(draft)).toMatchObject({ suggested: null, duration: 2 });
    expect(applyData({ ...draft, reuse: true })).toMatchObject({ suggested: 2 });
  });
  it.each([
    ["Days", "1", "2024-02-28"],
    ["Days", "2", "2024-02-29"],
    ["Weeks", "1", "2024-03-05"],
    ["Days", "1.5", ""],
    ["Months", "1", ""],
    ["Hours", "24", ""],
    ["Years", "1", ""],
    ["Days", "1000000000000", ""],
  ])("suggests inclusive end only for compatible %s %s", (unit, duration, expected) => {
    expect(suggestedEnd({ ...base, unit, duration })).toBe(expected);
  });
  it("permits differences with an explicit warning while leaving dates alone", () => {
    for (const rule of [{ min: 3 }, { max: 1 }, { fixed: 4 }]) {
      const d = { ...base, choice: choice(rule) };
      expect(difference(d)).toContain("Outside");
      expect(draftError(d)).toBe("");
      expect(d.end).toBe("");
    }
    expect(difference({ ...base, choice: choice({ min: 2, max: 3, suggested: 3 }) })).toBe("");
  });
  it.each([
    { duration: "-1" },
    { duration: "0" },
    { duration: "NaN" },
    { duration: "1e14" },
    { end: "2023-01-01" },
    { start: "2023-02-29" },
    { unit: "quarters" },
  ])("blocks invalid plans %j", (patch) => expect(draftError({ ...base, ...patch })).toBeTruthy());
  it("keeps planning and recorded dates distinct", () => {
    expect(draftError({ ...base, start: "9999-01-01" })).toBe("");
    expect(draftError({ ...base, start: "9999-01-01" }, true)).toContain("future");
    expect(draftError({ ...base, start: "", end: "2020-01-01" }, true)).toContain("start");
  });
  it("keeps focused filters pinned to one source and version", () => {
    const key = "2:11111111-1111-4111-8111-111111111111";
    expect(unitHref("s", parseFilters({ focus: key }))).toContain("focus=" + encodeURIComponent(key));
    expect(parseFilters({ focus: "name" })).toEqual(parseFilters({}));
  });
  it("combines parent, type, phase and assessment filters across pages", () => {
    const parent = "11111111-1111-4111-8111-111111111111";
    const filters = parseFilters({ parent, phase: "open", type: "Site group", progress: "recorded" });
    expect(unitHref("id", filters, { offset: 50 })).toBe(
      "/studies/id/research-units?progress=recorded&phase=open&parent=" + parent + "&type=Site+group&offset=50",
    );
    expect(parseFilters({ parent: "bad", type: "x".repeat(81), phase: "constructor" })).toEqual(parseFilters({}));
  });
});
