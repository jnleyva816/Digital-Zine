import { prisma } from "@/lib/prisma";

/**
 * Likes on zines and on photos inside a zine (DIG-113, decisions 0007 and 0032). One like per
 * person: the primary key makes a repeated like a no-op, and counts are read with COUNT, so
 * concurrent requests stay correct. A photo like is keyed to zine + asset, never the page row,
 * because an editor save recreates the pages. Likes by deactivated accounts are not counted.
 */

export interface LikeState {
  count: number;
  /** The viewer has liked it. Always false for a signed-out reader. */
  liked: boolean;
}

export interface ZineLikes {
  zine: LikeState;
  /** Keyed by asset ID, for the photos asked about. */
  photos: Record<string, LikeState>;
}

const ACTIVE = { user: { deactivatedAt: null } } as const;

/** Whether `assetId` is a photo (not a recipe card) on one of the zine's current pages. */
export async function isPhotoInZine(zineId: string, ownerId: string, assetId: string): Promise<boolean> {
  const [page, asset] = await Promise.all([
    prisma.zinePage.findFirst({ where: { zineId, content: { path: ["assetId"], equals: assetId } }, select: { id: true } }),
    prisma.mediaAsset.findFirst({ where: { id: assetId, ownerId, kind: "photo" }, select: { id: true } }),
  ]);
  return page !== null && asset !== null;
}

/** Likes or unlikes the zine, or a photo in it when `assetId` is set. Idempotent both ways. */
export async function setLike(zineId: string, userId: string, assetId: string | null, liked: boolean): Promise<LikeState> {
  if (assetId) {
    if (liked) await prisma.photoLike.createMany({ data: [{ zineId, assetId, userId }], skipDuplicates: true });
    else await prisma.photoLike.deleteMany({ where: { zineId, assetId, userId } });
    return { liked, count: await prisma.photoLike.count({ where: { zineId, assetId, ...ACTIVE } }) };
  }
  if (liked) await prisma.zineLike.createMany({ data: [{ zineId, userId }], skipDuplicates: true });
  else await prisma.zineLike.deleteMany({ where: { zineId, userId } });
  return { liked, count: await prisma.zineLike.count({ where: { zineId, ...ACTIVE } }) };
}

/** The zine's like count and those of the given photos, with what this viewer has liked. */
export async function likesFor(zineId: string, viewerId: string | null, assetIds: string[]): Promise<ZineLikes> {
  const ids = [...new Set(assetIds)];
  const [zineCount, zineMine, photoCounts, photoMine] = await Promise.all([
    prisma.zineLike.count({ where: { zineId, ...ACTIVE } }),
    viewerId ? prisma.zineLike.count({ where: { zineId, userId: viewerId } }) : 0,
    ids.length
      ? prisma.photoLike.groupBy({ by: ["assetId"], where: { zineId, assetId: { in: ids }, ...ACTIVE }, _count: { _all: true } })
      : [],
    viewerId && ids.length
      ? prisma.photoLike.findMany({ where: { zineId, userId: viewerId, assetId: { in: ids } }, select: { assetId: true } })
      : [],
  ]);
  const counts = new Map(photoCounts.map((r) => [r.assetId, r._count._all]));
  const mine = new Set(photoMine.map((r) => r.assetId));
  const photos: Record<string, LikeState> = {};
  for (const id of ids) photos[id] = { count: counts.get(id) ?? 0, liked: mine.has(id) };
  return { zine: { count: zineCount, liked: zineMine > 0 }, photos };
}
