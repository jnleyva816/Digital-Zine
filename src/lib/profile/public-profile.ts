import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { checkHandle } from "@/lib/profile/handles";
import { publicZinePath } from "@/lib/zine/public-zine-path";
import { parsePhotoEdit, type PhotoEdit } from "@/lib/board/photo-edit";
import { parsePageContent } from "@/lib/zine/types";

/** How many zines a profile lists. Paging can come with Discover (DIG-116) if anyone gets near it. */
const PROFILE_ZINE_LIMIT = 200;

export interface ProfileZine {
  title: string;
  description: string | null;
  /** The zine's public address, `/z/<publicId>/<slug>` (decision 0010). */
  path: string;
  /** ISO date. */
  publishedAt: string | null;
  pageCount: number;
  /** The first page's photo, or null while it is processing (it would still carry its EXIF). */
  cover: { imageUrl: string; blurDataUrl: string | null; edit: PhotoEdit | null; dims: { width: number; height: number } | null } | null;
}

export interface PublicProfile {
  handle: string;
  name: string | null;
  bio: string | null;
  zines: ProfileZine[];
}

export type PublicProfileResult = { kind: "redirect"; handle: string } | { kind: "profile"; profile: PublicProfile } | null;

/**
 * A creator's public profile at `/u/<handle>` (DIG-111), built from public fields only: never the
 * email or the account id. An old handle answers with the current one to redirect to. Unknown,
 * invalid, and deactivated creators are null. Only published, public zines are listed.
 */
export const getPublicProfile = cache(async (input: string): Promise<PublicProfileResult> => {
  const checked = checkHandle(input);
  if (!checked.ok) return null;
  const row = await prisma.userHandle.findUnique({
    where: { handle: checked.handle },
    select: { user: { select: { id: true, publicId: true, handle: true, name: true, bio: true, deactivatedAt: true } } },
  });
  const user = row?.user;
  if (!user || user.deactivatedAt || !user.handle) return null;
  if (user.handle !== checked.handle) return { kind: "redirect", handle: user.handle };

  const rows = await prisma.zine.findMany({
    // Private zines (DIG-112) are only for readers with the code: never listed.
    where: { ownerId: user.id, published: true, visibility: "public" },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: PROFILE_ZINE_LIMIT,
    select: zineCardSelect,
  });

  return {
    kind: "profile",
    profile: {
      handle: user.handle,
      name: user.name?.trim() || null,
      bio: user.bio?.trim() || null,
      zines: await toZineCards(rows),
    },
  };
});

/** What `toZineCards` needs from each zine row. */
export const zineCardSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  publishedAt: true,
  ownerId: true,
  owner: { select: { publicId: true } },
  _count: { select: { pages: true } },
  pages: { orderBy: { pageNumber: "asc" as const }, take: 1, select: { content: true } },
} as const;

type ZineCardRow = {
  slug: string;
  title: string;
  description: string | null;
  publishedAt: Date | null;
  ownerId: string;
  owner: { publicId: string };
  _count: { pages: number };
  pages: { content: unknown }[];
};

/**
 * Cards for a list of public zines, possibly by several creators (the profile, the Following feed).
 * A cover is only ever the zine owner's own processed photo, as on the zine page itself.
 */
export async function toZineCards(rows: ZineCardRow[]): Promise<ProfileZine[]> {
  const coverId = (z: ZineCardRow) => (z.pages[0] ? parsePageContent(z.pages[0].content).assetId : "");
  const coverIds = rows.map(coverId).filter(Boolean);
  const assets = coverIds.length
    ? await prisma.mediaAsset.findMany({
        where: { id: { in: coverIds }, status: "ready" },
        select: { id: true, ownerId: true, publicUrl: true, blurDataUrl: true, edit: true, width: true, height: true },
      })
    : [];
  const byId = new Map(assets.map((a) => [a.id, a]));
  return rows.map((z) => {
    const found = byId.get(coverId(z));
    const asset = found && found.ownerId === z.ownerId ? found : undefined;
    return {
      title: z.title,
      description: z.description?.trim() || null,
      path: publicZinePath(z.owner.publicId, z.slug),
      publishedAt: z.publishedAt?.toISOString() ?? null,
      pageCount: z._count.pages,
      cover: asset
        ? {
            imageUrl: asset.publicUrl,
            blurDataUrl: asset.blurDataUrl,
            edit: parsePhotoEdit(asset.edit),
            dims: asset.width && asset.height ? { width: asset.width, height: asset.height } : null,
          }
        : null,
    };
  });
}
