import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fitView, zoomAt, type BoardViewport, type Item } from "@/lib/board/freeform";

const START: BoardViewport = { x: 0, y: 0, zoom: 1 };

/**
 * The free-form board's camera (DIG-155): its pan and zoom, the canvas size, the first fit, wheel and
 * trackpad, and holding Space to pan.
 */
export function useCanvasViewport({ items, startAt }: { items: () => Item[]; startAt: string | null }) {
  const [view, setView] = useState<BoardViewport>(START);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [space, setSpace] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fitted = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The first look at the board shows everything on it.
  useLayoutEffect(() => {
    if (fitted.current || size.width === 0) return;
    fitted.current = true;
    const all = itemsRef.current();
    const fit = fitView(all, size);
    const item = all.find((i) => i.id === startAt);
    const x = item ? (item.x + item.width / 2) * fit.zoom + fit.x : size.width / 2;
    const y = item ? (item.y + item.height / 2) * fit.zoom + fit.y : size.height / 2;
    // A board too spread out to fit opens at the photo instead.
    if (x >= 0 && y >= 0 && x <= size.width && y <= size.height) setView(fit);
    else setView({ ...fit, x: fit.x + size.width / 2 - x, y: fit.y + size.height / 2 - y });
  }, [size, startAt]);

  // Trackpad and wheel: scroll pans, ctrl or cmd (and a trackpad pinch) zooms. Not passive, so the page stays put.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, at, v.zoom * Math.exp(-e.deltaY * 0.01)));
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Holding Space pans, except while typing or on a control that Space presses.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== " " || (e.target as HTMLElement).closest?.("input, textarea, select, button, a, dialog")) return;
      e.preventDefault();
      setSpace(true);
    };
    const up = (e: KeyboardEvent) => e.key === " " && setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  /** The middle of the canvas, on screen. */
  const middle = { x: size.width / 2, y: size.height / 2 };

  return { view, setView, viewRef, size, space, canvasRef, middle };
}
