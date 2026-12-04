"use client";

import { GripVertical, Plus } from "lucide-react";
import type { BoardAsset } from "@/components/board/types";
import { assetLabel } from "@/components/board/board-utils";
import { Button } from "@/components/ui/button";
import { Thumb } from "./editor-sheets";
import { EditorTabs, panelId, tabId } from "./EditorTabs";
import { ZINE_LIMITS, type EditorPage } from "./editor-state";
import type { ZineEditorState } from "./useZineEditor";

export type LeftTab = "pages" | "photos";
const TABS = [
  { key: "pages", label: "Pages" },
  { key: "photos", label: "Photos" },
] as const;

/**
 * The editor's left pane (DIG-128): the pages in order, and the board's photos. A free photo
 * becomes the last page; a used one is dimmed with its page number and jumps there. While
 * `replacing` is a page number, a free photo replaces that page's photo instead.
 */
export function PagesPane({
  base,
  boardName,
  boardTotal,
  state,
  tab,
  onTab,
  pages,
  currentIndex,
  replacing,
  onSelect,
  onAdd,
  onReplace,
  onCancelReplace,
}: {
  base: string;
  boardName: string;
  boardTotal?: number;
  state: ZineEditorState;
  tab: LeftTab;
  onTab: (tab: LeftTab) => void;
  pages: EditorPage[];
  currentIndex: number;
  replacing: number | null;
  onSelect: (key: string) => void;
  onAdd: (assetId: string) => void;
  onReplace: (assetId: string) => void;
  onCancelReplace: () => void;
}) {
  const { boardAssets, cursor, loadingMore, loadMoreError, loadMore, assetsById, labelFor } = state;
  const full = pages.length >= ZINE_LIMITS.pages;
  // The first page that shows each photo.
  const usedOn = new Map<string, number>();
  pages.forEach((p, i) => {
    if (!usedOn.has(p.assetId)) usedOn.set(p.assetId, i + 1);
  });

  return (
    <aside aria-label="Pages and photos" className="flex min-h-0 flex-col gap-3">
      <EditorTabs base={base} label="Pages and photos" tabs={TABS} value={tab} onChange={onTab} />

      {tab === "pages" ? (
        <div role="tabpanel" id={panelId(base, "pages")} aria-labelledby={tabId(base, "pages")} className="flex min-h-0 flex-col gap-2">
          {pages.length === 0 ? (
            <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">No pages yet.</p>
          ) : (
            <ol aria-label="Pages" className="flex flex-col gap-1.5 overflow-y-auto">
              {pages.map((page, i) => {
                const label = labelFor(page.assetId);
                const on = i === currentIndex;
                const captioned = page.caption.trim().length > 0;
                const detail = [captioned ? "Caption" : "No caption", page.flipEnabled ? "flips" : null].filter(Boolean).join(" · ");
                return (
                  <li key={page.key}>
                    <button
                      type="button"
                      aria-label={`Page ${i + 1}, ${label}, ${detail}`}
                      aria-current={on ? "true" : undefined}
                      onClick={() => onSelect(page.key)}
                      className={`flex w-full items-center gap-2.5 rounded-control border p-1.5 text-left transition-colors duration-150 ease-paper-quick ${
                        on ? "border-foreground ring-1 ring-foreground" : "border-transparent hover:bg-muted"
                      }`}
                    >
                      {/* Drag to reorder arrives with DIG-61; Move earlier and later are in the Page tab. */}
                      <GripVertical aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="w-5 shrink-0 font-mono text-xs text-muted-foreground">{i + 1}</span>
                      <span className="block h-12 w-10 shrink-0 overflow-hidden rounded-[4px]">
                        <Thumb asset={assetsById.get(page.assetId)?.asset} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-foreground">{label}</span>
                        <span className="block text-xs text-muted-foreground">{detail}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          <Button variant="secondary" size="sm" onClick={() => onTab("photos")} className="w-full">
            <Plus aria-hidden="true" />
            <span className="truncate">Add pages from {boardName}</span>
          </Button>
        </div>
      ) : (
        <div role="tabpanel" id={panelId(base, "photos")} aria-labelledby={tabId(base, "photos")} className="flex min-h-0 flex-col gap-2">
          {replacing !== null ? (
            <div className="flex items-center justify-between gap-2 rounded-control border border-primary/50 px-3 py-1.5 text-sm text-foreground">
              <span>Pick the new photo for page {replacing}.</span>
              <Button variant="link" size="sm" onClick={onCancelReplace}>
                Cancel
              </Button>
            </div>
          ) : full ? (
            <p className="text-xs text-muted-foreground">A zine holds up to {ZINE_LIMITS.pages} pages.</p>
          ) : null}
          {boardAssets.length === 0 ? (
            <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
              “{boardName}” has no photos yet.
            </p>
          ) : (
            <ul aria-label={`Photos on ${boardName}`} className="grid grid-cols-2 gap-2 overflow-y-auto">
              {boardAssets.map((asset: BoardAsset, i) => {
                const label = assetLabel(asset, i);
                const used = usedOn.get(asset.id);
                return (
                  <li key={asset.id}>
                    {used !== undefined ? (
                      <button
                        type="button"
                        aria-label={`${label}, page ${used}`}
                        onClick={() => {
                          onCancelReplace();
                          onSelect(pages[used - 1].key);
                          onTab("pages");
                        }}
                        className="relative block w-full overflow-hidden rounded-photo opacity-50 transition-opacity duration-150 ease-paper-quick hover:opacity-80"
                      >
                        <span className="block aspect-4/5">
                          <Thumb asset={asset} />
                        </span>
                        <span className="absolute top-1 left-1 rounded-pill bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                          p. {used}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`${replacing !== null ? "Use" : "Add"} ${label}`}
                        disabled={replacing === null && full}
                        onClick={() => (replacing !== null ? onReplace(asset.id) : onAdd(asset.id))}
                        className="block w-full overflow-hidden rounded-photo ring-primary transition-shadow duration-150 ease-paper-quick hover:ring-2 disabled:opacity-40"
                      >
                        <span className="block aspect-4/5">
                          <Thumb asset={asset} />
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {cursor ? (
            <div className="flex flex-col items-center gap-1.5 pt-1">
              <p className="text-xs text-muted-foreground">
                Showing {boardAssets.length} of {(boardTotal ?? boardAssets.length).toLocaleString("en-US")}
              </p>
              {loadMoreError ? (
                <p role="alert" className="text-xs text-destructive">
                  {loadMoreError}
                </p>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => void loadMore()} disabled={loadingMore} aria-busy={loadingMore}>
                {loadingMore ? "Loading…" : "Load more photos"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </aside>
  );
}
