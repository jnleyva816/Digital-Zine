"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, Link2, MoreHorizontal, PenLine, Search, Trash2 } from "lucide-react";
import { pickVariantUrl } from "@/lib/media/variant-urls";
import { sinceLabel } from "@/lib/relative-time";
import { readApiError } from "@/components/board/types";
import { DeleteZineDialog } from "@/components/editor/DeleteZineDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** A page photo on a card: the original's address and width, for picking a small copy (DIG-26). */
export interface ZineCardPhoto {
  src: string;
  width: number | null;
}

/**
 * A zine in the list (DIG-159, DIG-131). `cover` is the first page's photo and `thumbs` the next
 * few; `publicPath` is set once published.
 */
export interface ZineCard {
  id: string;
  title: string;
  published: boolean;
  pageCount: number;
  boardName: string;
  /** ISO time of the last change. */
  updatedAt: string;
  /** ISO time it was made. */
  createdAt: string;
  cover: ZineCardPhoto | null;
  thumbs: ZineCardPhoto[];
  publicPath: string | null;
}

const SORTS = [
  { key: "edited", label: "Recently edited" },
  { key: "title", label: "Title" },
  { key: "created", label: "Created" },
] as const;
type Sort = (typeof SORTS)[number]["key"];

const compare: Record<Sort, (a: ZineCard, b: ZineCard) => number> = {
  edited: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
  created: (a, b) => b.createdAt.localeCompare(a.createdAt),
};

const small = (photo: ZineCardPhoto, width: number) => pickVariantUrl(photo.src, width, photo.width ?? undefined) ?? photo.src;

