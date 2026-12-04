"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { BOARD_NAME_MAX, type BoardSummary } from "@/lib/board/boards";
import { readApiError } from "@/components/board/types";
import { StorageMeter } from "@/components/board/StorageMeter";
import { useWideScreen } from "@/components/layout/useWideScreen";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BoardCard, plural } from "./BoardCard";
import { DeleteBoardDialog, type DeleteBoardChoice } from "./DeleteBoardDialog";

/** What the creator has used: storage across all boards, and the plan's board limit (null: none). */
export interface BoardUsage {
  usedBytes: number;
  boardLimit: number | null;
}

/** What desktop's New board creates before opening rename on it (DIG-133). */
const UNTITLED = "Untitled board";

const NETWORK_ERROR = "Could not reach the server. Check your connection and try again.";

/**
 * The creator's Vision Boards (DIG-25): rows on phones (DIG-158), a card grid on desktop (DIG-133).
 * Open, create, rename in place, reorder (menu, arrow keys, or drag on desktop), and delete through
 * a dialog that says where the photos and zines go (DIG-134). `limitReached` is the plan message.
 */
export function BoardList({
  boards: initial,
  limitReached,
  usage,
}: {
  boards: BoardSummary[];
  limitReached: string | null;
  usage: BoardUsage;
}) {
  const router = useRouter();
  const id = useId();
  const wide = useWideScreen() === true;
  const [boards, setBoards] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  async function send(
    url: string,
    method: string,
    body: unknown,
    fallback: string,
    onError: (message: string | null) => void = setError
  ): Promise<Response | null> {
    onError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        onError(await readApiError(res, fallback));
        return null;
      }
      return res;
    } catch {
      onError(NETWORK_ERROR);
      return null;
    }
  }

  async function createNamed(name: string, onError: (message: string | null) => void): Promise<BoardSummary | null> {
    setCreating(true);
    const res = await send("/api/boards", "POST", { name }, "Could not create the board.", onError);
    setCreating(false);
    if (!res) return null;
    const { board } = (await res.json()) as { board: BoardSummary };
    setBoards((prev) => [...prev, board]);
    setAnnouncement(`Board “${board.name}” created.`);
    router.refresh();
    return board;
  }

  async function create(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setCreateError("Give the board a name.");
      return;
    }
    if (await createNamed(name, setCreateError)) {
      setNewName("");
      setCreateOpen(false);
    }
  }

  /** Phones name the board in a dialog; desktop makes "Untitled board" and renames it in place. */
  async function startCreate() {
    if (!wide) {
      setCreateError(null);
      setCreateOpen(true);
      return;
    }
    const board = await createNamed(UNTITLED, setError);
    if (board) startRename(board);
  }

  function startRename(board: BoardSummary) {
    setDeletingId(null);
    setRenamingId(board.id);
    setRenameValue(board.name);
  }

  async function saveRename(e: React.SyntheticEvent<HTMLFormElement>, board: BoardSummary) {
    e.preventDefault();
    const name = renameValue.trim();
    if (!name) {
      setError("Give the board a name.");
      return;
    }
    setBusy(true);
    const res = await send(`/api/boards/${encodeURIComponent(board.id)}`, "PATCH", { name }, "Could not rename the board.");
    setBusy(false);
    if (!res) return;
    setBoards((prev) => prev.map((b) => (b.id === board.id ? { ...b, name } : b)));
    setRenamingId(null);
    setAnnouncement(`Board renamed to “${name}”.`);
    router.refresh();
  }

  async function move(from: number, to: number) {
    if (to < 0 || to >= boards.length || to === from) return;
    const previous = boards;
    const next = [...boards];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setBoards(next);
    const res = await send("/api/boards/reorder", "POST", { orderedIds: next.map((b) => b.id) }, "Could not save the new order.");
    if (!res) {
      setBoards(previous);
      return;
    }
    setAnnouncement(`“${item.name}” moved to position ${to + 1} of ${next.length}.`);
    router.refresh();
  }

  /** Pointer drag from a card's handle: the card under the pointer is the drop target. */
  function startDrag(e: React.PointerEvent<HTMLButtonElement>, from: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    setDrag({ from, over: from });
    const overAt = (x: number, y: number) => {
      const card = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-board-index]");
      return card ? Number(card.dataset.boardIndex) : null;
    };
    const onMove = (ev: PointerEvent) => {
      const over = overAt(ev.clientX, ev.clientY);
      if (over !== null) setDrag((d) => (d && d.over !== over ? { ...d, over } : d));
    };
    const end = (ev: PointerEvent) => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      const current = dragRef.current;
      setDrag(null);
      if (ev.type === "pointerup" && current) {
        const over = overAt(ev.clientX, ev.clientY) ?? current.over;
        void move(current.from, over);
      }
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  async function confirmDelete(board: BoardSummary, choice: DeleteBoardChoice): Promise<string | null> {
    let message: string | null = null;
    const res = await send(`/api/boards/${encodeURIComponent(board.id)}`, "DELETE", choice, "Could not delete the board.", (m) => {
      message = m;
    });
    if (!res) return message ?? NETWORK_ERROR;
    const target = choice.moveToBoardId;
    setBoards((prev) =>
      prev
        .filter((b) => b.id !== board.id)
        .map((b) =>
          b.id === target
            ? {
                ...b,
                photoCount: b.photoCount + (choice.deletePhotos ? 0 : board.photoCount),
                zineCount: b.zineCount + board.zineCount,
              }
            : b
        )
    );
    setDeletingId(null);
    setAnnouncement(`Board “${board.name}” deleted.`);
    router.refresh();
    return null;
  }

  const boardsUsed =
    usage.boardLimit === null ? plural(boards.length, "board", "boards") : `${boards.length} of ${plural(usage.boardLimit, "board", "boards")}`;
  const left = usage.boardLimit === null ? null : Math.max(usage.boardLimit - boards.length, 0);
  const deleting = boards.find((b) => b.id === deletingId) ?? null;

  return (
    <div className="stack-y-4 lg:stack-y-6">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-4xl leading-tight text-foreground">Boards</h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            Keep a Vision Board per trip or series. Each zine is built from one board.
          </p>
        </div>
        {limitReached ? null : (
          <Button aria-label="New board" onClick={() => void startCreate()} disabled={creating} aria-busy={creating}>
            <Plus aria-hidden="true" />
            <span>
              New<span className="hidden lg:inline"> board</span>
            </span>
          </Button>
        )}
      </div>

      <section aria-label="Usage" className="rounded-card border border-border bg-card px-4 py-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-foreground">{boardsUsed}</span>
          {usage.boardLimit !== null ? (
            <Link href="/billing" className="inline-flex min-h-11 items-center rounded-sm font-semibold text-primary underline-offset-4 hover:underline">
              Upgrade
            </Link>
          ) : null}
        </div>
        <StorageMeter usedBytes={usage.usedBytes} className="mt-2" />
      </section>

      {error ? (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-card border border-destructive/40 bg-card px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="link" onClick={() => setError(null)} className="shrink-0 px-2 text-destructive">
            Dismiss
          </Button>
        </div>
      ) : null}

      <ol aria-label="Boards" className="stack-y-3 lg:grid lg:grid-cols-3 lg:gap-4 lg:stack-y-0 xl:grid-cols-4">
        {boards.map((board, index) => (
          <BoardCard
            key={board.id}
            board={board}
            index={index}
            count={boards.length}
            wide={wide}
            renaming={renamingId === board.id}
            renameValue={renameValue}
            busy={busy}
            dragging={drag?.from === index}
            dropTarget={drag !== null && drag.over === index && drag.from !== index}
            onRenameChange={setRenameValue}
            onRenameSave={(e) => void saveRename(e, board)}
            onRenameCancel={() => setRenamingId(null)}
            onStartRename={() => startRename(board)}
            onMove={(to) => void move(index, to)}
            onDelete={() => {
              setRenamingId(null);
              setDeletingId(board.id);
            }}
            onDragStart={(e) => startDrag(e, index)}
          />
        ))}
        {wide && !limitReached ? (
          <li data-new-board="" className="flex">
            <button
              type="button"
              onClick={() => void startCreate()}
              disabled={creating}
              className="flex min-h-48 w-full flex-col items-center justify-center gap-1 rounded-card border border-dashed border-input text-foreground transition-colors duration-150 ease-paper-quick hover:bg-muted disabled:opacity-60"
            >
              <Plus aria-hidden="true" className="size-5" />
              <span className="font-serif text-xl">New board</span>
              {left !== null ? <span className="text-xs text-muted-foreground">{plural(left, "board", "boards")} left on Free</span> : null}
            </button>
          </li>
        ) : null}
      </ol>

      {limitReached ? (
        <section aria-labelledby={`${id}-limit`} className="rounded-card border border-border bg-card p-5">
          <h2 id={`${id}-limit`} className="font-serif text-2xl leading-tight text-foreground">
            New board
          </h2>
          <p className="mt-1 text-sm text-foreground">{limitReached}</p>
          <Link href="/billing" className={`${buttonVariants()} mt-3`}>
            Upgrade to Pro
          </Link>
        </section>
      ) : null}

      {deleting ? (
        <DeleteBoardDialog
          key={deleting.id}
          board={deleting}
          others={boards.filter((b) => b.id !== deleting.id)}
          onCancel={() => setDeletingId(null)}
          onConfirm={(choice) => confirmDelete(deleting, choice)}
        />
      ) : null}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New board</DialogTitle>
            <DialogDescription>One board per trip or series. You can rename it later.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void create(e)} noValidate className="flex flex-col gap-3">
            <div>
              <label htmlFor={`${id}-new`} className="block font-mono text-xs uppercase tracking-wider text-muted-foreground">
                New board name
              </label>
              <Input
                id={`${id}-new`}
                value={newName}
                maxLength={BOARD_NAME_MAX}
                aria-invalid={createError ? true : undefined}
                aria-describedby={createError ? `${id}-new-error` : undefined}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1.5"
              />
              {createError ? (
                <p id={`${id}-new-error`} role="alert" className="mt-1.5 text-sm text-destructive">
                  {createError}
                </p>
              ) : null}
            </div>
            <Button type="submit" disabled={creating} aria-busy={creating} className="self-end">
              {creating ? "Creating…" : "Create board"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
