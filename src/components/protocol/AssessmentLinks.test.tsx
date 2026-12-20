// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { emptyProtocol, validateProtocol } from "@/lib/protocol/model";
import { upgradeProtocol, type Entry } from "@/lib/protocol/structured";
import { StructuredEditor } from "./StructuredEditor";

afterEach(cleanup);
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
function show(values: Entry["values"]) {
  const content = upgradeProtocol(emptyProtocol());
  content.design.status = content.collection.status = "specified";
  ids.forEach((id, i) => content.design.records.push({
    kind: "phase", id, name: "Window " + i, notes: "", extras: [], values: {},
  }));
  content.collection.records.push({
    kind: "occasion", id: "33333333-3333-4333-8333-333333333333",
    name: "Visit", notes: "", extras: [], values,
  });
  const change = vi.fn();
  render(<StructuredEditor content={content} section={content.collection} sectionKey="collection"
    onChange={change} tags={{}} onTagChange={vi.fn()} members={[]} disabled={false} />);
  expect(change).not.toHaveBeenCalled();
  return validateProtocol(content);
}
it.each([0, 1, 2])("explains the rule with %i linked phases and keeps all edits", (count) => {
  expect(show({ assessmentAnchor: "Actual start", offsetDays: 0,
    ...(count ? { phases: ids.slice(0, count) } : {}) })).toBe(count === 1);
  expect(screen.getByText(/one phase required/)).toBeInTheDocument();
  expect(screen.getByText([/Select exactly one/, /One phase linked/, /Deselect the other/][count])).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox", { hidden: true }).filter(c => (c as HTMLInputElement).checked)).toHaveLength(count);
});
it("retains multiple descriptive links without imposing scheduling", () => {
  expect(show({ timing: "As needed", phases: ids })).toBe(true);
  expect(screen.queryByText(/one phase required/)).toBeNull();
});
