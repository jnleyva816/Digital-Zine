import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { EditorSheet, labelClass, textareaClass } from "./editor-sheets";
import { PdfExport } from "./PdfExport";
import { ZineCommentsToggle } from "./ZineCommentsToggle";
import { ZineDiscoverToggle } from "./ZineDiscoverToggle";
import { ZineAccessPanel } from "./ZineAccessPanel";
import { ZineBoardPicker } from "./ZineBoardPicker";
import { ZINE_LIMITS } from "./editor-state";
import type { ZineEditorProps, ZineEditorState } from "./useZineEditor";

/**
 * The phone editor's settings sheet (DIG-160, split out in DIG-155). The Zine tab has the title, the
 * description, the URL, the board, and Delete; the Share tab has the public page, the PDF, Unpublish, and
 * who can read the zine. It opens on the Zine tab.
 */
export function ZineSettingsSheet({
  open,
  onClose,
  onDelete,
  props,
  state,
}: {
  open: boolean;
  onClose: () => void;
  /** Close the sheet and ask to delete the zine. */
  onDelete: () => void;
  props: ZineEditorProps;
  state: ZineEditorState;
}) {
  const { zine, ownerPublicId, board, boards, tier, pdfSettings = null } = props;
  const access = props.access ?? { visibility: "public" as const, hasAccessCode: false };
  const { saved, draft, dirty, published, slugLocked, busy, edit, unpublish, preview } = state;
  const router = useRouter();
  const id = useId();
  const [tab, setTab] = useState<"zine" | "share">("zine");
  // Each opening starts on the Zine tab.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setTab("zine");
  }

  return (
    <EditorSheet open={open} onClose={onClose} title="Zine settings">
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
              onClick={onDelete}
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
          <ZineCommentsToggle zineId={zine.id} initial={props.commentsEnabled ?? true} />
          <ZineDiscoverToggle zineId={zine.id} initial={props.inDiscover ?? true} />
        </div>
      )}
    </EditorSheet>
  );
}
