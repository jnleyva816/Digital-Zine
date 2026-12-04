"use client";

import { useId, useRef, useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import type { BoardSummary } from "@/lib/board/boards";
import { Button } from "@/components/ui/button";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the creator chose: where the zines (and, unless deleted, the photos) go. */
export interface DeleteBoardChoice {
  moveToBoardId?: string;
  deletePhotos: boolean;
}

/**
 * Confirms deleting a board and says what happens to its photos and zines (DIG-134). Zines always
 * move to the chosen board; the photos move with them, or are deleted with their pages.
 * `onConfirm` resolves with an error message to keep the dialog open.
 */
export function DeleteBoardDialog({
  board,
  others,
  onCancel,
  onConfirm,
}: {
  board: BoardSummary;
  others: BoardSummary[];
  onCancel: () => void;
  onConfirm: (choice: DeleteBoardChoice) => Promise<string | null>;
}) {
  const id = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const [deletePhotos, setDeletePhotos] = useState(false);
  const [moveTo, setMoveTo] = useState(others[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const only = others.length === 0;
  const hasPhotos = board.photoCount > 0;
  const hasZines = board.zineCount > 0;
  const needsTarget = hasZines || (hasPhotos && !deletePhotos);
  const targetLabel = !hasPhotos || deletePhotos ? "Move its zines to" : hasZines ? "Move its photos and zines to" : "Move its photos to";

  async function confirm() {
    setBusy(true);
    setError(null);
    const message = await onConfirm(needsTarget ? { moveToBoardId: moveTo, deletePhotos } : { deletePhotos });
    if (message) {
      setError(message);
      setBusy(false);
    }
  }

  const holds = [hasPhotos ? `It has ${plural(board.photoCount, "photo", "photos")}` : null, hasZines ? `is used by ${plural(board.zineCount, "zine", "zines")}` : null]
    .filter(Boolean)
    .join(" and ");
  const summary = holds ? `${holds.charAt(0).toUpperCase()}${holds.slice(1)}.${hasPhotos ? " Choose what happens to the photos." : ""}` : `“${board.name}” is empty.`;

  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 isolate z-50 bg-(--scrim) transition-opacity duration-300 ease-paper data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:duration-100" />
        <AlertDialog.Popup
          initialFocus={keepRef}
          className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-dialog border border-border bg-popover p-6 text-sm text-popover-foreground shadow-modal transition-[opacity,scale] duration-300 ease-paper sm:max-w-md data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-opacity motion-reduce:duration-100"
        >
          <AlertDialog.Title className="font-serif text-2xl leading-tight text-foreground">Delete “{board.name}”?</AlertDialog.Title>
          {only ? (
            <AlertDialog.Description className="text-foreground">
              You need at least one board, so “{board.name}” can&apos;t be deleted. Make another board first.
            </AlertDialog.Description>
          ) : (
            <>
              <AlertDialog.Description className="text-foreground">{summary}</AlertDialog.Description>

              {hasPhotos ? (
                <fieldset className="flex flex-col gap-2">
                  <legend className="sr-only">What happens to the photos</legend>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-border px-3">
                    <input
                      type="radio"
                      name={`${id}-photos`}
                      checked={!deletePhotos}
                      onChange={() => setDeletePhotos(false)}
                      className="size-4 accent-primary"
                    />
                    Move them to another board
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-border px-3 py-2.5">
                    <input
                      type="radio"
                      name={`${id}-photos`}
                      checked={deletePhotos}
                      onChange={() => setDeletePhotos(true)}
                      aria-describedby={`${id}-delete-help`}
                      className="mt-0.5 size-4 accent-destructive"
                    />
                    <span>
                      Delete the photos too
                      {deletePhotos ? (
                        <span id={`${id}-delete-help`} className="mt-0.5 block text-xs text-destructive">
                          Pages that use them are removed from your zines. This can&apos;t be undone.
                        </span>
                      ) : null}
                    </span>
                  </label>
                </fieldset>
              ) : null}

              {needsTarget ? (
                <div>
                  <label htmlFor={`${id}-move-to`} className="block font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    {targetLabel}
                  </label>
                  <select
                    id={`${id}-move-to`}
                    value={moveTo}
                    onChange={(e) => setMoveTo(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-control border border-input bg-card px-3 text-base text-foreground"
                  >
                    {others.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </>
          )}

          {error ? (
            <p role="alert" className="rounded-control border border-destructive/40 bg-card px-3 py-2 text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            <AlertDialog.Close render={<Button ref={keepRef} variant="secondary" disabled={busy} />}>Keep board</AlertDialog.Close>
            {only ? null : (
              <Button variant="destructive" onClick={() => void confirm()} disabled={busy} aria-busy={busy}>
                {busy ? "Deleting…" : "Delete board"}
              </Button>
            )}
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
