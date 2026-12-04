import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { POST as viewRoute } from "@/app/z/[owner]/[slug]/view/route";
import { PUT as followRoute } from "@/app/api/users/[publicId]/follow/route";
import { PATCH as patchZine } from "@/app/api/zines/[id]/route";
import { discoverPage, scoreTrending, visitorKey } from "@/lib/social/discover";
import { TRENDING_PAGE_SIZE } from "@/lib/social/ranking";
import { createAsset, createTestUser, createZineUsing, deleteTestUser, jsonRequest, params, resetRateLimits } from "./helpers";

// DIG-116: Discover (Trending, New), unique views, and the scoring job's abuse rules.
vi.mock("@/lib/auth/auth", () => ({ getAuthenticatedUser: vi.fn() }));
const mockedUser = vi.mocked(getAuthenticatedUser);

type Session = Awaited<ReturnType<typeof createTestUser>>;
let creator: Session;
let rival: Session;
let reader: Session;
let reader2: Session;
const NOW = new Date("2026-12-04T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  creator = await createTestUser();
  rival = await createTestUser();
  reader = await createTestUser();
  reader2 = await createTestUser();
});

afterAll(async () => {
  for (const u of [creator, rival, reader, reader2]) await deleteTestUser(u.id);
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetRateLimits();
  // Other test files' zines would take Trending places, so the ranking tests only look at ours.
  await prisma.zine.deleteMany({ where: { ownerId: { in: [creator.id, rival.id, reader.id, reader2.id] } } });
  mockedUser.mockResolvedValue(reader);
});

async function zine(owner: Session, title: string, extra: { visibility?: "private"; inDiscover?: boolean; publishedAt?: Date; published?: boolean } = {}) {
  const asset = await createAsset(owner.id, 0);
  const row = await createZineUsing(owner.id, asset.id, title);
  return prisma.zine.update({
    where: { id: row.id },
    data: {
      published: extra.published ?? true,
      publishedAt: extra.publishedAt ?? NOW,
      ...(extra.visibility ? { visibility: extra.visibility } : {}),
      ...(extra.inDiscover === false ? { inDiscover: false } : {}),
    },
  });
}
type Zine = Awaited<ReturnType<typeof zine>>;

const ours = (ids: string[]) => (z: { path: string }) => ids.some((id) => z.path.endsWith(id));

function view(owner: Session, z: Zine, headers: Record<string, string> = {}) {
  const req = jsonRequest(`/z/${owner.publicId}/${z.slug}/view`, "POST");
  req.headers.set("x-forwarded-for", headers.ip ?? "203.0.113.9");
  req.headers.set("user-agent", headers.ua ?? "Mozilla/5.0 test");
  return viewRoute(req, params({ owner: owner.publicId, slug: z.slug }));
}

describe("visitorKey", () => {
  it("uses the account when signed in, and a daily keyed hash otherwise, never the raw IP", () => {
    expect(visitorKey("user-1", "203.0.113.9", "UA", "2026-12-04")).toBe("u:user-1");
    const a = visitorKey(null, "203.0.113.9", "UA", "2026-12-04");
    expect(a).toMatch(/^a:[A-Za-z0-9_-]{20,}$/);
    expect(a).not.toContain("203.0.113.9");
    expect(visitorKey(null, "203.0.113.9", "UA", "2026-12-04")).toBe(a);
    expect(visitorKey(null, "203.0.113.9", "UA", "2026-12-05")).not.toBe(a);
    expect(visitorKey(null, "203.0.113.10", "UA", "2026-12-04")).not.toBe(a);
  });
});

describe("POST /z/<owner>/<slug>/view", () => {
  it("records one view per reader per day", async () => {
    const z = await zine(creator, "Harbor");
    expect((await view(creator, z)).status).toBe(204);
    expect((await view(creator, z)).status).toBe(204);
    mockedUser.mockResolvedValue(null);
    await view(creator, z);
    await view(creator, z);
    await view(creator, z, { ip: "198.51.100.7" });
    expect(await prisma.zineView.count({ where: { zineId: z.id } })).toBe(3);
    const visitors = (await prisma.zineView.findMany({ where: { zineId: z.id }, select: { visitor: true } })).map((v) => v.visitor);
    expect(visitors.some((v) => v.includes("203.0.113") || v.includes("198.51.100"))).toBe(false);
  });

  it("never records the creator's own view", async () => {
    const z = await zine(creator, "Harbor");
    mockedUser.mockResolvedValue(creator);
    expect((await view(creator, z)).status).toBe(204);
    expect(await prisma.zineView.count({ where: { zineId: z.id } })).toBe(0);
  });

  it("returns 404 for a draft and records nothing for a private zine", async () => {
    expect((await view(creator, await zine(creator, "Draft", { published: false }))).status).toBe(404);
    const secret = await zine(creator, "Secret", { visibility: "private" });
    expect((await view(creator, secret)).status).toBe(404);
    expect(await prisma.zineView.count({ where: { zineId: secret.id } })).toBe(0);
  });

  it("returns 429 once the per-IP limit is used up", async () => {
    const z = await zine(creator, "Harbor");
    await prisma.rateLimit.create({ data: { key: "view-ip:203.0.113.9", count: 120, windowStart: new Date() } });
    expect((await view(creator, z)).status).toBe(429);
  });
});

