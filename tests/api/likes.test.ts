import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { DELETE as unlikeRoute, PUT as likeRoute } from "@/app/z/[owner]/[slug]/likes/route";
import { PATCH as patchZine } from "@/app/api/zines/[id]/route";
import { likesFor } from "@/lib/social/likes";
import { hashAccessCode, signUnlock, unlockCookieName } from "@/lib/zine/zine-access";
import { createAsset, createTestUser, createZineUsing, deleteTestUser, jsonRequest, params, resetRateLimits } from "./helpers";

// DIG-113: likes on zines and on photos inside a zine.
vi.mock("@/lib/auth/auth", () => ({ getAuthenticatedUser: vi.fn() }));
const mockedUser = vi.mocked(getAuthenticatedUser);

type Session = Awaited<ReturnType<typeof createTestUser>>;
let owner: Session;
let reader: Session;
let other: Session;
let assetId: string;
let secondAssetId: string;
let foreignAssetId: string;

beforeAll(async () => {
  owner = await createTestUser();
  reader = await createTestUser();
  other = await createTestUser();
  assetId = (await createAsset(owner.id, 0)).id;
  secondAssetId = (await createAsset(owner.id, 1)).id;
  foreignAssetId = (await createAsset(other.id, 0)).id;
});

afterAll(async () => {
  for (const u of [owner, reader, other]) await deleteTestUser(u.id);
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetRateLimits();
  await prisma.block.deleteMany({ where: { OR: [owner, reader, other].map((u) => ({ blockerId: u.id })) } });
  mockedUser.mockResolvedValue(reader);
});

async function zine(extra: { published?: boolean; visibility?: "private" } = {}) {
  const row = await createZineUsing(owner.id, assetId, "Harbor at dusk");
  return prisma.zine.update({
    where: { id: row.id },
    data: {
      published: extra.published ?? true,
      publishedAt: new Date(),
      ...(extra.visibility ? { visibility: "private", accessCodeHash: await hashAccessCode("harbor-dusk") } : {}),
    },
  });
}

type Zine = Awaited<ReturnType<typeof zine>>;
const route = (z: Zine) => params({ owner: owner.publicId, slug: z.slug });
const path = (z: Zine) => `/z/${owner.publicId}/${z.slug}/likes`;

function request(z: Zine, method: "PUT" | "DELETE", body: unknown, cookie = false): Request {
  const req = jsonRequest(path(z), method, body);
  if (cookie) req.headers.set("cookie", `${unlockCookieName(z.id)}=${signUnlock(z.id, z.accessCodeVersion)}`);
  return req;
}
const like = (z: Zine, body: unknown = {}, cookie = false) => likeRoute(request(z, "PUT", body, cookie), route(z));
const unlike = (z: Zine, body: unknown = {}, cookie = false) => unlikeRoute(request(z, "DELETE", body, cookie), route(z));

describe("PUT /z/<owner>/<slug>/likes", () => {
  it("returns 401 when signed out", async () => {
    mockedUser.mockResolvedValue(null);
    const res = await like(await zine());
    expect(res.status).toBe(401);
  });

  it("returns 403 for an unverified account", async () => {
    await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: null } });
    try {
      const res = await like(await zine());
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("unverified");
    } finally {
      await prisma.user.update({ where: { id: reader.id }, data: { emailVerifiedAt: new Date() } });
    }
  });

  it("returns 404 for a draft", async () => {
    const res = await like(await zine({ published: false }));
    expect(res.status).toBe(404);
  });

  it("returns 404 for a private zine without the unlock cookie, and likes it with one", async () => {
    const z = await zine({ visibility: "private" });
    expect((await like(z)).status).toBe(404);
    const res = await like(z, {}, true);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ liked: true, count: 1 });
  });

  it("returns 403 when the creator blocked the reader, and when the reader blocked the creator", async () => {
    const z = await zine();
    await prisma.block.create({ data: { blockerId: owner.id, blockedId: reader.id } });
    expect((await like(z)).status).toBe(403);
    await prisma.block.deleteMany({ where: { blockerId: owner.id } });
    await prisma.block.create({ data: { blockerId: reader.id, blockedId: owner.id } });
    const res = await like(z);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("blocked");
  });

  it("returns 400 for a malformed body", async () => {
    const res = await like(await zine(), { assetId: 42 });
    expect(res.status).toBe(400);
  });

  it("returns 400 for a photo that is not on the zine's pages", async () => {
    const z = await zine();
    expect((await like(z, { assetId: secondAssetId })).status).toBe(400);
    expect((await like(z, { assetId: foreignAssetId })).status).toBe(400);
    expect(await prisma.photoLike.count({ where: { zineId: z.id } })).toBe(0);
  });

  it("likes a zine once, however many times it is sent", async () => {
    const z = await zine();
    expect(await (await like(z)).json()).toEqual({ liked: true, count: 1 });
    expect(await (await like(z)).json()).toEqual({ liked: true, count: 1 });
    expect(await prisma.zineLike.count({ where: { zineId: z.id } })).toBe(1);
  });

  it("lets the creator like their own zine", async () => {
    mockedUser.mockResolvedValue(owner);
    const res = await like(await zine());
    expect(await res.json()).toEqual({ liked: true, count: 1 });
  });

  it("counts correctly when likes arrive at the same moment", async () => {
    const z = await zine();
    const results = await Promise.all([
      like(z),
      like(z),
      like(z),
      (async () => {
        mockedUser.mockResolvedValue(other);
        return like(z);
      })(),
    ]);
    for (const res of results) expect(res.status).toBe(200);
    expect(await prisma.zineLike.count({ where: { zineId: z.id } })).toBe(2);
  });

  it("likes a photo on the zine, separately from the zine", async () => {
    const z = await zine();
    const res = await like(z, { assetId });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ liked: true, count: 1 });
    expect(await prisma.zineLike.count({ where: { zineId: z.id } })).toBe(0);
    expect(await (await like(z, { assetId })).json()).toEqual({ liked: true, count: 1 });
  });

  it("returns 429 once the hourly limit is used up", async () => {
    const z = await zine();
    await prisma.rateLimit.create({ data: { key: `like:${reader.id}`, count: 120, windowStart: new Date() } });
    expect((await like(z)).status).toBe(429);
  });
});

