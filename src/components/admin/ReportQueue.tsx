"use client";

import { useState } from "react";
import Link from "next/link";
import { readApiError } from "@/components/board/types";
import type { ReportedComment } from "@/lib/admin/admin-reports";
import { badge, day, focusRing, OFFLINE, plural, primary, secondary } from "./styles";

/**
 * Reported comments, the longest-waiting first (DIG-114). Keep closes the reports; Delete removes
 * the comment. Either takes the entry off the list.
 */
export function ReportQueue({ initial, total }: { initial: ReportedComment[]; total: number }) {
  const [entries, setEntries] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);

  async function decide(commentId: string, action: "dismiss" | "delete") {
    setBusy(commentId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reports/${encodeURIComponent(commentId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        setError({ id: commentId, message: await readApiError(res, "Could not save that decision.") });
        return;
      }
      setEntries((prev) => prev.filter((e) => e.commentId !== commentId));
    } catch {
      setError({ id: commentId, message: OFFLINE });
    } finally {
      setBusy(null);
    }
  }

  if (entries.length === 0) {
    return <p className="rounded-xl border border-paper-300 bg-paper-50 p-6 text-center text-sm text-ink-700">No reported comments.</p>;
  }

  return (
    <div className="stack-y-3">
      {total > initial.length ? (
        <p className="text-sm text-ink-500">
          Showing the oldest {initial.length} of {total}. Decide these to see more.
        </p>
      ) : null}
      <ol className="stack-y-3">
        {entries.map((e) => (
          <li key={e.commentId}>
            <article aria-label={`Comment reported ${plural(e.reportCount, "time")}`} className="rounded-xl border border-paper-300 bg-paper-50 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                <span className={badge}>{plural(e.reportCount, "report")}</span>
                <span>
                  by <span className="break-all text-ink-700">{e.author.email}</span>
                  {e.author.handle ? ` (@${e.author.handle})` : null}
                </span>
                <span>
                  on{" "}
                  {e.zine.path && e.zine.title ? (
                    <Link href={e.zine.path} className={`underline ${focusRing}`}>
                      {e.zine.title}
                    </Link>
                  ) : (
                    "A private zine"
                  )}
                </span>
                <span>first reported {day.format(new Date(e.firstReportedAt))}</span>
              </div>
              <p className="mt-2 whitespace-pre-line wrap-break-word text-sm text-ink-900">{e.body}</p>
              {e.reasons.length ? (
                <ul aria-label="Reasons given" className="mt-2 list-disc pl-5 text-xs text-ink-700">
                  {e.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={busy !== null} aria-busy={busy === e.commentId} onClick={() => void decide(e.commentId, "delete")}>
                  Delete comment
                </button>
                <button type="button" className={secondary} disabled={busy !== null} onClick={() => void decide(e.commentId, "dismiss")}>
                  Keep comment
                </button>
              </div>
              {error?.id === e.commentId ? (
                <p role="alert" className="mt-2 text-sm text-vermilion-600">
                  {error.message}
                </p>
              ) : null}
            </article>
          </li>
        ))}
      </ol>
    </div>
  );
}
