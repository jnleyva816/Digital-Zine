// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardSummary } from "@/lib/board/boards";
import { NewZineForm } from "./NewZineForm";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  push.mockReset();
});

const cover = (id: string) => ({ id, src: `/api/media/users/u/${id}.jpg`, width: 4000 });
const board = (id: string, name: string, photoCount: number, hoursAgo: number): BoardSummary => ({
  id,
  name,
  sortOrder: 0,
  photoCount,
  zineCount: 0,
  covers: photoCount > 0 ? [cover(`${id}1`)] : [],
  view: "free",
  updatedAt: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
});

// Tokyo changed most recently, so it is picked first; Empty has no photos.
const BOARDS = [board("home", "Home", 12, 5), board("tokyo", "Tokyo", 3, 1), board("empty", "Empty", 0, 0)];

const body = () => JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as unknown;

describe("NewZineForm (DIG-25, DIG-132)", () => {
  it("shows boards as pickable cards and starts on the most recently used one", () => {
    render(<NewZineForm boards={BOARDS} limitReached={null} />);
    expect(screen.getByRole("button", { name: /^Tokyo/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Home/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /^Home/ })).toHaveTextContent("12 photos");
  });

  it("starts on the board it is given, such as the one I came from", () => {
    render(<NewZineForm boards={BOARDS} initialBoardId="home" limitReached={null} />);
    expect(screen.getByRole("button", { name: /^Home/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows a board with no photos but does not let me pick it, and says why", async () => {
    render(<NewZineForm boards={BOARDS} limitReached={null} />);
    const empty = screen.getByRole("button", { name: /^Empty/ });
    expect(empty).toHaveAttribute("aria-disabled", "true");
    expect(empty).toHaveAccessibleDescription("No photos yet. Add some to this board first.");
    await userEvent.click(empty);
    expect(empty).toHaveAttribute("aria-pressed", "false");
  });

  it("builds the zine from the board I pick with its first 8 photos, then opens it", async () => {
    fetchMock.mockResolvedValue(Response.json({ zine: { id: "z1" } }, { status: 201 }));
    render(<NewZineForm boards={BOARDS} limitReached={null} />);
    await userEvent.click(screen.getByRole("button", { name: /^Home/ }));
    await userEvent.type(screen.getByLabelText("Title"), "Home Issue");
    expect(screen.getByRole("radio", { name: "The board's first 8 photos as pages" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Create and open" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/editor/z1"));
    expect(body()).toEqual({ title: "Home Issue", boardId: "home" });
  });

  it("can start an empty zine", async () => {
    fetchMock.mockResolvedValue(Response.json({ zine: { id: "z2" } }, { status: 201 }));
    render(<NewZineForm boards={BOARDS} limitReached={null} />);
    await userEvent.type(screen.getByLabelText("Title"), "Blank");
    await userEvent.click(screen.getByRole("radio", { name: "An empty zine" }));
    await userEvent.click(screen.getByRole("button", { name: "Create and open" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/editor/z2"));
    expect(body()).toEqual({ title: "Blank", boardId: "tokyo", empty: true });
  });

  it("asks for a title before creating", async () => {
    render(<NewZineForm boards={BOARDS} limitReached={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Create and open" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the zine a title.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers Cancel when it is given a way to close", async () => {
    const onCancel = vi.fn();
    render(<NewZineForm boards={BOARDS} limitReached={null} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe("NewZineForm (DIG-32)", () => {
  it("replaces the form with an upgrade path when the zine limit is reached", () => {
    render(<NewZineForm boards={BOARDS} limitReached="Free includes 1 zine. Upgrade to Pro for unlimited zines." />);
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create and open" })).not.toBeInTheDocument();
    expect(screen.getByText("Free includes 1 zine. Upgrade to Pro for unlimited zines.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute("href", "/billing");
  });

  it("shows the server's limit message if the limit is hit while the page was open", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "Free includes 1 zine. Upgrade to Pro for unlimited zines.", code: "zine_limit" }, { status: 403 })
    );
    render(<NewZineForm boards={BOARDS} limitReached={null} />);
    await userEvent.type(screen.getByLabelText("Title"), "Second");
    await userEvent.click(screen.getByRole("button", { name: "Create and open" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Free includes 1 zine. Upgrade to Pro for unlimited zines."));
    expect(push).not.toHaveBeenCalled();
  });
});
