"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DeleteZineDialog } from "./DeleteZineDialog";
import { EditorTopBar } from "./EditorTopBar";
import { PagesPane, type LeftTab } from "./PagesPane";
import { PageStage, ReaderPreview } from "./PageStage";
import { SettingsPanel, type SettingsTab } from "./SettingsPanel";
import { addPage, movePage, removePage, updatePage } from "./editor-state";
import type { ZineEditorProps, ZineEditorState } from "./useZineEditor";

/**
 * The desktop editor (1024 px and wider, DIG-128): the editor bar (DIG-129) over three panes, with
 * pages and photos on the left, the selected page at real size in the middle, and the Page, Zine,
 * and Share settings on the right (DIG-130). `initialPanel` opens the Share tab, as the zines
 * list's "Download PDF…" asks with `?panel=share`.
 */
export function DesktopZineEditor({
  props,
  state,
  initialPanel,
}: {
  props: ZineEditorProps;
  state: ZineEditorState;
  initialPanel?: "share";
}) {
  const { board, boardTotal } = props;
  const { saved, draft, published, error, setError, edit, save, deleteZine, assetsById, labelFor } = state;
  const base = useId();
  const [leftTab, setLeftTab] = useState<LeftTab>("pages");
  const [panel, setPanel] = useState<SettingsTab>(initialPanel ?? "page");
  const [previewing, setPreviewing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // The selected page, by its key, so it stays selected while pages move.
  const [currentKey, setCurrentKey] = useState<string | null>(draft.pages[0]?.key ?? null);
  // While set, picking a photo replaces this page's photo.
  const [replacingKey, setReplacingKey] = useState<string | null>(null);

  const pages = draft.pages;
  const found = pages.findIndex((p) => p.key === currentKey);
  const index = found === -1 ? 0 : found;
  const page = pages[index] ?? null;
  const asset = page ? assetsById.get(page.assetId)?.asset : undefined;
  const label = page ? labelFor(page.assetId) : "";
  const replacingIndex = replacingKey ? pages.findIndex((p) => p.key === replacingKey) : -1;

  // A save gives every page a new key: keep the same position selected.
  useEffect(() => {
    if (found === -1 && pages.length > 0) setCurrentKey(pages[Math.min(index, pages.length - 1)].key);
  }, [found, index, pages]);

  // Publishing moves to the Share tab, so the link is right there.
  const wasPublished = useRef(published);
  useEffect(() => {
    if (published && !wasPublished.current) setPanel("share");
    wasPublished.current = published;
  }, [published]);

  function select(key: string) {
    setCurrentKey(key);
    setPreviewing(false);
  }

  function add(assetId: string) {
    const next = addPage(pages, assetId);
    edit({ pages: next });
    select(next[next.length - 1].key);
    setAnnouncement(`Added as page ${next.length}.`);
  }

  function replace(assetId: string) {
    if (!replacingKey) return;
    edit({ pages: updatePage(pages, replacingKey, { assetId }) });
    setAnnouncement(`Page ${replacingIndex + 1} now shows ${labelFor(assetId)}.`);
    setReplacingKey(null);
    setLeftTab("pages");
  }

  function move(to: number) {
    if (!page || to < 0 || to >= pages.length) return;
    edit({ pages: movePage(pages, index, to) });
    setAnnouncement(`Page ${index + 1} is now page ${to + 1}.`);
  }

  function remove() {
    if (!page) return;
    const next = removePage(pages, page.key);
    edit({ pages: next });
    setCurrentKey(next[Math.min(index, next.length - 1)]?.key ?? null);
    setAnnouncement(`Page ${index + 1} removed.`);
  }

  return (
    <div className="flex flex-col gap-4">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <EditorTopBar
        state={state}
        previewing={previewing}
        onTogglePreview={() => setPreviewing((p) => !p)}
        onPublish={() => void save(true)}
      />

      {error ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-control border border-destructive/40 bg-destructive/10 py-1 pl-4 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="link" size="sm" onClick={() => setError(null)} className="shrink-0">
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-[260px_minmax(0,1fr)_300px] items-start gap-6 xl:grid-cols-[280px_minmax(0,1fr)_320px]">
        <div className="sticky top-4 max-h-[calc(100vh-8rem)] overflow-y-auto">
          <PagesPane
            base={`${base}-left`}
            boardName={board.name}
            boardTotal={boardTotal}
            state={state}
            tab={leftTab}
            onTab={(t) => {
              setLeftTab(t);
              if (t === "pages") setReplacingKey(null);
            }}
            pages={pages}
            currentIndex={index}
            replacing={replacingIndex === -1 ? null : replacingIndex + 1}
            onSelect={select}
            onAdd={add}
            onReplace={replace}
            onCancelReplace={() => setReplacingKey(null)}
          />
        </div>

        <div className="min-w-0">
          {previewing ? (
            <ReaderPreview pages={pages} assetsById={assetsById} />
          ) : (
            <PageStage
              page={page}
              index={index}
              count={pages.length}
              asset={asset}
              label={label}
              boardName={board.name}
              onCaption={(caption) => page && edit({ pages: updatePage(pages, page.key, { caption }) })}
              onGo={(i) => pages[i] && select(pages[i].key)}
              onAddPhotos={() => setLeftTab("photos")}
            />
          )}
        </div>

        <div className="sticky top-4 max-h-[calc(100vh-8rem)] overflow-y-auto">
          <SettingsPanel
            base={`${base}-right`}
            tab={panel}
            onTab={setPanel}
            props={props}
            state={state}
            page={page}
            index={index}
            count={pages.length}
            asset={asset}
            label={label}
            onFlip={(on) => page && edit({ pages: updatePage(pages, page.key, { flipEnabled: on }) })}
            onMove={move}
            onReplace={() => {
              if (!page) return;
              setReplacingKey(page.key);
              setLeftTab("photos");
            }}
            onRemove={remove}
            onDelete={() => setDeleteOpen(true)}
          />
        </div>
      </div>

      <DeleteZineDialog open={deleteOpen} title={saved.title} published={published} onCancel={() => setDeleteOpen(false)} onConfirm={deleteZine} />
    </div>
  );
}
