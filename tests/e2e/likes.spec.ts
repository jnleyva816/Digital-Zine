import { expect, test } from "@playwright/test";
import { createUser, createUserWithPhotos, defaultBoardId, deleteUser, signIn, testDb } from "./helpers";

// DIG-113: readers like a zine and a photo in it; signed-out readers see the counts and a way to sign in.
let cleanup: string[] = [];
test.afterEach(async () => {
  for (const id of cleanup) await deleteUser(id);
  cleanup = [];
});
test.afterAll(() => testDb.$disconnect());

async function creatorWithZine() {
  const { user, assets } = await createUserWithPhotos(["harbor.jpg"]);
  cleanup.push(user.id);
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
  return { zine, address: `/z/${user.publicId}/${zine.slug}` };
}

test("a reader likes a zine and a photo, the likes last, and can be taken back", async ({ page }) => {
  const { address } = await creatorWithZine();
  const reader = await createUser();
  cleanup.push(reader.id);

  // Signed out: the counts, and links to sign in instead of buttons.
  await page.goto(address);
  await expect(page.getByRole("link", { name: "Sign in to like this zine" })).toBeVisible();
  await expect(page.getByText("0 likes").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to like photo 1" })).toBeAttached();
  await expect(page.getByRole("button", { name: "Like this zine" })).toHaveCount(0);

  await signIn(page, reader.email, reader.password);
  await page.goto(address);
  const zineLike = page.getByRole("button", { name: "Like this zine" });
  await expect(zineLike).toHaveAttribute("aria-pressed", "false");
  await zineLike.click();
  await expect(zineLike).toHaveAttribute("aria-pressed", "true");
  await expect(zineLike).toHaveAttribute("aria-busy", "false");

  const photoLike = page.getByRole("button", { name: "Like photo 1" });
  await photoLike.click();
  await expect(photoLike).toHaveAttribute("aria-pressed", "true");
  await expect(photoLike).toHaveAttribute("aria-busy", "false");

  // Both likes were saved.
  await page.reload();
  await expect(zineLike).toHaveAttribute("aria-pressed", "true");
  await expect(photoLike).toHaveAttribute("aria-pressed", "true");
  await expect(photoLike).toContainText("1");

  // Taking the zine like back sticks too.
  await zineLike.click();
  await expect(zineLike).toHaveAttribute("aria-pressed", "false");
  await expect(zineLike).toHaveAttribute("aria-busy", "false");
  await page.reload();
  await expect(zineLike).toHaveAttribute("aria-pressed", "false");
  await expect(photoLike).toHaveAttribute("aria-pressed", "true");
});
