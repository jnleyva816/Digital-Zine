"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readApiError, toBoardAsset, type BoardAsset } from "@/components/board/types";
import { assetLabel } from "@/components/board/board-utils";
import { BOARD_PAGE_SIZE } from "@/lib/board/board-pages";
import type { PdfSettings } from "@/lib/pdf/pdf-settings";
import type { ZineAccess } from "./ZineAccessPanel";
import type { PreviewZine } from "./PdfPagePreview";
import { canPublish, draftFromZine, isDirty, toSavePayload, validateDraft, type ApiZine, type EditorDraft } from "./editor-state";

export interface EditorZine extends ApiZine {
  id: string;
  published: boolean;
  publishedAt: string | null;
}

export interface ZineEditorProps {
  zine: EditorZine;
  /** The creator's public ID: the first part of the zine's address (DIG-102). */
  ownerPublicId: string;
  /** The board the zine is built from, and all of the creator's boards (DIG-25). */
  board: { id: string; name: string };
  boards: { id: string; name: string }[];
  /** Photos on the zine's board: the ones that can be added as pages. */
  boardAssets: BoardAsset[];
  /** Cursor for the next page of the board's photos, or null when all are loaded (DIG-29). */
  boardCursor?: string | null;
  /** How many photos the board holds in all. */
  boardTotal?: number;
  /** Photos already on pages that have since moved to another board. */
  pageAssets?: BoardAsset[];
  tier: "free" | "pro";
  /** The byline the PDF prints: the creator's display name, never their email address. */
  authorName?: string | null;
  /** How the zine's PDF looks, or null before its first style (DIG-71). */
  pdfSettings?: PdfSettings | null;
  /** Public, or private with a code (DIG-112). */
  access?: ZineAccess;
  /** Whether readers can comment (DIG-114). */
  commentsEnabled?: boolean;
  /** DIG-116: listed in Discover. */
  inDiscover?: boolean;
}

export const LEAVE_MESSAGE = "You have unsaved changes. Leave without saving?";

export const dimsOf = (a: BoardAsset) => (a.width && a.height ? { width: a.width, height: a.height } : null);

/**
 * The editor's state and actions, shared by the desktop and phone layouts (DIG-160):
 * the draft against the last save, explicit save and publish, the board's photos a page at a time,
 * and the warning before leaving with unsaved changes.
 */
