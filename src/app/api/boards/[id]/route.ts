import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { boardViewPrefsSchema, parseViewPrefs } from "@/lib/board/board-layout";
import { boardNameSchema } from "@/lib/board/boards";
import { prisma } from "@/lib/prisma";
import { withUserLock } from "@/lib/billing/usage";
import { limitRequest } from "@/lib/infra/rate-limit";
import { deleteStoredFiles, storedKeysFor } from "@/lib/storage/cleanup";
import { revalidatePublicZines, type ZineAddress } from "@/lib/zine/public-zine-cache";

const updateSchema = z
  .object({
    name: boardNameSchema.optional(),
    /** The view this screen size last used, or the grid layout (DIG-85). Merged into what is stored. */
    viewPrefs: boardViewPrefsSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.viewPrefs !== undefined, "Give the board a name.");
const deleteSchema = z
  .object({ moveToBoardId: z.string().min(1).optional(), deletePhotos: z.boolean().optional() })
  .nullable();

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, context: Context) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await limitRequest("write", user.id);
  if (limited) return limited;

  const { id } = await context.params;
  const existing = await prisma.board.findFirst({ where: { id, ownerId: user.id }, select: { id: true, viewPrefs: true } });
  if (!existing) return NextResponse.json({ error: "Board not found" }, { status: 404 });

  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid board" }, { status: 400 });
  }

  const board = await prisma.board.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.viewPrefs ? { viewPrefs: { ...parseViewPrefs(existing.viewPrefs), ...parsed.data.viewPrefs } } : {}),
    },
    select: { id: true, name: true, sortOrder: true },
  });
  return NextResponse.json({ board });
}

type DeleteOutcome = {
  status: number;
  body: Record<string, unknown>;
  /** Stored keys of deleted photos, removed after the transaction commits. */
  deletedKeys?: string[];
  /** Public zines whose pages changed. */
  changed?: ZineAddress[];
};

/**
 * Deletes a board (DIG-25, DIG-134). Refused for the last board. Zines built from it move to
 * `moveToBoardId`. Its photos move there too, after that board's own photos, unless `deletePhotos`
 * is set: then the photos, their stored files, and every page of mine that shows them are removed,
 * the remaining pages are renumbered, and a published zine left with no pages goes back to a draft.
 */
export async function DELETE(req: Request, context: Context) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await limitRequest("write", user.id);
  if (limited) return limited;

  const { id } = await context.params;
  const text = await req.text().catch(() => "");
  let raw: unknown = null;
  try {
    raw = text ? JSON.parse(text) : null;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const parsed = deleteSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const moveToBoardId = parsed.data?.moveToBoardId;
  const deletePhotos = parsed.data?.deletePhotos === true;

  // Under the user's lock, so a zine or photo cannot land on the board while it is deleted.
  const outcome = await withUserLock(user.id, async (tx): Promise<DeleteOutcome> => {
    const board = await tx.board.findFirst({ where: { id, ownerId: user.id }, select: { id: true } });
    if (!board) return { status: 404, body: { error: "Board not found" } };

    if ((await tx.board.count({ where: { ownerId: user.id } })) <= 1) {
      return { status: 409, body: { error: "You need at least one board." } };
    }

    const zines = await tx.zine.findMany({ where: { boardId: board.id, ownerId: user.id }, select: { id: true } });
    const photos = await tx.mediaAsset.findMany({
      where: { boardId: board.id, ownerId: user.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, storageKey: true },
    });

    const movesPhotos = photos.length > 0 && !deletePhotos;
    let targetId: string | null = null;
    if (zines.length > 0 || movesPhotos) {
      if (!moveToBoardId) {
        const what = zines.length > 0 ? "zines" : "photos";
        return { status: 400, body: { error: `Choose a board to move this board's ${what} to.` } };
      }
      if (moveToBoardId === board.id) {
        return { status: 400, body: { error: "Choose a different board to move them to." } };
      }
      const target = await tx.board.findFirst({ where: { id: moveToBoardId, ownerId: user.id }, select: { id: true } });
      if (!target) return { status: 404, body: { error: "Board to move them to was not found" } };
      targetId = target.id;
    }

    if (targetId && zines.length > 0) {
      await tx.zine.updateMany({ where: { id: { in: zines.map((z) => z.id) } }, data: { boardId: targetId } });
    }

    if (targetId && movesPhotos) {
      const { _max } = await tx.mediaAsset.aggregate({ where: { boardId: targetId }, _max: { sortOrder: true } });
      const start = (_max.sortOrder ?? -1) + 1;
      for (const [i, photo] of photos.entries()) {
        await tx.mediaAsset.update({ where: { id: photo.id }, data: { boardId: targetId, sortOrder: start + i } });
      }
    }

    let removedPages = 0;
    const changed: ZineAddress[] = [];
    if (deletePhotos && photos.length > 0) {
      const ids = photos.map((p) => p.id);
      const usedBy = { OR: ids.map((assetId) => ({ content: { path: ["assetId"], equals: assetId } })) };
      // Only my zines: a page never points at another creator's photo, but scope it anyway.
      const touched = await tx.zine.findMany({
        where: { ownerId: user.id, pages: { some: usedBy } },
        select: { id: true, slug: true, published: true },
      });
      if (touched.length > 0) {
        const zineIds = touched.map((z) => z.id);
        ({ count: removedPages } = await tx.zinePage.deleteMany({ where: { zineId: { in: zineIds }, ...usedBy } }));
        for (const zine of touched) {
          const left = await tx.zinePage.findMany({
            where: { zineId: zine.id },
            orderBy: { pageNumber: "asc" },
            select: { id: true, pageNumber: true },
          });
          // Ascending, each page moves to a number no later page holds, so the unique key never collides.
          for (const [i, page] of left.entries()) {
            if (page.pageNumber !== i + 1) await tx.zinePage.update({ where: { id: page.id }, data: { pageNumber: i + 1 } });
          }
          if (left.length === 0 && zine.published) {
            await tx.zine.update({ where: { id: zine.id }, data: { published: false } });
          }
          if (zine.published) changed.push({ owner: user.publicId, slug: zine.slug });
        }
      }
      await tx.mediaAsset.deleteMany({ where: { id: { in: ids }, ownerId: user.id } });
    }

    await tx.board.delete({ where: { id: board.id } });
    return {
      status: 200,
      body: {
        ok: true,
        movedPhotos: movesPhotos ? photos.length : 0,
        deletedPhotos: deletePhotos ? photos.length : 0,
        movedZines: zines.length,
        removedPages,
      },
      deletedKeys: deletePhotos ? photos.flatMap((p) => storedKeysFor(p.storageKey)) : [],
      changed,
    };
  });

  // Outside the transaction: a failed file delete is logged, never undoes the board (DIG-40).
  if (outcome.deletedKeys?.length) await deleteStoredFiles(outcome.deletedKeys);
  if (outcome.changed?.length) await revalidatePublicZines(outcome.changed);
  return NextResponse.json(outcome.body, { status: outcome.status });
}
