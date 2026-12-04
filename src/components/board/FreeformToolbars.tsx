import { Hand, Maximize, MousePointer2, StickyNote as NoteIcon } from "lucide-react";
import { MAX_BOARD_NOTES } from "@/lib/board/board-layout";
import type { BoardViewport, Item } from "@/lib/board/freeform";

const toolButton =
  "inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3 text-[13px] text-ink-900 hover:bg-paper-200 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-vermilion-500 disabled:opacity-40";
const barButton =
  "min-h-9 rounded-lg px-2.5 text-xs text-paper-50 hover:bg-white/15 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-paper-50";

/** The dark bar over the selected photo or note (DIG-87, DIG-89). */
export function SelectionBar({
  kind,
  label,
  look,
  item,
  view,
  size,
  onEdit,
  onEditRecipe,
  onSmaller,
  onLarger,
  onTilt,
  onToFront,
  onToggleLook,
  onTakeOff,
}: {
  kind: "photo" | "note";
  label: string;
  /** A photo's border; notes have none. */
  look?: "print" | "plain";
  item: Item;
  view: BoardViewport;
  size: { width: number; height: number };
  onEdit: () => void;
  onEditRecipe: () => void;
  onSmaller: () => void;
  onLarger: () => void;
  onTilt: () => void;
  onToFront: () => void;
  onToggleLook: () => void;
  onTakeOff: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label={kind === "photo" ? "Selected photo" : "Selected note"}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center gap-0.5 rounded-xl bg-ink-900 p-1 shadow-lg"
      style={{
        left: Math.min(Math.max((item.x + item.width / 2) * view.zoom + view.x, 250), Math.max(250, size.width - 250)),
        top: Math.min(Math.max(item.y * view.zoom + view.y - 62, 8), Math.max(8, size.height - 130)),
      }}
    >
      <span className="max-w-32 truncate px-2 text-xs text-paper-200">{label}</span>
      <button type="button" className={barButton} onClick={onEdit}>Edit</button>
      {kind === "photo" ? <button type="button" className={barButton} onClick={onEditRecipe}>Recipe</button> : null}
      <button type="button" aria-label="Smaller" className={barButton} onClick={onSmaller}>−</button>
      <button type="button" aria-label="Larger" className={barButton} onClick={onLarger}>+</button>
      <button type="button" className={barButton} onClick={onTilt}>Tilt</button>
      <button type="button" className={barButton} onClick={onToFront}>To front</button>
      {kind === "photo" ? (
        <button type="button" className={barButton} onClick={onToggleLook}>
          {look === "print" ? "Plain" : "Print"}
        </button>
      ) : null}
      <button type="button" className={`${barButton} text-[#F6A48A]!`} onClick={onTakeOff}>{kind === "photo" ? "Take off board" : "Delete note"}</button>
    </div>
  );
}

/** Select, pan, note, zoom, fit, tidy, and scatter, along the bottom of the free-form board. */
export function BoardTools({
  tool,
  onTool,
  noteCount,
  onNote,
  zoom,
  onZoomBy,
  onFit,
  empty,
  onTidy,
  onScatter,
}: {
  tool: "select" | "pan";
  onTool: (tool: "select" | "pan") => void;
  noteCount: number;
  onNote: () => void;
  zoom: number;
  onZoomBy: (step: number) => void;
  onFit: () => void;
  empty: boolean;
  onTidy: () => void;
  onScatter: () => void;
}) {
  const full = noteCount >= MAX_BOARD_NOTES;
  return (
    <div className="absolute inset-x-0 bottom-4 flex justify-center px-4" style={{ pointerEvents: "none" }}>
      <div role="toolbar" aria-label="Board tools" onPointerDown={(e) => e.stopPropagation()} className="flex flex-wrap items-center gap-0.5 rounded-2xl border border-paper-300 bg-paper-50 p-1 shadow-lg" style={{ pointerEvents: "auto" }}>
        <button type="button" aria-pressed={tool === "select"} onClick={() => onTool("select")} className={`${toolButton} ${tool === "select" ? "bg-paper-200" : ""}`}><MousePointer2 className="h-4 w-4" aria-hidden="true" />Select</button>
        <button type="button" aria-pressed={tool === "pan"} onClick={() => onTool("pan")} className={`${toolButton} ${tool === "pan" ? "bg-paper-200" : ""}`}><Hand className="h-4 w-4" aria-hidden="true" />Pan</button>
        <button type="button" disabled={full} title={full ? `A board can hold ${MAX_BOARD_NOTES} notes.` : undefined} onClick={onNote} className={toolButton}><NoteIcon className="h-4 w-4" aria-hidden="true" />Note</button>
        <button type="button" aria-label="Zoom out" onClick={() => onZoomBy(-0.1)} className={toolButton}>−</button>
        <span data-testid="board-zoom" className="min-w-11 text-center font-mono text-xs text-ink-700">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => onZoomBy(0.1)} className={toolButton}>+</button>
        <button type="button" onClick={onFit} className={toolButton}><Maximize className="h-4 w-4" aria-hidden="true" />Fit</button>
        <button type="button" disabled={empty} onClick={onTidy} className={toolButton}>Tidy up</button>
        <button type="button" disabled={empty} onClick={onScatter} className={toolButton}>Scatter</button>
      </div>
    </div>
  );
}
