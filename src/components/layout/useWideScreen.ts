"use client";

import { useSyncExternalStore } from "react";

/** Where the studio switches from the phone layouts to the desktop ones. */
export const WIDE_QUERY = "(min-width: 1024px)";

const hasMatchMedia = () => typeof window !== "undefined" && typeof window.matchMedia === "function";

function subscribe(onChange: () => void) {
  if (!hasMatchMedia()) return () => {};
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True at 1024 px and wider, false below, null on the server (it cannot know the width). */
export function useWideScreen(): boolean | null {
  return useSyncExternalStore(
    subscribe,
    () => (hasMatchMedia() ? window.matchMedia(WIDE_QUERY).matches : false),
    () => null
  );
}
