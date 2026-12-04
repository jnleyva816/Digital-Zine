// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardSummary } from "@/lib/board/boards";
import { BoardList } from "./BoardList";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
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
  updatedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
});

const usage = { usedBytes: 512 * 1024 * 1024, boardLimit: null as number | null };

/** Opens a board's ⋯ menu and picks an item. */
async function act(boardName: string, item: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${boardName}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

const rows = () => within(screen.getByRole("list", { name: "Boards" })).getAllByRole("listitem");
const lastBody = () => JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body ?? "null")) as unknown;

describe("BoardList (DIG-25, DIG-158)", () => {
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
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Rename", "Move up", "Move down", "Delete"]);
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
    expect(await screen.findByRole("menuitem", { name: "Move up" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Escape}");
    await act("Tokyo", "Move up");
    await waitFor(() => expect(within(rows()[0]).getByRole("link")).toHaveTextContent("Tokyo"));
    expect(lastBody()).toEqual({ orderedIds: ["b", "a"] });
  });

  it("does not offer to delete the only board", async () => {
    render(<BoardList boards={[board("a", "Home", 2)]} limitReached={null} usage={usage} />);
    await userEvent.click(screen.getByRole("button", { name: "Actions for Home" }));
    await screen.findByRole("menu");
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("explains that a board with zines cannot be deleted yet", async () => {
    render(<BoardList boards={[board("a", "Home", 2, 1), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    await act("Home", "Delete");
    expect(
      screen.getByText("1 zine is built from “Home”. Delete it or move it to another board before deleting this board.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete board" })).not.toBeInTheDocument();
  });

  it("moves a board's photos to the board I choose, then deletes it", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true, movedPhotos: 3 }));
    render(
      <BoardList
        boards={[board("a", "Home", 3), board("b", "Tokyo", 0, 0, 1), board("c", "Kyoto", 0, 0, 2)]}
        limitReached={null}
        usage={usage}
      />
    );
    await act("Home", "Delete");
    await userEvent.selectOptions(screen.getByLabelText("Move its 3 photos to"), "Kyoto");
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledWith("/api/boards/a", expect.objectContaining({ method: "DELETE" }));
    expect(lastBody()).toEqual({ moveToBoardId: "c" });
    expect(screen.getByText("3 photos · 0 zines")).toBeInTheDocument();
  });

  it("shows the server's reason when a delete is refused, and keeps the board", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "“Harbor” is built from this board. Delete that zine or move it to another board first." }, { status: 409 })
    );
    render(<BoardList boards={[board("a", "Home"), board("b", "Tokyo", 0, 0, 1)]} limitReached={null} usage={usage} />);
    await act("Home", "Delete");
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("“Harbor” is built from this board."));
    expect(rows()).toHaveLength(2);
  });
});
