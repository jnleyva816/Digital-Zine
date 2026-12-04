import { expect, test } from "@playwright/test";
import { createUserWithPhotos, defaultBoardId, deleteUser, signIn, testDb } from "./helpers";

// DIG-116: readers browse Discover; a view is counted from the browser; the creator opts a zine out.
let cleanup: string[] = [];
test.afterEach(async () => {
  for (const id of cleanup) await deleteUser(id);
  cleanup = [];
});
test.afterAll(() => testDb.$disconnect());

async function creatorWithZines() {
  const { user, assets } = await createUserWithPhotos(["harbor.jpg", "pier.jpg"]);
  cleanup.push(user.id);
  await testDb.user.update({ where: { id: user.id }, data: { name: "Mara Ito" } });
  await testDb.mediaAsset.updateMany({ where: { ownerId: user.id }, data: { status: "ready", width: 2400, height: 1600 } });
  const boardId = await defaultBoardId(user.id);
  const make = (title: string, slug: string, assetId: string, publishedAt: Date, trendingRank: number | null) =>
    testDb.zine.create({
      data: {
        ownerId: user.id,
        boardId,
        title,
        slug,
        published: true,
        publishedAt,
        trendingRank,
        trendingScore: trendingRank ? 10 : 0,
        pages: { create: [{ pageNumber: 1, content: { assetId, caption: "" } }] },
      },
    });
  // Far in the future, so they sort first on New whatever else the test database holds.
  const trending = await make("Harbor at Dusk", "harbor-at-dusk", assets[0].id, new Date("2099-01-01"), 1);
  const fresh = await make("Pier at Dawn", "pier-at-dawn", assets[1].id, new Date("2099-01-02"), null);
  return { user, trending, fresh };
}

test("readers browse Discover, views are counted, and the creator can opt a zine out", async ({ page }) => {
  const { user, trending, fresh } = await creatorWithZines();

  // Signed out: Trending first, then New, then Following asks to sign in.
  await page.goto(`/z/${user.publicId}/${trending.slug}`);
  await expect.poll(() => testDb.zineView.count({ where: { zineId: trending.id } })).toBe(1);
  await page.getByRole("link", { name: "Discover" }).click();
  await expect(page).toHaveURL(/\/discover$/);
  const tabs = page.getByRole("navigation", { name: "Discover" });
  await expect(tabs.getByRole("link", { name: "Trending" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("list", { name: "Trending zines" }).getByRole("link", { name: /Harbor at Dusk/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Trending zines" }).getByRole("link", { name: /Pier at Dawn/ })).toHaveCount(0);

  await tabs.getByRole("link", { name: "New" }).click();
  const fresh_ = page.getByRole("list", { name: "New zines" });
  await expect(fresh_.getByRole("link", { name: /Pier at Dawn/ })).toBeVisible();
  const titles = await fresh_.getByRole("listitem").allTextContents();
  expect(titles.findIndex((t) => t.includes("Pier at Dawn"))).toBeLessThan(titles.findIndex((t) => t.includes("Harbor at Dusk")));

  await tabs.getByRole("link", { name: "Following" }).click();
  await expect(page.getByRole("link", { name: "Sign in to see who you follow" })).toBeVisible();

  // The creator turns Discover off for the new zine; it leaves New at once.
  await signIn(page, user.email, user.password);
  await page.goto(`/editor/${fresh.id}?panel=share`);
  await page.getByRole("checkbox", { name: "Show in Discover" }).uncheck();
  await expect(page.getByText("This zine is not listed in Discover.")).toBeVisible();
  await page.goto("/discover?tab=new");
  await expect(page.getByRole("list", { name: "New zines" }).getByRole("link", { name: /Harbor at Dusk/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Pier at Dawn/ })).toHaveCount(0);

  // The creator's own visit is not a view.
  await page.goto(`/z/${user.publicId}/${trending.slug}`);
  await page.waitForLoadState("networkidle");
  expect(await testDb.zineView.count({ where: { zineId: trending.id } })).toBe(1);
});
