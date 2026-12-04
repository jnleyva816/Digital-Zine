import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { GET as listComments, POST as postComment } from "@/app/z/[owner]/[slug]/comments/route";
import { DELETE as deleteComment } from "@/app/z/[owner]/[slug]/comments/[id]/route";
import { POST as reportComment } from "@/app/z/[owner]/[slug]/comments/[id]/report/route";
import { DELETE as unblock, PUT as block } from "@/app/api/users/[publicId]/block/route";
import { PATCH as patchZine } from "@/app/api/zines/[id]/route";
import { GET as listReports } from "@/app/api/admin/reports/route";
import { POST as resolveReport } from "@/app/api/admin/reports/[id]/route";
import { hashAccessCode, signUnlock, unlockCookieName } from "@/lib/zine/zine-access";
import { COMMENT_MAX } from "@/lib/social/comment-rules";
import { createAsset, createTestUser, createZineUsing, deleteTestUser, jsonRequest, params, resetRateLimits, sessionFor } from "./helpers";

// DIG-114: comments on zines, with owner delete, an off switch, reports, blocks, and an admin queue.
vi.mock("@/lib/auth/auth", () => ({ getAuthenticatedUser: vi.fn() }));
const mockedUser = vi.mocked(getAuthenticatedUser);

type Session = Awaited<ReturnType<typeof createTestUser>>;
let owner: Session;
let reader: Session;
let stranger: Session;
let admin: Session;
let assetId: string;

beforeAll(async () => {
  owner = await createTestUser();
  reader = await createTestUser();
  stranger = await createTestUser();
  const adminRow = await prisma.user.create({
    data: { email: `admin-${randomUUID()}@test.local`, passwordHash: "x", emailVerifiedAt: new Date(), role: "admin" },
  });
  admin = sessionFor(adminRow);
  assetId = (await createAsset(owner.id, 0)).id;
});

afterAll(async () => {
  for (const u of [owner, reader, stranger, admin]) await deleteTestUser(u.id);
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetRateLimits();
  await prisma.block.deleteMany({ where: { OR: [owner, reader, stranger].map((u) => ({ blockerId: u.id })) } });
  mockedUser.mockResolvedValue(reader);
});

async function publishedZine(extra: { visibility?: "private"; commentsEnabled?: boolean } = {}) {
  const zine = await createZineUsing(owner.id, assetId, "Harbor at dusk");
  return prisma.zine.update({
    where: { id: zine.id },
    data: {
      published: true,
      publishedAt: new Date(),
      ...(extra.commentsEnabled === false ? { commentsEnabled: false } : {}),
      ...(extra.visibility ? { visibility: "private", accessCodeHash: await hashAccessCode("harbor-dusk") } : {}),
    },
  });
}

type Zine = Awaited<ReturnType<typeof publishedZine>>;
const route = (zine: Zine) => ({ owner: owner.publicId, slug: zine.slug });
const path = (zine: Zine, rest = "") => `/z/${owner.publicId}/${zine.slug}/comments${rest}`;

function withCookie(req: Request, zine: Zine): Request {
  req.headers.set("cookie", `${unlockCookieName(zine.id)}=${signUnlock(zine.id, zine.accessCodeVersion)}`);
  return req;
}

const list = (zine: Zine, query = "", cookie = false) => {
  const req = jsonRequest(path(zine, query), "GET");
  return listComments(cookie ? withCookie(req, zine) : req, params(route(zine)));
};
const post = (zine: Zine, body: unknown, cookie = false) => {
  const req = jsonRequest(path(zine), "POST", body);
  return postComment(cookie ? withCookie(req, zine) : req, params(route(zine)));
};
const remove = (zine: Zine, id: string) => deleteComment(jsonRequest(path(zine, `/${id}`), "DELETE"), params({ ...route(zine), id }));
const report = (zine: Zine, id: string, body: unknown = {}) =>
  reportComment(jsonRequest(path(zine, `/${id}/report`), "POST", body), params({ ...route(zine), id }));

