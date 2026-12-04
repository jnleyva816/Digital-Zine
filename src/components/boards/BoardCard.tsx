"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, ExternalLink, GripVertical, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { BOARD_NAME_MAX, type BoardCover, type BoardSummary, type BoardWideView } from "@/lib/board/boards";
import { pickVariantUrl } from "@/lib/media/variant-urls";
import { sinceLabel } from "@/lib/relative-time";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const VIEW_LABEL: Record<BoardWideView, string> = { free: "Freeform", grid: "Grid", strip: "Strip" };

export const chipClass = "rounded-pill border border-border px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground";

/**
 * Up to three photos: one large and two stacked (DIG-158). A row thumbnail on phones, the card's
 * cover on desktop. Decorative: the name says what the board is. `more` puts +N on the last tile.
 */
export function BoardCollage({
  covers,
  more,
  size = "h-[86px] w-[110px] lg:aspect-4/3 lg:h-auto lg:w-full",
}: {
  covers: BoardCover[];
  more: number;
  /** Size classes; the default is the boards list's row thumbnail and desktop cover. */
  size?: string;
}) {
  const frame = `grid shrink-0 gap-0.5 overflow-hidden rounded-photo bg-muted ${size}`;
  if (covers.length === 0) {
    return (
      <div aria-hidden="true" className={`${frame} place-items-center text-center text-xs text-muted-foreground`}>
        <span>No photos yet</span>
      </div>
    );
  }
  const layout = covers.length === 1 ? "grid-cols-1" : covers.length === 2 ? "grid-cols-2" : "grid-cols-[2fr_1fr] grid-rows-2";
  return (
    <div aria-hidden="true" className={`${frame} ${layout}`}>
      {covers.map((cover, i) => (
        <span key={cover.id} className={`relative block min-h-0 ${covers.length === 3 && i === 0 ? "row-span-2" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a collage of already-sized copies */}
          <img
            src={pickVariantUrl(cover.src, 480, cover.width ?? undefined) ?? cover.src}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
          {more > 0 && i === covers.length - 1 ? (
            <span className="absolute inset-0 flex items-center justify-center bg-(--scrim) font-mono text-sm text-white">
              +{more}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

export interface BoardCardProps {
  board: BoardSummary;
  index: number;
  count: number;
  wide: boolean;
  renaming: boolean;
  renameValue: string;
  busy: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onRenameChange: (value: string) => void;
  onRenameSave: (e: React.SyntheticEvent<HTMLFormElement>) => void;
  onRenameCancel: () => void;
  onStartRename: () => void;
  onMove: (to: number) => void;
  onDelete: () => void;
  onDragStart: (e: React.PointerEvent<HTMLButtonElement>) => void;
}

/** One board: a row on phones (DIG-158), a card with a drag handle on desktop (DIG-133). */
export function BoardCard(props: BoardCardProps) {
  const { board, index, count, wide, renaming, renameValue, busy, dragging, dropTarget } = props;
  const id = useId();
  const renameRef = useRef<HTMLInputElement>(null);
  const updated = sinceLabel(board.updatedAt);
  const photos = plural(board.photoCount, "photo", "photos");

  // The menu hands focus back to its trigger as it closes; the rename field takes it after that.
  useEffect(() => {
    if (!renaming) return;
    const frame = requestAnimationFrame(() => {
      renameRef.current?.focus();
      renameRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [renaming]);

  return (
    <li
      data-board-index={index}
      className={`relative flex items-center gap-3 rounded-card border bg-card p-2.5 transition-opacity duration-150 ease-paper-quick lg:flex-col lg:items-stretch lg:gap-2.5 ${
        dropTarget ? "border-primary ring-2 ring-primary" : "border-border"
      } ${dragging ? "opacity-50" : ""}`}
    >
      <BoardCollage covers={board.covers} more={board.photoCount - board.covers.length} />

      <div className="flex min-w-0 flex-1 items-start gap-1">
        {renaming ? (
          <form onSubmit={props.onRenameSave} noValidate className="relative z-10 flex min-w-0 flex-1 flex-col gap-2">
            <label htmlFor={`${id}-rename`} className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
              Board name
            </label>
            <Input
              id={`${id}-rename`}
              ref={renameRef}
              value={renameValue}
              maxLength={BOARD_NAME_MAX}
              onChange={(e) => props.onRenameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  props.onRenameCancel();
                }
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy} aria-busy={busy}>
                Save name
              </Button>
              <Button type="button" variant="ghost" onClick={props.onRenameCancel}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {/* The whole card opens the board; the buttons sit above the link's hit area. */}
            <Link
              href={`/boards/${board.id}`}
              className="flex min-h-11 min-w-0 items-center font-serif text-xl leading-tight text-foreground after:absolute after:inset-0 after:rounded-card hover:underline hover:underline-offset-4"
            >
              <span className="truncate">{board.name}</span>
            </Link>
            <span className="text-xs text-muted-foreground lg:hidden">
              {photos} · {plural(board.zineCount, "zine", "zines")}
            </span>
            {updated ? (
              <span className="text-xs text-muted-foreground lg:hidden" suppressHydrationWarning>
                Updated {updated}
              </span>
            ) : null}
            <span className="hidden text-xs text-muted-foreground lg:block" suppressHydrationWarning>
              {updated ? `${photos} · Updated ${updated}` : photos}
            </span>
            {wide ? (
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                <span className={chipClass}>{VIEW_LABEL[board.view]}</span>
                <span className={chipClass}>{plural(board.zineCount, "zine", "zines")}</span>
              </span>
            ) : null}
          </div>
        )}

        {renaming ? null : (
          <div className="relative z-10 flex shrink-0 items-center">
            {wide ? (
              <button
                type="button"
                aria-label={`Reorder ${board.name}`}
                aria-describedby={`${id}-drag-hint`}
                onPointerDown={props.onDragStart}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  props.onMove(index + step);
                }}
                className="inline-flex size-11 cursor-grab touch-none items-center justify-center rounded-control text-muted-foreground hover:bg-muted active:cursor-grabbing"
              >
                <GripVertical aria-hidden="true" className="size-4" />
                <span id={`${id}-drag-hint`} className="sr-only">
                  Drag onto another board, or use the arrow keys.
                </span>
              </button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />} aria-label={`Actions for ${board.name}`}>
                <MoreHorizontal aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem render={<Link href={`/boards/${board.id}`} />}>
                  <ExternalLink aria-hidden="true" />
                  Open board
                </DropdownMenuItem>
                <DropdownMenuItem onClick={props.onStartRename}>
                  <Pencil aria-hidden="true" />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem render={<Link href={`/editor?new=1&board=${encodeURIComponent(board.id)}`} />}>
                  <BookOpen aria-hidden="true" />
                  Make a zine from it
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={index === 0} onClick={() => props.onMove(index - 1)}>
                  <ArrowLeft aria-hidden="true" />
                  Move earlier
                </DropdownMenuItem>
                <DropdownMenuItem disabled={index === count - 1} onClick={() => props.onMove(index + 1)}>
                  <ArrowRight aria-hidden="true" />
                  Move later
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={props.onDelete}>
                  <Trash2 aria-hidden="true" />
                  Delete…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    </li>
  );
}
