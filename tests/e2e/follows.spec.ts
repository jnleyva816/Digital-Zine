import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createUser, createUserWithPhotos, defaultBoardId, deleteUser, signIn, testDb } from "./helpers";

// DIG-115: follow a creator from their profile, read their new zines in the Following feed, unfollow from a zine.
let cleanup: string[] = [];
test.afterEach(async () => {
  for (const id of cleanup) await deleteUser(id);
  cleanup = [];
});
test.afterAll(() => testDb.$disconnect());

async function creatorWithZine() {
  const { user, assets } = await createUserWithPhotos(["harbor.jpg"]);
  cleanup.push(user.id);
  const handle = `mara_${randomUUID().replaceAll("-", "").slice(0, 8)}`;
  await testDb.user.update({ where: { id: user.id }, data: { handle, name: "Mara Ito", handles: { create: { handle } } } });
  await testDb.mediaAsset.updateMany({ where: { ownerId: user.id }, data: { status: "ready", width: 2400, height: 1600 } });
  const zine = await testDb.zine.create({
    data: {
      ownerId: user.id,
      boardId: await defaultBoardId(user.id),
      title: "Harbor at Dusk",
      slug: "harbor-at-dusk",
      published: true,
      publishedAt: new Date(),
      pages: { create: [{ pageNumber: 1, content: { assetId: assets[0].id, caption: "Breakwater" } }] },
    },
  });
  return { handle, zineAddress: `/z/${user.publicId}/${zine.slug}` };
}

test("a reader follows a creator, sees their zine in the feed, and unfollows from the zine", async ({ page }) => {
  const { handle, zineAddress } = await creatorWithZine();
  const reader = await createUser();
  cleanup.push(reader.id);

  // Signed out: the counts and a way to sign in.
  await page.goto(`/u/${handle}`);
  await expect(page.getByRole("link", { name: "Sign in to follow Mara Ito" })).toBeVisible();
  await expect(page.getByText("0 followers")).toBeVisible();

  await signIn(page, reader.email, reader.password);
  await page.goto("/following");
  await expect(page.getByText("Nothing here yet.")).toBeVisible();

  await page.goto(`/u/${handle}`);
  const follow = page.getByRole("button", { name: "Follow Mara Ito" });
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect(follow).toHaveAttribute("aria-busy", "false");
  await expect(page.getByText("1 follower", { exact: true })).toBeVisible();

  // The feed, reached from the studio navigation.
  await page.goto("/following");
  const feed = page.getByRole("list", { name: "Zines from creators you follow" });
  await expect(feed.getByRole("link", { name: /Harbor at Dusk/ })).toBeVisible();
  await expect(feed.getByRole("link", { name: "Mara Ito" })).toHaveAttribute("href", `/u/${handle}`);

  // Unfollow from the zine's byline; the feed empties.
  await feed.getByRole("link", { name: /Harbor at Dusk/ }).click();
  await expect(page).toHaveURL(new RegExp(`${zineAddress}$`));
  const bylineFollow = page.getByRole("button", { name: "Follow Mara Ito" });
  await expect(bylineFollow).toHaveAttribute("aria-pressed", "true");
  await bylineFollow.click();
  await expect(bylineFollow).toHaveAttribute("aria-pressed", "false");
  await expect(bylineFollow).toHaveAttribute("aria-busy", "false");
  await page.goto("/following");
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});
