// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardSummary } from "@/lib/board/boards";
import { BoardList } from "./BoardList";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));

/** Desktop (1024 px and wider) when `wide`, otherwise a phone. */
function stubWidth(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width") ? wide : !wide,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  refresh.mockReset();
});

const board = (id: string, name: string, photoCount = 0, zineCount = 0, sortOrder = 0): BoardSummary => ({
  id,
  name,
  sortOrder,
  photoCount,
  zineCount,
  covers: [],
  view: "free",
  updatedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
});

const usage = { usedBytes: 512 * 1024 * 1024, boardLimit: null as number | null };

/** Opens a board's ⋯ menu and picks an item. */
async function act(boardName: string, item: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${boardName}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

const rows = () =>
  within(screen.getByRole("list", { name: "Boards" }))
    .getAllByRole("listitem")
    .filter((li) => !li.hasAttribute("data-new-board"));
const lastBody = () => JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body ?? "null")) as unknown;

describe("BoardList (DIG-25, DIG-158, DIG-133)", () => {
  it("links each board to its page and says what is on it", () => {
    render(<BoardList boards={[board("a", "Home", 3, 1), board("b", "Tokyo", 1, 0, 1)]} limitReached={null} usage={usage} />);
    expect(rows()).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/boards/a");
    expect(screen.getByText("3 photos · 1 zine")).toBeInTheDocument();
    expect(screen.getByText("1 photo · 0 zines")).toBeInTheDocument();
    expect(screen.getAllByText("Updated 2h ago")).toHaveLength(2);
  });

  it("shows up to three photos as each board's collage, and a placeholder for an empty board", () => {
    const covers = ["x", "y", "z"].map((id) => ({ id, src: `/api/media/users/u/${id}.jpg`, width: 4000 }));
    render(<BoardList boards={[{ ...board("a", "Home", 3), covers }, board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    const [home, tokyo] = rows();
    // Decorative: the name says what the board is.
    expect(home.querySelectorAll('img[alt=""]')).toHaveLength(3);
    expect(within(tokyo).getByText("No photos yet")).toBeInTheDocument();
  });

  it("shows storage and, with a plan limit, how many boards are used", () => {
    const { unmount } = render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={usage} />);
    expect(screen.getByRole("meter", { name: "Storage" })).toBeInTheDocument();
    expect(screen.getByText("1 board")).toBeInTheDocument();
    unmount();
    render(<BoardList boards={[board("a", "Home")]} limitReached="Free includes 1 board. Upgrade to Pro for unlimited boards." usage={{ ...usage, boardLimit: 1 }} />);
    expect(screen.getByText("1 of 1 board")).toBeInTheDocument();
  });

  it("opens the ⋯ menu as a menu, closes it with Esc, and gives focus back", async () => {
    render(<BoardList boards={[board("a", "Home"), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    const trigger = screen.getByRole("button", { name: "Actions for Home" });
    await userEvent.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Open board",
      "Rename",
      "Make a zine from it",
      "Move earlier",
      "Move later",
      "Delete…",
    ]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("creates a board and adds it to the end of the list", async () => {
    fetchMock.mockResolvedValue(Response.json({ board: board("n", "Kyoto", 0, 0, 1) }, { status: 201 }));
    render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={usage} />);
    await userEvent.click(screen.getByRole("button", { name: "New board" }));
    await userEvent.type(await screen.findByLabelText("New board name"), "Kyoto");
    await userEvent.click(screen.getByRole("button", { name: "Create board" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fetchMock).toHaveBeenCalledWith("/api/boards", expect.objectContaining({ method: "POST" }));
    expect(lastBody()).toEqual({ name: "Kyoto" });
    expect(screen.getByRole("link", { name: "Kyoto" })).toHaveAttribute("href", "/boards/n");
  });

  it("asks for a name before creating", async () => {
    render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={usage} />);
    await userEvent.click(screen.getByRole("button", { name: "New board" }));
    await userEvent.click(await screen.findByRole("button", { name: "Create board" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give the board a name.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers Pro instead of the create form when the plan allows no more boards", () => {
    render(
      <BoardList boards={[board("a", "Home")]} limitReached="Free includes 1 board. Upgrade to Pro for unlimited boards." usage={{ ...usage, boardLimit: 1 }} />
    );
    expect(screen.queryByRole("button", { name: "New board" })).not.toBeInTheDocument();
    expect(screen.getByText("Free includes 1 board. Upgrade to Pro for unlimited boards.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute("href", "/billing");
  });

  it("renames a board", async () => {
    fetchMock.mockResolvedValue(Response.json({ board: { id: "a", name: "Japan", sortOrder: 0 } }));
    render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={usage} />);
    await act("Home", "Rename");
    const input = screen.getByLabelText("Board name");
    expect(input).toHaveValue("Home");
    await userEvent.clear(input);
    await userEvent.type(input, "Japan");
    await userEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Japan" })).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/api/boards/a", expect.objectContaining({ method: "PATCH" }));
  });

  it("moves a board up and saves the new order", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    render(<BoardList boards={[board("a", "Home"), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    await userEvent.click(screen.getByRole("button", { name: "Actions for Home" }));
    expect(await screen.findByRole("menuitem", { name: "Move earlier" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Escape}");
    await act("Tokyo", "Move earlier");
    await waitFor(() => expect(within(rows()[0]).getByRole("link")).toHaveTextContent("Tokyo"));
    expect(lastBody()).toEqual({ orderedIds: ["b", "a"] });
  });

  it("explains in the delete dialog that the only board cannot be deleted", async () => {
    render(<BoardList boards={[board("a", "Home", 2)]} limitReached={null} usage={usage} />);
    await act("Home", "Delete…");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("You need at least one board, so “Home” can't be deleted.");
    expect(screen.queryByRole("button", { name: "Delete board" })).not.toBeInTheDocument();
  });

  it("moves a board's photos and zines to the board I choose, then deletes it (DIG-134)", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, movedPhotos: 3, movedZines: 1 }));
    render(
      <BoardList
        boards={[board("a", "Home", 3, 1), board("b", "Tokyo", 0, 0, 1), board("c", "Kyoto", 0, 0, 2)]}
        limitReached={null}
        usage={usage}
      />
    );
    await act("Home", "Delete…");
    await userEvent.selectOptions(await screen.findByLabelText("Move its photos and zines to"), "Kyoto");
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledWith("/api/boards/a", expect.objectContaining({ method: "DELETE" }));
    expect(lastBody()).toEqual({ moveToBoardId: "c", deletePhotos: false });
    expect(screen.getByText("3 photos · 1 zine")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("deletes a board's photos when I choose to, and only moves its zines", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, deletedPhotos: 3, movedZines: 1 }));
    render(<BoardList boards={[board("a", "Home", 3, 1), board("b", "Tokyo", 2, 0, 1)]} limitReached={null} usage={usage} />);
    await act("Home", "Delete…");
    await userEvent.click(await screen.findByRole("radio", { name: "Delete the photos too" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(lastBody()).toEqual({ moveToBoardId: "b", deletePhotos: true });
    expect(screen.getByText("2 photos · 1 zine")).toBeInTheDocument();
  });

  it("shows the server's reason in the dialog when a delete is refused, and keeps the board", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "Board to move them to was not found" }, { status: 404 }));
    render(<BoardList boards={[board("a", "Home"), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    await act("Home", "Delete…");
    await userEvent.click(await screen.findByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(within(screen.getByRole("alertdialog")).getByRole("alert")).toHaveTextContent("Board to move them to was not found"));
    await userEvent.click(screen.getByRole("button", { name: "Keep board" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(rows()).toHaveLength(2);
  });

  it("opens the board and makes a zine from it from the menu", async () => {
    render(<BoardList boards={[board("a", "Home", 2), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    await userEvent.click(screen.getByRole("button", { name: "Actions for Home" }));
    expect(await screen.findByRole("menuitem", { name: "Open board" })).toHaveAttribute("href", "/boards/a");
    expect(screen.getByRole("menuitem", { name: "Make a zine from it" })).toHaveAttribute("href", "/editor?new=1&board=a");
  });

  it("cancels a rename with Esc", async () => {
    render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={usage} />);
    await act("Home", "Rename");
    await userEvent.type(screen.getByLabelText("Board name"), " trip{Escape}");
    expect(screen.queryByLabelText("Board name")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("on a wide screen (DIG-133)", () => {
    beforeEach(() => stubWidth(true));

    it("shows each board's view and zine count as chips, and +N on a collage with more photos", () => {
      const covers = ["x", "y", "z"].map((id) => ({ id, src: `/api/media/users/u/${id}.jpg`, width: 4000 }));
      render(
        <BoardList
          boards={[{ ...board("a", "Home", 12, 2), covers, view: "grid" }, board("b", "Tokyo", 0, 0, 1)]}
          limitReached={null}
          usage={usage}
        />
      );
      const [home, tokyo] = rows();
      expect(within(home).getByText("Grid")).toBeInTheDocument();
      expect(within(home).getByText("2 zines")).toBeInTheDocument();
      expect(within(home).getByText("+9")).toBeInTheDocument();
      expect(within(tokyo).getByText("Freeform")).toBeInTheDocument();
    });

    it("New board makes “Untitled board” and opens rename on it", async () => {
      fetchMock.mockResolvedValue(Response.json({ board: board("n", "Untitled board", 0, 0, 1) }, { status: 201 }));
      render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={usage} />);
      // The header button; the card at the end of the grid does the same.
      await userEvent.click(screen.getAllByRole("button", { name: "New board" })[0]);
      expect(lastBody()).toEqual({ name: "Untitled board" });
      const input = await screen.findByLabelText("Board name");
      expect(input).toHaveValue("Untitled board");
      await waitFor(() => expect(input).toHaveFocus());
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("ends the grid with a New board card that says how many boards are left", async () => {
      render(<BoardList boards={[board("a", "Home")]} limitReached={null} usage={{ ...usage, boardLimit: 3 }} />);
      const card = within(screen.getByRole("list", { name: "Boards" })).getByRole("button", { name: /New board/ });
      expect(card).toHaveTextContent("2 boards left on Free");
    });

    it("reorders with the arrow keys on a card's drag handle", async () => {
      fetchMock.mockResolvedValue(Response.json({ ok: true }));
      render(<BoardList boards={[board("a", "Home"), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
      screen.getByRole("button", { name: "Reorder Home" }).focus();
      await userEvent.keyboard("{ArrowRight}");
      await waitFor(() => expect(within(rows()[0]).getAllByRole("link")[0]).toHaveTextContent("Tokyo"));
      expect(lastBody()).toEqual({ orderedIds: ["b", "a"] });
      expect(screen.getByRole("button", { name: "Reorder Home" })).toHaveFocus();
    });

    it("reorders by dragging a card's handle onto another card", async () => {
      fetchMock.mockResolvedValue(Response.json({ ok: true }));
      render(
        <BoardList
          boards={[board("a", "Home"), board("b", "Tokyo", 0, 0, 1), board("c", "Kyoto", 0, 0, 2)]}
          limitReached={null}
          usage={usage}
        />
      );
      const handle = screen.getByRole("button", { name: "Reorder Kyoto" });
      const first = rows()[0];
      document.elementFromPoint = vi.fn(() => first);
      fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 5, clientY: 5 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1, clientY: 1 });
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 1, clientY: 1 });
      await waitFor(() => expect(within(rows()[0]).getAllByRole("link")[0]).toHaveTextContent("Kyoto"));
      expect(lastBody()).toEqual({ orderedIds: ["c", "a", "b"] });
    });
  });
});
