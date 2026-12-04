"use client";

import { useId, useState } from "react";
import { readApiError } from "@/components/board/types";

/**
 * The creator's Discover switch (DIG-116, decision 0034). On by default. It saves on its own, like
 * the comments switch, because it changes where readers find the zine, not what it shows.
 */
export function ZineDiscoverToggle({ zineId, initial }: { zineId: string; initial: boolean }) {
  const id = useId();
  const [listed, setListed] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  async function change(next: boolean) {
    setListed(next);
    setError(null);
    setStatus("");
    setBusy(true);
    try {
      const res = await fetch(`/api/zines/${encodeURIComponent(zineId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inDiscover: next }),
      });
      if (!res.ok) {
        setListed(!next);
        setError(await readApiError(res, "Could not change the Discover setting."));
        return;
      }
      setStatus(next ? "This zine can appear in Discover." : "This zine is not listed in Discover.");
    } catch {
      setListed(!next);
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="stack-y-2">
      <h2 id={`${id}-title`} className="font-serif text-lg leading-tight text-foreground">
        Discover
      </h2>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
        <input
          type="checkbox"
          checked={listed}
          disabled={busy}
          aria-describedby={`${id}-hint`}
          onChange={(e) => void change(e.target.checked)}
          className="size-5 accent-primary"
        />
        Show in Discover
      </label>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Published zines appear in Discover unless you turn this off. Private zines never appear.
      </p>
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {status}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
