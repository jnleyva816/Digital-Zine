// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportedComment } from "@/lib/admin/admin-reports";
import { ReportQueue } from "./ReportQueue";

// DIG-114: admins decide reported comments.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const entry = (over: Partial<ReportedComment> = {}): ReportedComment => ({
  commentId: "c1",
  body: "buy followers",
  createdAt: "2026-12-01T00:00:00.000Z",
  author: { id: "u1", email: "spam@test.local", handle: null },
  zine: { id: "z1", title: "Harbor", path: "/z/abcd1234/harbor" },
  reportCount: 2,
  reasons: ["spam"],
  firstReportedAt: "2026-12-02T00:00:00.000Z",
  ...over,
});

describe("ReportQueue", () => {
  it("shows the empty state", () => {
    render(<ReportQueue initial={[]} total={0} />);
    expect(screen.getByText("No reported comments.")).toBeInTheDocument();
  });

  it("shows each comment with its reports, and a private zine without its title", () => {
    render(<ReportQueue initial={[entry(), entry({ commentId: "c2", zine: { id: "z2", title: null, path: null } })]} total={2} />);
    const [first, second] = screen.getAllByRole("article");
    expect(first).toHaveTextContent("buy followers");
    expect(first).toHaveTextContent("2 reports");
    expect(within(first).getByRole("link", { name: "Harbor" })).toHaveAttribute("href", "/z/abcd1234/harbor");
    expect(second).toHaveTextContent("A private zine");
  });

  it("deletes or dismisses, and takes the entry off the list", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    render(<ReportQueue initial={[entry(), entry({ commentId: "c2", body: "fine" })]} total={2} />);
    await user.click(screen.getAllByRole("button", { name: "Delete comment" })[0]);
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/reports/c1", expect.objectContaining({ body: JSON.stringify({ action: "delete" }) }));
    await user.click(screen.getByRole("button", { name: "Keep comment" }));
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/reports/c2", expect.objectContaining({ body: JSON.stringify({ action: "dismiss" }) }));
    expect(screen.getByText("No reported comments.")).toBeInTheDocument();
  });

  it("shows an error and keeps the entry when the action fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(429, { error: "You've made too many changes to accounts." }));
    render(<ReportQueue initial={[entry()]} total={1} />);
    await user.click(screen.getByRole("button", { name: "Keep comment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too many changes");
    expect(screen.getByRole("article")).toBeInTheDocument();
  });
});
