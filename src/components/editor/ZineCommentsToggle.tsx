"use client";

import { useId, useState } from "react";
import { readApiError } from "@/components/board/types";

/**
 * The owner's comments switch (DIG-114). It saves on its own, apart from Update zine, because it
 * changes what readers can do rather than what the zine shows. While off, existing comments are
 * hidden and nobody can post.
 */
export function ZineCommentsToggle({ zineId, initial }: { zineId: string; initial: boolean }) {
  const id = useId();
  const [enabled, setEnabled] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  async function change(next: boolean) {
    setEnabled(next);
    setError(null);
    setStatus("");
    setBusy(true);
    try {
      const res = await fetch(`/api/zines/${encodeURIComponent(zineId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentsEnabled: next }),
      });
      if (!res.ok) {
        setEnabled(!next);
        setError(await readApiError(res, "Could not change the comments setting."));
        return;
      }
      setStatus(next ? "Comments are on." : "Comments are off.");
    } catch {
      setEnabled(!next);
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="stack-y-2">
      <h2 id={`${id}-title`} className="font-serif text-lg leading-tight text-foreground">
        Comments
      </h2>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          aria-describedby={`${id}-hint`}
          onChange={(e) => void change(e.target.checked)}
          className="size-5 accent-primary"
        />
        Allow comments
      </label>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Signed-in readers with a confirmed email can comment. Turning this off hides every comment.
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