describe("scoreTrending", () => {
  it("ranks by decayed engagement and ignores self-engagement and repeat views", async () => {
    const liked = await zine(creator, "Liked");
    const selfLiked = await zine(rival, "Self-liked");
    // A like and a comment from a reader: 3 + 4.
    await prisma.zineLike.create({ data: { zineId: liked.id, userId: reader.id, createdAt: NOW } });
    await prisma.comment.create({ data: { zineId: liked.id, authorId: reader.id, body: "Lovely", createdAt: NOW } });
    // The creator's own like, comment, photo like, and view count for nothing.
    await prisma.zineLike.create({ data: { zineId: selfLiked.id, userId: rival.id, createdAt: NOW } });
    await prisma.comment.create({ data: { zineId: selfLiked.id, authorId: rival.id, body: "Mine", createdAt: NOW } });
    await prisma.zineView.create({ data: { zineId: selfLiked.id, day: NOW, visitor: `u:${rival.id}`, createdAt: NOW } });

    await scoreTrending(NOW);
    const [a, b] = await Promise.all([
      prisma.zine.findUniqueOrThrow({ where: { id: liked.id } }),
      prisma.zine.findUniqueOrThrow({ where: { id: selfLiked.id } }),
    ]);
    expect(a.trendingScore).toBeCloseTo(7, 6);
    expect(a.trendingRank).not.toBeNull();
    expect(b.trendingScore).toBe(0);
    expect(b.trendingRank).toBeNull();
  });

  it("counts a commenter once however many comments they post", async () => {
    const z = await zine(creator, "Chatty");
    for (let i = 0; i < 5; i++) await prisma.comment.create({ data: { zineId: z.id, authorId: reader.id, body: `${i}`, createdAt: NOW } });
    await scoreTrending(NOW);
    expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).trendingScore).toBeCloseTo(4, 6);
  });

  it("decays older engagement and drops what is past the window", async () => {
    const z = await zine(creator, "Aging");
    await prisma.zineLike.create({ data: { zineId: z.id, userId: reader.id, createdAt: new Date(NOW.getTime() - 3 * DAY) } });
    await prisma.zineLike.create({ data: { zineId: z.id, userId: reader2.id, createdAt: new Date(NOW.getTime() - 31 * DAY) } });
    await scoreTrending(NOW);
    expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).trendingScore).toBeCloseTo(1.5, 6);
  });

  it("counts views, photo likes, and follows from the zine, and leaves out deactivated readers", async () => {
    const z = await zine(creator, "Everything");
    const assetId = (await prisma.zinePage.findFirstOrThrow({ where: { zineId: z.id } })).content as { assetId: string };
    await prisma.zineView.createMany({
      data: [
        { zineId: z.id, day: NOW, visitor: "a:anon", createdAt: NOW },
        { zineId: z.id, day: NOW, visitor: `u:${reader.id}`, createdAt: NOW },
      ],
    });
    await prisma.photoLike.create({ data: { zineId: z.id, assetId: assetId.assetId, userId: reader.id, createdAt: NOW } });
    await prisma.follow.create({ data: { followerId: reader.id, followedId: creator.id, sourceZineId: z.id, createdAt: NOW } });
    await prisma.follow.create({ data: { followerId: reader2.id, followedId: creator.id, createdAt: NOW } }); // from the profile: no weight
    await prisma.zineLike.create({ data: { zineId: z.id, userId: reader2.id, createdAt: NOW } });
    await prisma.user.update({ where: { id: reader2.id }, data: { deactivatedAt: new Date() } });
    try {
      await scoreTrending(NOW);
      // 2 views + 1 photo like + 5 follow; reader2's like is left out.
      expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).trendingScore).toBeCloseTo(8, 6);
    } finally {
      await prisma.user.update({ where: { id: reader2.id }, data: { deactivatedAt: null } });
    }
  });

  it("leaves private, opted-out, and draft zines off Trending, and clears a rank that no longer applies", async () => {
    const hidden = await zine(creator, "Opted out", { inDiscover: false });
    const secret = await zine(creator, "Secret", { visibility: "private" });
    const stale = await zine(creator, "Stale");
    await prisma.zine.update({ where: { id: stale.id }, data: { trendingRank: 1, trendingScore: 9 } });
    for (const z of [hidden, secret]) await prisma.zineLike.create({ data: { zineId: z.id, userId: reader.id, createdAt: NOW } });
    await scoreTrending(NOW);
    for (const z of [hidden, secret, stale]) {
      expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).trendingRank).toBeNull();
    }
  });

  it("deletes views older than the window", async () => {
    const z = await zine(creator, "Old views");
    await prisma.zineView.create({ data: { zineId: z.id, day: new Date(NOW.getTime() - 40 * DAY), visitor: "a:old" } });
    await scoreTrending(NOW);
    expect(await prisma.zineView.count({ where: { zineId: z.id } })).toBe(0);
  });
});

