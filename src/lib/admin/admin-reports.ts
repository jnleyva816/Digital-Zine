import { prisma } from "@/lib/prisma";
import { publicZinePath } from "@/lib/zine/public-zine-path";

/** How many reported comments the queue shows at once, oldest report first. */
export const REPORT_QUEUE_SIZE = 50;

export interface ReportedComment {
  commentId: string;
  body: string;
  createdAt: string;
  author: { id: string; email: string; handle: string | null };
  /** A private zine shows only that it exists (as in the zines list, DIG-138). */
  zine: { id: string; title: string | null; path: string | null };
  reportCount: number;
  /** Up to five of the reasons given, oldest first. */
  reasons: string[];
  firstReportedAt: string;
}

/** Comments with open reports, the longest-waiting first (DIG-114). */
export async function listReportedComments(): Promise<{ reports: ReportedComment[]; total: number }> {
  const open = { reports: { some: { resolvedAt: null } } };
  const [rows, total] = await Promise.all([
    prisma.comment.findMany({
      where: open,
      select: {
        id: true,
        body: true,
        createdAt: true,
        author: { select: { id: true, email: true, handle: true } },
        zine: { select: { id: true, title: true, slug: true, visibility: true, owner: { select: { publicId: true } } } },
        reports: { where: { resolvedAt: null }, orderBy: { createdAt: "asc" }, select: { reason: true, createdAt: true } },
      },
    }),
    prisma.comment.count({ where: open }),
  ]);
  return {
    total,
    reports: rows
      .map((row) => {
        const isPublic = row.zine.visibility === "public";
        return {
          commentId: row.id,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
          author: row.author,
          zine: {
            id: row.zine.id,
            title: isPublic ? row.zine.title : null,
            path: isPublic ? publicZinePath(row.zine.owner.publicId, row.zine.slug) : null,
          },
          reportCount: row.reports.length,
          reasons: row.reports.flatMap((r) => (r.reason ? [r.reason] : [])).slice(0, 5),
          firstReportedAt: row.reports[0].createdAt.toISOString(),
        };
      })
      .sort((a, b) => a.firstReportedAt.localeCompare(b.firstReportedAt))
      .slice(0, REPORT_QUEUE_SIZE),
  };
}
