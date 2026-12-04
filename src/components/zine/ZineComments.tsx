"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { readApiError } from "@/components/board/types";
import { Button } from "@/components/ui/button";
import { COMMENT_MAX, REPORT_REASON_MAX, commentBodyProblem } from "@/lib/social/comment-rules";
import type { CommentPage, CommentView } from "@/lib/social/comments";

/** Who is reading: signed out, signed in without a confirmed email, or able to comment. */
export type CommentViewer = { state: "signed-out" } | { state: "unverified" } | { state: "verified" };

const OFFLINE = "Could not reach the server. Check your connection and try again.";
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const authorName = (c: CommentView) => c.author.name?.trim() || (c.author.handle ? `@${c.author.handle}` : "A reader");

/**
 * Comments under a public zine (DIG-114). The first page is rendered on the server; posting,
 * deleting, reporting, blocking, and older pages go to `/z/<owner>/<slug>/comments`, where a private
 * zine's unlock cookie still applies. Bodies are plain text: React escapes them.
 */
export function ZineComments({
  owner,
  slug,
  signInHref,
  viewer,
  initial,
}: {
  owner: string;
  slug: string;
  signInHref: string;
  viewer: CommentViewer;
  initial: CommentPage;
}) {
  const id = useId();
  const base = `/z/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}/comments`;
  const [comments, setComments] = useState(initial.comments);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    setListError(null);
    try {
      const res = await fetch(`${base}?cursor=${encodeURIComponent(nextCursor)}`);
      if (!res.ok) {
        setListError(await readApiError(res, "Could not load older comments."));
        return;
      }
      const page = (await res.json()) as CommentPage;
      setComments((prev) => [...prev, ...page.comments.filter((c) => !prev.some((p) => p.id === c.id))]);
      setNextCursor(page.nextCursor);
    } catch {
      setListError(OFFLINE);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="mt-12 border-t border-paper-300 pt-8">
      <h2 id={`${id}-title`} className="font-serif text-2xl font-bold text-ink-900">
        Comments
      </h2>

      {!initial.enabled ? (
        <p className="mt-3 text-sm text-ink-500">Comments are off for this zine.</p>
      ) : (
        <>
          {viewer.state === "verified" ? (
            <CommentForm base={base} onPosted={(c) => setComments((prev) => [c, ...prev])} />
          ) : viewer.state === "unverified" ? (
            <p className="mt-3 text-sm text-ink-700">Confirm your email address to comment. Check your inbox for the link.</p>
          ) : (
            <p className="mt-3 text-sm text-ink-700">
              <Link href={signInHref} className="font-semibold text-ink-900 underline underline-offset-4">
                Sign in to comment
              </Link>
            </p>
          )}

          {comments.length === 0 ? (
            <p className="mt-6 text-sm text-ink-500">No comments yet.</p>
          ) : (
            <ol className="mt-6 divide-y divide-paper-300 border-y border-paper-300">
              {comments.map((c) => (
                <li key={c.id}>
                  <CommentItem
                    comment={c}
                    base={base}
                    signedIn={viewer.state !== "signed-out"}
                    onDeleted={() => setComments((prev) => prev.filter((p) => p.id !== c.id))}
                    onBlocked={() => setComments((prev) => prev.filter((p) => p.author.publicId !== c.author.publicId))}
                  />
                </li>
              ))}
            </ol>
          )}

          {listError ? (
            <p role="alert" className="mt-3 text-sm text-vermilion-600">
              {listError}
            </p>
          ) : null}
          {nextCursor ? (
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => void loadMore()} disabled={loadingMore} aria-busy={loadingMore}>
              {loadingMore ? "Loading…" : "Show older comments"}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}

function CommentForm({ base, onPosted }: { base: string; onPosted: (c: CommentView) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = commentBodyProblem(text);
    setProblem(found);
    if (found) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      if (!res.ok) {
        setError(await readApiError(res, "Could not post your comment."));
        return;
      }
      onPosted(((await res.json()) as { comment: CommentView }).comment);
      setText("");
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 stack-y-2">
      <label htmlFor={`${id}-body`} className="block font-mono text-xs uppercase tracking-wider text-ink-700">
        Add a comment
      </label>
      <textarea
        id={`${id}-body`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={COMMENT_MAX * 2}
        aria-invalid={problem !== null}
        aria-describedby={`${id}-count${problem ? ` ${id}-problem` : ""}`}
        className="w-full border border-paper-300 bg-paper-50 px-3.5 py-2 text-base text-ink-900 focus:border-vermilion-500"
      />
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-count`} className="text-xs text-ink-500">
          {text.trim().length.toLocaleString("en-US")} / {COMMENT_MAX.toLocaleString("en-US")}
        </p>
        <Button type="submit" size="sm" disabled={busy} aria-busy={busy}>
          {busy ? "Posting…" : "Post comment"}
        </Button>
      </div>
      {problem ? (
        <p id={`${id}-problem`} className="text-sm text-vermilion-600">
          {problem}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-vermilion-600">
          {error}
        </p>
      ) : null}
    </form>
  );
}

type Mode = "idle" | "confirm-delete" | "report" | "reported" | "confirm-block";

function CommentItem({
  comment,
  base,
  signedIn,
  onDeleted,
  onBlocked,
}: {
  comment: CommentView;
  base: string;
  signedIn: boolean;
  onDeleted: () => void;
  onBlocked: () => void;
}) {
  const id = useId();
  const name = authorName(comment);
  const [mode, setMode] = useState<Mode>("idle");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(url: string, init: RequestInit, fallback: string, done: () => void) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        setError(await readApiError(res, fallback));
        return;
      }
      done();
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  const remove = () => send(`${base}/${encodeURIComponent(comment.id)}`, { method: "DELETE" }, "Could not delete the comment.", onDeleted);
  const report = () =>
    send(
      `${base}/${encodeURIComponent(comment.id)}/report`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason.trim() || undefined }) },
      "Could not send the report.",
      () => setMode("reported")
    );
  const block = () =>
    send(`/api/users/${encodeURIComponent(comment.author.publicId)}/block`, { method: "PUT" }, "Could not block this person.", onBlocked);

  return (
    <article aria-labelledby={`${id}-author`} className="py-4">
      <header className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span id={`${id}-author`} className="font-semibold text-ink-900">
          {comment.author.handle ? (
            <Link href={`/u/${comment.author.handle}`} className="hover:underline">
              {name}
            </Link>
          ) : (
            name
          )}
        </span>
        <time dateTime={comment.createdAt} className="text-xs text-ink-500">
          {dateFormat.format(new Date(comment.createdAt))}
        </time>
      </header>
      <p className="mt-1 whitespace-pre-line wrap-break-word text-ink-800">{comment.body}</p>

      {mode === "idle" ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {comment.canDelete ? (
            <Button variant="ghost" size="sm" aria-label={`Delete comment by ${name}`} onClick={() => setMode("confirm-delete")}>
              Delete
            </Button>
          ) : null}
          {signedIn && !comment.mine ? (
            <>
              <Button variant="ghost" size="sm" aria-label={`Report comment by ${name}`} onClick={() => setMode("report")}>
                Report
              </Button>
              <Button variant="ghost" size="sm" aria-label={`Block ${name}`} onClick={() => setMode("confirm-block")}>
                Block
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {mode === "confirm-delete" ? (
        <Confirm text="Delete this comment? This can't be undone." yes="Yes, delete" busy={busy} onYes={() => void remove()} onNo={() => setMode("idle")} />
      ) : null}
      {mode === "confirm-block" ? (
        <Confirm
          text={`Block ${name}? You won't see each other's comments, and they can't comment on your zines.`}
          yes="Yes, block"
          busy={busy}
          onYes={() => void block()}
          onNo={() => setMode("idle")}
        />
      ) : null}
      {mode === "report" ? (
        <form
          className="mt-2 stack-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void report();
          }}
        >
          <label htmlFor={`${id}-reason`} className="block font-mono text-xs uppercase tracking-wider text-ink-700">
            Reason (optional)
          </label>
          <input
            id={`${id}-reason`}
            value={reason}
            maxLength={REPORT_REASON_MAX}
            onChange={(e) => setReason(e.target.value)}
            className="w-full border border-paper-300 bg-paper-50 px-3 py-2 text-base text-ink-900"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy} aria-busy={busy}>
              Send report
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {mode === "reported" ? <p className="mt-2 text-sm text-ink-700">Reported. Thank you.</p> : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-vermilion-600">
          {error}
        </p>
      ) : null}
    </article>
  );
}

function Confirm({ text, yes, busy, onYes, onNo }: { text: string; yes: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="mt-2 stack-y-2">
      <p className="text-sm text-ink-700">{text}</p>
      <div className="flex gap-2">
        <Button variant="destructive" size="sm" disabled={busy} aria-busy={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button variant="ghost" size="sm" onClick={onNo}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
