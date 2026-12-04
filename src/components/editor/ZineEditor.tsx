"use client";

import { useSyncExternalStore } from "react";
import { DesktopZineEditor } from "./DesktopZineEditor";
import { MobileZineEditor } from "./MobileZineEditor";
import { useZineEditor, type ZineEditorProps } from "./useZineEditor";

export type { EditorZine, ZineEditorProps } from "./useZineEditor";

const WIDE = "(min-width: 1024px)";
const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/**
 * The zine editor. Wide screens get the desktop page; phones and tablets get the page viewer with a strip
 * and sheets (DIG-160). One layout is mounted at a time, so each control exists once; both share one draft,
 * so turning a tablet keeps unsaved changes.
 */
export function ZineEditor({ initialPanel, ...props }: ZineEditorProps & { initialPanel?: "share" }) {
  const state = useZineEditor(props);
  // The server cannot know the width: it renders the skeleton, and the browser picks the layout on hydration.
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => null);
  if (wide === null)
    return (
      <div aria-busy="true" className="stack-y-4">
        <span className="sr-only">Opening the editor</span>
        <div aria-hidden="true" className="h-9 w-64 max-w-full animate-pulse rounded-control bg-muted" />
        <div aria-hidden="true" className="h-96 animate-pulse rounded-card bg-muted" />
      </div>
    );
  return wide ? <DesktopZineEditor props={props} state={state} initialPanel={initialPanel} /> : <MobileZineEditor props={props} state={state} />;
}
