"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { BOARD_NAME_MAX, type BoardCover, type BoardSummary } from "@/lib/board/boards";
import { pickVariantUrl } from "@/lib/media/variant-urls";
import { sinceLabel } from "@/lib/relative-time";
import { readApiError } from "@/components/board/types";
import { StorageMeter } from "@/components/board/StorageMeter";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the creator has used: storage across all boards, and the plan's board limit (null: none). */
export interface BoardUsage {
  usedBytes: number;
  boardLimit: number | null;
}

/** Up to three photos: one large and two stacked, as on the mobile design (DIG-158). Decorative. */
function Collage({ covers }: { covers: BoardCover[] }) {
  const frame = "grid h-[86px] w-[110px] shrink-0 gap-0.5 overflow-hidden rounded-photo bg-muted";
  if (covers.length === 0) {
    return (
      <div className={`${frame} place-items-center text-center text-xs text-muted-foreground`}>
        <span>No photos yet</span>
      </div>
    );
  }
  const layout = covers.length === 1 ? "grid-cols-1" : covers.length === 2 ? "grid-cols-2" : "grid-cols-[2fr_1fr] grid-rows-2";
  return (
    <div className={`${frame} ${layout}`}>
      {covers.map((cover, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- a 110 px collage of already-sized copies
        <img
          key={cover.id}
          src={pickVariantUrl(cover.src, 480, cover.width ?? undefined) ?? cover.src}
          alt=""
          loading="lazy"
          decoding="async"
          className={`h-full w-full object-cover ${covers.length === 3 && i === 0 ? "row-span-2" : ""}`}
        />
      ))}
    </div>
  );
}

