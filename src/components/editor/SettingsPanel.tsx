"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Copy, Replace, Trash2 } from "lucide-react";
import type { BoardAsset } from "@/components/board/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { labelClass, textareaClass } from "./editor-sheets";
import { EditorTabs, panelId, tabId } from "./EditorTabs";
import { PdfExport } from "./PdfExport";
import { ZineCommentsToggle } from "./ZineCommentsToggle";
import { ZineDiscoverToggle } from "./ZineDiscoverToggle";
import { ZineAccessPanel } from "./ZineAccessPanel";
import { ZineBoardPicker } from "./ZineBoardPicker";
import { ZINE_LIMITS, type EditorPage } from "./editor-state";
import type { ZineEditorProps, ZineEditorState } from "./useZineEditor";

export type SettingsTab = "page" | "zine" | "share";
const TABS = [
  { key: "page", label: "Page" },
  { key: "zine", label: "Zine" },
  { key: "share", label: "Share" },
] as const;

const card = "rounded-card border border-border p-4";

/** The camera and its settings, make first: "FUJIFILM X100V · f/2 · ISO 400". */
function cameraDetails(asset: BoardAsset): string {
  const exif = asset.exif;
  const make = exif?.cameraMake?.trim();
  const model = exif?.cameraModel?.trim();
  const camera = model && make && !model.toLowerCase().startsWith(make.toLowerCase()) ? `${make} ${model}` : (model ?? make);
  const iso = exif?.iso !== null && exif?.iso !== undefined && String(exif.iso).trim() ? `ISO ${exif.iso}` : null;
  return [camera, exif?.focalLength, exif?.aperture, exif?.shutterSpeed, iso].filter(Boolean).join(" · ") || "No camera details";
}

/**
 * The editor's right-hand panel (DIG-130). Page: the selected page's flip card, order, photo, and
 * removal. Zine: title, description, board, and web address. Share: the link, the PDF, Unpublish,
 * who can read it, and Delete.
 */
