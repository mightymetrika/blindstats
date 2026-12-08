// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MembershipOverview } from "./MembershipOverview";
import { parseBilling, type Membership } from "@/lib/membership/presentation";
const free: Membership = { planCode: "free", planLabel: "Free", entitledUntil: null, limits: { activeStudies: 3, storageBytes: 104857600, randomizationCapacity: 1000 }, usage: { activeStudies: 5, readyStorageBytes: 1048576, reservedStorageBytes: 4194304 } };
const none = parseBilling({ status: "none", hasCustomer: false });
afterEach(cleanup);
describe("Membership overview", () => {
  it("shows authoritative usage including over-limit counts and reservations", () => {
    render(<MembershipOverview membership={free} billing={none} checkoutAvailable />);
    expect(screen.getByText("5 / 3")).toBeInTheDocument();
    expect(screen.getByText("5 MiB / 100 MiB")).toBeInTheDocument();
    expect(screen.getByText(/Stored: 1 MiB/)).toHaveTextContent("Pending reservations: 4 MiB");
    expect(screen.getByRole("button", { name: "Upgrade to Pro" })).toBeEnabled();
  });
  it("shows the finite sponsor-wide continuity reserve independently of ordinary usage", () => {
    render(<MembershipOverview membership={free} billing={none} checkoutAvailable collectionUsage={{ usedBytes: 30*1048576, limitBytes: 25*1048576, continuityUsedBytes: 5*1048576, continuityLimitBytes: 10*1048576 }} />);
    expect(screen.getByText("30 MiB / 25 MiB")).toBeInTheDocument();
    expect(screen.getByText("Collection continuity reserve")).toBeInTheDocument();
    expect(screen.getByText("5 MiB / 10 MiB")).toBeInTheDocument();
  });
  it("keeps paid access and management separate from a scheduled cancellation", () => {
    render(<MembershipOverview membership={{ ...free, planCode: "pro", planLabel: "Pro", entitledUntil: "2027-01-03T19:28:01Z" }} billing={{ ...none, status: "active", hasCustomer: true, cancelAt: "2027-01-03T19:28:01Z" }} checkoutAvailable />);
    expect(screen.getByText(/Scheduled cancellation:/)).toBeInTheDocument();
    expect(screen.getByText(/Current access through/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage subscription through Link" })).toHaveAttribute("href", "https://app.link.com/");
    expect(screen.queryByRole("button", { name: "Upgrade to Pro" })).not.toBeInTheDocument();
  });
  it("does not offer Checkout when billing status or configuration is unavailable", () => {
    const { rerender } = render(<MembershipOverview membership={free} billing={null} checkoutAvailable />);
    expect(screen.getByText(/Billing information is temporarily unavailable/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upgrade to Pro" })).not.toBeInTheDocument();
    rerender(<MembershipOverview membership={free} billing={none} checkoutAvailable={false} />);
    expect(screen.getByText("Checkout is currently unavailable.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upgrade to Pro" })).not.toBeInTheDocument();
  });
});
