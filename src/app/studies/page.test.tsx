// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import StudiesPage from "./page";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("./actions", () => ({ createStudy: vi.fn() }));
afterEach(cleanup);

type Row = { id: string; name: string; description: string | null; lifecycle: string };

async function show(rows: Row[], create = false) {
  const client = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "researcher" } } }) },
    from: (table: string) => ({
      select: () => {
        if (table === "profiles") {
          return { eq: () => ({ single: async () => ({ data: { display_name: "Researcher" } }) }) };
        }
        if (table === "studies") return { order: async () => ({ data: rows }) };
        throw new Error("Unexpected table");
      },
    }),
  };
  vi.mocked(createClient).mockResolvedValue(client as unknown as Awaited<ReturnType<typeof createClient>>);
  const searchParams = Promise.resolve(create ? { create: "1" } : {});
  render(await StudiesPage({ searchParams }));
}

it.each([false, true])("wraps long Study text without changing links or badges (create=%s)", async (create) => {
  const rows = [
    { id: "one", name: "B".repeat(200), description: "Baseline", lifecycle: "active" },
    { id: "two", name: "Follow-up", description: "D".repeat(2000), lifecycle: "archived" },
  ];
  await show(rows, create);
  for (const row of rows) {
    const title = screen.getByRole("heading", { name: row.name });
    const link = title.closest("a")!;
    expect(link).toHaveAttribute("href", "/studies/" + row.id);
    const text = title.parentElement!;
    expect(text).toHaveClass("[overflow-wrap:anywhere]");
    expect(within(text).getByText(row.description)).toBeVisible();
    expect(within(link).getByText(row.lifecycle)).toBeVisible();
  }
  expect(Boolean(screen.queryByLabelText("Study name"))).toBe(create);
});

it("keeps first Study creation available on an empty list", async () => {
  await show([]);
  expect(screen.getByText("No Studies yet")).toBeVisible();
  expect(screen.getByLabelText("Study name")).toBeVisible();
});
