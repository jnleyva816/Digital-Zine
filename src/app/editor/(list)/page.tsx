import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { zineLimitFor, zineLimitMessage } from "@/lib/billing/limits";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { prisma } from "@/lib/prisma";
import { listBoards } from "@/lib/board/boards";
import { withUserLock } from "@/lib/billing/usage";
import { StudioHeader } from "@/components/layout/StudioHeader";
import { NewZineForm } from "@/components/editor/NewZineForm";
import { NewZineSheet } from "@/components/editor/NewZineSheet";
import { ZineList, type ZineCard } from "@/components/editor/ZineList";

export const metadata: Metadata = {
  title: "Your zines",
  robots: { index: false, follow: false },
};

export default async function ZineListPage({ searchParams }: { searchParams: Promise<{ board?: string | string[] }> }) {
  const { board: fromBoard } = await searchParams;
  const user = await getAuthenticatedUser();
  if (!user) redirect("/signin?callbackUrl=%2Feditor");

  const [zines, boards] = await Promise.all([
    prisma.zine.findMany({
      where: { ownerId: user.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        slug: true,
        published: true,
        updatedAt: true,
        _count: { select: { pages: true } },
        // The first page's photo is the cover (DIG-159).
        pages: { orderBy: { pageNumber: "asc" }, take: 1, select: { content: true } },
      },
    }),
    withUserLock(user.id, (tx) => listBoards(user.id, tx)),
  ]);

  const firstAsset = (z: (typeof zines)[number]) => {
    const id = (z.pages[0]?.content as { assetId?: unknown } | null)?.assetId;
    return typeof id === "string" ? id : null;
  };
  const coverIds = zines.map(firstAsset).filter((v): v is string => v !== null);
  // Only this creator's ready photos: a page never shows someone else's asset, whatever its content says.
  const covers = new Map(
    (
      await prisma.mediaAsset.findMany({
        where: { ownerId: user.id, id: { in: coverIds }, status: "ready" },
        select: { id: true, publicUrl: true, width: true },
      })
    ).map((a) => [a.id, { src: a.publicUrl, width: a.width }])
  );

  const cards: ZineCard[] = zines.map((z) => {
    const assetId = firstAsset(z);
    return {
      id: z.id,
      title: z.title,
      published: z.published,
      pageCount: z._count.pages,
      updatedAt: z.updatedAt.toISOString(),
      cover: assetId ? (covers.get(assetId) ?? null) : null,
      publicPath: z.published ? publicZinePath(user.publicId, z.slug) : null,
    };
  });

  const latest = zines[0];
  const zineLimit = zineLimitFor(user.tier);
  const limitReached = zineLimit !== null && zines.length >= zineLimit ? zineLimitMessage(zineLimit) : null;
  const formProps = {
    boards: boards.map((b) => ({ id: b.id, name: b.name })),
    initialBoardId: typeof fromBoard === "string" ? fromBoard : undefined,
    limitReached,
  };

  return (
    <>
      <StudioHeader
        user={{ email: user.email, name: user.name, tier: user.tier, role: user.role, viewingAsFree: user.viewingAsFree }}
        activeZineId={latest?.id ?? null}
        publishedPath={latest?.published ? publicZinePath(user.publicId, latest.slug) : null}
      />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-serif text-4xl leading-tight text-foreground">Zines</h1>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
              Sequence photos from your board into pages, then publish.
            </p>
          </div>
          <NewZineSheet {...formProps} />
        </div>

        {/* Wide screens keep the form on the page; small screens open it from "+ New". */}
        <div className="mt-6 hidden lg:block">
          <NewZineForm {...formProps} />
        </div>

        {zines.length === 0 ? (
          <div className="mt-6 rounded-card border border-border bg-card px-6 py-12 text-center">
            <h2 className="font-serif text-2xl leading-tight text-foreground">No zines yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              <span className="lg:hidden">Tap New to start your first zine.</span>
              <span className="hidden lg:inline">Give your first zine a title above.</span> Nothing is public until you
              publish it.
            </p>
          </div>
        ) : (
          <div className="mt-6">
            <ZineList zines={cards} />
          </div>
        )}
      </main>
    </>
  );
}
