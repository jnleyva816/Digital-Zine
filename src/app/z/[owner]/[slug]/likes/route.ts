import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";
import { isBlockedEitherWay } from "@/lib/social/blocks";
import { findReadableZine } from "@/lib/social/comments";
import { isPhotoInZine, setLike } from "@/lib/social/likes";

type Context = { params: Promise<{ owner: string; slug: string }> };

/**
 * Likes on a zine, or on a photo in it (DIG-113). PUT likes, DELETE unlikes; both are idempotent.
 * The route sits under the zine's address so a private zine's unlock cookie reaches it.
 * Body: `{}` for the zine, `{ assetId }` for a photo on one of its pages.
 */
const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const bodySchema = z.object({ assetId: z.string().min(1).max(64).optional() }).strict();

async function handle(req: Request, context: Context, liked: boolean) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Sign in to like.", code: "signed_out" }, { status: 401 });
  const limited = await limitRequest("like", user.id);
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "That like is not valid." }, { status: 400 });

  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
  if (!account?.emailVerifiedAt) {
    return NextResponse.json({ error: "Confirm your email address to like.", code: "unverified" }, { status: 403 });
  }

  const { owner, slug } = await context.params;
  const zine = await findReadableZine(owner, slug, user.id, req.headers.get("cookie"));
  if (!zine) return NextResponse.json({ error: "Zine not found" }, { status: 404, headers: HEADERS });
  if (await isBlockedEitherWay(user.id, zine.ownerId)) {
    return NextResponse.json({ error: "You can't like this zine.", code: "blocked" }, { status: 403 });
  }

  const assetId = parsed.data.assetId ?? null;
  // Unliking a photo that has since left the zine is still allowed, so a reader can always take a like back.
  if (assetId && liked && !(await isPhotoInZine(zine.id, zine.ownerId, assetId))) {
    return NextResponse.json({ error: "That photo is not in this zine." }, { status: 400 });
  }

  return NextResponse.json(await setLike(zine.id, user.id, assetId, liked), { headers: HEADERS });
}

export const PUT = (req: Request, context: Context) => handle(req, context, true);
export const DELETE = (req: Request, context: Context) => handle(req, context, false);