export function useZineEditor({
  zine,
  board,
  boardAssets: initialBoardAssets,
  boardCursor = null,
  pageAssets = [],
  authorName = null,
}: ZineEditorProps) {
  const router = useRouter();
  const initial = useMemo(() => draftFromZine(zine), [zine]);
  const [saved, setSaved] = useState<EditorDraft>(initial);
  const [draft, setDraft] = useState<EditorDraft>(initial);
  const [published, setPublished] = useState(zine.published);
  const [publishedAt, setPublishedAt] = useState(zine.publishedAt);
  const [slugLocked, setSlugLocked] = useState(zine.publishedAt !== null);
  const [busy, setBusy] = useState<null | "save" | "publish" | "unpublish">(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const dirty = isDirty(saved, draft);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // The picker loads the board a page at a time (DIG-29).
  const [boardAssets, setBoardAssets] = useState(initialBoardAssets);
  const [cursor, setCursor] = useState(boardCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  useEffect(() => {
    setBoardAssets(initialBoardAssets);
    setCursor(boardCursor);
  }, [initialBoardAssets, boardCursor]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const res = await fetch(
        `/api/assets?boardId=${encodeURIComponent(board.id)}&limit=${BOARD_PAGE_SIZE}&cursor=${encodeURIComponent(cursor)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(await readApiError(res, "Could not load more photos."));
      const page = (await res.json()) as { assets: Parameters<typeof toBoardAsset>[0][]; nextCursor: string | null };
      setBoardAssets((prev) => [...prev, ...page.assets.map(toBoardAsset).filter((a) => !prev.some((p) => p.id === a.id))]);
      setCursor(page.nextCursor);
    } catch (err) {
      setLoadMoreError(err instanceof Error ? err.message : "Could not load more photos.");
    } finally {
      setLoadingMore(false);
    }
  }

  const assetsById = useMemo(
    () => new Map([...boardAssets, ...pageAssets].map((a, i) => [a.id, { asset: a, index: i }])),
    [boardAssets, pageAssets]
  );
  // What the PDF would print: the saved pages whose photos are still there, numbered without gaps.
  const preview = useMemo<PreviewZine>(
    () => ({
      title: saved.title,
      description: saved.description || null,
      authorName,
      publishedAt: publishedAt ?? new Date().toISOString(),
      pages: saved.pages
        .flatMap((page) => {
          const asset = assetsById.get(page.assetId)?.asset;
          return asset ? [{ page, asset }] : [];
        })
        .map(({ page, asset }, i) => ({
          pageNumber: i + 1,
          assetId: asset.id,
          name: asset.name?.trim() || null,
          caption: page.caption.trim(),
          photo: { src: asset.publicUrl, edit: asset.edit, dims: dimsOf(asset) },
          exif: page.flipEnabled ? asset.exif : null,
          recipe: page.flipEnabled ? asset.recipe : null,
        })),
    }),
    [saved, assetsById, authorName, publishedAt]
  );
  const labelFor = (assetId: string) => {
    const entry = assetsById.get(assetId);
    return entry ? assetLabel(entry.asset, entry.index) : "Photo unavailable";
  };

  // Warn before leaving with unsaved changes: full unloads and in-app links.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.("a[href]");
      // New tabs and downloads (such as the PDF export) do not leave the editor.
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      if (!window.confirm(LEAVE_MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  function edit(change: Partial<EditorDraft>) {
    setDraft((prev) => ({ ...prev, ...change }));
    setStatus("");
  }

  async function send(body: unknown): Promise<EditorZine | null> {
    try {
      const res = await fetch(`/api/zines/${encodeURIComponent(zine.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(await readApiError(res, "Could not save the zine."));
        return null;
      }
      return ((await res.json()) as { zine: EditorZine }).zine;
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      return null;
    }
  }

  function applySaved(next: EditorZine) {
    const fresh = draftFromZine(next);
    setSaved(fresh);
    setDraft(fresh);
    setPublished(next.published);
    setPublishedAt(next.publishedAt);
    setSlugLocked(next.publishedAt !== null);
    router.refresh();
  }

  async function save(publish?: boolean) {
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(publish ? "publish" : "save");
    setError(null);
    const next = await send({ ...toSavePayload(draft, { slugLocked }), ...(publish ? { published: true } : {}) });
    setBusy(null);
    if (!next) return;
    applySaved(next);
    setStatus(publish ? "Published. All changes saved" : "All changes saved");
  }

  async function unpublish() {
    setBusy("unpublish");
    setError(null);
    const next = await send({ published: false });
    setBusy(null);
    if (!next) return;
    // Only the status changes; keep any unsaved local edits.
    setPublished(next.published);
    setPublishedAt(next.publishedAt);
    setSlugLocked(next.publishedAt !== null);
    setStatus("Unpublished");
    router.refresh();
  }

  async function deleteZine(): Promise<string | null> {
    try {
      const res = await fetch(`/api/zines/${encodeURIComponent(zine.id)}`, { method: "DELETE" });
      if (!res.ok) return await readApiError(res, "Could not delete the zine.");
      dirtyRef.current = false;
      router.push("/editor");
      router.refresh();
      return null;
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
  }

  return {
    saved,
    draft,
    dirty,
    published,
    slugLocked,
    busy,
    error,
    setError,
    status,
    publishable: canPublish(draft),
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
  };
}

export type ZineEditorState = ReturnType<typeof useZineEditor>;
