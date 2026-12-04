import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import * as cleanup from "@/lib/storage/cleanup";
import { GET as LIST, POST as CREATE } from "@/app/api/boards/route";
import { DELETE, PATCH } from "@/app/api/boards/[id]/route";
import { POST as REORDER } from "@/app/api/boards/reorder/route";
import { createAsset, createBoard, createTestUser, createZineUsing, deleteTestUser, jsonRequest, params, resetRateLimits } from "./helpers";

vi.mock("@/lib/auth/auth", () => ({ getAuthenticatedUser: vi.fn() }));
vi.mock("@/lib/storage/cleanup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storage/cleanup")>()),
  deleteStoredFiles: vi.fn(async () => {}),
}));
const mockedUser = vi.mocked(getAuthenticatedUser);
const deleteStoredFiles = vi.mocked(cleanup.deleteStoredFiles);

type User = Awaited<ReturnType<typeof createTestUser>>;
let me: User;
let other: User;

beforeAll(async () => {
  me = await createTestUser();
  other = await createTestUser();
});

afterAll(async () => {
  await deleteTestUser(me.id);
  await deleteTestUser(other.id);
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetRateLimits();
  // Most tests need several boards, which only Pro allows. The limit tests set Free.
  mockedUser.mockResolvedValue({ ...me, tier: "pro" });
  const ids = [me.id, other.id];
  await prisma.zine.deleteMany({ where: { ownerId: { in: ids } } });
  await prisma.mediaAsset.deleteMany({ where: { ownerId: { in: ids } } });
  await prisma.board.deleteMany({ where: { ownerId: { in: ids } } });
});

type BoardRow = { id: string; name: string; sortOrder: number; photoCount: number; zineCount: number };

const list = async () => (await (await LIST()).json()) as { boards: BoardRow[] };
const create = (body: unknown) => CREATE(jsonRequest("/api/boards", "POST", body));
const rename = (id: string, body: unknown) => PATCH(jsonRequest(`/api/boards/${id}`, "PATCH", body), params({ id }));
const remove = (id: string, body?: unknown) => DELETE(jsonRequest(`/api/boards/${id}`, "DELETE", body), params({ id }));
const reorder = (body: unknown) => REORDER(jsonRequest("/api/boards/reorder", "POST", body));

describe("auth and ownership", () => {
  it("returns 401 on every board route without a session", async () => {
    mockedUser.mockResolvedValue(null);
    expect((await LIST()).status).toBe(401);
    expect((await create({ name: "Trips" })).status).toBe(401);
    expect((await rename("x", { name: "Trips" })).status).toBe(401);
    expect((await remove("x")).status).toBe(401);
    expect((await reorder({ orderedIds: ["x"] })).status).toBe(401);
  });

  it("returns 404 for another creator's board on rename and delete, and changes nothing", async () => {
    const theirs = await createBoard(other.id, "Theirs", 0);
    expect((await rename(theirs.id, { name: "Mine now" })).status).toBe(404);
    expect((await remove(theirs.id)).status).toBe(404);
    expect(await prisma.board.findUnique({ where: { id: theirs.id } })).toMatchObject({ name: "Theirs" });
  });
});