async function commentAs(user: Session, zine: Zine, body = "Lovely light.") {
  mockedUser.mockResolvedValueOnce(user);
  const res = await post(zine, { body });
  expect(res.status).toBe(201);
  return (await res.json()).comment as { id: string; body: string };
}

describe("posting a comment", () => {
  it("needs a signed-in account", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await post(await publishedZine(), { body: "Hi" })).status).toBe(401);
  });

  it("needs a verified email", async () => {
    const unverified = await prisma.user.create({ data: { email: `unv-${randomUUID()}@test.local`, passwordHash: "x" } });
    mockedUser.mockResolvedValue(sessionFor(unverified));
    const res = await post(await publishedZine(), { body: "Hi" });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("unverified");
    await deleteTestUser(unverified.id);
  });

  it("refuses an empty or too long comment", async () => {
    const zine = await publishedZine();
    expect((await post(zine, { body: "  " })).status).toBe(400);
    expect((await post(zine, { body: "x".repeat(COMMENT_MAX + 1) })).status).toBe(400);
    expect((await post(zine, "not json")).status).toBe(400);
  });

  it("stores markup as plain text, normalized, and returns no email", async () => {
    const zine = await publishedZine();
    const res = await post(zine, { body: "  <img src=x onerror=alert(1)>\r\n\r\n\r\nNice  " });
    expect(res.status).toBe(201);
    const { comment } = await res.json();
    expect(comment.body).toBe("<img src=x onerror=alert(1)>\n\nNice");
    expect(comment.mine).toBe(true);
    expect(JSON.stringify(comment)).not.toContain(reader.email);
  });

  it("is 404 for an unpublished zine or a locked private one, and works once unlocked", async () => {
    const draft = await createZineUsing(owner.id, assetId);
    expect((await post(draft as Zine, { body: "Hi" })).status).toBe(404);
    const secret = await publishedZine({ visibility: "private" });
    expect((await post(secret, { body: "Hi" })).status).toBe(404);
    expect((await post(secret, { body: "Hi" }, true)).status).toBe(201);
  });

  it("is refused while the owner has comments off", async () => {
    const res = await post(await publishedZine({ commentsEnabled: false }), { body: "Hi" });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("comments_off");
  });

  it("is refused when the zine's owner blocked the reader, or the reader blocked the owner", async () => {
    const zine = await publishedZine();
    await prisma.block.create({ data: { blockerId: owner.id, blockedId: reader.id } });
    const res = await post(zine, { body: "Hi" });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("blocked");
    await prisma.block.deleteMany({ where: { blockerId: owner.id } });
    await prisma.block.create({ data: { blockerId: reader.id, blockedId: owner.id } });
    expect((await post(zine, { body: "Hi" })).status).toBe(403);
  });

  it("is rate limited", async () => {
    const zine = await publishedZine();
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await post(zine, { body: `Comment ${i}` })).status);
    expect(statuses.slice(0, 30).every((s) => s === 201)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});

