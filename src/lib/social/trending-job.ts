import { getBoss } from "@/lib/media/queue";
import { scoreTrending } from "./discover";

/**
 * Recomputes Trending every 15 minutes (DIG-116). pg-boss runs a schedule once across every
 * server process, so scores are written by one instance at a time.
 */
export const TRENDING_QUEUE = "trending-score";
export const TRENDING_CRON = "*/15 * * * *";

export async function startTrendingJob(): Promise<void> {
  const boss = await getBoss();
  await boss.createQueue(TRENDING_QUEUE);
  await boss.schedule(TRENDING_QUEUE, TRENDING_CRON);
  await boss.work(TRENDING_QUEUE, { batchSize: 1, localConcurrency: 1 }, async () => {
    await scoreTrending();
  });
}
