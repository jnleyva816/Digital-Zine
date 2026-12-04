import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin/admin-guard";
import { listReportedComments } from "@/lib/admin/admin-reports";
import { limitRequest } from "@/lib/infra/rate-limit";

/** Admin-only: reported comments waiting for a decision (DIG-114). */
export async function GET() {
  const { admin, denied } = await requireAdmin();
  if (denied) return denied;
  const limited = await limitRequest("admin-read", admin.id);
  if (limited) return limited;
  return NextResponse.json(await listReportedComments(), { headers: { "Cache-Control": "private, no-store" } });
}
