import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { DELETE as unfollowRoute, PUT as followRoute } from "@/app/api/users/[publicId]/follow/route";
import { PUT as blockRoute } from "@/app/api/users/[publicId]/block/route";
import { followCounts, followingFeed, FEED_PAGE_SIZE } from "@/lib/social/follows";
import { createAsset, createTestUser, createZineUsing, deleteTestUser, jsonRequest, params, resetRateLimits } from "./helpers";

// DIG-115: follow creators, with counts and a Following feed of their new public zines.
vi.mock("@/lib/auth/auth", () => ({ getAuthenticatedUser: vi.fn() }));
const mockedUser = vi.mocked(getAuthenticatedUser);

type Session = Awaited<ReturnType<typeof createTestUser>>;
let reader: Session;
let creator: Session;
let other: Session;

beforeAll(async () => {
  reader = await createTestUser();
  creator = await createTestUser();
  other = await createTestUser();
});

afterAll(async () => {
  for (const u of [reader, creator, other]) await deleteTestUser(u.id);
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetRateLimits();
  const ids = [reader, creator, other].map((u) => u.id);
  await prisma.follow.deleteMany({ where: { OR: [{ followerId: { in: ids } }, { followedId: { in: ids } }] } });
  await prisma.block.deleteMany({ where: { blockerId: { in: ids } } });
  await prisma.zine.deleteMany({ where: { ownerId: { in: ids } } });
  mockedUser.mockResolvedValue(reader);
});

const path = (publicId: string) => `/api/users/${publicId}/follow`;
const follow = (who: Session | string) => {
  const publicId = typeof who === "string" ? who : who.publicId;
  return followRoute(jsonRequest(path(publicId), "PUT"), params({ publicId }));
};
const unfollow = (who: Session) => unfollowRoute(jsonRequest(path(who.publicId), "DELETE"), params({ publicId: who.publicId }));

async function publishedZine(owner: Session, title: string, extra: { visibility?: "private"; publishedAt?: Date } = {}) {
  const asset = await createAsset(owner.id, 0);
  const zine = await createZineUsing(owner.id, asset.id, title);
  return prisma.zine.update({
    where: { id: zine.id },
    data: { published: true, publishedAt: extra.publishedAt ?? new Date(), ...(extra.visibility ? { visibility: extra.visibility } : {}) },
  });
}

describe("PUT /api/users/<publicId>/follow", () => {
  it("returns 401 when signed out", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await follow(creator)).status).toBe(401);
  });

  it("returns 403 for an unverified account", async () => {
    await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: null } });
    try {
      const res = await follow(creator);
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("unverified");
    } finally {
      await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: new Date() } });
    }
  });

  it("returns 400 for following yourself", async () => {
    expect((await follow(reader)).status).toBe(400);
    expect(await prisma.follow.count({ where: { followerId: reader.id } })).toBe(0);
  });

  it("returns 404 for an unknown, malformed, or deactivated account", async () => {
    expect((await follow("zzzzzzzz")).status).toBe(404);
    expect((await follow("NOT-VALID!")).status).toBe(404);
    await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: new Date() } });
    try {
      expect((await follow(other)).status).toBe(404);
    } finally {
      await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: null } });
    }
  });

  it("returns 403 across a block, either way", async () => {
    await prisma.block.create({ data: { blockerId: creator.id, blockedId: reader.id } });
    const res = await follow(creator);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("blocked");
    await prisma.block.deleteMany({ where: { blockerId: creator.id } });
    await prisma.block.create({ data: { blockerId: reader.id, blockedId: creator.id } });
    expect((await follow(creator)).status).toBe(403);
    expect(await prisma.follow.count({ where: { followerId: reader.id } })).toBe(0);
  });

  it("follows once, however many times it is sent, and returns the follower count", async () => {
    expect(await (await follow(creator)).json()).toEqual({ following: true, followers: 1 });
    expect(await (await follow(creator)).json()).toEqual({ following: true, followers: 1 });
    expect(await prisma.follow.count({ where: { followedId: creator.id } })).toBe(1);
  });

  it("counts correctly when follows arrive at the same moment", async () => {
    const results = await Promise.all([follow(creator), follow(creator), follow(creator)]);
    for (const res of results) expect(res.status).toBe(200);
    expect(await prisma.follow.count({ where: { followedId: creator.id } })).toBe(1);
  });

  it("returns 429 once the hourly limit is used up", async () => {
    await prisma.rateLimit.create({ data: { key: `follow:${reader.id}`, count: 60, windowStart: new Date() } });
    expect((await follow(creator)).status).toBe(429);
  });
});

