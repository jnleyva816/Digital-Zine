"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ExternalLink, Plus, RotateCw, Settings2, Trash2 } from "lucide-react";
import type { BoardAsset } from "@/components/board/types";
import { EditedPhoto } from "@/components/EditedPhoto";
import { CameraBack, RecipeBack } from "@/components/FilmCard";
import { Button, buttonVariants } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { pickVariantUrl } from "@/lib/media/variant-urls";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { assetLabel } from "@/components/board/board-utils";
import { DeleteZineDialog } from "./DeleteZineDialog";
import { PdfExport } from "./PdfExport";
import { ZineAccessPanel } from "./ZineAccessPanel";
import { ZineBoardPicker } from "./ZineBoardPicker";
import { addPage, movePage, removePage, updatePage, ZINE_LIMITS } from "./editor-state";
import { dimsOf, type ZineEditorProps, type ZineEditorState } from "./useZineEditor";

type Sheet = null | "caption" | "add" | "reorder" | "zine";

const labelClass = "block text-sm font-medium text-foreground";
const textareaClass =
  "mt-1.5 w-full rounded-control border border-input bg-card px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring";

/** A small square of a photo for the strip and the reorder list. */
function Thumb({ asset }: { asset: BoardAsset | undefined }) {
  if (!asset) return <span className="block h-full w-full bg-muted" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a thumbnail-sized copy picked by width
    <img
      src={pickVariantUrl(asset.publicUrl, 160, asset.width ?? undefined) ?? asset.publicUrl}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
    />
  );
}

/** A bottom sheet with a title, an optional description, and a scrolling body. */
function EditorSheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Drawer open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
        </DrawerHeader>
        <div className="overflow-y-auto px-6 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * The zine editor on phones and tablets (DIG-160): one page large with its caption, a strip of pages,
 * an action bar, and bottom sheets for the caption, adding pages, reordering, and the zine's settings.
 * Saving stays explicit, as on desktop.
 */
