import { it, expect } from "vitest";
import { emptyProtocol, validateProtocol } from "./model";
import { upgradeProtocol, type Entry } from "./structured";
const phase = "11111111-1111-4111-8111-111111111111";
function valid(values: Entry["values"]) {
  const p = upgradeProtocol(emptyProtocol());
  p.design.status = p.collection.status = "specified";
  p.design.records.push({
    kind: "phase",
    name: "Visit",
    id: phase,
    notes: "",
    extras: [],
    values: {},
  });
  p.collection.records.push({
    kind: "occasion",
    name: "Survey",
    id: "22222222-2222-4222-8222-222222222222",
    notes: "",
    extras: [],
    values,
  });
  return validateProtocol(p);
}
const rule = { phases: [phase], assessmentAnchor: "Actual end", offsetDays: 0 };
it.each(["Planned end", "Actual start", "Actual end", "Planned start"])(
  "permits %s and signed whole days",
  (assessmentAnchor) => {
    for (const offsetDays of [-36500, -1, 0, 1, 36500])
      expect(valid({ ...rule, assessmentAnchor, offsetDays })).toBe(true);
  },
);
it("preserves ordinary occasions", () => {
  expect(valid({})).toBe(true);
  expect(valid({ phases: [phase] })).toBe(true);
});
it("requires all timing components", () => {
  const cases: Entry["values"][] = [
    { offsetDays: 0 },
    { assessmentAnchor: "Actual end" },
    { ...rule, phases: [] },
    { ...rule, offsetDays: 0.5 },
    { ...rule, offsetDays: 36501 },
    { ...rule, offsetDays: "1" },
    { ...rule, assessmentAnchor: "today" },
  ];
  for (const values of cases)
    expect(valid(values)).toBe(false);
});
