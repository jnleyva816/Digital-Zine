import { createHmac } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { feedSelect, toFeedZines, type FeedPage } from "./follows";
import { arrangeForDiversity, CREATOR_CAP, HALF_LIFE_HOURS, TRENDING_PAGE_SIZE, TRENDING_WEIGHTS, WINDOW_DAYS } from "./ranking";

/**
 * Discover (DIG-116, decisions 0007, 0023, 0034). Trending is precomputed by `scoreTrending`, so the
 * page is one indexed query on `trendingRank`; New is one indexed query on `publishedAt`. Both
 * list only published, public zines that are in Discover, by active creators.
 */

export type DiscoverTab = "trending" | "new";

/** How many zines Trending ranks. Anything past this would sit beyond page 100. */
const RANK_LIMIT = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;

const listed = {
  published: true,
  visibility: "public",
  inDiscover: true,
  owner: { deactivatedAt: null },
} as const satisfies Prisma.ZineWhereInput;

/**
 * Who a view belongs to, for one-per-day counting. Signed in: the account. Signed out: a keyed hash
 * of the IP and browser, with a key derived from `AUTH_SECRET` and the day, so the raw IP is never
 * stored and the same reader cannot be linked from one day to the next.
 */
export function visitorKey(userId: string | null, ip: string, userAgent: string, day: string): string {
  if (userId) return `u:${userId}`;
  const secret = process.env.AUTH_SECRET ?? "";
  const dayKey = createHmac("sha256", secret).update(`zine-view:${day}`).digest();
  return `a:${createHmac("sha256", dayKey).update(`${ip}|${userAgent}`).digest("base64url").slice(0, 32)}`;
}

/** Records one view of a public zine for today. The creator's own views are never recorded. */
export async function recordView(
  zine: { id: string; ownerId: string },
  viewerId: string | null,
  ip: string,
  userAgent: string,
  now = new Date()
): Promise<void> {
  if (viewerId === zine.ownerId) return;
  const day = now.toISOString().slice(0, 10);
  await prisma.zineView.createMany({
    data: [{ zineId: zine.id, day: new Date(day), visitor: visitorKey(viewerId, ip, userAgent, day) }],
    skipDuplicates: true,
  });
}

/**
 * Recomputes every listed zine's Trending score and rank (run every 15 minutes). An event is one
 * reader's like, photo like, first comment, unique daily view, or a follow made from the zine's
 * byline, by an active account other than the creator, within the window. Each is worth its
 * weight halved every half-life. Ranks spread creators out page by page. Old views are deleted.
 */
