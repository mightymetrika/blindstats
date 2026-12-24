import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rosterNames, stageTime, stageTitle } from "./stage-context";

it("projects roster labels without propagating email or generated fallback names", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: { members: [
    {id: "one", name: "Avery Kim", email: "private@example.invalid"},
    {id: "two", name: "private@example.invalid"},
    {id: "three", name: "Study member three"},
  ] } });
  const names = await rosterNames({rpc} as unknown as SupabaseClient, "s");
  expect([...names]).toEqual([["one", "Avery Kim"]]);
  expect(rpc).toHaveBeenCalledWith("get_study_team_v1", {p_study_id: "s"});
});

it("uses the Study order and never guesses a position from incomplete results", async () => {
  const started = "2026-12-01T23:55:00-08:00";
  expect(stageTime(started)).toBe("2026-12-02 07:55 UTC");
  const query = {select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    data: [{id: "later"}, {id: "earlier"}], count: 2 };
  const client = {from: () => query} as unknown as SupabaseClient;
  expect(await stageTitle(client,"s","earlier",started)).toContain("Package 1 ·");
  expect(await stageTitle(client,"s","later",started)).toContain("Package 2 ·");
  query.count = 3;
  expect(await stageTitle(client,"s","later",started)).not.toContain("Package 2 ·");
});

it("retains identifiers when metadata services are unavailable", async () => {
  const unavailable = {} as SupabaseClient;
  expect(await rosterNames(unavailable,"s")).toEqual(new Map());
  expect(await stageTitle(unavailable,"s","abc123","invalid")).toContain("ID ending abc123");
});
