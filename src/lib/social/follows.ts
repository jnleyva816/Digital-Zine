import { prisma } from "@/lib/prisma";
import { toZineCards, zineCardSelect, type ProfileZine } from "@/lib/profile/public-profile";
import { blockedEitherWay } from "./blocks";

/**
 * Following creators (DIG-115, decision 0033). The primary key makes following idempotent. No one
 * follows across a block, and a block deletes the follows both ways (`blockUser`). Deactivated
 * accounts are left out of counts and the feed.
 */

export const FEED_PAGE_SIZE = 20;

export type FeedZine = ProfileZine & { creator: { name: string | null; handle: string | null; publicId: string } };

export interface FeedPage {
  zines: FeedZine[];
  nextCursor: string | null;
}

const CURSOR = /^[A-Za-z0-9_-]{1,64}$/;
export const isFeedCursor = (value: string) => CURSOR.test(value);

/**
 * Follows or unfollows. Idempotent both ways. Returns the followed account's follower count.
 * `sourceZineId` is the zine whose byline the follow came from (DIG-116); a repeat follow keeps the first.
 */
export async function setFollow(
  followerId: string,
  followedId: string,
  following: boolean,
  sourceZineId: string | null = null
): Promise<{ following: boolean; followers: number }> {
  if (following) await prisma.follow.createMany({ data: [{ followerId, followedId, sourceZineId }], skipDuplicates: true });
  else await prisma.follow.deleteMany({ where: { followerId, followedId } });
  return { following, followers: (await followCounts(followedId)).followers };
}

export async function isFollowing(followerId: string, followedId: string): Promise<boolean> {
  const row = await prisma.follow.findUnique({ where: { followerId_followedId: { followerId, followedId } }, select: { createdAt: true } });
  return row !== null;
}

/** How many active accounts follow `userId`, and how many active accounts it follows. */
export async function followCounts(userId: string): Promise<{ followers: number; following: number }> {
  const [followers, following] = await Promise.all([
    prisma.follow.count({ where: { followedId: userId, follower: { deactivatedAt: null } } }),
    prisma.follow.count({ where: { followerId: userId, followed: { deactivatedAt: null } } }),
  ]);
  return { followers, following };
}

/**
 * The Following feed: published public zines (decision 0023) by active creators the viewer
 * follows, newest first. Creators blocked either way are left out even if a follow remains.
 */
export async function followingFeed(viewerId: string, cursor: string | null): Promise<FeedPage> {
  const hidden = await blockedEitherWay(viewerId);
  const rows = await prisma.zine.findMany({
    where: {
      published: true,
      visibility: "public",
      owner: { deactivatedAt: null, followers: { some: { followerId: viewerId } } },
      ...(hidden.length ? { ownerId: { notIn: hidden } } : {}),
    },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: FEED_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: feedSelect,
  });
  const more = rows.length > FEED_PAGE_SIZE;
  const page = more ? rows.slice(0, FEED_PAGE_SIZE) : rows;
  return { zines: await toFeedZines(page), nextCursor: more ? page[page.length - 1].id : null };
}

/** The zine fields a feed card needs, with its creator (the Following feed, Discover). */
export const feedSelect = { ...zineCardSelect, owner: { select: { publicId: true, name: true, handle: true } } } as const;

type FeedRow = Parameters<typeof toZineCards>[0][number] & { owner: { publicId: string; name: string | null; handle: string | null } };

/** Cards for feed rows, each naming its creator. */
export async function toFeedZines(rows: FeedRow[]): Promise<FeedZine[]> {
  const cards = await toZineCards(rows);
  return cards.map((card, i) => ({
    ...card,
    creator: { name: rows[i].owner.name?.trim() || null, handle: rows[i].owner.handle, publicId: rows[i].owner.publicId },
  }));
}
