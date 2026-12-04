import { startMediaWorker } from "./lib/media/queue";
import { startTrendingJob } from "./lib/social/trending-job";

// MEDIA_WORKER=off runs the web server without the worker, for example once a separate worker exists.
if (process.env.MEDIA_WORKER !== "off") {
  try {
    await startMediaWorker();
  } catch (error) {
    // Uploads still save; they wait as "processing" until a worker runs.
    console.error("Media worker did not start", error);
  }
}

// DIG-116: Trending scores every 15 minutes. TRENDING_JOB=off leaves Trending as it was last scored.
if (process.env.TRENDING_JOB !== "off") {
  try {
    await startTrendingJob();
  } catch (error) {
    console.error("Trending job did not start", error);
  }
}
