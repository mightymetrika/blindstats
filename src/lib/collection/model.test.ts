import { describe, expect, it } from "vitest";
import { answerFor, blankDefinition, canEnterCollection, validateDraft, canManageCollection, parseDefinition, validateAnswers, type Answers, type Definition } from "./model";
const definition: Definition = { schemaVersion: 1, title: "Synthetic outcome", items: [
  { id: "score", type: "integer", label: "Score" },
  { id: "choice", type: "single_choice", label: "Choose", options: [{ id: "a", label: "A", code: 0 }, { id: "b", label: "B", code: 1 }] },
  { id: "when", type: "date", label: "Date" },
  { id: "tags", type: "multiple_choice", label: "Tags", options: [{ id: "x", label: "X", code: 1 }, { id: "y", label: "Y", code: 2 }] },
] };
const valid: Answers = { score: { state: "observed", value: 0 }, choice: { state: "missing", reason: "declined" }, when: { state: "observed", value: "2024-02-29" }, tags: { state: "observed", value: ["x", "y"] } };
describe("collection definition and response rules", () => {
  it("accepts a portable instrument with stable option codes", () => expect(parseDefinition(definition)).toEqual(definition));
  it("rejects executable or unknown content", () => expect(() => parseDefinition({ ...definition, script: "alert(1)" })).toThrow());
  it("rejects duplicate variable identifiers", () => expect(() => parseDefinition({ ...definition, items: [definition.items[0], definition.items[0]] })).toThrow());
  it("rejects duplicate option codes", () => { const d = structuredClone(definition); d.items[1].options![1].code = 0; expect(() => parseDefinition(d)).toThrow(); });
  it("rejects options on non-choice items", () => expect(() => parseDefinition({ ...definition, items: [{ ...definition.items[0], options: [] }] })).toThrow());
  it("rejects invalid types and identifiers", () => { expect(() => parseDefinition({ ...definition, items: [{ ...definition.items[0], id: "bad id" }] })).toThrow(); expect(() => parseDefinition({ ...definition, items: [{ ...definition.items[0], type: "script" }] })).toThrow(); });
  it("accepts zero, explicit missingness, leap date and multiple choices", () => expect(() => validateAnswers(definition, valid)).not.toThrow());
  it("rejects absent items and unknown keys", () => { const rest = { ...valid }; delete rest.score; expect(() => validateAnswers(definition, { ...rest, unexpected: valid.score })).toThrow(); });
  it("rejects decimal for integer and unknown choice", () => { expect(() => validateAnswers(definition, { ...valid, score: { state: "observed", value: 0.5 } })).toThrow(); expect(() => validateAnswers(definition, { ...valid, choice: { state: "observed", value: "missing" } })).toThrow(); });
  it("rejects duplicate selections and impossible dates", () => { expect(() => validateAnswers(definition, { ...valid, tags: { state: "observed", value: ["x", "x"] } })).toThrow(); expect(() => validateAnswers(definition, { ...valid, when: { state: "observed", value: "2023-02-29" } })).toThrow(); });
  it("does not mistake inherited object properties for answers", () => expect(answerFor({}, "constructor")).toBeUndefined());
  it("does not grant collection access from blinding or randomization roles", () => { expect(canManageCollection(new Set(["analysis.lock", "randomization.reveal"]))).toBe(false); expect(canManageCollection(new Set(["study.manage", "membership.manage"]))).toBe(false); expect(canManageCollection(new Set(["study.manage", "membership.manage", "capability.manage"]))).toBe(true); });
});

describe("standalone collection completion", () => {
  it("allows saving blank wording without making it publishable", () => {
    const draft = blankDefinition();
    expect(() => validateDraft(draft)).not.toThrow();
    expect(() => parseDefinition(draft)).toThrow();
  });
  it("does not allow invalid identifiers or codes in saved drafts", () => {
    const draft = blankDefinition(); draft.items[0].id = "invalid id";
    expect(() => validateDraft(draft)).toThrow();
    const choice = structuredClone(definition); choice.items[1].options![0].code = NaN;
    expect(() => validateDraft(choice)).toThrow();
  });
  it("requires dedicated collection capability and excludes analyst-side capabilities", () => {
    expect(canEnterCollection(new Set(["randomization.assign"]))).toBe(false);
    expect(canEnterCollection(new Set(["collection.enter"]))).toBe(true);
    for (const cap of ["analysis.lock", "unblinding.request", "unblinded.receive"]) expect(canEnterCollection(new Set(["collection.enter", cap]))).toBe(false);
  });
});
