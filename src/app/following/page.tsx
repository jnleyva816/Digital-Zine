import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StudioHeader } from "@/components/layout/StudioHeader";
import { ZineCardGrid } from "@/components/zine/ZineCardGrid";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { followingFeed, isFeedCursor } from "@/lib/social/follows";
import { publicZinePath } from "@/lib/zine/public-zine-path";

export const metadata: Metadata = {
  title: "Following",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ cursor?: string | string[] }> };

/** The Following feed (DIG-115, decision 0033): new public zines by the creators you follow, newest first. */
export default async function FollowingPage({ searchParams }: Props) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/signin?callbackUrl=%2Ffollowing");

  const raw = (await searchParams).cursor;
  const cursor = typeof raw === "string" && isFeedCursor(raw) ? raw : null;

  const [feed, latestZine] = await Promise.all([
    followingFeed(user.id, cursor),
    prisma.zine.findFirst({
      where: { ownerId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, slug: true, published: true },
    }),
  ]);

  return (
    <>
      <StudioHeader
        user={{ email: user.email, name: user.name, tier: user.tier, role: user.role, viewingAsFree: user.viewingAsFree }}
        activeZineId={latestZine?.id ?? null}
        publishedPath={latestZine?.published ? publicZinePath(user.publicId, latestZine.slug) : null}
      />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="font-serif text-3xl font-bold text-ink-900">Following</h1>
        <p className="mt-2 text-sm text-ink-500">New zines from the creators you follow.</p>

        <div className="mt-8">
          {feed.zines.length === 0 ? (
            <div className="border border-paper-300 bg-paper-50 p-6 text-center text-sm text-ink-700">
              {cursor ? (
                <p>No older zines.</p>
              ) : (
                <>
                  <p className="font-medium text-ink-900">Nothing here yet.</p>
                  <p className="mt-1">Follow a creator from their profile or one of their zines, and their new zines will show up here.</p>
                </>
              )}
            </div>
          ) : (
            <ZineCardGrid zines={feed.zines} label="Zines from creators you follow" />
          )}
        </div>

        {feed.nextCursor || cursor ? (
          <nav aria-label="Feed pages" className="mt-10 flex flex-wrap gap-3">
            {cursor ? (
              <Link
                href="/following"
                className="inline-flex min-h-11 items-center border border-paper-300 bg-paper-50 px-4 text-sm font-medium text-ink-900 hover:border-ink-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500"
              >
                Newest zines
              </Link>
            ) : null}
            {feed.nextCursor ? (
              <Link
                href={`/following?cursor=${encodeURIComponent(feed.nextCursor)}`}
                className="inline-flex min-h-11 items-center border border-paper-300 bg-paper-50 px-4 text-sm font-medium text-ink-900 hover:border-ink-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500"
              >
                Older zines
              </Link>
            ) : null}
          </nav>
        ) : null}
      </main>
    </>
  );
}