export async function scoreTrending(now = new Date()): Promise<{ ranked: number }> {
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const halfLifeSeconds = HALF_LIFE_HOURS * 60 * 60;
  const w = TRENDING_WEIGHTS;
  const nowTs = Prisma.sql`CAST(${now.toISOString()} AS timestamp)`;
  const sinceTs = Prisma.sql`CAST(${since.toISOString()} AS timestamp)`;

  const rows = await prisma.$queryRaw<{ id: string; creatorId: string; score: number }[]>`
    WITH eligible AS (
      SELECT z.id, z."ownerId"
      FROM "Zine" z JOIN "User" o ON o.id = z."ownerId"
      WHERE z.published AND z.visibility = 'public' AND z."inDiscover" AND o."deactivatedAt" IS NULL
    ),
    events AS (
      SELECT l."zineId" AS zid, l."createdAt" AS t, ${w.zineLike}::float8 AS w
      FROM "ZineLike" l JOIN eligible e ON e.id = l."zineId" JOIN "User" u ON u.id = l."userId"
      WHERE l."userId" <> e."ownerId" AND u."deactivatedAt" IS NULL AND l."createdAt" >= ${sinceTs}
      UNION ALL
      SELECT p."zineId", p."createdAt", ${w.photoLike}::float8
      FROM "PhotoLike" p JOIN eligible e ON e.id = p."zineId" JOIN "User" u ON u.id = p."userId"
      WHERE p."userId" <> e."ownerId" AND u."deactivatedAt" IS NULL AND p."createdAt" >= ${sinceTs}
      UNION ALL
      SELECT c."zineId", MIN(c."createdAt"), ${w.comment}::float8
      FROM "Comment" c JOIN eligible e ON e.id = c."zineId" JOIN "User" u ON u.id = c."authorId"
      WHERE c."authorId" <> e."ownerId" AND u."deactivatedAt" IS NULL AND c."createdAt" >= ${sinceTs}
      GROUP BY c."zineId", c."authorId"
      UNION ALL
      SELECT v."zineId", v."createdAt", ${w.view}::float8
      FROM "ZineView" v JOIN eligible e ON e.id = v."zineId"
      WHERE v.visitor <> 'u:' || e."ownerId" AND v."createdAt" >= ${sinceTs}
      UNION ALL
      SELECT f."sourceZineId", f."createdAt", ${w.follow}::float8
      FROM "Follow" f JOIN eligible e ON e.id = f."sourceZineId" JOIN "User" u ON u.id = f."followerId"
      WHERE f."followerId" <> e."ownerId" AND u."deactivatedAt" IS NULL AND f."createdAt" >= ${sinceTs}
    )
    SELECT e.id, e."ownerId" AS "creatorId",
      SUM(ev.w * power(0.5, GREATEST(0, EXTRACT(EPOCH FROM (${nowTs} - ev.t))) / ${halfLifeSeconds}::float8))::float8 AS score
    FROM events ev JOIN eligible e ON e.id = ev.zid
    GROUP BY e.id, e."ownerId"
    ORDER BY score DESC, e.id DESC
    LIMIT ${RANK_LIMIT}
  `;

  const ranked = arrangeForDiversity(rows.filter((r) => r.score > 0), TRENDING_PAGE_SIZE, CREATOR_CAP);
  const ids = ranked.map((r) => r.id);
  const scores = ranked.map((r) => r.score);
  const ranks = ranked.map((_, i) => i + 1);

  await prisma.$transaction([
    prisma.$executeRaw`UPDATE "Zine" SET "trendingRank" = NULL, "trendingScore" = 0 WHERE "trendingRank" IS NOT NULL OR "trendingScore" <> 0`,
    prisma.$executeRaw`
      UPDATE "Zine" z SET "trendingScore" = v.score, "trendingRank" = v.rank
      FROM (SELECT unnest(${ids}::text[]) AS id, unnest(${scores}::float8[]) AS score, unnest(${ranks}::int[]) AS rank) v
      WHERE z.id = v.id`,
    prisma.zineView.deleteMany({ where: { day: { lt: new Date(since.toISOString().slice(0, 10)) } } }),
  ]);
  return { ranked: ranked.length };
}

const TRENDING_CURSOR = /^[1-9][0-9]{0,6}$/;
const NEW_CURSOR = /^[A-Za-z0-9_-]{1,64}$/;

export function isDiscoverCursor(tab: DiscoverTab, value: string): boolean {
  return (tab === "trending" ? TRENDING_CURSOR : NEW_CURSOR).test(value);
}

/** A page of Trending (by precomputed rank) or New (newest first). Invalid cursors start over. */
export async function discoverPage(tab: DiscoverTab, cursor: string | null): Promise<FeedPage> {
  const valid = cursor !== null && isDiscoverCursor(tab, cursor) ? cursor : null;
  if (tab === "trending") {
    const rows = await prisma.zine.findMany({
      where: { ...listed, trendingRank: valid ? { gt: Number(valid) } : { not: null } },
      orderBy: { trendingRank: "asc" },
      take: TRENDING_PAGE_SIZE + 1,
      select: { ...feedSelect, trendingRank: true },
    });
    const more = rows.length > TRENDING_PAGE_SIZE;
    const page = more ? rows.slice(0, TRENDING_PAGE_SIZE) : rows;
    return { zines: await toFeedZines(page), nextCursor: more ? String(page[page.length - 1].trendingRank) : null };
  }
  const rows = await prisma.zine.findMany({
    where: listed,
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: TRENDING_PAGE_SIZE + 1,
    ...(valid ? { cursor: { id: valid }, skip: 1 } : {}),
    select: feedSelect,
  });
  const more = rows.length > TRENDING_PAGE_SIZE;
  const page = more ? rows.slice(0, TRENDING_PAGE_SIZE) : rows;
  return { zines: await toFeedZines(page), nextCursor: more ? page[page.length - 1].id : null };
}
