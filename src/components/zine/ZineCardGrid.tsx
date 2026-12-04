import Link from "next/link";
import { EditedPhoto } from "@/components/photo/EditedPhoto";
import { profilePath } from "@/lib/profile/handles";
import type { ProfileZine } from "@/lib/profile/public-profile";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

type Card = ProfileZine & { creator?: { name: string | null; handle: string | null } };

/** A grid of public zine cards: a creator's profile (DIG-111), and the Following feed with each creator named (DIG-115). */
export function ZineCardGrid({ zines, label = "Zines" }: { zines: Card[]; label?: string }) {
  return (
    <ul aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
      {zines.map((zine) => (
        <li key={zine.path}>
          <Link href={zine.path} className="group block focus-visible:outline-2 focus-visible:outline-offset-4">
            {zine.cover ? (
              <EditedPhoto
                src={zine.cover.imageUrl}
                alt=""
                edit={zine.cover.edit}
                dims={zine.cover.dims}
                blurDataUrl={zine.cover.blurDataUrl}
                sizes="(min-width: 640px) 240px, 45vw"
                className="overflow-hidden rounded-lg bg-paper-200 shadow-sm transition group-hover:shadow-md"
              />
            ) : (
              <div aria-hidden="true" className="aspect-4/5 rounded-lg bg-paper-200" />
            )}
            <span className="mt-2 block wrap-break-word font-serif text-base font-semibold leading-snug text-ink-900 group-hover:underline">
              {zine.title}
            </span>
            <span className="mt-0.5 block text-xs text-ink-500">
              {zine.publishedAt ? <time dateTime={zine.publishedAt}>{dateFormat.format(new Date(zine.publishedAt))}</time> : null}
              {zine.publishedAt ? " · " : null}
              {zine.pageCount} {zine.pageCount === 1 ? "page" : "pages"}
            </span>
          </Link>
          {zine.creator && (zine.creator.name || zine.creator.handle) ? (
            <p className="mt-0.5 text-xs text-ink-700">
              By{" "}
              {zine.creator.handle ? (
                <Link
                  href={profilePath(zine.creator.handle)}
                  className="underline decoration-paper-300 underline-offset-4 hover:text-ink-900 hover:decoration-ink-500"
                >
                  {zine.creator.name ?? `@${zine.creator.handle}`}
                </Link>
              ) : (
                zine.creator.name
              )}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
