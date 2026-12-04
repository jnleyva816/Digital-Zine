import Link from "next/link";
import { cn } from "@/lib/utils";

/** The thin header on public pages (zines, profiles, Discover), with the way into Discover (DIG-116). */
export function PublicHeader({ width = "max-w-2xl", className }: { width?: string; className?: string }) {
  return (
    <header className={cn("border-b border-paper-300 bg-paper-50/80", className)}>
      <div className={cn("mx-auto flex items-center justify-between gap-4 px-4 font-mono text-xs uppercase tracking-[0.2em] text-ink-500 sm:px-6", width)}>
        <span className="py-3">Folio · Digital Zine</span>
        <Link
          href="/discover"
          className="inline-flex min-h-11 items-center hover:text-ink-900 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vermilion-500"
        >
          Discover
        </Link>
      </div>
    </header>
  );
}