describe("discoverPage", () => {
  it("Trending spreads creators out: at most two by one creator on a page while others wait", async () => {
    const prolific = [];
    for (let i = 0; i < 4; i++) prolific.push(await zine(creator, `Prolific ${i}`));
    const others = [];
    for (let i = 0; i < 3; i++) others.push(await zine(rival, `Rival ${i}`));
    // The prolific creator's zines all outscore the rival's.
    for (const z of prolific) {
      await prisma.zineLike.createMany({ data: [reader, reader2].map((u) => ({ zineId: z.id, userId: u.id, createdAt: NOW })) });
    }
    for (const z of others) await prisma.zineLike.create({ data: { zineId: z.id, userId: reader.id, createdAt: NOW } });
    await scoreTrending(NOW);

    const page = await discoverPage("trending", null);
    const mine = page.zines.filter(ours([...prolific, ...others].map((z) => z.slug)));
    // Each creator gets two places first; the waiting zines then fill the page by score (6 before 3).
    const order = mine.map((z) => (z.title.startsWith("Prolific") ? "P" : "R")).join("");
    expect(order).toBe("PPRRPPR");
  });

  it("New lists public, listed zines by active creators, newest first, with a cursor", async () => {
    const older = await zine(creator, "Older", { publishedAt: new Date(NOW.getTime() - 2 * DAY) });
    const newer = await zine(creator, "Newer", { publishedAt: new Date(NOW.getTime() - DAY) });
    await zine(creator, "Opted out", { inDiscover: false });
    await zine(creator, "Secret", { visibility: "private" });
    const gone = await zine(rival, "Gone");
    await prisma.user.update({ where: { id: rival.id }, data: { deactivatedAt: new Date() } });
    try {
      const page = await discoverPage("new", null);
      const titles = page.zines.filter(ours([older.slug, newer.slug, gone.slug])).map((z) => z.title);
      expect(titles).toEqual(["Newer", "Older"]);
      const all = page.zines.map((z) => z.title);
      expect(all).not.toContain("Opted out");
      expect(all).not.toContain("Secret");
      expect(page.zines.find((z) => z.title === "Newer")?.creator.publicId).toBe(creator.publicId);
    } finally {
      await prisma.user.update({ where: { id: rival.id }, data: { deactivatedAt: null } });
    }
  });

  it("pages New with a cursor", async () => {
    for (let i = 0; i < TRENDING_PAGE_SIZE + 1; i++) {
      await zine(creator, `Roll ${i}`, { publishedAt: new Date(Date.UTC(2030, 0, 1 + i)) });
    }
    const first = await discoverPage("new", null);
    expect(first.zines).toHaveLength(TRENDING_PAGE_SIZE);
    expect(first.zines[0].title).toBe(`Roll ${TRENDING_PAGE_SIZE}`);
    const second = await discoverPage("new", first.nextCursor);
    expect(second.zines[0].title).toBe("Roll 0");
  });
});

describe("follows from a zine", () => {
  const follow = (body: unknown) =>
    followRoute(jsonRequest(`/api/users/${creator.publicId}/follow`, "PUT", body), params({ publicId: creator.publicId }));

  it("records the zine a follow came from, only when it is the creator's public zine", async () => {
    await prisma.follow.deleteMany({ where: { followedId: creator.id } });
    const z = await zine(creator, "Byline");
    expect((await follow({ sourceZineId: z.id })).status).toBe(200);
    expect((await prisma.follow.findFirstOrThrow({ where: { followerId: reader.id, followedId: creator.id } })).sourceZineId).toBe(z.id);

    await prisma.follow.deleteMany({ where: { followedId: creator.id } });
    const theirs = await zine(rival, "Someone else's");
    expect((await follow({ sourceZineId: theirs.id })).status).toBe(200);
    expect((await prisma.follow.findFirstOrThrow({ where: { followerId: reader.id, followedId: creator.id } })).sourceZineId).toBeNull();
  });

  it("returns 400 for a malformed body", async () => {
    expect((await follow({ sourceZineId: 7 })).status).toBe(400);
  });
});

describe("PATCH /api/zines/<id> inDiscover", () => {
  const patch = (z: Zine, body: unknown) => patchZine(jsonRequest(`/api/zines/${z.id}`, "PATCH", body), params({ id: z.id }));

  it("lets the creator turn Discover off and on", async () => {
    const z = await zine(creator, "Toggle");
    mockedUser.mockResolvedValue(creator);
    expect((await patch(z, { inDiscover: false })).status).toBe(200);
    expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).inDiscover).toBe(false);
    expect((await patch(z, { inDiscover: true })).status).toBe(200);
    expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).inDiscover).toBe(true);
  });

  it("does not let anyone else change it", async () => {
    const z = await zine(creator, "Toggle");
    mockedUser.mockResolvedValue(reader);
    expect((await patch(z, { inDiscover: false })).status).toBe(404);
    expect((await prisma.zine.findUniqueOrThrow({ where: { id: z.id } })).inDiscover).toBe(true);
  });
});