describe("GET /api/boards: covers and last change (DIG-158)", () => {
  type Listed = BoardRow & { updatedAt: string; covers: { id: string; src: string; width: number | null }[] };
  const listed = async () => (await list()).boards as Listed[];

  it("gives each board its first three ready photos in board order, and none from other boards or creators", async () => {
    const trip = await createBoard(me.id, "Trip", 0);
    const photos = [];
    for (let i = 0; i < 5; i++) photos.push(await createAsset(me.id, i, `p${i}.jpg`, trip.id));
    // Still processing: not a cover yet.
    await prisma.mediaAsset.update({ where: { id: photos[1].id }, data: { status: "processing" } });
    const elsewhere = await createBoard(me.id, "Elsewhere", 1);
    await createAsset(me.id, 0, "x.jpg", elsewhere.id);
    const theirs = await createBoard(other.id, "Theirs", 0);
    await createAsset(other.id, 0, "t.jpg", theirs.id);

    const boards = await listed();
    const tripRow = boards.find((b) => b.id === trip.id)!;
    expect(tripRow.covers.map((c) => c.id)).toEqual([photos[0].id, photos[2].id, photos[3].id]);
    expect(tripRow.covers[0].src).toBe(photos[0].publicUrl);
    expect(boards.find((b) => b.id === elsewhere.id)!.covers).toHaveLength(1);
  });

  it("gives an empty board no covers", async () => {
    const [only] = await listed();
    expect(only.covers).toEqual([]);
  });

  it("dates a board by its newest photo when that is later than the board's own change", async () => {
    const trip = await createBoard(me.id, "Trip", 0);
    const photo = await createAsset(me.id, 0, "p.jpg", trip.id);
    await prisma.mediaAsset.update({ where: { id: photo.id }, data: { createdAt: new Date("2026-03-01T00:00:00Z") } });
    await prisma.board.update({ where: { id: trip.id }, data: { updatedAt: new Date("2026-01-01T00:00:00Z") } });

    const row = (await listed()).find((b) => b.id === trip.id)!;
    expect(row.updatedAt).toBe("2026-03-01T00:00:00.000Z");
  });
});

describe("GET /api/boards", () => {
  it("gives a creator with no boards “My board”", async () => {
    const { boards } = await list();
    expect(boards).toEqual([expect.objectContaining({ name: "My board", photoCount: 0, zineCount: 0 })]);
  });

  it("lists only my boards, in order, with how many photos and zines each has", async () => {
    const second = await createBoard(me.id, "Second", 1);
    const first = await createBoard(me.id, "First", 0);
    await createBoard(other.id, "Theirs", 0);
    const photo = await createAsset(me.id, 0, "a.jpg", second.id);
    await createAsset(me.id, 1, "b.jpg", second.id);
    await createZineUsing(me.id, photo.id, "Zine", second.id);

    const { boards } = await list();
    expect(boards.map((b) => [b.name, b.photoCount, b.zineCount])).toEqual([
      ["First", 0, 0],
      ["Second", 2, 1],
    ]);
    expect(boards[0].id).toBe(first.id);
  });
});

describe("POST /api/boards", () => {
  it("creates a board at the end of my list, with the name trimmed", async () => {
    await createBoard(me.id, "First", 0);
    const res = await create({ name: "  Tokyo 2026  " });
    expect(res.status).toBe(201);
    const { board } = (await res.json()) as { board: BoardRow };
    expect(board).toMatchObject({ name: "Tokyo 2026", sortOrder: 1 });
    expect(await prisma.board.findUnique({ where: { id: board.id } })).toMatchObject({ ownerId: me.id });
  });

  it("rejects a blank or over-long name with 400", async () => {
    expect((await create({ name: "   " })).status).toBe(400);
    expect((await create({ name: "x".repeat(81) })).status).toBe(400);
    expect((await create({})).status).toBe(400);
  });

  it("lets a Free creator keep one board, and refuses a second with 403", async () => {
    mockedUser.mockResolvedValue({ ...me, tier: "free" });
    await createBoard(me.id, "My board", 0);
    const res = await create({ name: "Second" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Free includes 1 board. Upgrade to Pro for unlimited boards.",
      code: "board_limit",
    });
    expect(await prisma.board.count({ where: { ownerId: me.id } })).toBe(1);
  });

  it("lets a Pro creator add as many boards as they like", async () => {
    for (const name of ["A", "B", "C"]) expect((await create({ name })).status).toBe(201);
    expect(await prisma.board.count({ where: { ownerId: me.id } })).toBe(3);
  });
});

describe("PATCH /api/boards/[id]", () => {
  it("renames my board", async () => {
    const board = await createBoard(me.id, "Old", 0);
    const res = await rename(board.id, { name: " New name " });
    expect(res.status).toBe(200);
    expect(await prisma.board.findUnique({ where: { id: board.id } })).toMatchObject({ name: "New name" });
  });

  it("rejects a blank name with 400", async () => {
    const board = await createBoard(me.id, "Old", 0);
    expect((await rename(board.id, { name: "" })).status).toBe(400);
  });
});

