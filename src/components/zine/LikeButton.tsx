"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LikeState } from "@/lib/social/likes";

/** Who is reading: the same three states as comments (DIG-114). */
export type LikeViewer = { state: "signed-out" } | { state: "unverified" } | { state: "verified" };

const likesText = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "like" : "likes"}`;

/**
 * The like control for a zine, or for one photo in it when `assetId` is set (DIG-113). The heart
 * flips at once and the server's count replaces the guess; a refusal puts the like back and says
 * why. Signed-out readers see the count and a sign-in link instead.
 */
export function LikeButton({
  endpoint,
  assetId,
  label,
  viewer,
  initial,
  signInHref,
  variant = "zine",
  className,
}: {
  endpoint: string;
  assetId?: string;
  /** The button's accessible name, such as "Like this zine" or "Like photo 2". */
  label: string;
  viewer: LikeViewer;
  initial: LikeState;
  signInHref: string;
  /** `photo` sits over a photo; `zine` sits in the page's byline. */
  variant?: "zine" | "photo";
  className?: string;
}) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);

  const onPhoto = variant === "photo";
  const control = cn(
    "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-pill px-4 text-sm font-medium transition-colors duration-150 ease-paper-quick",
    "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500",
    onPhoto
      ? "bg-black/55 text-paper-50 backdrop-blur-xs hover:bg-black/75"
      : "border border-input bg-transparent text-ink-900 hover:bg-muted"
  );
  const heart = (filled: boolean) => (
    <Heart
      aria-hidden="true"
      className={cn("size-4 shrink-0", filled && (onPhoto ? "fill-current" : "fill-vermilion-500 text-vermilion-500"))}
    />
  );
  // The count is read with the control, but kept outside its name so the name stays stable.
  const count = <span className="tabular-nums">{likesText(state.count)}</span>;

  async function toggle() {
    if (viewer.state === "unverified") {
      setMessage(`Confirm your email address to like.`);
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    const before = state;
    const liked = !before.liked;
    setState({ liked, count: Math.max(0, before.count + (liked ? 1 : -1)) });
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(endpoint, {
        method: liked ? "PUT" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assetId ? { assetId } : {}),
      });
      const data = (await res.json().catch(() => null)) as (LikeState & { error?: string }) | null;
      if (!res.ok || !data || typeof data.count !== "number") {
        setState(before);
        setMessage(data?.error ?? "Couldn't save your like. Try again.");
        return;
      }
      setState({ liked: data.liked, count: data.count });
    } catch {
      setState(before);
      setMessage("Couldn't save your like. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={cn("relative inline-flex items-center gap-2", className)}>
      {viewer.state === "signed-out" ? (
        <>
          <Link href={signInHref} aria-label={`Sign in to like ${label.replace(/^Like /, "")}`} className={control}>
            {heart(false)}
            {onPhoto && state.count > 0 ? <span className="tabular-nums">{state.count.toLocaleString("en-US")}</span> : null}
          </Link>
          <span className={cn("text-sm", onPhoto ? "sr-only" : "text-ink-500")}>{count}</span>
        </>
      ) : (
        <>
          <button
            type="button"
            aria-label={label}
            aria-pressed={state.liked}
            aria-busy={busy}
            onClick={toggle}
            className={cn(control, busy && "cursor-progress")}
          >
            {heart(state.liked)}
            {/* On a photo the bare number sits in the button; the full text beside it is for screen readers. */}
            {onPhoto && state.count > 0 ? <span className="tabular-nums">{state.count.toLocaleString("en-US")}</span> : null}
          </button>
          <span className={cn("text-sm", onPhoto ? "sr-only" : "text-ink-500")}>{count}</span>
        </>
      )}
      <p
        role="status"
        className={cn(
          "text-xs",
          message ? "" : "sr-only",
          onPhoto ? "absolute bottom-full right-0 mb-2 w-max max-w-60 rounded-control bg-paper-50 px-2.5 py-1.5 text-ink-900 shadow-md ring-1 ring-ink-900/10" : "text-vermilion-700"
        )}
      >
        {message}
      </p>
    </div>
  );
}
