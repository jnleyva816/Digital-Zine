import type { Metadata } from "next";
import Link from "next/link";
import { PublicHeader } from "@/components/zine/PublicHeader";
import { ZineCardGrid } from "@/components/zine/ZineCardGrid";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { discoverPage, type DiscoverTab } from "@/lib/social/discover";
import { followingFeed, isFeedCursor, type FeedPage } from "@/lib/social/follows";
import { cn } from "@/lib/utils";

/** Discover (DIG-116, decisions 0007 and 0034): Trending, New, and Following. Public zines only. */
type Tab = DiscoverTab | "following";
type Props = { searchParams: Promise<{ tab?: string | string[]; cursor?: string | string[] }> };

const TABS: { id: Tab; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "new", label: "New" },
  { id: "following", label: "Following" },
];

const DESCRIPTION = "Photo zines from Folio creators: what readers are enjoying now, the newest, and the creators you follow.";

export const metadata: Metadata = {
  title: "Discover",
  description: DESCRIPTION,
  alternates: { canonical: "/discover" },
  openGraph: { type: "website", siteName: "Folio Digital Zine", title: "Discover zines", description: DESCRIPTION, url: "/discover" },
  twitter: { card: "summary", title: "Discover zines", description: DESCRIPTION },
};

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);
const tabHref = (tab: Tab, cursor?: string) =>
  `/discover${tab === "trending" && !cursor ? "" : `?tab=${tab}`}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;

const control =
  "inline-flex min-h-11 items-center border px-4 text-sm font-medium transition-colors duration-200 ease-paper focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500";

export default async function DiscoverPage({ searchParams }: Props) {
  const query = await searchParams;
  const requested = one(query.tab);
  const tab: Tab = requested === "new" || requested === "following" ? requested : "trending";
  const cursor = one(query.cursor);

  let page: FeedPage | null = null;
  let signedOut = false;
  if (tab === "following") {
    const user = await getAuthenticatedUser();
    if (user) page = await followingFeed(user.id, cursor && isFeedCursor(cursor) ? cursor : null);
    else signedOut = true;
  } else {
    page = await discoverPage(tab, cursor);
  }

  return (
    <div className="min-h-screen bg-paper-100">
      <PublicHeader width="max-w-5xl" />
      <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <h1 className="font-serif text-3xl font-bold leading-tight text-ink-900 sm:text-4xl">Discover</h1>
        <p className="mt-2 text-sm text-ink-500">Photo zines from Folio creators.</p>

        <nav aria-label="Discover" className="mt-6 flex flex-wrap gap-2">
          {TABS.map(({ id, label }) => (
            <Link
              key={id}
              href={tabHref(id)}
              aria-current={id === tab ? "page" : undefined}
              className={cn(
                control,
                id === tab ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-paper-50 text-ink-900 hover:border-ink-500"
              )}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="mt-8">
          {signedOut ? (
            <div className="border border-paper-300 bg-paper-50 p-6 text-center text-sm text-ink-700">
              <p>See new zines from the creators you follow.</p>
              <Link
                href={`/signin?callbackUrl=${encodeURIComponent("/discover?tab=following")}`}
                className={cn(control, "mt-4 border-ink-900 bg-ink-900 text-paper-50 hover:bg-ink-800")}
              >
                Sign in to see who you follow
              </Link>
            </div>
          ) : page && page.zines.length > 0 ? (
            <ZineCardGrid zines={page.zines} label={`${TABS.find((t) => t.id === tab)?.label} zines`} />
          ) : (
            <div className="border border-paper-300 bg-paper-50 p-6 text-center text-sm text-ink-700">
              {cursor ? (
                <p>No more zines.</p>
              ) : tab === "trending" ? (
                <p>
                  Nothing is trending yet.{" "}
                  <Link href={tabHref("new")} className="underline underline-offset-4 hover:text-ink-900">
                    See the newest zines
                  </Link>
                  .
                </p>
              ) : tab === "new" ? (
                <p>No zines yet.</p>
              ) : (
                <p>Follow a creator from their profile or one of their zines, and their new zines will show up here.</p>
              )}
            </div>
          )}
        </div>

        {page && (page.nextCursor || cursor) ? (
          <nav aria-label="Pages" className="mt-10 flex flex-wrap gap-3">
            {cursor ? (
              <Link href={tabHref(tab)} className={cn(control, "border-paper-300 bg-paper-50 text-ink-900 hover:border-ink-500")}>
                Back to the start
              </Link>
            ) : null}
            {page.nextCursor ? (
              <Link href={tabHref(tab, page.nextCursor)} className={cn(control, "border-paper-300 bg-paper-50 text-ink-900 hover:border-ink-500")}>
                More zines
              </Link>
            ) : null}
          </nav>
        ) : null}
      </main>
      <footer className="border-t border-paper-300 py-6 text-center font-mono text-xs uppercase tracking-[0.2em] text-ink-500">
        Made with Folio
      </footer>
    </div>
  );
}
