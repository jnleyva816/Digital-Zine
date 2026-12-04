"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Who is looking: the creator themself sees counts only. */
export type FollowViewer = { state: "signed-out" } | { state: "unverified" } | { state: "verified" } | { state: "self" };

interface FollowState {
  following: boolean;
  followers: number;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * Follow a creator (DIG-115), on their profile or in a zine's byline. The button flips at once and
 * the server's count replaces the guess; a refusal puts it back and says why. Signed-out readers
 * get a sign-in link; the creator sees only their counts.
 */
export function FollowButton({
  publicId,
  name,
  viewer,
  initial,
  signInHref,
  counts = true,
  followingCount,
  sourceZineId,
  className,
}: {
  publicId: string;
  /** The creator's display name, for the accessible name: "Follow Mia". */
  name: string;
  viewer: FollowViewer;
  initial: FollowState;
  signInHref: string;
  /** Show the follower count, and `followingCount` when given. Off in a zine's byline. */
  counts?: boolean;
  followingCount?: number;
  /** The zine whose byline this button is in; the follow then counts toward its Trending score (DIG-116). */
  sourceZineId?: string;
  className?: string;
}) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);

  const control =
    "inline-flex min-h-11 items-center justify-center rounded-none border px-4 text-sm font-medium transition-colors duration-200 ease-paper focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500";

  async function toggle() {
    if (viewer.state === "unverified") {
      setMessage("Confirm your email address to follow.");
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    const before = state;
    const following = !before.following;
    setState({ following, followers: Math.max(0, before.followers + (following ? 1 : -1)) });
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/users/${publicId}/follow`, {
        method: following ? "PUT" : "DELETE",
        ...(following && sourceZineId
          ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceZineId }) }
          : {}),
      });
      const data = (await res.json().catch(() => null)) as (FollowState & { error?: string }) | null;
      if (!res.ok || !data || typeof data.followers !== "number") {
        setState(before);
        setMessage(data?.error ?? "Couldn't save that. Try again.");
        return;
      }
      setState({ following: data.following, followers: data.followers });
    } catch {
      setState(before);
      setMessage("Couldn't save that. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      {viewer.state === "signed-out" ? (
        <Link href={signInHref} aria-label={`Sign in to follow ${name}`} className={cn(control, "border-ink-900 bg-ink-900 text-paper-50 hover:bg-ink-800")}>
          Follow
        </Link>
      ) : viewer.state === "self" ? null : (
        <button
          type="button"
          aria-label={`Follow ${name}`}
          aria-pressed={state.following}
          aria-busy={busy}
          onClick={toggle}
          className={cn(
            control,
            state.following
              ? "border-paper-300 bg-paper-50 text-ink-900 hover:border-ink-500"
              : "border-ink-900 bg-ink-900 text-paper-50 hover:bg-ink-800",
            busy && "cursor-progress"
          )}
        >
          {state.following ? "Following" : "Follow"}
        </button>
      )}
      {counts ? (
        <p className="text-sm text-ink-500">
          <span className="tabular-nums">{plural(state.followers, "follower", "followers")}</span>
          {followingCount !== undefined ? (
            <>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">{plural(followingCount, "following", "following")}</span>
            </>
          ) : null}
        </p>
      ) : null}
      <p role="status" className={cn("basis-full text-xs text-vermilion-700", !message && "sr-only")}>
        {message}
      </p>
    </div>
  );
}