describe("reading comments", () => {
  it("lists newest first for anyone who can read the zine, with pages", async () => {
    const zine = await publishedZine();
    for (let i = 0; i < 22; i++) await prisma.comment.create({ data: { zineId: zine.id, authorId: stranger.id, body: `c${i}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)) } });
    mockedUser.mockResolvedValue(null);
    const first = await (await list(zine)).json();
    expect(first.enabled).toBe(true);
    expect(first.comments).toHaveLength(20);
    expect(first.comments[0].body).toBe("c21");
    expect(first.comments[0].mine).toBe(false);
    expect(first.comments[0].canDelete).toBe(false);
    const second = await (await list(zine, `?cursor=${first.nextCursor}`)).json();
    expect(second.comments.map((c: { body: string }) => c.body)).toEqual(["c1", "c0"]);
    expect(second.nextCursor).toBeNull();
    expect((await list(zine, "?cursor=%27;drop")).status).toBe(400);
  });

  it("hides a private zine's comments from a reader without the code", async () => {
    const secret = await publishedZine({ visibility: "private" });
    expect((await list(secret)).status).toBe(404);
    expect((await list(secret, "", true)).status).toBe(200);
  });

  it("shows nothing while comments are off", async () => {
    const zine = await publishedZine();
    await prisma.comment.create({ data: { zineId: zine.id, authorId: stranger.id, body: "old" } });
    await prisma.zine.update({ where: { id: zine.id }, data: { commentsEnabled: false } });
    const body = await (await list(zine)).json();
    expect(body).toMatchObject({ enabled: false, comments: [] });
  });

  it("hides comments by accounts an admin deactivated", async () => {
    const zine = await publishedZine();
    const gone = await createTestUser();
    await commentAs(gone, zine, "from a deactivated account");
    await prisma.user.update({ where: { id: gone.id }, data: { deactivatedAt: new Date() } });
    const body = await (await list(zine)).json();
    expect(body.comments.map((c: { body: string }) => c.body)).not.toContain("from a deactivated account");
    await deleteTestUser(gone.id);
  });

  it("hides comments between people who blocked each other", async () => {
    const zine = await publishedZine();
    await commentAs(stranger, zine, "from stranger");
    await prisma.block.create({ data: { blockerId: stranger.id, blockedId: reader.id } });
    const body = await (await list(zine)).json();
    expect(body.comments.map((c: { body: string }) => c.body)).not.toContain("from stranger");
  });
});

describe("deleting a comment", () => {
  it("lets the author or the zine owner delete it, and nobody else", async () => {
    const zine = await publishedZine();
    const a = await commentAs(reader, zine);
    const b = await commentAs(reader, zine);
    mockedUser.mockResolvedValue(null);
    expect((await remove(zine, a.id)).status).toBe(401);
    mockedUser.mockResolvedValue(stranger);
    expect((await remove(zine, a.id)).status).toBe(404);
    mockedUser.mockResolvedValue(reader);
    expect((await remove(zine, a.id)).status).toBe(200);
    mockedUser.mockResolvedValue(owner);
    expect((await remove(zine, b.id)).status).toBe(200);
    expect(await prisma.comment.count({ where: { zineId: zine.id } })).toBe(0);
  });

  it("is 404 for a comment on another zine", async () => {
    const zine = await publishedZine();
    const other = await publishedZine();
    const c = await commentAs(reader, zine);
    expect((await remove(other, c.id)).status).toBe(404);
  });
});

describe("reporting a comment", () => {
  it("needs a signed-in account, refuses your own, and counts one report per person", async () => {
    const zine = await publishedZine();
    const c = await commentAs(stranger, zine);
    mockedUser.mockResolvedValue(null);
    expect((await report(zine, c.id)).status).toBe(401);
    mockedUser.mockResolvedValue(stranger);
    expect((await report(zine, c.id)).status).toBe(400);
    mockedUser.mockResolvedValue(reader);
    expect((await report(zine, c.id, { reason: "x".repeat(501) })).status).toBe(400);
    expect((await report(zine, c.id, { reason: "Spam" })).status).toBe(200);
    expect((await report(zine, c.id, { reason: "Spam" })).status).toBe(200);
    expect(await prisma.commentReport.count({ where: { commentId: c.id } })).toBe(1);
  });

  it("is 404 on a private zine the reporter has not unlocked", async () => {
    const secret = await publishedZine({ visibility: "private" });
    const c = await prisma.comment.create({ data: { zineId: secret.id, authorId: stranger.id, body: "hi" } });
    expect((await report(secret, c.id)).status).toBe(404);
  });
});

describe("blocking", () => {
  const put = (publicId: string) => block(jsonRequest(`/api/users/${publicId}/block`, "PUT"), params({ publicId }));
  const del = (publicId: string) => unblock(jsonRequest(`/api/users/${publicId}/block`, "DELETE"), params({ publicId }));

  it("needs a signed-in account, refuses yourself and unknown people, and is idempotent", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await put(stranger.publicId)).status).toBe(401);
    mockedUser.mockResolvedValue(reader);
    expect((await put(reader.publicId)).status).toBe(400);
    expect((await put("nobody00")).status).toBe(404);
    expect((await put(stranger.publicId)).status).toBe(200);
    expect((await put(stranger.publicId)).status).toBe(200);
    expect(await prisma.block.count({ where: { blockerId: reader.id, blockedId: stranger.id } })).toBe(1);
    expect((await del(stranger.publicId)).status).toBe(200);
    expect((await del(stranger.publicId)).status).toBe(200);
    expect(await prisma.block.count({ where: { blockerId: reader.id } })).toBe(0);
  });
});

describe("turning comments off", () => {
  it("is the owner's setting on the zine", async () => {
    const zine = await publishedZine();
    const patch = (body: unknown) => patchZine(jsonRequest(`/api/zines/${zine.id}`, "PATCH", body), params({ id: zine.id }));
    mockedUser.mockResolvedValue(reader);
    expect((await patch({ commentsEnabled: false })).status).toBe(404);
    mockedUser.mockResolvedValue(owner);
    expect((await patch({ commentsEnabled: "no" })).status).toBe(400);
    expect((await patch({ commentsEnabled: false })).status).toBe(200);
    expect((await prisma.zine.findUniqueOrThrow({ where: { id: zine.id } })).commentsEnabled).toBe(false);
  });
});

describe("the admin report queue", () => {
  const queue = () => listReports();
  const resolve = (id: string, action: unknown) => resolveReport(jsonRequest(`/api/admin/reports/${id}`, "POST", { action }), params({ id }));

  it("is for admins only", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await queue()).status).toBe(401);
    mockedUser.mockResolvedValue(reader);
    expect((await queue()).status).toBe(403);
    expect((await resolve("x", "dismiss")).status).toBe(403);
  });

  it("lists reported comments, and dismisses or deletes them", async () => {
    const zine = await publishedZine();
    const keep = await commentAs(stranger, zine, "fine actually");
    const spam = await commentAs(stranger, zine, "buy followers");
    mockedUser.mockResolvedValue(reader);
    await report(zine, keep.id, { reason: "rude" });
    await report(zine, spam.id, { reason: "spam" });

    mockedUser.mockResolvedValue(admin);
    const body = await (await queue()).json();
    const ids = body.reports.map((r: { commentId: string }) => r.commentId);
    expect(ids).toEqual(expect.arrayContaining([keep.id, spam.id]));
    const entry = body.reports.find((r: { commentId: string }) => r.commentId === spam.id);
    expect(entry).toMatchObject({ body: "buy followers", reportCount: 1, reasons: ["spam"] });

    expect((await resolve(keep.id, "ban")).status).toBe(400);
    expect((await resolve("missing", "dismiss")).status).toBe(404);
    expect((await resolve(keep.id, "dismiss")).status).toBe(200);
    expect((await resolve(spam.id, "delete")).status).toBe(200);
    expect(await prisma.comment.findUnique({ where: { id: spam.id } })).toBeNull();
    expect(await prisma.comment.findUnique({ where: { id: keep.id } })).not.toBeNull();
    const after = await (await queue()).json();
    expect(after.reports.map((r: { commentId: string }) => r.commentId)).not.toContain(keep.id);
  });

  it("does not show a private zine's title", async () => {
    const secret = await publishedZine({ visibility: "private" });
    const c = await prisma.comment.create({ data: { zineId: secret.id, authorId: stranger.id, body: "hmm" } });
    await prisma.commentReport.create({ data: { commentId: c.id, reporterId: reader.id } });
    mockedUser.mockResolvedValue(admin);
    const entry = (await (await queue()).json()).reports.find((r: { commentId: string }) => r.commentId === c.id);
    expect(entry.zine).toEqual({ id: secret.id, title: null, path: null });
  });
});

describe("deleting an account", () => {
  it("removes the person's comments", async () => {
    const zine = await publishedZine();
    const leaving = await createTestUser();
    await commentAs(leaving, zine, "bye");
    await deleteTestUser(leaving.id);
    expect(await prisma.comment.count({ where: { authorId: leaving.id } })).toBe(0);
  });
});
