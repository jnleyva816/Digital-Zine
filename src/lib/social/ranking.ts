/**
 * Trending (DIG-116, decision 0034). Pure and client-safe: the scoring job and the tests use it.
 *
 * Each engagement event is worth its weight, halved every `HALF_LIFE_HOURS`, and nothing after
 * `WINDOW_DAYS`. The creator's own engagement and repeat same-day views never become events.
 */

export type TrendingEvent = "view" | "photoLike" | "zineLike" | "comment" | "follow";

/** The owner's weights, 4 Dec 2026. A follow counts only when it came from the zine's byline. */
export const TRENDING_WEIGHTS: Record<TrendingEvent, number> = { view: 1, photoLike: 1, zineLike: 3, comment: 4, follow: 5 };
export const HALF_LIFE_HOURS = 72;
export const WINDOW_DAYS = 30;
export const TRENDING_PAGE_SIZE = 20;
/** At most this many zines by one creator on a page of Trending, while others are waiting. */
export const CREATOR_CAP = 2;

const HOUR_MS = 60 * 60 * 1000;

/** What one event is worth `ageMs` after it happened. A future time (clock skew) counts as now. */
export function decayedWeight(kind: TrendingEvent, ageMs: number): number {
  const age = Math.max(0, ageMs);
  if (age > WINDOW_DAYS * 24 * HOUR_MS) return 0;
  return TRENDING_WEIGHTS[kind] * Math.pow(0.5, age / (HALF_LIFE_HOURS * HOUR_MS));
}

/**
 * Orders zines, already sorted best first, into pages where no creator has more than `cap`. A
 * creator's extra zines wait for a later page. When a page cannot be filled from anyone else, the
 * waiting zines fill it in order, so pages are never left short. Every item appears once.
 */
export function arrangeForDiversity<T extends { creatorId: string }>(items: T[], pageSize: number, cap: number): T[] {
  const out: T[] = [];
  let remaining = items;
  while (remaining.length > 0) {
    const page: T[] = [];
    const waiting: T[] = [];
    const perCreator = new Map<string, number>();
    for (const item of remaining) {
      const used = perCreator.get(item.creatorId) ?? 0;
      if (page.length < pageSize && used < cap) {
        page.push(item);
        perCreator.set(item.creatorId, used + 1);
      } else {
        waiting.push(item);
      }
    }
    while (page.length < pageSize && waiting.length > 0) page.push(waiting.shift() as T);
    out.push(...page);
    remaining = waiting;
  }
  return out;
}
