import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";

/**
 * Deletes a comment (DIG-114): its author, or the owner of the zine it is on. Anyone else gets a
 * 404, so the route does not confirm the comment exists.
 */
export async function DELETE(_req: Request, context: { params: Promise<{ owner: string; slug: string; id: string }> }) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const limited = await limitRequest("write", user.id);
  if (limited) return limited;

  const { owner, slug, id } = await context.params;
  const { count } = await prisma.comment.deleteMany({
    where: {
      id,
      zine: { slug, owner: { publicId: owner } },
      OR: [{ authorId: user.id }, { zine: { ownerId: user.id } }],
    },
  });
  if (count === 0) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