const FILTERS = [
  { key: "all", label: "All", empty: "No zines yet." },
  { key: "drafts", label: "Drafts", empty: "No drafts. Every zine is published." },
  { key: "published", label: "Published", empty: "No published zines yet." },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

/** How long a touch must rest on a card to open its menu, as on the mobile design. */
const LONG_PRESS_MS = 500;

function Card({
  zine,
  onDelete,
  onCopy,
}: {
  zine: ZineCard;
  onDelete: (zine: ZineCard) => void;
  onCopy: (zine: ZineCard) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A long press opens the menu; the click that ends it must not also open the zine.
  const pressed = useRef(false);

  const cancelPress = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const pages = `${zine.pageCount} ${zine.pageCount === 1 ? "page" : "pages"}`;
  const updated = sinceLabel(zine.updatedAt);
  const more = zine.pageCount - 1 - zine.thumbs.length;

  return (
    <li
      className="relative flex flex-col overflow-hidden rounded-card border border-border bg-card"
      onPointerDown={(e) => {
        if (e.pointerType !== "touch") return;
        pressed.current = false;
        cancelPress();
        timer.current = setTimeout(() => {
          pressed.current = true;
          setMenuOpen(true);
        }, LONG_PRESS_MS);
      }}
      onPointerUp={cancelPress}
      onPointerMove={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => {
        // Android reports a long press as a context menu; leave a mouse's right-click alone.
        const native = e.nativeEvent as MouseEvent & { pointerType?: string };
        if (native.pointerType === "touch") e.preventDefault();
      }}
    >
      <div className="relative aspect-4/5 bg-muted">
        {zine.cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- a card-sized copy picked by width
          <img
            src={small(zine.cover, 480)}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full items-center justify-center text-xs text-muted-foreground">No pages yet</span>
        )}
        <span
          className={`absolute top-2 left-2 rounded-pill px-2.5 py-1 font-mono text-[11px] ${
            zine.published ? "bg-primary text-primary-foreground" : "bg-card text-foreground"
          }`}
        >
          {zine.published ? "Published" : "Draft"}
        </span>
      </div>
      <div className="flex items-start gap-1 p-2.5 pr-1">
        <div className="min-w-0 flex-1">
          {/* The whole card opens the zine; the ⋯ button sits above the link's hit area. */}
          <Link
            href={`/editor/${zine.id}`}
            onClick={(e) => {
              if (!pressed.current) return;
              e.preventDefault();
              pressed.current = false;
            }}
            className="flex min-h-11 items-center font-serif text-lg leading-tight text-foreground after:absolute after:inset-0 after:rounded-card hover:underline hover:underline-offset-4"
          >
            <span className="line-clamp-2 break-words">{zine.title}</span>
          </Link>
          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
            {[pages, zine.boardName, updated ? `Edited ${updated}` : null].filter(Boolean).join(" · ")}
          </p>
          {zine.thumbs.length > 0 ? (
            <div aria-hidden="true" className="mt-2 flex gap-1">
              {zine.thumbs.map((thumb, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- a 32 px copy picked by width
                <img
                  key={`${thumb.src}-${i}`}
                  src={small(thumb, 160)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-8 rounded-photo object-cover"
                />
              ))}
              {more > 0 ? (
                <span className="flex size-8 items-center justify-center rounded-photo bg-muted font-mono text-[11px] text-muted-foreground">
                  +{more}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon" className="relative z-10 shrink-0" />}
            aria-label={`Actions for ${zine.title}`}
          >
            <MoreHorizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem render={<Link href={`/editor/${zine.id}`} />}>
              <PenLine aria-hidden="true" />
              Open editor
            </DropdownMenuItem>
            {zine.publicPath ? (
              <>
                <DropdownMenuItem render={<Link href={zine.publicPath} target="_blank" rel="noopener" />}>
                  <ExternalLink aria-hidden="true" />
                  View public page
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onCopy(zine)}>
                  <Link2 aria-hidden="true" />
                  Copy link
                </DropdownMenuItem>
                {/* The PDF is styled and downloaded from the editor's Share tab (DIG-71, DIG-130). */}
                <DropdownMenuItem render={<Link href={`/editor/${zine.id}?panel=share`} />}>
                  <Download aria-hidden="true" />
                  Download PDF…
                </DropdownMenuItem>
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(zine)}>
              <Trash2 aria-hidden="true" />
              Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** The creator's zines as a cover grid with status filters, search, sort, and a ⋯ menu per zine (DIG-159, DIG-131). */
export function ZineList({ zines: initial }: { zines: ZineCard[] }) {
  const router = useRouter();
  const [zines, setZines] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [deleting, setDeleting] = useState<ZineCard | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("edited");

  const counts: Record<Filter, number> = {
    all: zines.length,
    drafts: zines.filter((z) => !z.published).length,
    published: zines.filter((z) => z.published).length,
  };
  const needle = query.trim().toLocaleLowerCase();
  const shown = zines
    .filter((z) => (filter === "all" ? true : filter === "published" ? z.published : !z.published))
    .filter((z) => !needle || z.title.toLocaleLowerCase().includes(needle))
    .sort(compare[sort]);
  const emptyMessage = needle ? `No zines match “${query.trim()}”.` : FILTERS.find((f) => f.key === filter)!.empty;

  async function copyLink(zine: ZineCard) {
    if (!zine.publicPath) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${zine.publicPath}`);
      setAnnouncement(`Link to “${zine.title}” copied.`);
    } catch {
      setAnnouncement("Could not copy the link. Open the public page and copy it from the address bar.");
    }
  }

  async function confirmDelete(): Promise<string | null> {
    if (!deleting) return null;
    try {
      const res = await fetch(`/api/zines/${encodeURIComponent(deleting.id)}`, { method: "DELETE" });
      if (!res.ok) return await readApiError(res, "Could not delete the zine.");
    } catch {
      return "Could not reach the server. Check your connection and try again.";
    }
    const gone = deleting;
    setZines((prev) => prev.filter((z) => z.id !== gone.id));
    setDeleting(null);
    setAnnouncement(`“${gone.title}” deleted.`);
    router.refresh();
    return null;
  }

  return (
    <div className="stack-y-4">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map(({ key, label }) => {
          const on = filter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(key)}
              className={`min-h-11 rounded-pill px-4 text-sm transition-colors duration-150 ease-paper-quick ${
                on ? "bg-foreground text-background" : "border border-input bg-transparent text-foreground hover:bg-muted"
              }`}
            >
              {label} {counts[key]}
            </button>
          );
        })}
      </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <span className="sr-only">Search zines</span>
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="h-11 w-full rounded-control border border-input bg-card pr-3 pl-9 text-base text-foreground sm:text-sm"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="h-11 rounded-control border border-input bg-card px-3 text-base text-foreground sm:text-sm"
            >
              {SORTS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-border px-5 py-10 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      ) : null}
      <ol aria-label="Zines" className={`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 ${shown.length === 0 ? "hidden" : ""}`}>
        {shown.map((zine) => (
          <Card key={zine.id} zine={zine} onDelete={setDeleting} onCopy={(z) => void copyLink(z)} />
        ))}
      </ol>

      <DeleteZineDialog
        open={deleting !== null}
        title={deleting?.title ?? ""}
        published={deleting?.published ?? false}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
