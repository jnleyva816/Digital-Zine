import { beforeEach, describe, expect, it, vi } from "vitest";

// DIG-116: Trending scores are recomputed every 15 minutes by a pg-boss schedule.
const { boss, scoreTrending } = vi.hoisted(() => ({
  boss: { createQueue: vi.fn(), schedule: vi.fn(), work: vi.fn() },
  scoreTrending: vi.fn(async () => ({ ranked: 3 })),
}));
vi.mock("@/lib/media/queue", () => ({ getBoss: vi.fn(async () => boss) }));
vi.mock("./discover", () => ({ scoreTrending }));

import { startTrendingJob, TRENDING_CRON, TRENDING_QUEUE } from "./trending-job";

beforeEach(() => {
  for (const fn of [boss.createQueue, boss.schedule, boss.work, scoreTrending]) fn.mockClear();
});

describe("startTrendingJob", () => {
  it("schedules the scoring queue every 15 minutes", async () => {
    await startTrendingJob();
    expect(TRENDING_CRON).toBe("*/15 * * * *");
    expect(boss.createQueue).toHaveBeenCalledWith(TRENDING_QUEUE);
    expect(boss.schedule).toHaveBeenCalledWith(TRENDING_QUEUE, TRENDING_CRON);
  });

  it("scores Trending when a job arrives", async () => {
    await startTrendingJob();
    const handler = boss.work.mock.calls[0][2] as () => Promise<void>;
    await handler();
    expect(scoreTrending).toHaveBeenCalledTimes(1);
  });
});
