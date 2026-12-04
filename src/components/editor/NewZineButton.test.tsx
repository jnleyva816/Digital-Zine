// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardSummary } from "@/lib/board/boards";
import { NewZineButton } from "./NewZineButton";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
afterEach(() => vi.unstubAllGlobals());

function stubWidth(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width") ? wide : !wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const BOARDS: BoardSummary[] = [
  { id: "home", name: "Home", sortOrder: 0, photoCount: 2, zineCount: 0, covers: [], view: "free", updatedAt: new Date().toISOString() },
];

describe("NewZineButton (DIG-132)", () => {
  it("opens the form in a dialog on desktop, with focus inside, and Esc closes it", async () => {
    stubWidth(true);
    render(<NewZineButton boards={BOARDS} limitReached={null} />);
    await userEvent.click(screen.getByRole("button", { name: "New zine" }));
    const dialog = await screen.findByRole("dialog", { name: "New zine" });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes with Cancel", async () => {
    stubWidth(true);
    render(<NewZineButton boards={BOARDS} limitReached={null} />);
    await userEvent.click(screen.getByRole("button", { name: "New zine" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens straight away when the page asks, such as from a board's Make a zine", async () => {
    stubWidth(true);
    render(<NewZineButton boards={BOARDS} limitReached={null} openOnLoad />);
    expect(await screen.findByRole("dialog", { name: "New zine" })).toBeInTheDocument();
  });

  it("is an upgrade link at the plan limit, and never opens the form", () => {
    stubWidth(true);
    render(<NewZineButton boards={BOARDS} limitReached="Free includes 1 zine. Upgrade to Pro for unlimited zines." openOnLoad />);
    expect(screen.getByRole("link", { name: "Upgrade to make more zines" })).toHaveAttribute("href", "/billing");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
