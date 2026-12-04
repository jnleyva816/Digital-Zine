"use client";

import { useId, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { BoardAsset } from "@/components/board/types";
import { EditedPhoto } from "@/components/photo/EditedPhoto";
import { CameraBack, RecipeBack } from "@/components/photo/FilmCard";
import { ZinePages, type ZinePageData } from "@/components/zine/ZinePages";
import { Button } from "@/components/ui/button";
import { ZINE_LIMITS, type EditorPage } from "./editor-state";
import { dimsOf } from "./useZineEditor";

/** The draft as readers would see it, through the public page's own renderer (DIG-129). */
export function ReaderPreview({ pages, assetsById }: { pages: EditorPage[]; assetsById: Map<string, { asset: BoardAsset }> }) {
  const data: ZinePageData[] = pages.flatMap((page) => {
    const asset = assetsById.get(page.assetId)?.asset;
    if (!asset) return [];
    return [
      {
        pageNumber: 0,
        imageUrl: asset.publicUrl,
        name: asset.name,
        edit: asset.edit,
        dims: dimsOf(asset),
        blurDataUrl: asset.blurDataUrl,
        caption: page.caption.trim() || undefined,
        flipEnabled: page.flipEnabled,
        kind: asset.kind,
        exif: asset.exif,
        recipe: asset.recipe,
      },
    ];
  });
  data.forEach((p, i) => (p.pageNumber = i + 1));
  return (
    <section aria-label="Reader preview" className="flex justify-center">
      <div className="h-[min(760px,calc(100vh-14rem))] w-[390px] max-w-full overflow-y-auto rounded-[28px] border-8 border-foreground bg-background px-4 py-6">
        {data.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Readers would see an empty zine.</p>
        ) : (
          <ZinePages pages={data} />
        )}
      </div>
    </section>
  );
}

/**
 * The selected page at real size (DIG-128): "PAGE 3 OF 6", Front and Back, previous and next,
 * and the caption right under the page.
 */
export function PageStage({
  page,
  index,
  count,
  asset,
  label,
  onCaption,
  onGo,
  onAddPhotos,
  boardName,
}: {
  page: EditorPage | null;
  index: number;
  count: number;
  asset: BoardAsset | undefined;
  label: string;
  onCaption: (caption: string) => void;
  onGo: (index: number) => void;
  onAddPhotos: () => void;
  boardName: string;
}) {
  const id = useId();
  const [side, setSide] = useState<"front" | "back">("front");
  // A new page starts on its front.
  const [shownKey, setShownKey] = useState(page?.key);
  if (page?.key !== shownKey) {
    setShownKey(page?.key);
    setSide("front");
  }

  if (!page) {
    return (
      <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-border px-6 py-20 text-center">
        <h2 className="font-serif text-2xl text-foreground">No pages yet</h2>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">Add photos from “{boardName}” to start the zine.</p>
        <Button className="mt-4" onClick={onAddPhotos}>
          <Plus aria-hidden="true" />
          Add photos
        </Button>
      </div>
    );
  }

  const n = index + 1;
  const showBack = side === "back" && page.flipEnabled;
  const over = page.caption.length > ZINE_LIMITS.caption;

  return (
    <section aria-label={`Page ${n} of ${count}`} className="flex flex-col items-center">
      <div className="flex w-[380px] max-w-full items-center justify-between gap-3">
        <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
          Page {n} of {count}
        </p>
        <div role="group" aria-label="Side" className="inline-flex rounded-pill border border-border p-0.5">
          {(["front", "back"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={(s === "back") === showBack}
              disabled={s === "back" && !page.flipEnabled}
              onClick={() => setSide(s)}
              className={`min-h-10 min-w-16 rounded-pill px-3 text-sm transition-colors duration-150 ease-paper-quick disabled:text-muted-foreground disabled:opacity-60 ${
                (s === "back") === showBack ? "bg-foreground text-background" : "text-foreground"
              }`}
            >
              {s === "front" ? "Front" : "Back"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Previous page" disabled={index === 0} onClick={() => onGo(index - 1)}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        {/* About 380 × 475: the page at the size readers see it. */}
        <div className="w-[380px] max-w-full">
          {showBack && asset ? (
            <div className="aspect-4/5 overflow-y-auto rounded-photo border border-border bg-muted p-6 text-foreground">
              <p className="font-mono text-xs tracking-[0.2em] text-muted-foreground uppercase">Plate {String(n).padStart(2, "0")}</p>
              {asset.name?.trim() ? <h2 className="mt-2 font-serif text-xl">{asset.name}</h2> : null}
              {asset.kind === "recipe" && asset.recipe ? <RecipeBack recipe={asset.recipe} exif={asset.exif} /> : <CameraBack exif={asset.exif} />}
            </div>
          ) : asset ? (
            <div className="overflow-hidden rounded-photo bg-dark-900">
              <EditedPhoto src={asset.publicUrl} alt={label} edit={asset.edit} dims={dimsOf(asset)} sizes="380px" />
            </div>
          ) : (
            <span className="flex aspect-4/5 items-center justify-center rounded-photo bg-muted p-4 text-center text-sm text-muted-foreground">
              Photo unavailable
            </span>
          )}
        </div>
        <Button variant="ghost" size="icon" aria-label="Next page" disabled={index >= count - 1} onClick={() => onGo(index + 1)}>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      {page.flipEnabled ? null : <p className="mt-2 text-xs text-muted-foreground">Turn on Flip card to give this page a back.</p>}

      <div className="mt-3 w-[380px] max-w-full">
        <label htmlFor={`${id}-caption`} className="sr-only">
          Caption for page {n}
        </label>
        <textarea
          id={`${id}-caption`}
          value={page.caption}
          rows={2}
          placeholder="Add a caption"
          aria-invalid={over ? true : undefined}
          aria-describedby={`${id}-count`}
          onChange={(e) => onCaption(e.target.value)}
          className="w-full resize-none rounded-control border border-transparent bg-transparent px-2 py-1.5 font-serif text-lg leading-snug text-foreground hover:border-input focus:border-input aria-invalid:border-destructive"
        />
        <p id={`${id}-count`} className={`text-right font-mono text-[11px] ${over ? "text-destructive" : "text-muted-foreground"}`}>
          {page.caption.length}/{ZINE_LIMITS.caption}
        </p>
      </div>
    </section>
  );
}
