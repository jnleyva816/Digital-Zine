import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { clientIp } from "@/lib/auth/sign-in";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";
import { recordView } from "@/lib/social/discover";

type Context = { params: Promise<{ owner: string; slug: string }> };

/**
 * Counts a reader's view of a public zine for Trending (DIG-116). The viewer page sends it once,
 * from the browser, so link previews and crawlers that do not run scripts are not counted. One per
 * reader per day; the creator's own views and private zines are never recorded.
 */
export async function POST(req: Request, context: Context) {
  const ip = clientIp(req);
  const limited = await limitRequest("view-ip", ip);
  if (limited) return limited;

  const { owner, slug } = await context.params;
  const zine = await prisma.zine.findFirst({
    where: { slug, published: true, visibility: "public", owner: { publicId: owner, deactivatedAt: null } },
    select: { id: true, ownerId: true },
  });
  if (!zine) return NextResponse.json({ error: "Zine not found" }, { status: 404 });

  const viewer = await getAuthenticatedUser();
  await recordView(zine, viewer?.id ?? null, ip, req.headers.get("user-agent") ?? "");
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
