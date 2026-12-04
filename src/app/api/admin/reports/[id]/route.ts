import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/admin-guard";
import { limitRequest } from "@/lib/infra/rate-limit";
import { prisma } from "@/lib/prisma";

const actionSchema = z.object({ action: z.enum(["dismiss", "delete"]) });

/**
 * Admin-only: decides a reported comment (DIG-114). `dismiss` closes its open reports and keeps
 * the comment; `delete` removes the comment and its reports with it.
 */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { admin, denied } = await requireAdmin();
  if (denied) return denied;
  const limited = await limitRequest("admin-action", admin.id);
  if (limited) return limited;
  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose dismiss or delete." }, { status: 400 });

  const { id } = await context.params;
  const { count } =
    parsed.data.action === "delete"
      ? await prisma.comment.deleteMany({ where: { id } })
      : await prisma.comment.count({ where: { id } }).then(async (found) => {
          if (found) await prisma.commentReport.updateMany({ where: { commentId: id, resolvedAt: null }, data: { resolvedAt: new Date() } });
          return { count: found };
        });
  if (count === 0) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
