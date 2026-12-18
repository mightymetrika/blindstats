import { it, expect } from "vitest";
import {
  applicable,
  differs,
  status,
  progress,
  extract,
  type Task,
} from "./assessments";
const today = "2026-12-18";
const row: Task = {
  task: "secret",
  occasion: "Survey",
  instrument: "Measure",
  name: "U1",
  version: 2,
  revision: 1,
  original: null,
  due: null,
  basis: null,
  recorded: false,
};
const basis = {
  rule: {
    name: "Review",
    version: 1,
    phaseName: "Cycle",
    id: "private",
    days: 0,
    anchor: "Actual end",
  },
  phaseRevision: 2,
  available: true,
  anchorDate: today,
  suggestion: today,
};
it("keeps recorded evidence separate from timing", () => {
  expect(status({ ...row, due: "2025-01-01", recorded: true }, today)).toBe(
    "Recorded",
  );
  expect(status({ ...row, due: "2025-01-01" }, today)).toBe("Past target");
  expect(status({ ...row, due: today }, today)).toBe("Due today");
  expect(status({ ...row, due: "2026-12-19" }, today)).toBe("Upcoming");
  expect(status(row, today)).toBe("No schedule");
  expect(status({ ...row, basis }, today)).toBe("Awaiting date");
});
it("flags discrepancies without replacing saved dates", () => {
  expect(differs({ ...row, basis })).toBe(true);
  expect(differs({ ...row, basis, due: today })).toBe(false);
  expect(differs({ ...row, basis, recorded: true })).toBe(false);
  expect(
    differs({
      ...row,
      basis: { ...basis, available: false, suggestion: null },
    }),
  ).toBe(true);
});
it("exports only visible progress fields", () => {
  const r = {
    today,
    rows: [row, { ...row, basis, name: "U2", answer: "sensitive" }],
  };
  expect(progress(r, "Check dates", "meASure")).toHaveLength(1);
  const data = extract(r, "All", " u2 ");
  expect(data.assessments).toHaveLength(1);
  expect(JSON.stringify(data)).not.toMatch(/secret|private|sensitive|Cycle|U1/);
});
it("skips conflicts and prior evidence", () => {
  expect(
    [
      "Already planned",
      "Already recorded",
      "Version conflict",
      "No matching phase",
      "New task",
      "Use existing task",
    ].filter(applicable),
  ).toEqual(["New task", "Use existing task"]);
});
