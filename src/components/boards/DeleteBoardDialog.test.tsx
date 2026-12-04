// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { BoardSummary } from "@/lib/board/boards";
import { DeleteBoardDialog } from "./DeleteBoardDialog";

const board = (id: string, name: string, photoCount = 0, zineCount = 0): BoardSummary => ({
  id,
  name,
  sortOrder: 0,
  photoCount,
  zineCount,
  covers: [],
  view: "free",
  updatedAt: new Date().toISOString(),
});

function setup(target: BoardSummary, others = [board("k", "Kyoto"), board("t", "Tokyo")]) {
  const onConfirm = vi.fn(async () => null as string | null);
  const onCancel = vi.fn();
  render(<DeleteBoardDialog board={target} others={others} onCancel={onCancel} onConfirm={onConfirm} />);
  return { onConfirm, onCancel };
}

describe("DeleteBoardDialog (DIG-134)", () => {
  it("is an alert dialog that says what the board holds, with focus on Keep board", async () => {
    setup(board("a", "Autumn Roll", 12, 1));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete “Autumn Roll”?" });
    expect(dialog).toHaveTextContent("It has 12 photos and is used by 1 zine. Choose what happens to the photos.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep board" })).toHaveFocus());
  });

  it("moves the photos and zines by default, to the board I pick", async () => {
    const { onConfirm } = setup(board("a", "Autumn Roll", 12, 1));
    expect(await screen.findByRole("radio", { name: "Move them to another board" })).toBeChecked();
    await userEvent.selectOptions(screen.getByLabelText("Move its photos and zines to"), "Tokyo");
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(onConfirm).toHaveBeenCalledWith({ moveToBoardId: "t", deletePhotos: false });
  });

  it("warns in the help text when deleting the photos, and still moves the zines", async () => {
    const { onConfirm } = setup(board("a", "Autumn Roll", 12, 2));
    await userEvent.click(await screen.findByRole("radio", { name: "Delete the photos too" }));
    expect(screen.getByText("Pages that use them are removed from your zines. This can't be undone.")).toBeInTheDocument();
    expect(screen.getByLabelText("Move its zines to")).toHaveValue("k");
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(onConfirm).toHaveBeenCalledWith({ moveToBoardId: "k", deletePhotos: true });
  });

  it("asks for no board when deleting the photos of a board no zine uses", async () => {
    const { onConfirm } = setup(board("a", "Autumn Roll", 3, 0));
    await userEvent.click(await screen.findByRole("radio", { name: "Delete the photos too" }));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(onConfirm).toHaveBeenCalledWith({ deletePhotos: true });
  });

  it("deletes an empty board without asking anything", async () => {
    const { onConfirm } = setup(board("a", "Empty"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("“Empty” is empty.");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(onConfirm).toHaveBeenCalledWith({ deletePhotos: false });
  });

  it("says why it cannot delete my only board, and offers only Keep board", async () => {
    setup(board("a", "Only", 3, 1), []);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("You need at least one board, so “Only” can't be deleted.");
    expect(screen.queryByRole("button", { name: "Delete board" })).not.toBeInTheDocument();
  });

  it("cancels with Esc", async () => {
    const { onCancel } = setup(board("a", "Autumn Roll", 1, 0));
    await screen.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onCancel).toHaveBeenCalled());
  });

  it("shows the server's reason and stays open when the delete fails", async () => {
    const onConfirm = vi.fn(async () => "Board to move them to was not found");
    render(<DeleteBoardDialog board={board("a", "Autumn Roll", 1, 0)} others={[board("k", "Kyoto")]} onCancel={vi.fn()} onConfirm={onConfirm} />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete board" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Board to move them to was not found");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
