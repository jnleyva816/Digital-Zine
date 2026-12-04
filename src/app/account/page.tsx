import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { isRecentSignIn } from "@/lib/auth/account-deletion";
import { prisma } from "@/lib/prisma";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { StudioHeader } from "@/components/layout/StudioHeader";
import { DeleteAccountPanel } from "@/components/account/DeleteAccountPanel";
import { ProfilePanel } from "@/components/account/ProfilePanel";
import { BlockButton } from "@/components/social/BlockButton";
import { listBlocked } from "@/lib/social/blocks";

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/signin?callbackUrl=%2Faccount");

  const [account, latestZine, blocked] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, handle: true, name: true, bio: true } }),
    prisma.zine.findFirst({
      where: { ownerId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, slug: true, published: true },
    }),
    listBlocked(user.id),
  ]);

  return (
    <>
      <StudioHeader
        user={{ email: user.email, name: user.name, tier: user.tier, role: user.role, viewingAsFree: user.viewingAsFree }}
        activeZineId={latestZine?.id ?? null}
        publishedPath={latestZine?.published ? publicZinePath(user.publicId, latestZine.slug) : null}
      />
      <main className="mx-auto max-w-2xl stack-y-6 px-4 py-8 sm:px-6">
        <div>
          <h1 className="font-serif text-3xl font-bold text-ink-900">Account</h1>
          <p className="mt-1 text-sm text-ink-500">
            Signed in as <span className="break-all font-medium text-ink-700">{user.email}</span>.
          </p>
        </div>
        <ProfilePanel initial={{ handle: account?.handle ?? null, name: account?.name ?? null, bio: account?.bio ?? null }} />
        <section aria-labelledby="blocked-title" className="border border-paper-300 bg-paper-50 p-5">
          <h2 id="blocked-title" className="font-serif text-xl font-bold text-ink-900">
            Blocked accounts
          </h2>
          {blocked.length === 0 ? (
            <p className="mt-2 text-sm text-ink-500">You haven&apos;t blocked anyone.</p>
          ) : (
            <ul className="mt-3 divide-y divide-paper-300">
              {blocked.map((b) => {
                const name = b.name?.trim() || (b.handle ? `@${b.handle}` : "A reader");
                return (
                  <li key={b.publicId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-sm text-ink-900">{name}</span>
                    <BlockButton publicId={b.publicId} name={name} initialBlocked />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <DeleteAccountPanel
          email={user.email}
          hasPassword={Boolean(account?.passwordHash)}
          recentSignIn={isRecentSignIn(user.signedInAt)}
          subscribed={user.billingTier === "pro"}
        />
      </main>
    </>
  );
}