describe("DELETE /z/<owner>/<slug>/likes", () => {
  it("returns 401 when signed out", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await unlike(await zine())).status).toBe(401);
  });

  it("undoes a zine like and a photo like, and is idempotent", async () => {
    const z = await zine();
    await like(z);
    await like(z, { assetId });
    expect(await (await unlike(z)).json()).toEqual({ liked: false, count: 0 });
    expect(await (await unlike(z)).json()).toEqual({ liked: false, count: 0 });
    expect(await (await unlike(z, { assetId })).json()).toEqual({ liked: false, count: 0 });
  });

  it("only removes the reader's own like", async () => {
    const z = await zine();
    mockedUser.mockResolvedValue(other);
    await like(z);
    mockedUser.mockResolvedValue(reader);
    await like(z);
    expect(await (await unlike(z)).json()).toEqual({ liked: false, count: 1 });
  });
});

describe("likesFor", () => {
  it("gives counts and the viewer's likes, without the viewer for a signed-out reader", async () => {
    const z = await zine();
    await like(z);
    await like(z, { assetId });
    mockedUser.mockResolvedValue(other);
    await like(z);

    const mine = await likesFor(z.id, reader.id, [assetId]);
    expect(mine).toEqual({ zine: { count: 2, liked: true }, photos: { [assetId]: { count: 1, liked: true } } });
    const signedOut = await likesFor(z.id, null, [assetId]);
    expect(signedOut).toEqual({ zine: { count: 2, liked: false }, photos: { [assetId]: { count: 1, liked: false } } });
  });

  it("leaves out likes by deactivated accounts", async () => {
    const z = await zine();
    mockedUser.mockResolvedValue(other);
    await like(z);
    await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: new Date() } });
    try {
      expect((await likesFor(z.id, null, [])).zine.count).toBe(0);
    } finally {
      await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: null } });
    }
  });
});

describe("an editor save", () => {
  it("keeps photo likes, hides them while the photo is off the zine, and shows them again when it returns", async () => {
    const z = await zine();
    await like(z, { assetId });
    mockedUser.mockResolvedValue(owner);
    const save = (ids: string[]) =>
      patchZine(
        jsonRequest(`/api/zines/${z.id}`, "PATCH", { pages: ids.map((id) => ({ assetId: id, caption: "" })) }),
        params({ id: z.id })
      );

    expect((await save([secondAssetId, assetId])).status).toBe(200);
    expect((await likesFor(z.id, reader.id, [secondAssetId, assetId])).photos[assetId]).toEqual({ count: 1, liked: true });

    expect((await save([secondAssetId])).status).toBe(200);
    expect(await prisma.photoLike.count({ where: { zineId: z.id, assetId } })).toBe(1);

    expect((await save([assetId])).status).toBe(200);
    expect((await likesFor(z.id, reader.id, [assetId])).photos[assetId]).toEqual({ count: 1, liked: true });
  });
});
