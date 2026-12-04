import { prisma } from "@/lib/prisma";
import { isUnlocked, unlockCookieName } from "@/lib/zine/zine-access";
import { blockedEitherWay } from "./blocks";

/**
 * Comments on zines (DIG-114, decision 0007): verified accounts only, on zines only, plain text.
 * The routes live under the zine's own address, `/z/<owner>/<slug>/comments`, so a private zine's
 * unlock cookie (scoped to that path) reaches them.
 */

export const COMMENT_PAGE_SIZE = 20;

export interface CommentView {
  id: string;
  body: string;
  createdAt: string;
  author: { publicId: string; name: string | null; handle: string | null };
  /** The viewer wrote it. */
  mine: boolean;
  /** The viewer wrote it or owns the zine. */
  canDelete: boolean;
}

export interface CommentPage {
  /** False while the owner has comments off: nothing is listed and nothing can be posted. */
  enabled: boolean;
  comments: CommentView[];
  nextCursor: string | null;
}

export interface ReadableZine {
  id: string;
  ownerId: string;
  commentsEnabled: boolean;
}

/** One cookie's value from a `Cookie` header. */
export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/**
 * The zine at `/z/<owner>/<slug>`, when this reader can read it: published, its creator active,
 * and, when private, opened by the owner or with a valid unlock cookie (DIG-112). Otherwise null.
 */
export async function findReadableZine(
  owner: string,
  slug: string,
  viewerId: string | null,
  cookieHeader: string | null
): Promise<ReadableZine | null> {
  const zine = await prisma.zine.findFirst({
    where: { slug, published: true, owner: { publicId: owner, deactivatedAt: null } },
    select: { id: true, ownerId: true, commentsEnabled: true, visibility: true, accessCodeVersion: true },
  });
  if (!zine) return null;
  if (zine.visibility === "private" && zine.ownerId !== viewerId) {
    if (!isUnlocked(readCookie(cookieHeader, unlockCookieName(zine.id)), zine.id, zine.accessCodeVersion)) return null;
  }
  return { id: zine.id, ownerId: zine.ownerId, commentsEnabled: zine.commentsEnabled };
}

const CURSOR = /^[A-Za-z0-9_-]{1,64}$/;
export const isCursor = (value: string) => CURSOR.test(value);

const commentSelect = {
  id: true,
  body: true,
  createdAt: true,
  authorId: true,
  author: { select: { publicId: true, name: true, handle: true } },
} as const;

type CommentRow = { id: string; body: string; createdAt: Date; authorId: string; author: CommentView["author"] };

export function toView(row: CommentRow, zine: ReadableZine, viewerId: string | null): CommentView {
  const mine = viewerId !== null && row.authorId === viewerId;
  return {
    id: row.id,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    author: row.author,
    mine,
    canDelete: mine || (viewerId !== null && zine.ownerId === viewerId),
  };
}

/** A page of comments, newest first. Comments by deactivated accounts, and comments between the viewer and people they blocked, or who blocked them, are left out. */
export async function listComments(zine: ReadableZine, viewerId: string | null, cursor: string | null): Promise<CommentPage> {
  if (!zine.commentsEnabled) return { enabled: false, comments: [], nextCursor: null };
  const hidden = viewerId ? await blockedEitherWay(viewerId) : [];
  const rows = await prisma.comment.findMany({
    // Comments by deactivated accounts are hidden, like their zines (DIG-137).
    where: { zineId: zine.id, author: { deactivatedAt: null }, ...(hidden.length ? { authorId: { notIn: hidden } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: COMMENT_PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: commentSelect,
  });
  const more = rows.length > COMMENT_PAGE_SIZE;
  const page = more ? rows.slice(0, COMMENT_PAGE_SIZE) : rows;
  return {
    enabled: true,
    comments: page.map((r) => toView(r, zine, viewerId)),
    nextCursor: more ? page[page.length - 1].id : null,
  };
}

export async function createComment(zine: ReadableZine, authorId: string, body: string): Promise<CommentView> {
  const row = await prisma.comment.create({ data: { zineId: zine.id, authorId, body }, select: commentSelect });
  return toView(row, zine, authorId);
}