export function SettingsPanel({
  base,
  tab,
  onTab,
  props,
  state,
  page,
  index,
  count,
  asset,
  label,
  onFlip,
  onMove,
  onReplace,
  onRemove,
  onDelete,
}: {
  base: string;
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
  props: ZineEditorProps;
  state: ZineEditorState;
  page: EditorPage | null;
  index: number;
  count: number;
  asset: BoardAsset | undefined;
  label: string;
  onFlip: (on: boolean) => void;
  onMove: (to: number) => void;
  onReplace: () => void;
  onRemove: () => void;
  onDelete: () => void;
}) {
  const { zine, ownerPublicId, board, boards, tier, pdfSettings = null } = props;
  const access = props.access ?? { visibility: "public" as const, hasAccessCode: false };
  const { saved, draft, dirty, published, slugLocked, busy, edit, unpublish, preview } = state;
  const router = useRouter();
  const id = useId();
  const [copied, setCopied] = useState("");
  const path = publicZinePath(ownerPublicId, saved.slug);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied("Link copied.");
    } catch {
      setCopied("Could not copy. Select the link and copy it instead.");
    }
  }

  return (
    <aside aria-label="Settings" className="flex min-h-0 flex-col gap-4">
      <EditorTabs base={base} label="Settings" tabs={TABS} value={tab} onChange={onTab} />

      {tab === "page" ? (
        <div role="tabpanel" id={panelId(base, "page")} aria-labelledby={tabId(base, "page")} className="stack-y-4">
          {page ? (
            <>
              <div>
                <h2 className="truncate font-serif text-xl leading-tight text-foreground">{label}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">{asset ? cameraDetails(asset) : "Photo unavailable"}</p>
              </div>

              <div className={card}>
                <div className="flex items-center justify-between gap-3">
                  <span id={`${id}-flip`} className="text-sm font-semibold text-foreground">
                    Flip card
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={page.flipEnabled}
                    aria-labelledby={`${id}-flip`}
                    aria-describedby={`${id}-flip-help`}
                    onClick={() => onFlip(!page.flipEnabled)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-pill border transition-colors duration-150 ease-paper-quick touch-target ${
                      page.flipEnabled ? "border-primary bg-primary" : "border-input bg-muted"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block size-5 rounded-full bg-background transition-transform duration-150 ease-paper-quick motion-reduce:transition-none ${
                        page.flipEnabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
                <p id={`${id}-flip-help`} className="mt-1 text-xs text-muted-foreground">
                  Readers tap the photo to see its back.
                </p>
                {page.flipEnabled ? (
                  <p className="mt-2 text-sm text-foreground">
                    The back shows {asset?.kind === "recipe" && asset.recipe ? "the recipe" : "the camera settings"}.
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" disabled={index === 0} onClick={() => onMove(index - 1)}>
                  <ArrowUp aria-hidden="true" />
                  Move earlier
                </Button>
                <Button variant="secondary" size="sm" disabled={index >= count - 1} onClick={() => onMove(index + 1)}>
                  <ArrowDown aria-hidden="true" />
                  Move later
                </Button>
              </div>
              <Button variant="secondary" size="sm" className="w-full" onClick={onReplace}>
                <Replace aria-hidden="true" />
                Replace photo…
              </Button>
              <Button variant="ghost" size="sm" className="w-full text-destructive" onClick={onRemove}>
                <Trash2 aria-hidden="true" />
                Remove this page
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Add a page to edit it here.</p>
          )}
        </div>
      ) : null}

      {tab === "zine" ? (
        <div role="tabpanel" id={panelId(base, "zine")} aria-labelledby={tabId(base, "zine")} className="stack-y-4">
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
              aria-describedby={`${id}-description-help`}
              onChange={(e) => edit({ description: e.target.value })}
              className={textareaClass}
            />
            <p id={`${id}-description-help`} className="mt-1 text-xs text-muted-foreground">
              Shown when the zine is shared. Optional.
            </p>
          </div>
          <ZineBoardPicker zineId={zine.id} boardId={board.id} boards={boards} canChange={saved.pages.length === 0 && draft.pages.length === 0} />
          <div>
            <label htmlFor={`${id}-slug`} className={labelClass}>
              Web address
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
              {slugLocked ? "The address is locked because this zine has been published." : "Letters, numbers, and dashes. It cannot change after you publish."}
            </p>
          </div>
        </div>
      ) : null}

      {tab === "share" ? (
        <div role="tabpanel" id={panelId(base, "share")} aria-labelledby={tabId(base, "share")} className="stack-y-4">
          <section aria-labelledby={`${id}-status`} className={card}>
            <h2 id={`${id}-status`} className="font-serif text-lg leading-tight text-foreground">
              {published ? "Live at your link" : "Not published yet"}
            </h2>
            {published ? (
              <>
                <Link href={path} target="_blank" rel="noopener" className="mt-1 block truncate font-mono text-xs text-primary underline-offset-4 hover:underline">
                  {path}
                </Link>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => void copy()}>
                  <Copy aria-hidden="true" />
                  Copy link
                </Button>
                <p aria-live="polite" className="mt-1 text-xs text-muted-foreground">
                  {copied}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">Edits stay on this screen until you press Update zine.</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Nothing is public until you publish. Then readers get a link and you get a PDF.</p>
            )}
          </section>

          {published ? (
            <section aria-labelledby={`${id}-pdf`} className={card}>
              <h2 id={`${id}-pdf`} className="mb-2 font-serif text-lg leading-tight text-foreground">
                PDF
              </h2>
              <PdfExport zineId={zine.id} slug={saved.slug} tier={tier} dirty={dirty} settings={pdfSettings} preview={preview} onStyled={() => router.refresh()} />
            </section>
          ) : null}

          <ZineAccessPanel zineId={zine.id} initial={access} />
          <ZineCommentsToggle zineId={zine.id} initial={props.commentsEnabled ?? true} />
          <ZineDiscoverToggle zineId={zine.id} initial={props.inDiscover ?? true} />

          <div className="stack-y-2 border-t border-border pt-4">
            {published ? (
              <Button variant="secondary" size="sm" className="w-full" onClick={() => void unpublish()} disabled={busy !== null} aria-busy={busy === "unpublish"}>
                {busy === "unpublish" ? "Unpublishing…" : "Unpublish"}
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" className="w-full text-destructive" onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              Delete zine…
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
