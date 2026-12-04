import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { listReportedComments } from "@/lib/admin/admin-reports";
import { StudioHeader } from "@/components/layout/StudioHeader";
import { AdminNav } from "@/components/admin/AdminNav";
import { ReportQueue } from "@/components/admin/ReportQueue";

export const metadata: Metadata = {
  title: "Admin · Reports",
  robots: { index: false, follow: false },
};

/** Reported comments waiting for a decision (DIG-114). */
export default async function AdminReportsPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/signin?callbackUrl=%2Fadmin%2Freports");
  if (user.role !== "admin") notFound();
  const { reports, total } = await listReportedComments();

  return (
    <>
      <StudioHeader user={{ email: user.email, name: user.name, tier: user.tier, role: user.role, viewingAsFree: user.viewingAsFree }} />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <h1 className="font-serif text-3xl font-bold text-ink-900">Admin</h1>
        <AdminNav current="reports" />
        <p className="mt-4 text-sm text-ink-500">Comments readers reported, the longest-waiting first.</p>
        <div className="mt-5">
          <ReportQueue initial={reports} total={total} />
        </div>
      </main>
    </>
  );
}
