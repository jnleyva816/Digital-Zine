import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { zineLimitFor, zineLimitMessage } from "@/lib/billing/limits";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { prisma } from "@/lib/prisma";
import { listBoards } from "@/lib/board/boards";
import { withUserLock } from "@/lib/billing/usage";
import { StudioHeader } from "@/components/layout/StudioHeader";
import Link from "next/link";
import { NewZineButton } from "@/components/editor/NewZineButton";
import { ZineList, type ZineCard } from "@/components/editor/ZineList";

export const metadata: Metadata = {
  title: "Your zines",
  robots: { index: false, follow: false },
};

/** How many page photos a card shows: the cover and three small ones after it (DIG-131). */
const CARD_PHOTOS = 4;

export default async function ZineListPage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string | string[]; new?: string | string[] }>;
}) {
  const { board: fromBoard, new: openNew } = await searchParams;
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
        createdAt: true,
        board: { select: { name: true } },
        _count: { select: { pages: true } },
        // The first page's photo is the cover (DIG-159); the next few are the card's thumbnails (DIG-131).
        pages: { orderBy: { pageNumber: "asc" }, take: CARD_PHOTOS, select: { content: true } },
      },
    }),
    withUserLock(user.id, (tx) => listBoards(user.id, tx)),
  ]);

  const assetIdOf = (content: unknown) => {
    const id = (content as { assetId?: unknown } | null)?.assetId;
    return typeof id === "string" ? id : null;
  };
  const photoIds = zines.flatMap((z) => z.pages.map((p) => assetIdOf(p.content))).filter((v): v is string => v !== null);
  // Only this creator's ready photos: a page never shows someone else's asset, whatever its content says.
  const photos = new Map(
    (
      await prisma.mediaAsset.findMany({
        where: { ownerId: user.id, id: { in: photoIds }, status: "ready" },
        select: { id: true, publicUrl: true, width: true },
      })
    ).map((a) => [a.id, { src: a.publicUrl, width: a.width }])
  );
  const photoOf = (content: unknown) => {
    const id = assetIdOf(content);
    return id ? (photos.get(id) ?? null) : null;
  };

  const cards: ZineCard[] = zines.map((z) => ({
    id: z.id,
    title: z.title,
    published: z.published,
    pageCount: z._count.pages,
    boardName: z.board.name,
    updatedAt: z.updatedAt.toISOString(),
    createdAt: z.createdAt.toISOString(),
    cover: z.pages[0] ? photoOf(z.pages[0].content) : null,
    thumbs: z.pages
      .slice(1)
      .map((p) => photoOf(p.content))
      .filter((p): p is NonNullable<typeof p> => p !== null),
    publicPath: z.published ? publicZinePath(user.publicId, z.slug) : null,
  }));

  const latest = zines[0];
  const zineLimit = zineLimitFor(user.tier);
  const limitReached = zineLimit !== null && zines.length >= zineLimit ? zineLimitMessage(zineLimit) : null;
  const newZine = (
    <NewZineButton
      boards={boards}
      initialBoardId={typeof fromBoard === "string" ? fromBoard : undefined}
      limitReached={limitReached}
      openOnLoad={openNew === "1"}
    />
  );

  return (
    <>
      <StudioHeader
        user={{ email: user.email, name: user.name, tier: user.tier, role: user.role, viewingAsFree: user.viewingAsFree }}
        activeZineId={latest?.id ?? null}
        publishedPath={latest?.published ? publicZinePath(user.publicId, latest.slug) : null}
      />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:max-w-6xl lg:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-serif text-4xl leading-tight text-foreground">Zines</h1>
            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
              Sequence photos from your board into pages, then publish.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {/* The plan limit, shown up front instead of as an error after creating (DIG-131). */}
            {zineLimit !== null ? (
              <p className="text-sm text-muted-foreground">
                {zines.length} of {zineLimit} {zineLimit === 1 ? "zine" : "zines"} on Free ·{" "}
                <Link href="/billing" className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline">
                  Upgrade
                </Link>
              </p>
            ) : null}
            {newZine}
          </div>
        </div>

        {zines.length === 0 ? (
          <div className="mt-6 rounded-card border border-border bg-card px-6 py-12 text-center">
            <h2 className="font-serif text-2xl leading-tight text-foreground">No zines yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              A zine is a sequence of photos from one of your boards. Pick a board and a title to start. Nothing is public
              until you publish it.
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