describe("DELETE /api/users/<publicId>/follow", () => {
  it("returns 401 when signed out", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await unfollow(creator)).status).toBe(401);
  });

  it("unfollows, idempotently, and leaves other followers alone", async () => {
    await follow(creator);
    mockedUser.mockResolvedValue(other);
    await follow(creator);
    mockedUser.mockResolvedValue(reader);
    expect(await (await unfollow(creator)).json()).toEqual({ following: false, followers: 1 });
    expect(await (await unfollow(creator)).json()).toEqual({ following: false, followers: 1 });
  });
});

describe("blocking", () => {
  it("removes follows both ways", async () => {
    await follow(creator);
    mockedUser.mockResolvedValue(creator);
    await follow(reader);
    expect((await blockRoute(jsonRequest(`/api/users/${reader.publicId}/block`, "PUT"), params({ publicId: reader.publicId }))).status).toBe(200);
    expect(await prisma.follow.count({ where: { OR: [{ followerId: reader.id }, { followerId: creator.id }] } })).toBe(0);
  });
});

describe("followCounts", () => {
  it("counts followers and following, leaving out deactivated accounts", async () => {
    await follow(creator);
    mockedUser.mockResolvedValue(other);
    await follow(creator);
    await follow(reader);
    expect(await followCounts(creator.id)).toEqual({ followers: 2, following: 0 });
    expect(await followCounts(other.id)).toEqual({ followers: 0, following: 2 });

    await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: new Date() } });
    try {
      expect(await followCounts(creator.id)).toEqual({ followers: 1, following: 0 });
    } finally {
      await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: null } });
    }
  });
});

describe("followingFeed", () => {
  it("lists public zines by followed creators, newest first, and nothing else", async () => {
    const older = await publishedZine(creator, "Older harbor", { publishedAt: new Date("2026-11-01") });
    const newer = await publishedZine(creator, "Newer harbor", { publishedAt: new Date("2026-12-01") });
    await publishedZine(creator, "Secret harbor", { visibility: "private" });
    const draft = await createZineUsing(creator.id, (await createAsset(creator.id, 1)).id, "Draft harbor");
    await publishedZine(other, "Not followed");

    expect((await followingFeed(reader.id, null)).zines).toEqual([]);
    await follow(creator);

    const feed = await followingFeed(reader.id, null);
    expect(feed.zines.map((z) => z.title)).toEqual(["Newer harbor", "Older harbor"]);
    expect(feed.zines[0].path).toBe(`/z/${creator.publicId}/${newer.slug}`);
    expect(feed.zines[0].creator).toEqual({ name: "API Test", handle: null, publicId: creator.publicId });
    expect(feed.zines.some((z) => z.path.endsWith(draft.slug))).toBe(false);
    expect(feed.nextCursor).toBeNull();
    expect(older.id).toBeTruthy();
  });

  it("drops a creator who was blocked or deactivated", async () => {
    await publishedZine(creator, "Harbor");
    await follow(creator);
    // A block made outside the block route still hides the creator.
    await prisma.block.create({ data: { blockerId: creator.id, blockedId: reader.id } });
    expect((await followingFeed(reader.id, null)).zines).toEqual([]);
    await prisma.block.deleteMany({ where: { blockerId: creator.id } });

    await prisma.user.update({ where: { id: creator.id }, data: { deactivatedAt: new Date() } });
    try {
      expect((await followingFeed(reader.id, null)).zines).toEqual([]);
    } finally {
      await prisma.user.update({ where: { id: creator.id }, data: { deactivatedAt: null } });
    }
  });

  it("pages with a cursor", async () => {
    for (let i = 0; i < FEED_PAGE_SIZE + 2; i++) {
      await publishedZine(creator, `Roll ${i}`, { publishedAt: new Date(Date.UTC(2026, 10, 1 + i)) });
    }
    await follow(creator);
    const first = await followingFeed(reader.id, null);
    expect(first.zines).toHaveLength(FEED_PAGE_SIZE);
    expect(first.zines[0].title).toBe(`Roll ${FEED_PAGE_SIZE + 1}`);
    expect(first.nextCursor).not.toBeNull();
    const second = await followingFeed(reader.id, first.nextCursor);
    expect(second.zines.map((z) => z.title)).toEqual(["Roll 1", "Roll 0"]);
    expect(second.nextCursor).toBeNull();
  });
});
