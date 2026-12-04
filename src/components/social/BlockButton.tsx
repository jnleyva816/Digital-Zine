"use client";

import { useState } from "react";
import { readApiError } from "@/components/board/types";
import { Button } from "@/components/ui/button";

/**
 * Block or unblock someone (DIG-114). Blocking asks first, because it hides both people's comments
 * from each other; unblocking does not.
 */
export function BlockButton({ publicId, name, initialBlocked }: { publicId: string; name: string; initialBlocked: boolean }) {
  const [blocked, setBlocked] = useState(initialBlocked);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function set(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(publicId)}/block`, { method: next ? "PUT" : "DELETE" });
      if (!res.ok) {
        setError(await readApiError(res, next ? "Could not block this person." : "Could not unblock this person."));
        return;
      }
      setBlocked(next);
      setConfirming(false);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-y-2">
      {blocked ? (
        <Button variant="secondary" size="sm" disabled={busy} aria-busy={busy} onClick={() => void set(false)}>
          Unblock {name}
        </Button>
      ) : confirming ? (
        <div className="stack-y-2">
          <p className="text-sm text-ink-700">Block {name}? You won&apos;t see each other&apos;s comments, and they can&apos;t comment on your zines.</p>
          <div className="flex gap-2">
            <Button variant="destructive" size="sm" disabled={busy} aria-busy={busy} onClick={() => void set(true)}>
              Yes, block
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
          Block {name}
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-vermilion-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
