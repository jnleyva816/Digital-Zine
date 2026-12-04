import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";
import { isBlockedEitherWay } from "@/lib/social/blocks";
import { setFollow } from "@/lib/social/follows";

type Context = { params: Promise<{ publicId: string }> };

/**
 * Follows (PUT) or unfollows (DELETE) a creator by public ID (DIG-115). Both are idempotent.
 * Following needs a verified account, never yourself, and no block either way. Unfollowing is
 * always allowed, so a reader can always undo a follow.
 */
/** `sourceZineId`: the zine whose byline the follow came from, for Trending (DIG-116). */
const bodySchema = z.object({ sourceZineId: z.string().min(1).max(64).optional() }).strict();

async function handle(req: Request, context: Context, following: boolean) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Sign in to follow.", code: "signed_out" }, { status: 401 });
  const limited = await limitRequest("follow", user.id);
  if (limited) return limited;

  const { publicId } = await context.params;
  if (publicId === user.publicId) return NextResponse.json({ error: "You can't follow yourself." }, { status: 400 });
  const target = /^[a-z0-9]{1,32}$/.test(publicId)
    ? await prisma.user.findFirst({ where: { publicId, deactivatedAt: null }, select: { id: true } })
    : null;
  if (!target) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "That request is not valid." }, { status: 400 });

  let sourceZineId: string | null = null;
  if (following) {
    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
    if (!account?.emailVerifiedAt) {
      return NextResponse.json({ error: "Confirm your email address to follow.", code: "unverified" }, { status: 403 });
    }
    if (await isBlockedEitherWay(user.id, target.id)) {
      return NextResponse.json({ error: "You can't follow this account.", code: "blocked" }, { status: 403 });
    }
    // Only one of this creator's own public zines can earn the follow.
    if (parsed.data.sourceZineId) {
      const source = await prisma.zine.findFirst({
        where: { id: parsed.data.sourceZineId, ownerId: target.id, published: true, visibility: "public" },
        select: { id: true },
      });
      sourceZineId = source?.id ?? null;
    }
  }

  return NextResponse.json(await setFollow(user.id, target.id, following, sourceZineId), { headers: { "Cache-Control": "private, no-store" } });
}

export const PUT = (req: Request, context: Context) => handle(req, context, true);
export const DELETE = (req: Request, context: Context) => handle(req, context, false);
