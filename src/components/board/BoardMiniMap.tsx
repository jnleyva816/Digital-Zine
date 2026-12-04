import { bounds, toBoard, type BoardViewport, type Item } from "@/lib/board/freeform";

const MAP = { width: 150, height: 100 };

/** Where everything is, and the part on screen. A pointer shortcut: Fit and the tray reach the same places. */
export function BoardMiniMap({
  items,
  view,
  size,
  onJump,
}: {
  items: Item[];
  view: BoardViewport;
  size: { width: number; height: number };
  onJump: (x: number, y: number) => void;
}) {
  if (items.length === 0 || size.width === 0) return null;
  const seen: Item = { id: "", ...toBoard(view, { x: 0, y: 0 }), width: size.width / view.zoom, height: size.height / view.zoom, rotation: 0 };
  const box = bounds([...items, seen])!;
  const scale = Math.min(MAP.width / (box.right - box.left), MAP.height / (box.bottom - box.top));
  const rect = (i: Item) => ({ left: (i.x - box.left) * scale, top: (i.y - box.top) * scale, width: i.width * scale, height: i.height * scale });
  return (
    <div
      aria-hidden="true"
      data-testid="board-minimap"
      onPointerDown={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        onJump((e.clientX - r.left) / scale + box.left, (e.clientY - r.top) / scale + box.top);
      }}
      className="absolute bottom-20 right-4 cursor-pointer overflow-hidden rounded-lg border border-paper-300 bg-paper-50/90 shadow-sm"
      style={MAP}
    >
      {items.map((i) => (
        <span key={i.id} className="absolute bg-ink-500/60" style={rect(i)} />
      ))}
      <span className="absolute border-2 border-vermilion-500" style={rect(seen)} />
    </div>
  );
}
