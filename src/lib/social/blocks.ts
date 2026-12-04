import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Blocks (DIG-114). A block is one way in the table, but it works both ways: the blocked person
 * cannot comment on, like, or follow the blocker, and neither sees the other's comments.
 */

type Db = Prisma.TransactionClient | typeof prisma;

/** Whether either of the two has blocked the other. */
export async function isBlockedEitherWay(a: string, b: string, db: Db = prisma): Promise<boolean> {
  if (a === b) return false;
  const row = await db.block.findFirst({
    where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
    select: { blockerId: true },
  });
  return row !== null;
}

/** Everyone `userId` has blocked or been blocked by: the people whose comments they do not see. */
export async function blockedEitherWay(userId: string, db: Db = prisma): Promise<string[]> {
  const rows = await db.block.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  return rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId));
}

/** Idempotent: blocking someone already blocked changes nothing. Ends the follows both ways (DIG-115). */
export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  await prisma.$transaction([
    prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    }),
    prisma.follow.deleteMany({
      where: { OR: [{ followerId: blockerId, followedId: blockedId }, { followerId: blockedId, followedId: blockerId }] },
    }),
  ]);
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  await prisma.block.deleteMany({ where: { blockerId, blockedId } });
}

export interface BlockedAccount {
  publicId: string;
  name: string | null;
  handle: string | null;
  blockedAt: string;
}

/** The people `userId` has blocked, newest first, for the account page. */
export async function listBlocked(userId: string): Promise<BlockedAccount[]> {
  const rows = await prisma.block.findMany({
    where: { blockerId: userId },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { createdAt: true, blocked: { select: { publicId: true, name: true, handle: true } } },
  });
  return rows.map((r) => ({ ...r.blocked, blockedAt: r.createdAt.toISOString() }));
}
