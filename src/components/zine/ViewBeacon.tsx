"use client";

import { useEffect, useRef } from "react";

/**
 * Counts this reader's view of a public zine for Trending (DIG-116): one request when the page
 * opens. Sent from the browser so link previews and crawlers that run no script are not counted.
 * The server keeps one per reader per day; a failure is ignored.
 */
export function ViewBeacon({ endpoint }: { endpoint: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    fetch(endpoint, { method: "POST", keepalive: true }).catch(() => {});
  }, [endpoint]);
  return null;
}
