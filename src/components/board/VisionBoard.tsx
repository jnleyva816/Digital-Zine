"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ImagePlus, Upload } from "lucide-react";
import { GRID_LAYOUTS, type BoardNote, type BoardViewPrefs, type GridLayout, type Placement } from "@/lib/board/board-layout";
import { BoardStrip, type StripCardLook } from "./BoardStrip";
import { AssetEditors } from "./AssetEditors";
import { BoardBar } from "./BoardBar";
import { FreeformBoard } from "./FreeformBoard";
import { assetLabel } from "./board-utils";
import { StorageMeter } from "./StorageMeter";
import type { SavedRecipe } from "@/lib/fuji/recipe-library";
import { LoadMore } from "./LoadMore";
import { MobileCard } from "./MobileCard";
import { MobileStrip, type MobileStripLook } from "./MobileStrip";
import { PhotoSheet } from "./PhotoSheet";
import { PhotoCard } from "./PhotoCard";
import { UploadDropzone } from "./UploadDropzone";
import { UploadList } from "./UploadList";
import { useAssetActions } from "./useAssetActions";
import { useBoardLayout } from "./useBoardLayout";
import { useBoardPaging } from "./useBoardPaging";
import { useMasonry } from "./useMasonry";
import { useBoardReorder } from "./useBoardReorder";
import { GRID_LAYOUT_NAMES, useBoardView } from "./useBoardView";
import { useLongPressReorder } from "./useLongPressReorder";
import { useProcessingPoll } from "./useProcessingPoll";
import { useUploadQueue } from "./useUploadQueue";
import { ACCEPTED_IMAGE_TYPES, readApiError, type BoardAsset } from "./types";

export interface VisionBoardProps {
  /** The board on screen (DIG-25). Uploads land here. */
  boardId: string;
  boardName?: string;
  /** The views this board was last seen in (DIG-86). */
  viewPrefs?: BoardViewPrefs;
  /** The free-form layout (DIG-87), and the placed photos that are not on the first page. */
  initialPlacements?: Placement[];
  /** The free-form board's sticky notes (DIG-89). */
  initialNotes?: BoardNote[];
  placedAssets?: BoardAsset[];
  initialAssets: BoardAsset[];
  /** The creator's other boards, for moving photos. */
  otherBoards: { id: string; name: string }[];
  /** Bytes stored in the account outside `initialAssets`; storage is one quota for the account. */
  otherBoardsBytes: number;
  /** Cursor for the next page of this board's photos, or null when all are loaded (DIG-29). */
  initialCursor?: string | null;
  /** How many photos the board holds in all. */
  initialTotal?: number;
  /** Titles of the zines whose pages use each photo, by photo id. */
  usedIn: Record<string, string[]>;
  /** How many of the whole board's photos each filter holds (DIG-93). Without it, the loaded ones are counted. */
  filterCounts?: Record<"recipes" | "unused", number>;
  /** The creator's recipe library (DIG-24). */
  savedRecipes?: SavedRecipe[];
}

const FILTERS = [
  { show: "all", label: "All", none: "" },
  { show: "recipes", label: "Recipes", none: "No photos with a recipe on this board." },
  { show: "unused", label: "Not in a zine", none: "Every photo on this board is in a zine." },
] as const;
const focusRing = "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500";
type Show = (typeof FILTERS)[number]["show"];

/**
 * The Vision Board: its bar, its views, uploads, and each photo's actions. Uploading, paging, the
 * processing poll, and reordering live in their own hooks, and each card in PhotoCard (DIG-47).
 */
