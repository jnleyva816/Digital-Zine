"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { BoardSummary } from "@/lib/board/boards";
import { BoardCollage, plural } from "@/components/boards/BoardCard";
import { readApiError } from "@/components/board/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ZINE_LIMITS } from "./editor-state";

const labelClass = "block font-mono text-xs uppercase tracking-wider text-muted-foreground";

/** The board to start on: the one asked for, else the most recently changed board with photos. */
function startingBoard(boards: BoardSummary[], initialBoardId?: string): string {
  const usable = boards.filter((b) => b.photoCount > 0);
  if (initialBoardId && usable.some((b) => b.id === initialBoardId)) return initialBoardId;
  const latest = [...usable].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return latest?.id ?? "";
}

/**
 * The new-zine form (DIG-132): a title, the board it is built from picked by its photos, and
 * whether it starts with the board's first 8 photos or empty. `limitReached` is the plan message
 * shown instead of the form (DIG-32), or null. It sits in a dialog on desktop and a sheet on phones.
 */
export function NewZineForm({
  boards,
  initialBoardId,
  limitReached,
  onCancel,
}: {
  boards: BoardSummary[];
  initialBoardId?: string;
  limitReached: string | null;
  /** Shows Cancel, which closes the dialog or sheet around the form. */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [title, setTitle] = useState("");
  const [boardId, setBoardId] = useState(() => startingBoard(boards, initialBoardId));
  const [empty, setEmpty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function handleSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Give the zine a title.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/zines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // With no board picked (none has photos), the server uses the first board.
        body: JSON.stringify({ title: trimmed, ...(boardId ? { boardId } : {}), ...(empty ? { empty: true } : {}) }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Could not create the zine."));
      const { zine } = (await res.json()) as { zine: { id: string } };
      router.push(`/editor/${zine.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the zine.");
      setCreating(false);
    }
  }

  if (limitReached) {
    return (
      <section aria-labelledby={`${id}-limit`}>
        <h2 id={`${id}-limit`} className="font-serif text-xl leading-tight text-foreground">
          Start a new zine
        </h2>
        <p className="mt-1 text-sm text-foreground">{limitReached}</p>
        <Link href="/billing" className={`${buttonVariants()} mt-3`}>
          Upgrade to Pro
        </Link>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <div>
        <label htmlFor={`${id}-title`} className={labelClass}>
          Title
        </label>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={ZINE_LIMITS.title}
          placeholder="e.g. Autumn Roll, Kyoto"
          aria-invalid={error === "Give the zine a title." ? true : undefined}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1.5"
        />
      </div>

      <fieldset>
        <legend className={labelClass}>Build it from</legend>
        <ul className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {boards.map((b) => {
            const pickable = b.photoCount > 0;
            const on = b.id === boardId;
            return (
              <li key={b.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-disabled={pickable ? undefined : true}
                  aria-describedby={pickable ? undefined : `${id}-${b.id}-why`}
                  onClick={() => {
                    if (pickable) setBoardId(b.id);
                  }}
                  className={`flex w-full flex-col gap-1.5 rounded-card border p-2 text-left transition-colors duration-150 ease-paper-quick ${
                    on ? "border-foreground ring-1 ring-foreground" : "border-border hover:bg-muted"
                  } ${pickable ? "" : "cursor-not-allowed opacity-60 hover:bg-transparent"}`}
                >
                  <BoardCollage covers={b.covers} more={0} size="aspect-4/3 w-full" />
                  <span className="truncate font-serif text-base leading-tight text-foreground">{b.name}</span>
                  <span className="text-xs text-muted-foreground">{plural(b.photoCount, "photo", "photos")}</span>
                </button>
                {pickable ? null : (
                  <span id={`${id}-${b.id}-why`} className="sr-only">
                    No photos yet. Add some to this board first.
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={labelClass}>Start with</legend>
        <div className="mt-1.5 rounded-control border border-border px-3 py-2.5">
          <label className="flex min-h-6 cursor-pointer items-center gap-3">
            <input
              type="radio"
              name={`${id}-start`}
              checked={!empty}
              onChange={() => setEmpty(false)}
              aria-describedby={`${id}-start-help`}
              className="size-4 accent-primary"
            />
            The board&apos;s first 8 photos as pages
          </label>
          <p id={`${id}-start-help`} className="mt-0.5 pl-7 text-xs text-muted-foreground">
            You can change them in the editor.
          </p>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-border px-3">
          <input type="radio" name={`${id}-start`} checked={empty} onChange={() => setEmpty(true)} className="size-4 accent-primary" />
          An empty zine
        </label>
      </fieldset>

      {error ? (
        <p role="alert" className="rounded-control border border-destructive/40 bg-card px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={creating} aria-busy={creating}>
          {creating ? "Creating…" : "Create and open"}
        </Button>
      </div>
    </form>
  );
}
