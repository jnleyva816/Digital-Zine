/** The boards list while it loads, in the shape of the list (DIG-158). */
export default function BoardsLoading() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-8" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading your boards…</span>
      <div aria-hidden="true" className="stack-y-4 lg:stack-y-6">
        <div className="flex items-center justify-between">
          <div className="h-10 w-40 animate-pulse rounded-control bg-muted" />
          <div className="h-11 w-24 animate-pulse rounded-pill bg-muted" />
        </div>
        <div className="h-20 animate-pulse rounded-card bg-card" />
        <div className="stack-y-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-card border border-border bg-card p-2.5">
              <div className="h-[86px] w-[110px] shrink-0 animate-pulse rounded-photo bg-muted" />
              <div className="flex-1 stack-y-2">
                <div className="h-5 w-2/3 animate-pulse rounded-sm bg-muted" />
                <div className="h-3 w-1/2 animate-pulse rounded-sm bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
