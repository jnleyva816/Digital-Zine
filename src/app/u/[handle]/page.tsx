import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ZineCardGrid } from "@/components/zine/ZineCardGrid";
import { BlockButton } from "@/components/social/BlockButton";
import { FollowButton, type FollowViewer } from "@/components/social/FollowButton";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { prisma } from "@/lib/prisma";
import { profilePath } from "@/lib/profile/handles";
import { shareImageUrl } from "@/lib/media/variant-urls";
import { getPublicProfile, type PublicProfile } from "@/lib/profile/public-profile";
import { followCounts, isFollowing } from "@/lib/social/follows";

/** A creator's public profile (DIG-111, decisions 0007 and 0022). */
type Props = { params: Promise<{ handle: string }> };

/** The profile, a 308 to the current handle for an old one, or a 404. */
async function load(params: Props["params"]): Promise<PublicProfile> {
  const { handle } = await params;
  let decoded: string;
  try {
    decoded = decodeURIComponent(handle);
  } catch {
    notFound(); // A malformed escape, such as /u/%E0.
  }
  const result = await getPublicProfile(decoded);
  if (!result) notFound();
  if (result.kind === "redirect") permanentRedirect(profilePath(result.handle));
  // An address typed in another case, or with an @, settles on the canonical one.
  if (handle !== result.profile.handle) permanentRedirect(profilePath(result.profile.handle));
  return result.profile;
}

const displayName = (p: PublicProfile) => p.name ?? `@${p.handle}`;

function describe(p: PublicProfile): string {
  if (p.bio) return p.bio;
  const count = `${p.zines.length} ${p.zines.length === 1 ? "zine" : "zines"}`;
  return `Photo zines by ${displayName(p)} on Folio · ${count}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await load(params);
  const title = profile.name ? `${profile.name} (@${profile.handle})` : `@${profile.handle}`;
  const description = describe(profile);
  const cover = profile.zines.find((z) => z.cover)?.cover;
  const images = cover ? [{ url: shareImageUrl(cover.imageUrl), alt: `A zine by ${displayName(profile)}` }] : undefined;
  const url = profilePath(profile.handle);

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "profile", siteName: "Folio Digital Zine", title, description, url, images, username: profile.handle },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images: images?.map((i) => i.url) },
  };
}

interface SocialState {
  publicId: string;
  viewer: FollowViewer;
  following: boolean;
  counts: { followers: number; following: number };
  /** Whether the viewer has blocked the creator (DIG-114); null when the block button does not apply. */
  blocked: boolean | null;
}

/** Follow counts for everyone; the follow and block controls for a signed-in visitor who is not the creator. */
async function socialState(handle: string): Promise<SocialState | null> {
  const [viewer, creator] = await Promise.all([
    getAuthenticatedUser(),
    prisma.user.findUnique({ where: { handle }, select: { id: true, publicId: true } }),
  ]);
  if (!creator) return null;
  const counts = await followCounts(creator.id);
  if (!viewer) return { publicId: creator.publicId, viewer: { state: "signed-out" }, following: false, counts, blocked: null };
  if (viewer.id === creator.id) return { publicId: creator.publicId, viewer: { state: "self" }, following: false, counts, blocked: null };
  const [account, following, block] = await Promise.all([
    prisma.user.findUnique({ where: { id: viewer.id }, select: { emailVerifiedAt: true } }),
    isFollowing(viewer.id, creator.id),
    prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: creator.id } }, select: { createdAt: true } }),
  ]);
  return {
    publicId: creator.publicId,
    viewer: account?.emailVerifiedAt ? { state: "verified" } : { state: "unverified" },
    following,
    counts,
    blocked: block !== null,
  };
}

export default async function ProfilePage({ params }: Props) {
  const profile = await load(params);
  const social = await socialState(profile.handle);

  return (
    <div className="min-h-screen bg-paper-100">
      <header className="border-b border-paper-300 bg-paper-50/80">
        <div className="mx-auto max-w-3xl px-4 py-3 font-mono text-xs uppercase tracking-[0.2em] text-ink-500 sm:px-6">
          Folio · Digital Zine
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <div className="mb-8 sm:mb-10">
          <h1 className="wrap-break-word font-serif text-3xl font-bold leading-tight text-ink-900 sm:text-4xl">{displayName(profile)}</h1>
          {profile.name ? <p className="mt-1 font-mono text-sm text-ink-500">@{profile.handle}</p> : null}
          {profile.bio ? (
            <p className="mt-4 whitespace-pre-line wrap-break-word font-serif text-lg leading-relaxed text-ink-800">{profile.bio}</p>
          ) : null}
          {social ? (
            <div className="mt-4 flex flex-wrap items-start gap-3">
              <FollowButton
                publicId={social.publicId}
                name={displayName(profile)}
                viewer={social.viewer}
                initial={{ following: social.following, followers: social.counts.followers }}
                followingCount={social.counts.following}
                signInHref={`/signin?callbackUrl=${encodeURIComponent(profilePath(profile.handle))}`}
              />
              {social.blocked !== null ? (
                <BlockButton publicId={social.publicId} name={displayName(profile)} initialBlocked={social.blocked} />
              ) : null}
            </div>
          ) : null}
        </div>

        <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-ink-500">
          {profile.zines.length} {profile.zines.length === 1 ? "zine" : "zines"}
        </h2>
        {profile.zines.length === 0 ? (
          <p className="rounded-2xl border border-paper-300 bg-paper-50 p-6 text-center text-sm text-ink-700">
            No published zines yet.
          </p>
        ) : (
          <ZineCardGrid zines={profile.zines} />
        )}
      </main>

      <footer className="border-t border-paper-300 py-6 text-center font-mono text-xs uppercase tracking-[0.2em] text-ink-500">
        Made with Folio
      </footer>
    </div>
  );
}
