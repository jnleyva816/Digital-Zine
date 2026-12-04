import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";
import { blockUser, unblockUser } from "@/lib/social/blocks";

type Context = { params: Promise<{ publicId: string }> };

/** The signed-in person and the account named by its public ID, or the response to send. */
async function parties(context: Context) {
  const user = await getAuthenticatedUser();
  if (!user) return { denied: NextResponse.json({ error: "Sign in to continue." }, { status: 401 }) };
  const limited = await limitRequest("block", user.id);
  if (limited) return { denied: limited };
  const { publicId } = await context.params;
  if (publicId === user.publicId) return { denied: NextResponse.json({ error: "You can't block yourself." }, { status: 400 }) };
  const target = /^[a-z0-9]{1,32}$/.test(publicId)
    ? await prisma.user.findUnique({ where: { publicId }, select: { id: true } })
    : null;
  if (!target) return { denied: NextResponse.json({ error: "Account not found" }, { status: 404 }) };
  return { userId: user.id, targetId: target.id };
}

/** Blocks someone (DIG-114). Idempotent. */
export async function PUT(_req: Request, context: Context) {
  const p = await parties(context);
  if (p.denied) return p.denied;
  await blockUser(p.userId, p.targetId);
  return NextResponse.json({ blocked: true });
}

/** Unblocks someone. Idempotent. */
export async function DELETE(_req: Request, context: Context) {
  const p = await parties(context);
  if (p.denied) return p.denied;
  await unblockUser(p.userId, p.targetId);
  return NextResponse.json({ blocked: false });
}