export function VisionBoard({
  boardId,
  boardName: initialName = "Vision Board",
  viewPrefs = {},
  initialPlacements = [],
  initialNotes = [],
  placedAssets = [],
  initialAssets,
  otherBoards,
  otherBoardsBytes,
  usedIn,
  filterCounts,
  savedRecipes: initialSavedRecipes = [],
  initialCursor = null,
  initialTotal,
}: VisionBoardProps) {
  const [assets, setAssets] = useState<BoardAsset[]>(initialAssets);
  /** Placed photos, and ones picked from the tray, that the paged list has not reached yet. */
  const [extras, setExtras] = useState<BoardAsset[]>(placedAssets);
  const [boardName, setBoardName] = useState(initialName);
  const [show, setShow] = useState<Show>("all");
  const [sheetId, setSheetId] = useState<string | null>(null);
  const layout = useBoardLayout(boardId, initialPlacements, initialNotes, () => setBoardError("This board was changed somewhere else, so its layout was reloaded."));
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const [elsewhereBytes, setElsewhereBytes] = useState(otherBoardsBytes);
  const [announcement, setAnnouncement] = useState("");
  const [boardError, setBoardError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const usedBytes = elsewhereBytes + assets.reduce((sum, a) => sum + a.sizeBytes, 0);

  const byId = useMemo(() => new Map([...extras, ...assets].map((a) => [a.id, a])), [extras, assets]);
  const findAsset = useCallback((id: string) => byId.get(id), [byId]);

  /** Changes a photo wherever the board keeps it. */
  function updateAsset(id: string, change: (asset: BoardAsset) => BoardAsset) {
    const apply = (list: BoardAsset[]) => list.map((a) => (a.id === id ? change(a) : a));
    setAssets(apply);
    setExtras(apply);
  }

  function dropAsset(id: string) {
    setAssets((prev) => prev.filter((a) => a.id !== id));
    setExtras((prev) => prev.filter((a) => a.id !== id));
    layout.forget(id);
  }

  const actions = useAssetActions({
    initialSavedRecipes,
    otherBoards,
    findAsset,
    updateAsset,
    dropAsset,
    onRemoved: (asset, movedAway) => {
      setTotal((t) => Math.max(0, t - 1));
      // A moved photo still counts against the account's storage.
      if (movedAway) setElsewhereBytes((bytes) => bytes + asset.sizeBytes);
    },
    announce: setAnnouncement,
    setError: setBoardError,
  });
  const { busyId, setPhotoEditId, setEditingId } = actions;

  const { wide, compact, mouse, view, gridLayout, startAt, chooseView, chooseLayout } = useBoardView({
    boardId,
    viewPrefs,
    order: () => assets.map((a) => a.id),
    announce: setAnnouncement,
  });

  async function renameBoard(name: string): Promise<string | null> {
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) return await readApiError(res, "Could not rename the board.");
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
    setBoardName(name);
    setAnnouncement(`Board renamed to ${name}.`);
    return null;
  }

  const { cursor, total, setTotal, loadingMore, loadMoreError, loadMore, sentinelRef } = useBoardPaging({
    boardId,
    initialCursor,
    initialTotal: initialTotal ?? initialAssets.length,
    loadedIds: () => new Set(assetsRef.current.map((a) => a.id)),
    onPage: (added) => {
      setAssets((prev) => [...prev, ...added.filter((a) => !prev.some((p) => p.id === a.id))]);
      setUnloaded((left) => ({
        recipes: Math.max(0, left.recipes - countLoaded(added, "recipes")),
        unused: Math.max(0, left.unused - countLoaded(added, "unused")),
      }));
      // These photos' bytes were counted as "elsewhere" until now.
      setElsewhereBytes((bytes) => Math.max(0, bytes - added.reduce((sum, a) => sum + a.sizeBytes, 0)));
    },
  });

  // The strip shows the whole board, so it loads the rest of it page by page.
  useEffect(() => {
    if (view === "strip" && cursor && !loadingMore && !loadMoreError) void loadMore();
  }, [view, cursor, loadingMore, loadMoreError, loadMore]);

  // A filter looks through the whole board.
  useEffect(() => {
    if (compact && view === "grid" && show !== "all" && cursor && !loadingMore && !loadMoreError) void loadMore();
  }, [compact, view, show, cursor, loadingMore, loadMoreError, loadMore]);

  const inFilter = (a: BoardAsset, filter: Show) => filter === "all" || (filter === "recipes" ? a.kind === "recipe" : !usedIn[a.id]);
  const countLoaded = (list: BoardAsset[], filter: Show) => list.filter((a) => inFilter(a, filter)).length;
  /** Photos in each filter that the paged list has not reached yet. */
  const [unloaded, setUnloaded] = useState(() => ({
    recipes: Math.max(0, (filterCounts?.recipes ?? 0) - countLoaded(initialAssets, "recipes")),
    unused: Math.max(0, (filterCounts?.unused ?? 0) - countLoaded(initialAssets, "unused")),
  }));
  const filterCount = (filter: Show) => (filter === "all" ? total : countLoaded(assets, filter) + (cursor ? unloaded[filter] : 0));

  useProcessingPoll(boardId, assets, setAssets);

  const { uploads, isUploading, enqueue, dismiss } = useUploadQueue({
    boardId,
    usedBytes,
    onUploaded: (asset, foundRecipe) => {
      setAssets((prev) => [...prev, asset]);
      setTotal((t) => t + 1);
      if (foundRecipe) actions.rememberFound(asset.id, foundRecipe);
    },
    onFinished: setAnnouncement,
  });

  const masonry = useMasonry(view === "grid" && !compact && gridLayout === "masonry", assets);

  // The grid is as tall as the board, so the page scrolls to the photo, once the cards have their
  // places. The other views open at it themselves.
  const gridPlaced = view === "grid" && (compact || gridLayout !== "masonry" || masonry.listStyle !== undefined);
  const scrolledTo = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (view !== "grid") scrolledTo.current = null;
    if (!gridPlaced || !startAt || scrolledTo.current === startAt) return;
    scrolledTo.current = startAt;
    document.querySelector(`li[data-asset-id="${CSS.escape(startAt)}"]`)?.scrollIntoView?.({ block: "center" });
  }, [view, gridPlaced, startAt]);

  function gridColumns() {
    if ((gridLayout === "masonry" && !compact) || !masonry.list) return masonry.columns;
    return getComputedStyle(masonry.list).gridTemplateColumns.split(" ").length;
  }

  const reorder = useBoardReorder({ assets, setAssets, onAnnounce: setAnnouncement, onError: setBoardError });

  const stopDrag = () => {
    reorder.setDrag(null);
    reorder.setDrop(null);
  };
  const canReorder = show === "all" || view === "strip";
  const longPressRef = useLongPressReorder({
    enabled: compact && canReorder && busyId === null,
    axis: view === "strip" ? "x" : "y",
    onLift: (id) => {
      reorder.setDrag(id);
      const at = assetsRef.current.findIndex((a) => a.id === id);
      if (at >= 0) setAnnouncement(`${assetLabel(assetsRef.current[at], at)} picked up.`);
    },
    onOver: (id, after) => {
      const at = assetsRef.current.findIndex((a) => a.id === id);
      const gap = after ? at + 1 : at;
      if (at >= 0 && reorder.currentDropIndex() !== gap) reorder.setDrop(gap);
    },
    onDrop: reorder.handleDrop,
    onCancel: stopDrag,
  });
  const listRef = useCallback(
    (el: HTMLOListElement | null) => {
      masonry.listRef(el);
      longPressRef(el);
    },
    [masonry.listRef, longPressRef]
  );

  // A card moved from the keyboard stays on screen.
  const heldAt = reorder.heldId ? assets.findIndex((a) => a.id === reorder.heldId) : -1;
  useEffect(() => {
    if (heldAt >= 0) document.activeElement?.scrollIntoView?.({ block: "nearest" });
  }, [heldAt]);

  const problem = boardError ? (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
      <span>{boardError}</span>
      <button type="button" onClick={() => setBoardError(null)} className="shrink-0 text-xs font-medium underline underline-offset-2">
        Dismiss
      </button>
    </div>
  ) : null;

  function dragOverSide(index: number, after: boolean) {
    if (!reorder.isDragging()) return false;
    const gap = after ? index + 1 : index;
    if (reorder.currentDropIndex() !== gap) reorder.setDrop(gap);
    return true;
  }

  function renderCard(asset: BoardAsset, index: number, layout: GridLayout | "strip", look: Partial<StripCardLook & MobileStripLook>) {
    const label = assetLabel(asset, index);
    const { dragId, dropIndex } = reorder;
    const showDropBefore = dragId !== null && dropIndex === index;
    const showDropAfter = dragId !== null && dropIndex === assets.length && index === assets.length - 1;
    const busy = busyId === asset.id;
    if (compact)
      return (
        <MobileCard
          key={asset.id}
          asset={asset}
          index={index}
          count={assets.length}
          label={label}
          layout={layout === "strip" ? "strip" : "grid"}
          {...look}
          held={reorder.heldId === asset.id}
          onToggleHeld={() => {
            if (!canReorder) setAnnouncement("Show all photos to change the order.");
            else if (reorder.heldId === asset.id) reorder.dropHeld();
            else reorder.pickUp(index);
          }}
          onCancelHeld={reorder.cancelHeld}
          onHoldAt={reorder.holdAt}
          columns={layout === "strip" ? () => 0 : gridColumns}
          keysHintId={`${inputId}-keys`}
          lifted={dragId === asset.id}
          dropSide={showDropBefore ? "before" : showDropAfter ? "after" : null}
          draggable={mouse && canReorder && !busy}
          onDragStart={() => reorder.setDrag(asset.id)}
          onDragEnd={stopDrag}
          onDragOverSide={(after) => dragOverSide(index, after)}
          hasFoundRecipe={actions.hasFoundRecipe(asset)}
          onMore={() => setSheetId(asset.id)}
          onRetryProcessing={() => void actions.retryProcessing(asset)}
        />
      );
    return (
      <PhotoCard
        key={asset.id}
        asset={asset}
        index={index}
        count={assets.length}
        label={label}
        dragging={dragId === asset.id}
        dropSide={showDropBefore ? "before" : showDropAfter ? "after" : null}
        layout={layout}
        {...look}
        held={reorder.heldId === asset.id}
        onToggleHeld={() => (reorder.heldId === asset.id ? reorder.dropHeld() : reorder.pickUp(index))}
        onCancelHeld={reorder.cancelHeld}
        onHoldAt={reorder.holdAt}
        columns={layout === "strip" ? () => 0 : gridColumns}
        keysHintId={`${inputId}-keys`}
        draggable={!busy}
        onDragStart={() => reorder.setDrag(asset.id)}
        onDragEnd={stopDrag}
        onDragOverSide={(after) => dragOverSide(index, after)}
        onMoveBy={(delta) => reorder.moveBy(index, delta)}
        confirmingDelete={actions.confirmDeleteId === asset.id}
        deleting={busy}
        onAskDelete={() => actions.setConfirmDeleteId(asset.id)}
        onCancelDelete={() => actions.setConfirmDeleteId(null)}
        onDelete={() => void actions.deleteAsset(asset, index)}
        onRetryProcessing={() => void actions.retryProcessing(asset)}
        onEditPhoto={() => setPhotoEditId(asset.id)}
        onEditRecipe={() => setEditingId(asset.id)}
        hasFoundRecipe={actions.hasFoundRecipe(asset)}
        naming={actions.namingId === asset.id}
        onToggleNaming={() => {
          actions.setMovingId(null);
          actions.setNamingId(actions.namingId === asset.id ? null : asset.id);
        }}
        onSaveName={(name) => actions.saveName(asset, name)}
        otherBoards={otherBoards}
        moving={actions.movingId === asset.id}
        onToggleMoving={() => {
          actions.setNamingId(null);
          actions.setMovingId(actions.movingId === asset.id ? null : asset.id);
        }}
        onMoveToBoard={(targetId) => actions.moveAsset(asset, index, targetId)}
        usedIn={usedIn[asset.id] ?? []}
      />
    );
  }

  const dropZone = {
    onDragOver: (e: React.DragEvent) => {
      if (reorder.isDragging()) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      if (!reorder.isDragging()) return;
      e.preventDefault();
      reorder.handleDrop();
    },
  };

  const emptyBoard = (
    <div className="rounded-2xl border border-paper-300 bg-white px-6 py-14 text-center">
      <h2 className="font-serif text-xl font-bold text-ink-900">Your board is empty</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-ink-500">
        Add photos to start collecting ideas. Nothing on the board is public until you publish a zine.
      </p>
      {compact && view === "grid" ? null : (
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-ink-900 px-5 py-2.5 text-sm font-semibold text-paper-50 shadow-xs transition hover:bg-ink-800"
      >
        <ImagePlus className="h-4 w-4" aria-hidden="true" />
        Add photos
      </button>
      )}
    </div>
  );
  const sheetIndex = assets.findIndex((a) => a.id === sheetId);
  const sheetAsset = sheetIndex >= 0 ? assets[sheetIndex] : null;
  // Above the navigation, where it is seen however far the page has scrolled.
  const floating =
    compact && (view === "grid" || problem) ? (
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 stack-y-2 px-4 pb-3 *:pointer-events-auto">
        {problem}
        {view === "grid" ? (
          <div role="group" aria-label="Board actions" className="mx-auto flex max-w-xl gap-2">
            <button type="button" onClick={() => fileInputRef.current?.click()} className={`flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-ink-900 text-[15px] font-semibold text-paper-50 shadow-lg ${focusRing}`}>
              <Upload className="h-[18px] w-[18px]" aria-hidden="true" />
              Add photos
            </button>
            <Link href={`/editor?board=${encodeURIComponent(boardId)}`} className={`flex min-h-[50px] items-center rounded-[14px] border border-paper-300 bg-paper-50 px-4 text-[15px] font-semibold text-ink-900 shadow-lg ${focusRing}`}>
              Make a zine
            </Link>
          </div>
        ) : null}
      </div>
    ) : null;
  const picker = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      hidden
      accept={ACCEPTED_IMAGE_TYPES.join(",")}
      onChange={(e) => {
        if (e.target.files) enqueue(e.target.files);
        e.target.value = "";
      }}
    />
  );
  const filtered = assets.map((asset, index) => ({ asset, index })).filter(({ asset }) => inFilter(asset, show));

  return (
    <>
      <p id={`${inputId}-keys`} className="hidden">
        Press Space to pick up, arrow keys to move, Space to drop, Escape to cancel.
      </p>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <BoardBar
        boardId={boardId}
        name={boardName}
        total={total}
        view={view}
        views={wide ? ["free", "grid", "strip"] : ["grid", "strip"]}
        onView={chooseView}
        onRename={renameBoard}
        onUpload={() => fileInputRef.current?.click()}
      />

      {view === "free" ? (
        <>
          {uploads.length > 0 || problem ? (
            <div className="stack-y-3 border-b border-paper-300 bg-paper-50 px-6 py-3">
              <UploadList uploads={uploads} onDismiss={dismiss} />
              {problem}
            </div>
          ) : null}
          <FreeformBoard
            boardId={boardId}
            assets={assets}
            findAsset={findAsset}
            layout={layout}
            trayRevision={`${total}:${assets.filter((a) => a.status === "ready").length}:${layout.savedCount}`}
            startAt={startAt}
            fileInputRef={fileInputRef}
            onFiles={enqueue}
            onKnown={(asset) => setExtras((prev) => (prev.some((a) => a.id === asset.id) ? prev : [...prev, asset]))}
            onEditPhoto={setPhotoEditId}
            onEditRecipe={setEditingId}
            onAnnounce={setAnnouncement}
          />
        </>
      ) : null}

      {view === "strip" ? (
        <>
          {picker}
          {uploads.length > 0 || (problem && !compact) ? (
            <div className="stack-y-3 border-b border-paper-300 bg-paper-50 px-6 py-3">
              <UploadList uploads={uploads} onDismiss={dismiss} />
              {problem}
            </div>
          ) : null}
          {assets.length === 0 ? (
            isUploading ? null : <div className="px-4 py-5 sm:px-7">{emptyBoard}</div>
          ) : compact ? (
            <MobileStrip
              assets={assets}
              total={total}
              startAt={startAt}
              keepIds={[reorder.heldId, reorder.dragId]}
              listRef={listRef}
              loadError={loadMoreError}
              onRetryLoad={() => void loadMore()}
              {...dropZone}
              renderCard={(asset, index, look) => renderCard(asset, index, "strip", look)}
            />
          ) : (
            <BoardStrip
              assets={assets}
              total={total}
              startAt={startAt}
              heldId={reorder.heldId}
              keysHintId={`${inputId}-keys`}
              loadError={loadMoreError}
              onRetryLoad={() => void loadMore()}
              {...dropZone}
              renderCard={(asset, index, look) => renderCard(asset, index, "strip", look)}
            />
          )}
        </>
      ) : null}

      {view === "grid" && compact ? (
        <div className="stack-y-4 px-4 pb-24 pt-3">
          {picker}
          {uploads.length > 0 ? (
            <div className="[&_button]:min-h-11 [&_button]:min-w-11">
              <UploadList uploads={uploads} onDismiss={dismiss} />
            </div>
          ) : null}
          {assets.length === 0 && !isUploading ? (
            emptyBoard
          ) : (
            <>
              <div role="group" aria-label="Show" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 scrollbar-none">
                {FILTERS.map((f) => (
                  <button
                    key={f.show}
                    type="button"
                    aria-pressed={show === f.show}
                    onClick={() => setShow(f.show)}
                    className={`min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] ${focusRing} ${show === f.show ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-900"}`}
                  >
                    {f.label} {filterCount(f.show).toLocaleString("en-US")}
                  </button>
                ))}
              </div>
              {filtered.length === 0 && !cursor ? <p className="py-6 text-center text-sm text-ink-700">{FILTERS.find((f) => f.show === show)?.none}</p> : null}
              <ol ref={listRef} aria-label="Vision Board photos" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" {...dropZone}>
                {filtered.map(({ asset, index }) => renderCard(asset, index, "even", {}))}
              </ol>
              {cursor ? <LoadMore sentinelRef={sentinelRef} loading={loadingMore} error={loadMoreError} onLoadMore={() => void loadMore()} /> : null}
            </>
          )}
          <StorageMeter usedBytes={usedBytes} />
        </div>
      ) : null}

      {view === "grid" && !compact ? (
      <div className="stack-y-5 px-4 py-5 sm:px-7">

      <div className="grid items-center gap-4 lg:grid-cols-[1fr_18rem]">
        <UploadDropzone inputId={inputId} fileInputRef={fileInputRef} onFiles={enqueue} isReordering={reorder.isDragging} />
        <StorageMeter usedBytes={usedBytes} />
      </div>

      <UploadList uploads={uploads} onDismiss={dismiss} />

      {problem}

      {assets.length === 0 && !isUploading ? (
        emptyBoard
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div role="group" aria-label="Grid layout" className="flex gap-1.5">
              {GRID_LAYOUTS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={gridLayout === l}
                  onClick={() => chooseLayout(l)}
                  className={`min-h-[34px] rounded-full border px-3.5 text-[13px] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500 ${gridLayout === l ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-900"}`}
                >
                  {GRID_LAYOUT_NAMES[l]}
                </button>
              ))}
            </div>
            <p className="text-[13px] text-ink-500">
              {assets.length < total ? <span>{`Showing ${assets.length} of ${total.toLocaleString("en-US")} photos. `}</span> : null}
              <span>Drag cards to change the order. The order is the zine&apos;s starting order.</span>
            </p>
          </div>
          <ol
            ref={masonry.listRef}
            aria-label="Vision Board photos"
            data-layout={gridLayout}
            style={masonry.listStyle}
            className={`grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 ${gridLayout === "feature" ? "auto-rows-[minmax(248px,auto)]" : ""}`}
            {...dropZone}
          >
            {assets.map((asset, index) => renderCard(asset, index, gridLayout, { style: masonry.cardStyle(index) }))}
          </ol>
          {cursor ? (
            <LoadMore sentinelRef={sentinelRef} loading={loadingMore} error={loadMoreError} onLoadMore={() => void loadMore()} />
          ) : null}
        </>
      )}

      </div>
      ) : null}

      {floating}

      {compact && sheetAsset ? (
        <PhotoSheet
          key={sheetAsset.id}
          asset={sheetAsset}
          label={assetLabel(sheetAsset, sheetIndex)}
          index={sheetIndex}
          count={assets.length}
          canReorder={canReorder}
          hasFoundRecipe={actions.hasFoundRecipe(sheetAsset)}
          otherBoards={otherBoards}
          usedIn={usedIn[sheetAsset.id] ?? []}
          deleting={busyId === sheetAsset.id}
          onClose={() => setSheetId(null)}
          onEditPhoto={() => setPhotoEditId(sheetAsset.id)}
          onEditRecipe={() => setEditingId(sheetAsset.id)}
          onMoveBy={(delta) => reorder.moveBy(sheetIndex, delta)}
          onSaveName={(name) => actions.saveName(sheetAsset, name)}
          onMoveToBoard={(id) => actions.moveAsset(sheetAsset, sheetIndex, id)}
          onDelete={() => actions.deleteAsset(sheetAsset, sheetIndex)}
        />
      ) : null}

      <AssetEditors assets={assets} findAsset={findAsset} usedIn={usedIn} actions={actions} />
    </>
  );
}
