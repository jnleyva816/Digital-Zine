import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { limitRequest } from "@/lib/infra/rate-limit";
import { isUniqueViolation } from "@/lib/infra/db-errors";
import { prisma } from "@/lib/prisma";
import { REPORT_REASON_MAX } from "@/lib/social/comment-rules";
import { findReadableZine } from "@/lib/social/comments";

const reportSchema = z.object({ reason: z.string().trim().max(REPORT_REASON_MAX).optional() });

/**
 * Reports a comment to the admins (DIG-114). Anyone signed in who can read the zine, except its
 * author. One report per person per comment; reporting again changes nothing.
 */
export async function POST(req: Request, context: { params: Promise<{ owner: string; slug: string; id: string }> }) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Sign in to report a comment." }, { status: 401 });
  const limited = await limitRequest("report", user.id);
  if (limited) return limited;

  const parsed = reportSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: `A reason can be at most ${REPORT_REASON_MAX} characters.` }, { status: 400 });
  }

  const { owner, slug, id } = await context.params;
  const zine = await findReadableZine(owner, slug, user.id, req.headers.get("cookie"));
  const comment = zine ? await prisma.comment.findFirst({ where: { id, zineId: zine.id }, select: { authorId: true } }) : null;
  if (!comment) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  if (comment.authorId === user.id) return NextResponse.json({ error: "You can't report your own comment." }, { status: 400 });

  try {
    await prisma.commentReport.create({ data: { commentId: id, reporterId: user.id, reason: parsed.data.reason || null } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
  return NextResponse.json({ ok: true });
}
