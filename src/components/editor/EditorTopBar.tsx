"use client";

import { useId } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ZINE_LIMITS } from "./editor-state";
import type { ZineEditorState } from "./useZineEditor";

/**
 * The desktop editor's bar (DIG-129): "Zines /" back to the list, the title edited in place, the
 * Draft or Published chip; the save status; and Preview with the one main button. Saving stays
 * explicit (decision 0030): a draft has Save and Publish, a published zine has Update zine, which
 * saves straight to the live zine.
 */
export function EditorTopBar({
  state,
  previewing,
  onTogglePreview,
  onPublish,
}: {
  state: ZineEditorState;
  previewing: boolean;
  onTogglePreview: () => void;
  onPublish: () => void;
}) {
  const { draft, dirty, published, busy, status, publishable, edit, save } = state;
  const id = useId();
  const saving = busy === "save" || busy === "publish";
  const statusText = saving ? "Saving…" : dirty ? "Unsaved changes" : status === "Unpublished" ? "Unpublished" : "Saved";

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border pb-3">
      {/* The page's heading is the saved title; the field next to it edits the draft. */}
      <h1 className="sr-only">{state.saved.title}</h1>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Link href="/editor" className="shrink-0 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          Zines
        </Link>
        <span aria-hidden="true" className="text-muted-foreground">
          /
        </span>
        <input
          aria-label="Zine title"
          value={draft.title}
          maxLength={ZINE_LIMITS.title + 10}
          onChange={(e) => edit({ title: e.target.value })}
          className="h-10 min-w-0 flex-1 truncate rounded-control border border-transparent bg-transparent px-2 font-serif text-2xl leading-tight text-foreground hover:border-input focus:border-input"
        />
        <span
          className={`shrink-0 rounded-pill px-2.5 py-1 font-mono text-[11px] ${
            published ? "bg-primary text-primary-foreground" : "border border-border text-foreground"
          }`}
        >
          {published ? "Published" : "Draft"}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <p role="status" aria-live="polite" className={`text-sm ${dirty ? "text-primary" : "text-muted-foreground"}`}>
          {statusText}
        </p>
        {/* Autosave and undo arrive with DIG-62; until then a draft is saved by hand. */}
        {dirty && !published ? (
          <Button variant="secondary" size="sm" onClick={() => void save()} disabled={busy !== null} aria-busy={busy === "save"}>
            Save
          </Button>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" aria-pressed={previewing} onClick={onTogglePreview}>
          <Eye aria-hidden="true" />
          Preview
        </Button>
        {published ? (
          <Button size="sm" onClick={() => void save()} disabled={!dirty || busy !== null} aria-busy={busy === "save"}>
            {busy === "save" ? "Updating…" : "Update zine"}
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              onClick={onPublish}
              disabled={!publishable || busy !== null}
              aria-busy={busy === "publish"}
              aria-describedby={publishable ? undefined : `${id}-publish-hint`}
            >
              {busy === "publish" ? "Publishing…" : "Publish"}
            </Button>
            {publishable ? null : (
              <span id={`${id}-publish-hint`} className="sr-only">
                Add a page to publish.
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
