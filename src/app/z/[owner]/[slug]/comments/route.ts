import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { clientIp } from "@/lib/auth/sign-in";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";
import { isBlockedEitherWay } from "@/lib/social/blocks";
import { commentBodyProblem, COMMENT_MAX, normalizeCommentBody } from "@/lib/social/comment-rules";
import { createComment, findReadableZine, isCursor, listComments } from "@/lib/social/comments";

type Context = { params: Promise<{ owner: string; slug: string }> };

/** JSON, never indexed, never cached: the list depends on who is reading. */
const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const notFound = () => NextResponse.json({ error: "Zine not found" }, { status: 404, headers: HEADERS });

/** A page of a zine's comments (DIG-114), for anyone who can read the zine. */
export async function GET(req: Request, context: Context) {
  const limited = await limitRequest("comment-read", clientIp(req));
  if (limited) return limited;
  const cursor = new URL(req.url).searchParams.get("cursor");
  if (cursor !== null && !isCursor(cursor)) {
    return NextResponse.json({ error: "That page is not valid." }, { status: 400, headers: HEADERS });
  }
  const { owner, slug } = await context.params;
  const viewer = await getAuthenticatedUser();
  const zine = await findReadableZine(owner, slug, viewer?.id ?? null, req.headers.get("cookie"));
  if (!zine) return notFound();
  return NextResponse.json(await listComments(zine, viewer?.id ?? null, cursor), { headers: HEADERS });
}

// The raw text may be longer than the limit before it is normalized; anything far over is refused outright.
const postSchema = z.object({ body: z.string().max(COMMENT_MAX * 4) });

/** Posts a comment: verified accounts only, on a zine they can read, with comments on, and no block either way. */
export async function POST(req: Request, context: Context) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Sign in to comment." }, { status: 401 });
  const limited = await limitRequest("comment", user.id);
  if (limited) return limited;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Write a comment first." }, { status: 400 });
  const problem = commentBodyProblem(parsed.data.body);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
  if (!account?.emailVerifiedAt) {
    return NextResponse.json({ error: "Confirm your email address to comment.", code: "unverified" }, { status: 403 });
  }

  const { owner, slug } = await context.params;
  const zine = await findReadableZine(owner, slug, user.id, req.headers.get("cookie"));
  if (!zine) return notFound();
  if (!zine.commentsEnabled) {
    return NextResponse.json({ error: "Comments are off for this zine.", code: "comments_off" }, { status: 403 });
  }
  if (await isBlockedEitherWay(user.id, zine.ownerId)) {
    return NextResponse.json({ error: "You can't comment on this zine.", code: "blocked" }, { status: 403 });
  }

  const comment = await createComment(zine, user.id, normalizeCommentBody(parsed.data.body));
  return NextResponse.json({ comment }, { status: 201, headers: HEADERS });
}
