# Discover and Trending

Decided: owner, 4 Dec 2026, DIG-116.

- **Trending weights:** a unique daily view 1, a photo like 1, a zine like 3, a comment 4, a follow made from the zine's byline 5. Each halves every 3 days, and only the last 30 days count.
- **At most 2 zines by one creator on a page of 20** while other creators are waiting.
- **A follow records the zine it came from** (an optional `Follow.sourceZineId`). Follows from a profile earn no zine any weight.
- **The opt-out is "Show in Discover" in the editor's Share settings**, beside "Allow comments". On by default; private zines never appear.
- **Discover is linked from the public header** on zine and profile pages, from the studio's desktop navigation and account menu, and from the sitemap.

How it was built (DIG-116, not owner decisions): a pg-boss schedule recomputes scores every 15 minutes and writes `Zine.trendingScore` and `trendingRank`; the rank already applies the per-creator cap, so a Trending page is one indexed query. New sorts by `publishedAt`. A view is sent once from the browser when a public zine opens, and stored once per reader per day as the account or a hash of the IP and browser keyed with a daily key, so no raw IP is kept and readers cannot be linked across days. The creator's own views, likes, photo likes, comments, and follows never count; a reader's comments on one zine count once; deactivated accounts count for nothing. Views older than the window are deleted by the job. `TRENDING_JOB=off` stops the schedule.
