import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import "@/lib/infra/zod-setup";
import { DEFAULT_BOARD_NAME } from "./board-migration";
import { BOARD_ORDER } from "./board-pages";
import { parseViewPrefs } from "./board-layout";

type Db = Prisma.TransactionClient | PrismaClient;

export { DEFAULT_BOARD_NAME };

/** Longest board name, in characters. */
export const BOARD_NAME_MAX = 80;

/**
 * The creator's first board, creating "My board" when they have none yet (DIG-25). New accounts
 * get their board here, the first time something needs one.
 */
export async function getOrCreateDefaultBoard(userId: string, db: Db) {
  const first = await db.board.findFirst({
    where: { ownerId: userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return first ?? db.board.create({ data: { ownerId: userId, name: DEFAULT_BOARD_NAME, sortOrder: 0 } });
}

/** Validates a board name from a request. Trims it; 1 to 80 characters. */
export const boardNameSchema = z
  .string({ error: "Give the board a name." })
  .trim()
  .min(1, "Give the board a name.")
  .max(BOARD_NAME_MAX, `Board names can be up to ${BOARD_NAME_MAX} characters.`);

/** How many photos the boards list shows as a board's collage (DIG-158). */
export const BOARD_COVER_COUNT = 3;

/** A photo in a board's collage: the original's address and width, for picking a smaller copy. */
export interface BoardCover {
  id: string;
  src: string;
  width: number | null;
}

/** A board view on a wide screen. */
export type BoardWideView = "free" | "grid" | "strip";

/** A board in the list: its name, place, and what is on it. */
export interface BoardSummary {
  id: string;
  name: string;
  sortOrder: number;
  photoCount: number;
  zineCount: number;
  /** The board's first ready photos, in board order (DIG-158). */
  covers: BoardCover[];
  /** The view the board opens in on a wide screen (DIG-133): the last one used there, or Freeform. */
  view: BoardWideView;
  /** ISO time of the last change: a rename, or the newest photo, whichever is later. */
  updatedAt: string;
}

/** The creator's boards in their order, making "My board" first if they have none. */
export async function listBoards(userId: string, db: Db): Promise<BoardSummary[]> {
  await getOrCreateDefaultBoard(userId, db);
  const [boards, newest] = await Promise.all([
    db.board.findMany({
      where: { ownerId: userId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        sortOrder: true,
        updatedAt: true,
        viewPrefs: true,
        _count: { select: { assets: true, zines: true } },
        assets: {
          where: { status: "ready" },
          orderBy: [...BOARD_ORDER],
          take: BOARD_COVER_COUNT,
          select: { id: true, publicUrl: true, width: true },
        },
      },
    }),
    // A board's own updatedAt changes only on a rename or a move, not when photos arrive.
    db.mediaAsset.groupBy({ by: ["boardId"], where: { ownerId: userId }, _max: { createdAt: true } }),
  ]);
  const newestPhoto = new Map(newest.map((n) => [n.boardId, n._max.createdAt]));
  return boards.map(({ _count, assets, updatedAt, viewPrefs, ...b }) => {
    const photoAt = newestPhoto.get(b.id);
    const last = photoAt && photoAt > updatedAt ? photoAt : updatedAt;
    return {
      ...b,
      photoCount: _count.assets,
      zineCount: _count.zines,
      covers: assets.map((a) => ({ id: a.id, src: a.publicUrl, width: a.width })),
      view: parseViewPrefs(viewPrefs).wide ?? "free",
      updatedAt: last.toISOString(),
    };
  });
}