describe("DELETE /api/boards/[id]", () => {
  it("needs a board to move the zines to while a zine is built from the board (400), and changes nothing", async () => {
    const board = await createBoard(me.id, "Trip", 0);
    await createBoard(me.id, "Other", 1);
    const photo = await createAsset(me.id, 0, "a.jpg", board.id);
    await createZineUsing(me.id, photo.id, "Harbor Notes", board.id);

    for (const body of [undefined, { deletePhotos: true }]) {
      const res = await remove(board.id, body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "Choose a board to move this board's zines to." });
    }
    expect(await prisma.board.count({ where: { id: board.id } })).toBe(1);
    expect(await prisma.mediaAsset.count({ where: { id: photo.id } })).toBe(1);
  });

  it("moves the zines built from the board to the target board with their pages (DIG-134)", async () => {
    const gone = await createBoard(me.id, "Gone", 0);
    const keep = await createBoard(me.id, "Keep", 1);
    const photo = await createAsset(me.id, 0, "a.jpg", gone.id);
    const zine = await createZineUsing(me.id, photo.id, "Harbor Notes", gone.id);

    const res = await remove(gone.id, { moveToBoardId: keep.id });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, movedPhotos: 1, movedZines: 1 });
    const moved = await prisma.zine.findUniqueOrThrow({ where: { id: zine.id }, include: { pages: true } });
    expect(moved.boardId).toBe(keep.id);
    expect(moved.pages.map((p) => (p.content as { assetId: string }).assetId)).toEqual([photo.id]);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: photo.id } })).boardId).toBe(keep.id);
  });

  it("rejects a deletePhotos that is not true or false with 400", async () => {
    const board = await createBoard(me.id, "Trip", 0);
    await createBoard(me.id, "Other", 1);
    expect((await remove(board.id, { deletePhotos: "yes" })).status).toBe(400);
  });

  it("deletes the photos and their stored files without asking for a board when no zine uses the board", async () => {
    const gone = await createBoard(me.id, "Gone", 0);
    await createBoard(me.id, "Keep", 1);
    const photo = await createAsset(me.id, 0, "a.jpg", gone.id);
    deleteStoredFiles.mockClear();

    const res = await remove(gone.id, { deletePhotos: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, deletedPhotos: 1 });
    expect(await prisma.mediaAsset.count({ where: { id: photo.id } })).toBe(0);
    expect(await prisma.board.count({ where: { id: gone.id } })).toBe(0);
    expect(deleteStoredFiles).toHaveBeenCalledWith(expect.arrayContaining([photo.storageKey]));
  });

  it("deletes the photos, removes their pages, renumbers what is left, and moves the zines", async () => {
    const gone = await createBoard(me.id, "Gone", 0);
    const keep = await createBoard(me.id, "Keep", 1);
    const doomed = await createAsset(me.id, 0, "doomed.jpg", gone.id);
    const survivor = await createAsset(me.id, 0, "survivor.jpg", keep.id);
    const zine = await prisma.zine.create({
      data: {
        ownerId: me.id,
        boardId: gone.id,
        title: "Mixed",
        slug: `mixed-${Date.now()}`,
        published: true,
        pages: {
          create: [
            { pageNumber: 1, content: { assetId: doomed.id, caption: "" } },
            { pageNumber: 2, content: { assetId: survivor.id, caption: "stays" } },
            { pageNumber: 3, content: { assetId: doomed.id, caption: "" } },
          ],
        },
      },
    });
    const emptied = await prisma.zine.create({
      data: {
        ownerId: me.id,
        boardId: gone.id,
        title: "Only doomed",
        slug: `emptied-${Date.now()}`,
        published: true,
        publishedAt: new Date(),
        pages: { create: [{ pageNumber: 1, content: { assetId: doomed.id, caption: "" } }] },
      },
    });

    const res = await remove(gone.id, { moveToBoardId: keep.id, deletePhotos: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, deletedPhotos: 1, movedZines: 2, removedPages: 3 });
    expect(await prisma.mediaAsset.count({ where: { id: doomed.id } })).toBe(0);

    const mixed = await prisma.zine.findUniqueOrThrow({ where: { id: zine.id }, include: { pages: true } });
    expect(mixed.boardId).toBe(keep.id);
    expect(mixed.published).toBe(true);
    expect(mixed.pages.map((p) => [p.pageNumber, (p.content as { caption: string }).caption])).toEqual([[1, "stays"]]);

    // A published zine with no pages left goes back to a draft, because publishing needs a page.
    const empty = await prisma.zine.findUniqueOrThrow({ where: { id: emptied.id }, include: { pages: true } });
    expect(empty.pages).toHaveLength(0);
    expect(empty.published).toBe(false);
    expect(empty.boardId).toBe(keep.id);
  });

  it("leaves another creator's zines and photos alone when deleting photos", async () => {
    const gone = await createBoard(me.id, "Gone", 0);
    await createBoard(me.id, "Keep", 1);
    await createAsset(me.id, 0, "mine.jpg", gone.id);
    const theirPhoto = await createAsset(other.id, 0, "theirs.jpg");
    const theirZine = await createZineUsing(other.id, theirPhoto.id, "Theirs");

    expect((await remove(gone.id, { deletePhotos: true })).status).toBe(200);
    expect(await prisma.mediaAsset.count({ where: { id: theirPhoto.id } })).toBe(1);
    expect(await prisma.zinePage.count({ where: { zineId: theirZine.id } })).toBe(1);
  });

  it("refuses to delete my only board with 409", async () => {
    const only = await createBoard(me.id, "Only", 0);
    const res = await remove(only.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "You need at least one board." });
  });

  it("deletes an empty board without asking where photos go", async () => {
    const empty = await createBoard(me.id, "Empty", 0);
    await createBoard(me.id, "Keep", 1);
    expect((await remove(empty.id)).status).toBe(200);
    expect(await prisma.board.count({ where: { id: empty.id } })).toBe(0);
  });

  it("needs a board to move the photos to when the board has any (400)", async () => {
    const full = await createBoard(me.id, "Full", 0);
    await createBoard(me.id, "Keep", 1);
    await createAsset(me.id, 0, "a.jpg", full.id);
    const res = await remove(full.id);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Choose a board to move this board's photos to." });
  });

  it("refuses to move photos to another creator's board, or to the board being deleted", async () => {
    const full = await createBoard(me.id, "Full", 0);
    await createBoard(me.id, "Keep", 1);
    await createAsset(me.id, 0, "a.jpg", full.id);
    const theirs = await createBoard(other.id, "Theirs", 0);
    expect((await remove(full.id, { moveToBoardId: theirs.id })).status).toBe(404);
    expect((await remove(full.id, { moveToBoardId: full.id })).status).toBe(400);
    expect(await prisma.mediaAsset.count({ where: { boardId: full.id } })).toBe(1);
  });

  it("moves the photos after the target board's own photos, in their order, then deletes the board", async () => {
    const gone = await createBoard(me.id, "Gone", 0);
    const keep = await createBoard(me.id, "Keep", 1);
    const kept = await createAsset(me.id, 0, "kept.jpg", keep.id);
    const second = await createAsset(me.id, 1, "second.jpg", gone.id);
    const first = await createAsset(me.id, 0, "first.jpg", gone.id);

    const res = await remove(gone.id, { moveToBoardId: keep.id });
    expect(res.status).toBe(200);
    expect(await prisma.board.count({ where: { id: gone.id } })).toBe(0);
    const onKeep = await prisma.mediaAsset.findMany({ where: { boardId: keep.id }, orderBy: { sortOrder: "asc" } });
    expect(onKeep.map((a) => a.id)).toEqual([kept.id, first.id, second.id]);
  });
});

describe("POST /api/boards/reorder", () => {
  it("saves the new order and ignores ids that are not my boards", async () => {
    const a = await createBoard(me.id, "A", 0);
    const b = await createBoard(me.id, "B", 1);
    const theirs = await createBoard(other.id, "Theirs", 0);
    const res = await reorder({ orderedIds: [b.id, theirs.id, a.id] });
    expect(res.status).toBe(200);
    expect((await list()).boards.map((x) => x.name)).toEqual(["B", "A"]);
    expect(await prisma.board.findUnique({ where: { id: theirs.id } })).toMatchObject({ sortOrder: 0 });
  });

  it("rejects a malformed body with 400", async () => {
    expect((await reorder({ orderedIds: [] })).status).toBe(400);
    expect((await reorder("nope")).status).toBe(400);
  });
});