export function MobileZineEditor({ props, state }: { props: ZineEditorProps; state: ZineEditorState }) {
  const { zine, ownerPublicId, board, boards, boardTotal, tier, pdfSettings = null } = props;
  const access = props.access ?? { visibility: "public" as const, hasAccessCode: false };
  const {
    saved,
    draft,
    dirty,
    published,
    slugLocked,
    busy,
    error,
    setError,
    status,
    publishable,
    edit,
    save,
    unpublish,
    deleteZine,
    boardAssets,
    cursor,
    loadingMore,
    loadMoreError,
    loadMore,
    assetsById,
    preview,
    labelFor,
  } = state;
  const router = useRouter();
  const id = useId();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [tab, setTab] = useState<"zine" | "share">("zine");
  const [side, setSide] = useState<"front" | "back">("front");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // The page on screen, by its key, so it stays selected while pages move.
  const [currentKey, setCurrentKey] = useState<string | null>(draft.pages[0]?.key ?? null);

  const pages = draft.pages;
  const foundIndex = pages.findIndex((p) => p.key === currentKey);
  const index = foundIndex === -1 ? 0 : foundIndex;
  const page = pages[index] ?? null;
  const n = index + 1;
  const asset = page ? assetsById.get(page.assetId)?.asset : undefined;
  const showBack = side === "back" && page?.flipEnabled === true;

  // A save gives every page a new key: keep the same position on screen.
  useEffect(() => {
    if (foundIndex === -1 && pages.length > 0) setCurrentKey(pages[Math.min(index, pages.length - 1)].key);
  }, [foundIndex, index, pages]);

  const strip = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Scroll the strip sideways only: scrollIntoView would also scroll the page to the strip.
    const ol = strip.current;
    const thumb = ol?.querySelector('[aria-current="true"]');
    if (!ol || !thumb) return;
    const t = thumb.getBoundingClientRect();
    const o = ol.getBoundingClientRect();
    if (t.left < o.left || t.right > o.right) ol.scrollBy?.({ left: t.left - o.left - 8 });
  }, [currentKey]);

  function show(key: string) {
    setCurrentKey(key);
    setSide("front");
  }

  function add(assetId: string) {
    const next = addPage(pages, assetId);
    edit({ pages: next });
    show(next[next.length - 1].key);
    setAnnouncement(`Added as page ${next.length}.`);
  }

  function remove() {
    if (!page) return;
    const next = removePage(pages, page.key);
    edit({ pages: next });
    setCurrentKey(next[Math.min(index, next.length - 1)]?.key ?? null);
    setSide("front");
    setAnnouncement(`Page ${n} removed.`);
  }

  function move(from: number, to: number) {
    edit({ pages: movePage(pages, from, to) });
    setAnnouncement(`Page ${from + 1} is now page ${to + 1}.`);
  }

  // "Unpublished" is worth saying; after a save, "Saved" says enough.
  const statusLine = `${published ? "Published" : "Draft"} · ${dirty ? "Unsaved changes" : status === "Unpublished" ? status : "Saved"}`;
  const full = pages.length >= ZINE_LIMITS.pages;

  return (
    <div className="pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {/* Header: back, the title and its status, Save and Publish. */}
      <div className="flex items-center gap-1">
        <Link href="/editor" aria-label="All zines" className={buttonVariants({ variant: "ghost", size: "icon", className: "-ml-3 shrink-0" })}>
          <ArrowLeft aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-2xl leading-tight text-foreground">{saved.title}</h1>
          <p aria-live="polite" className={`truncate text-xs ${dirty ? "text-primary" : "text-muted-foreground"}`}>
            {statusLine}
          </p>
        </div>
        {dirty ? (
          <Button variant="secondary" onClick={() => void save()} disabled={busy !== null} aria-busy={busy === "save"} className="shrink-0 px-4">
            {busy === "save" ? "Saving…" : "Save"}
          </Button>
        ) : null}
        {published ? null : (
          <Button
            onClick={() => void save(true)}
            disabled={!publishable || busy !== null}
            aria-busy={busy === "publish"}
            aria-describedby={publishable ? undefined : `${id}-publish-hint`}
            className="shrink-0 px-4"
          >
            {busy === "publish" ? "Publishing…" : "Publish"}
          </Button>
        )}
      </div>
      {!publishable && !published ? (
        <p id={`${id}-publish-hint`} className="mt-1 text-right text-xs text-muted-foreground">
          Add a page to publish.
        </p>
      ) : null}

      {error ? (
        <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-control border border-destructive/40 bg-destructive/10 py-1 pl-4 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="link" size="sm" onClick={() => setError(null)} className="shrink-0">
            Dismiss
          </Button>
        </div>
      ) : null}

      {/* The page on screen. */}
      {page ? (
        <section aria-label={`Page ${n} of ${pages.length}`} className="mt-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
              Page {n} of {pages.length}
            </p>
            <div role="group" aria-label="Side" className="inline-flex rounded-pill border border-border p-0.5">
              {(["front", "back"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={(s === "back") === showBack}
                  disabled={s === "back" && !page.flipEnabled}
                  onClick={() => setSide(s)}
                  className={`min-h-11 min-w-16 rounded-pill px-3 text-sm transition-colors duration-150 ease-paper-quick disabled:text-muted-foreground disabled:opacity-60 ${
                    (s === "back") === showBack ? "bg-foreground text-background" : "text-foreground"
                  }`}
                >
                  {s === "front" ? "Front" : "Back"}
                </button>
              ))}
            </div>
          </div>
          {page.flipEnabled ? null : (
            <p className="mt-1 text-right text-xs text-muted-foreground">Turn on Flip card to show a back.</p>
          )}

          <div className="mx-auto mt-3 w-full max-w-sm">
            {showBack && asset ? (
              <div className="aspect-4/5 overflow-y-auto rounded-photo border border-border bg-muted p-5 text-foreground">
                <p className="font-mono text-xs tracking-[0.2em] text-muted-foreground uppercase">Plate {String(n).padStart(2, "0")}</p>
                {asset.name?.trim() ? <h2 className="mt-2 font-serif text-xl">{asset.name}</h2> : null}
                {asset.kind === "recipe" && asset.recipe ? <RecipeBack recipe={asset.recipe} exif={asset.exif} /> : <CameraBack exif={asset.exif} />}
              </div>
            ) : asset ? (
              <div className="overflow-hidden rounded-photo bg-dark-900">
                <EditedPhoto src={asset.publicUrl} alt={labelFor(page.assetId)} edit={asset.edit} dims={dimsOf(asset)} sizes="(max-width: 448px) 100vw, 384px" />
              </div>
            ) : (
              <span className="flex aspect-4/5 items-center justify-center rounded-photo bg-muted p-4 text-center text-sm text-muted-foreground">
                Photo unavailable
              </span>
            )}
            <button
              type="button"
              onClick={() => setSheet("caption")}
              aria-label={`Edit caption for page ${n}`}
              className="mt-2 flex min-h-11 w-full items-center rounded-control px-1 text-left font-serif text-lg leading-snug hover:bg-muted"
            >
              {page.caption.trim() ? (
                <span className="line-clamp-3 break-words text-foreground">{page.caption}</span>
              ) : (
                <span className="text-base text-muted-foreground">Add a caption</span>
              )}
            </button>
          </div>
        </section>
      ) : (
        <div className="mt-4 rounded-card border border-dashed border-border px-5 py-12 text-center">
          <h2 className="font-serif text-2xl text-foreground">No pages yet</h2>
          <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">Add photos from “{board.name}” to start the zine.</p>
          <Button className="mt-4" onClick={() => setSheet("add")}>
            <Plus aria-hidden="true" />
            Add photos
          </Button>
        </div>
      )}

      {/* The strip of pages. */}
      <div className="mt-4 flex items-center gap-2">
        <ol ref={strip} aria-label="Pages" className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1 pl-1">
          {pages.map((p, i) => (
            <li key={p.key} className="shrink-0">
              <button
                type="button"
                onClick={() => show(p.key)}
                aria-label={`Page ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                className={`block h-15 w-12 overflow-hidden rounded-[6px] border-2 ${i === index ? "border-primary" : "border-transparent"}`}
              >
                <Thumb asset={assetsById.get(p.assetId)?.asset} />
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setSheet("add")}
          aria-label="Add pages"
          className="flex h-15 w-12 shrink-0 items-center justify-center rounded-[6px] border border-dashed border-input text-foreground hover:bg-muted"
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>

      {/* The action bar. */}
      <div
        role="toolbar"
        aria-label="Page actions"
        className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-4 border-t border-border bg-background px-2 pb-[env(safe-area-inset-bottom)]"
      >
        {[
          { label: "Reorder", icon: ArrowUpDown, onClick: () => setSheet("reorder"), disabled: pages.length < 2 },
          {
            label: "Flip card",
            icon: RotateCw,
            pressed: page?.flipEnabled ?? false,
            onClick: () => {
              if (!page) return;
              edit({ pages: updatePage(pages, page.key, { flipEnabled: !page.flipEnabled }) });
              if (page.flipEnabled) setSide("front");
            },
            disabled: !page,
          },
          {
            label: "Zine",
            icon: Settings2,
            onClick: () => {
              setTab("zine");
              setSheet("zine");
            },
            disabled: false,
          },
          { label: "Remove", icon: Trash2, onClick: remove, disabled: !page },
        ].map(({ label, icon: Icon, onClick, disabled, pressed }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-pressed={pressed}
            className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-control text-[11px] disabled:opacity-40 ${
              pressed ? "font-semibold text-primary" : "text-foreground"
            }`}
          >
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* Caption */}
      <EditorSheet open={sheet === "caption" && page !== null} onClose={() => setSheet(null)} title={`Caption, page ${n}`}>
        {page ? (
          <>
            <label htmlFor={`${id}-caption`} className="sr-only">
              Caption for page {n}
            </label>
            <textarea
              id={`${id}-caption`}
              value={page.caption}
              rows={4}
              placeholder="Caption (optional)"
              onChange={(e) => edit({ pages: updatePage(pages, page.key, { caption: e.target.value }) })}
              className={textareaClass}
            />
            <p className={`mt-1 text-right text-xs ${page.caption.length > ZINE_LIMITS.caption ? "text-destructive" : "text-muted-foreground"}`}>
              {page.caption.length}/{ZINE_LIMITS.caption}
            </p>
            <Button className="mt-3 w-full" onClick={() => setSheet(null)}>
              Done
            </Button>
          </>
        ) : null}
      </EditorSheet>

      {/* Add pages */}
      <EditorSheet
        open={sheet === "add"}
        onClose={() => setSheet(null)}
        title="Add pages"
        description={`From “${board.name}”. Each photo you tap becomes the next page.`}
      >
        <p className="text-sm text-muted-foreground">
          {pages.length} {pages.length === 1 ? "page" : "pages"}
          {full ? ` · the most a zine can hold` : ""}
        </p>
        {boardAssets.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            “{board.name}” has no photos yet.{" "}
            <Link href={`/boards/${board.id}`} className="font-medium text-primary underline underline-offset-2">
              Add photos to {board.name}
            </Link>{" "}
            first.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-3 gap-2">
            {boardAssets.map((a, i) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => add(a.id)}
                  disabled={full}
                  aria-label={`Add ${assetLabel(a, i)}`}
                  className="block aspect-4/5 w-full overflow-hidden rounded-[6px] bg-muted disabled:opacity-40"
                >
                  <Thumb asset={a} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {cursor ? (
          <div className="mt-4 flex flex-col items-center gap-2">
            <p className="text-xs text-muted-foreground">
              Showing {boardAssets.length} of {(boardTotal ?? boardAssets.length).toLocaleString("en-US")} photos on this board.
            </p>
            {loadMoreError ? (
              <p role="alert" className="text-sm text-destructive">
                {loadMoreError}
              </p>
            ) : null}
            <Button variant="secondary" onClick={() => void loadMore()} disabled={loadingMore} aria-busy={loadingMore}>
              {loadingMore ? "Loading…" : "Load more photos"}
            </Button>
          </div>
        ) : null}
      </EditorSheet>

      {/* Reorder */}
      <EditorSheet open={sheet === "reorder"} onClose={() => setSheet(null)} title="Reorder pages">
        <ol aria-label="Page order" className="stack-y-2">
          {pages.map((p, i) => (
            <li key={p.key} className="flex items-center gap-3 rounded-control border border-border bg-card p-1.5 pl-2">
              <span className="block h-12 w-10 shrink-0 overflow-hidden rounded-[4px]">
                <Thumb asset={assetsById.get(p.assetId)?.asset} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-xs text-muted-foreground uppercase">Page {i + 1}</span>
                <span className="block truncate text-sm text-foreground">{labelFor(p.assetId)}</span>
              </span>
              <Button variant="ghost" size="icon" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move page ${i + 1} earlier`}>
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => move(i, i + 1)}
                disabled={i === pages.length - 1}
                aria-label={`Move page ${i + 1} later`}
              >
                <ArrowDown aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
      </EditorSheet>

      {/* Zine settings: Zine and Share */}
      <EditorSheet open={sheet === "zine"} onClose={() => setSheet(null)} title="Zine settings">
        <div role="tablist" aria-label="Zine settings" className="grid grid-cols-2 rounded-pill border border-border p-0.5">
          {(["zine", "share"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`${id}-tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`${id}-panel-${t}`}
              onClick={() => setTab(t)}
              className={`min-h-11 rounded-pill text-sm ${tab === t ? "bg-foreground text-background" : "text-foreground"}`}
            >
              {t === "zine" ? "Zine" : "Share"}
            </button>
          ))}
        </div>

        {tab === "zine" ? (
          <div role="tabpanel" id={`${id}-panel-zine`} aria-labelledby={`${id}-tab-zine`} className="mt-5 stack-y-4">
            <div>
              <label htmlFor={`${id}-title`} className={labelClass}>
                Title
              </label>
              <Input id={`${id}-title`} value={draft.title} maxLength={ZINE_LIMITS.title + 10} onChange={(e) => edit({ title: e.target.value })} className="mt-1.5" />
            </div>
            <div>
              <label htmlFor={`${id}-description`} className={labelClass}>
                Description
              </label>
              <textarea
                id={`${id}-description`}
                value={draft.description}
                rows={3}
                onChange={(e) => edit({ description: e.target.value })}
                className={textareaClass}
              />
              <p className="mt-1 text-xs text-muted-foreground">Shown when the zine is shared. Optional.</p>
            </div>
            <div>
              <label htmlFor={`${id}-slug`} className={labelClass}>
                Public URL
              </label>
              <p className="mt-1 truncate font-mono text-xs text-muted-foreground">/z/{ownerPublicId}/</p>
              <Input
                id={`${id}-slug`}
                value={draft.slug}
                readOnly={slugLocked}
                aria-describedby={`${id}-slug-hint`}
                onChange={(e) => edit({ slug: e.target.value })}
                className="mt-1 font-mono read-only:bg-muted read-only:text-muted-foreground"
              />
              <p id={`${id}-slug-hint`} className="mt-1 text-xs text-muted-foreground">
                {slugLocked ? "The URL is locked because this zine has been published." : "Letters, numbers, and dashes. It cannot change after you publish."}
              </p>
            </div>
            <ZineBoardPicker zineId={zine.id} boardId={board.id} boards={boards} canChange={saved.pages.length === 0 && draft.pages.length === 0} />
            <div className="border-t border-border pt-4">
              <p className="text-sm text-muted-foreground">Deleting removes the zine and its pages. Your photos stay on your board.</p>
              <Button
                variant="destructive"
                className="mt-3"
                onClick={() => {
                  setSheet(null);
                  setDeleteOpen(true);
                }}
              >
                Delete zine
              </Button>
            </div>
          </div>
        ) : (
          <div role="tabpanel" id={`${id}-panel-share`} aria-labelledby={`${id}-tab-share`} className="mt-5 stack-y-5">
            {published ? (
              <div className="stack-y-3">
                <Link href={publicZinePath(ownerPublicId, saved.slug)} className={buttonVariants({ variant: "secondary", className: "w-full" })}>
                  View public page
                  <ExternalLink aria-hidden="true" />
                </Link>
                <PdfExport zineId={zine.id} slug={saved.slug} tier={tier} dirty={dirty} settings={pdfSettings} preview={preview} onStyled={() => router.refresh()} />
                <Button variant="secondary" className="w-full" onClick={() => void unpublish()} disabled={busy !== null} aria-busy={busy === "unpublish"}>
                  {busy === "unpublish" ? "Unpublishing…" : "Unpublish"}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Publish the zine to get its public page and PDF.</p>
            )}
            <ZineAccessPanel zineId={zine.id} initial={access} />
          </div>
        )}
      </EditorSheet>

      <DeleteZineDialog open={deleteOpen} title={saved.title} published={published} onCancel={() => setDeleteOpen(false)} onConfirm={deleteZine} />
    </div>
  );
}