/**
 * The creator's Vision Boards (DIG-25; mobile layout DIG-158): open, create, rename, reorder, and
 * delete. `limitReached` is the plan message to show instead of "+ New", or null.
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
  const [moveTo, setMoveTo] = useState("");
  const [busy, setBusy] = useState(false);
  const renameRef = useRef<HTMLInputElement>(null);

  // The menu hands focus back to its trigger as it closes; the rename field takes it after that.
  useEffect(() => {
    if (!renamingId) return;
    const frame = requestAnimationFrame(() => renameRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [renamingId]);

  async function send(url: string, method: string, body: unknown, fallback: string, onError = setError): Promise<Response | null> {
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
      onError("Could not reach the server. Check your connection and try again.");
      return null;
    }
  }

  async function create(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) {
      setCreateError("Give the board a name.");
      return;
    }
    setCreating(true);
    const res = await send("/api/boards", "POST", { name }, "Could not create the board.", setCreateError);
    setCreating(false);
    if (!res) return;
    const { board } = (await res.json()) as { board: BoardSummary };
    setBoards((prev) => [...prev, board]);
    setNewName("");
    setCreateOpen(false);
    setAnnouncement(`Board “${board.name}” created.`);
    router.refresh();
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

  async function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= boards.length) return;
    const previous = boards;
    const next = [...boards];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setBoards(next);
    const res = await send("/api/boards/reorder", "POST", { orderedIds: next.map((b) => b.id) }, "Could not save the new order.");
    if (!res) {
      setBoards(previous);
      return;
    }
    setAnnouncement(`“${item.name}” moved to position ${target + 1} of ${next.length}.`);
    router.refresh();
  }

  function startDelete(board: BoardSummary) {
    setRenamingId(null);
    setDeletingId(board.id);
    setMoveTo(boards.find((b) => b.id !== board.id)?.id ?? "");
  }

  async function confirmDelete(board: BoardSummary) {
    setBusy(true);
    const body = board.photoCount > 0 ? { moveToBoardId: moveTo } : {};
    const res = await send(`/api/boards/${encodeURIComponent(board.id)}`, "DELETE", body, "Could not delete the board.");
    setBusy(false);
    if (!res) return;
    setBoards((prev) =>
      prev
        .filter((b) => b.id !== board.id)
        .map((b) => (b.id === moveTo && board.photoCount > 0 ? { ...b, photoCount: b.photoCount + board.photoCount } : b))
    );
    setDeletingId(null);
    setAnnouncement(`Board “${board.name}” deleted.`);
    router.refresh();
  }

  const boardsUsed =
    usage.boardLimit === null ? plural(boards.length, "board", "boards") : `${boards.length} of ${plural(usage.boardLimit, "board", "boards")}`;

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
          <Button aria-label="New board" onClick={() => { setCreateError(null); setCreateOpen(true); }}>
            <Plus aria-hidden="true" />
            New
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

      <ol aria-label="Boards" className="stack-y-3">
        {boards.map((board, index) => {
          const renaming = renamingId === board.id;
          const deleting = deletingId === board.id;
          const others = boards.filter((b) => b.id !== board.id);
          const updated = sinceLabel(board.updatedAt);
          return (
            <li key={board.id} className="relative rounded-card border border-border bg-card p-2.5">
              <div className="flex items-center gap-3">
                <Collage covers={board.covers} />
                {renaming ? (
                  <form onSubmit={(e) => void saveRename(e, board)} noValidate className="relative z-10 flex min-w-0 flex-1 flex-col gap-2">
                    <label htmlFor={`${id}-rename`} className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                      Board name
                    </label>
                    <Input
                      id={`${id}-rename`}
                      ref={renameRef}
                      value={renameValue}
                      maxLength={BOARD_NAME_MAX}
                      onChange={(e) => setRenameValue(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={busy} aria-busy={busy}>
                        Save name
                      </Button>
                      <Button type="button" variant="ghost" onClick={() => setRenamingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    {/* The whole card opens the board; the ⋯ button sits above the link's hit area. */}
                    <Link
                      href={`/boards/${board.id}`}
                      className="flex min-h-11 min-w-0 items-center font-serif text-xl leading-tight text-foreground after:absolute after:inset-0 after:rounded-card hover:underline hover:underline-offset-4"
                    >
                      <span className="truncate">{board.name}</span>
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {plural(board.photoCount, "photo", "photos")} · {plural(board.zineCount, "zine", "zines")}
                    </span>
                    {updated ? (
                      <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                        Updated {updated}
                      </span>
                    ) : null}
                  </div>
                )}

                {renaming ? null : (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="icon" className="relative z-10" />}
                      aria-label={`Actions for ${board.name}`}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onClick={() => startRename(board)}>
                        <Pencil aria-hidden="true" />
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={index === 0} onClick={() => void move(index, -1)}>
                        <ArrowUp aria-hidden="true" />
                        Move up
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={index === boards.length - 1} onClick={() => void move(index, 1)}>
                        <ArrowDown aria-hidden="true" />
                        Move down
                      </DropdownMenuItem>
                      {boards.length > 1 ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => startDelete(board)}>
                            <Trash2 aria-hidden="true" />
                            Delete
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {deleting ? (
                <div role="group" aria-label={`Delete ${board.name}`} className="relative z-10 mt-3 rounded-control border border-border bg-background p-4 text-sm">
                  {board.zineCount > 0 ? (
                    <p className="text-foreground">
                      {plural(board.zineCount, "zine is", "zines are")} built from “{board.name}”. Delete{" "}
                      {board.zineCount === 1 ? "it" : "them"} or move {board.zineCount === 1 ? "it" : "them"} to another board
                      before deleting this board.
                    </p>
                  ) : (
                    <>
                      {board.photoCount > 0 ? (
                        <div>
                          <label htmlFor={`${id}-move-to`} className="block font-mono text-xs uppercase tracking-wider text-muted-foreground">
                            Move its {plural(board.photoCount, "photo", "photos")} to
                          </label>
                          <select
                            id={`${id}-move-to`}
                            value={moveTo}
                            onChange={(e) => setMoveTo(e.target.value)}
                            className="mt-1.5 h-11 w-full max-w-xs rounded-control border border-input bg-card px-3 text-base text-foreground"
                          >
                            {others.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <p className="text-foreground">“{board.name}” is empty.</p>
                      )}
                    </>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {board.zineCount > 0 ? null : (
                      <Button variant="destructive" onClick={() => void confirmDelete(board)} disabled={busy} aria-busy={busy}>
                        {busy ? "Deleting…" : "Delete board"}
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => setDeletingId(null)}>
                      Keep board
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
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
