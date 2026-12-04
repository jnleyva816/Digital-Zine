"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, MoreHorizontal, PenLine, Trash2 } from "lucide-react";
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

/** A zine in the list (DIG-159). `cover` is the first page's photo; `publicPath` is set once published. */
export interface ZineCard {
  id: string;
  title: string;
  published: boolean;
  pageCount: number;
  /** ISO time of the last change. */
  updatedAt: string;
  cover: { src: string; width: number | null } | null;
  publicPath: string | null;
}

const FILTERS = [
  { key: "all", label: "All", empty: "No zines yet." },
  { key: "drafts", label: "Drafts", empty: "No drafts. Every zine is published." },
  { key: "published", label: "Published", empty: "No published zines yet." },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

/** How long a touch must rest on a card to open its menu, as on the mobile design. */
const LONG_PRESS_MS = 500;

function Card({ zine, onDelete }: { zine: ZineCard; onDelete: (zine: ZineCard) => void }) {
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
            src={pickVariantUrl(zine.cover.src, 480, zine.cover.width ?? undefined) ?? zine.cover.src}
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
            {updated ? `${pages} · ${updated}` : pages}
          </p>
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
              Open
            </DropdownMenuItem>
            {zine.publicPath ? (
              <DropdownMenuItem render={<Link href={zine.publicPath} />}>
                <ExternalLink aria-hidden="true" />
                View public page
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(zine)}>
              <Trash2 aria-hidden="true" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** The creator's zines as a cover grid with status filters and a ⋯ menu per zine (DIG-159). */
export function ZineList({ zines: initial }: { zines: ZineCard[] }) {
  const router = useRouter();
  const [zines, setZines] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [deleting, setDeleting] = useState<ZineCard | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const counts: Record<Filter, number> = {
    all: zines.length,
    drafts: zines.filter((z) => !z.published).length,
    published: zines.filter((z) => z.published).length,
  };
  const shown = zines.filter((z) => (filter === "all" ? true : filter === "published" ? z.published : !z.published));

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

      {shown.length === 0 ? (
        <p className="rounded-card border border-dashed border-border px-5 py-10 text-center text-sm text-muted-foreground">
          {FILTERS.find((f) => f.key === filter)!.empty}
        </p>
      ) : null}
      <ol aria-label="Zines" className={`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 ${shown.length === 0 ? "hidden" : ""}`}>
        {shown.map((zine) => (
          <Card key={zine.id} zine={zine} onDelete={setDeleting} />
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
