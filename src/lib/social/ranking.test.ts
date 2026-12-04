import { describe, expect, it } from "vitest";
import {
  arrangeForDiversity,
  decayedWeight,
  HALF_LIFE_HOURS,
  TRENDING_PAGE_SIZE,
  TRENDING_WEIGHTS,
  WINDOW_DAYS,
} from "./ranking";

// DIG-116, decision 0034: Trending weights, decay, and the per-creator cap.
const HOUR = 60 * 60 * 1000;

describe("decayedWeight", () => {
  it("uses the decided weights", () => {
    expect(TRENDING_WEIGHTS).toEqual({ view: 1, photoLike: 1, zineLike: 3, comment: 4, follow: 5 });
    expect(HALF_LIFE_HOURS).toBe(72);
    expect(WINDOW_DAYS).toBe(30);
  });

  it("gives full weight now and half after one half-life", () => {
    expect(decayedWeight("zineLike", 0)).toBe(3);
    expect(decayedWeight("zineLike", 72 * HOUR)).toBeCloseTo(1.5, 10);
    expect(decayedWeight("comment", 144 * HOUR)).toBeCloseTo(1, 10);
  });

  it("gives nothing outside the 30-day window", () => {
    expect(decayedWeight("follow", 30 * 24 * HOUR + 1)).toBe(0);
    expect(decayedWeight("follow", 30 * 24 * HOUR)).toBeGreaterThan(0);
  });

  it("treats an event from the future (clock skew) as happening now", () => {
    expect(decayedWeight("view", -5 * HOUR)).toBe(1);
  });
});

describe("arrangeForDiversity", () => {
  const z = (id: string, creatorId: string) => ({ id, creatorId });

  it("keeps score order when no creator goes over the cap", () => {
    const items = [z("a", "x"), z("b", "y"), z("c", "x"), z("d", "z")];
    expect(arrangeForDiversity(items, 20, 2).map((i) => i.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("moves a creator's third zine on a page to the next page", () => {
    const items = [z("x1", "x"), z("x2", "x"), z("x3", "x"), z("y1", "y"), z("y2", "y"), z("w1", "w")];
    // Pages of 3, at most 2 per creator: page one is x1, x2, y1; x3 waits for page two.
    expect(arrangeForDiversity(items, 3, 2).map((i) => i.id)).toEqual(["x1", "x2", "y1", "x3", "y2", "w1"]);
  });

  it("fills a page from the leftovers when nobody else is left, rather than leaving it short", () => {
    const items = [z("x1", "x"), z("x2", "x"), z("x3", "x"), z("x4", "x"), z("y1", "y")];
    expect(arrangeForDiversity(items, 3, 2).map((i) => i.id)).toEqual(["x1", "x2", "y1", "x3", "x4"]);
  });

  it("never lets one creator fill a default page while others are waiting", () => {
    const items = [
      ...Array.from({ length: 30 }, (_, i) => z(`x${i}`, "x")),
      ...Array.from({ length: 30 }, (_, i) => z(`o${i}`, `creator-${i}`)),
    ];
    const first = arrangeForDiversity(items, TRENDING_PAGE_SIZE, 2).slice(0, TRENDING_PAGE_SIZE);
    expect(first.filter((i) => i.creatorId === "x")).toHaveLength(2);
    expect(first).toHaveLength(TRENDING_PAGE_SIZE);
  });

  it("keeps every item exactly once", () => {
    const items = Array.from({ length: 57 }, (_, i) => z(`i${i}`, `c${i % 4}`));
    const out = arrangeForDiversity(items, 20, 2);
    expect(out).toHaveLength(57);
    expect(new Set(out.map((i) => i.id)).size).toBe(57);
  });
});
