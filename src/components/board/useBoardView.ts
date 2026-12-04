import { useEffect, useRef, useState } from "react";
import { flowElement, transitionBoard } from "@/lib/board/board-transition";
import type { BoardViewPrefs, GridLayout } from "@/lib/board/board-layout";
import type { BuiltView } from "./BoardBar";

export const GRID_LAYOUT_NAMES: Record<GridLayout, string> = { masonry: "Masonry", even: "Even", feature: "Feature" };
const VIEW_NAMES: Record<BuiltView, string> = { free: "Free form", grid: "Grid", strip: "Strip" };
const WIDE_SCREEN = "(min-width: 1024px)";
const SMALL_SCREEN = "(max-width: 1023.98px)";

/**
 * Which view the board shows (DIG-155): the screen's width and pointer, the view and grid layout the
 * creator chose (from `?view=`, then the saved preferences), and the photo a new view opens at.
 */
export function useBoardView({
  boardId,
  viewPrefs,
  order,
  announce,
}: {
  boardId: string;
  viewPrefs: BoardViewPrefs;
  /** The board's photo ids in order, for the view transition. */
  order: () => string[];
  announce: (message: string) => void;
}) {
  /** Null until the browser has said how wide the screen is. */
  const [wide, setWide] = useState<boolean | null>(null);
  /** The phone's board (DIG-93). */
  const [compact, setCompact] = useState(false);
  const [mouse, setMouse] = useState(false);
  const [chosenView, setChosenView] = useState(viewPrefs);
  /** The photo last focused, and the one a view opens at because it was. */
  const focusedId = useRef<string | null>(null);
  const [startAt, setStartAt] = useState<string | null>(null);

  useEffect(() => {
    const asked = new URLSearchParams(location.search).get("view");
    if (asked === "free") setChosenView((v) => ({ ...v, wide: "free" }));
    if (asked === "strip") setChosenView((v) => ({ ...v, wide: "strip", narrow: "strip" }));
    if (asked === "grid") setChosenView((v) => ({ ...v, wide: "grid", narrow: "grid" }));
    const query = typeof matchMedia === "function" ? matchMedia(WIDE_SCREEN) : null;
    const update = () => {
      setWide(query?.matches ?? false);
      setCompact(query ? matchMedia(SMALL_SCREEN).matches : false);
      setMouse(query ? matchMedia("(hover: hover) and (pointer: fine)").matches : false);
    };
    update();
    query?.addEventListener("change", update);
    return () => query?.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-asset-id], [data-placed], [data-flow]") : null;
      const id = el?.dataset.assetId ?? el?.dataset.placed ?? el?.dataset.flow;
      if (id) focusedId.current = id;
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);

  // Free form needs a wide screen.
  const view: BuiltView | null = wide === null ? null : wide ? (chosenView.wide ?? "free") : (chosenView.narrow ?? "grid");
  const gridLayout = chosenView.gridLayout ?? "masonry";

  /** Remembering is a convenience: if it fails, the view still changed. */
  function rememberView(prefs: BoardViewPrefs) {
    void fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ viewPrefs: prefs }),
    }).catch(() => undefined);
  }

  function chooseView(next: BuiltView) {
    const prefs: BoardViewPrefs = wide ? { wide: next } : { narrow: next === "strip" ? "strip" : "grid" };
    if (next !== view) {
      const keep = focusedId.current && flowElement(focusedId.current) ? focusedId.current : null;
      transitionBoard({
        order: order(),
        update: () => {
          setStartAt(keep);
          setChosenView((v) => ({ ...v, ...prefs }));
        },
      });
    }
    const params = new URLSearchParams(location.search);
    params.set("view", next);
    history.replaceState(history.state, "", `${location.pathname}?${params}`);
    announce(`${VIEW_NAMES[next]} view`);
    rememberView(prefs);
  }

  function chooseLayout(next: GridLayout) {
    setChosenView((v) => ({ ...v, gridLayout: next }));
    announce(`${GRID_LAYOUT_NAMES[next]} layout`);
    rememberView({ gridLayout: next });
  }

  return { wide, compact, mouse, view, gridLayout, startAt, chooseView, chooseLayout };
}
