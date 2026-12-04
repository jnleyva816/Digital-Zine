import { expect, test } from "@playwright/test";
import bcrypt from "bcryptjs";
import { createUser, createUserWithPhotos, defaultBoardId, deleteUser, signIn, testDb } from "./helpers";

// DIG-114: readers comment on a zine; its creator deletes comments and turns them off.
let cleanup: string[] = [];
test.afterEach(async () => {
  for (const id of cleanup) await deleteUser(id);
  cleanup = [];
});
test.afterAll(() => testDb.$disconnect());

async function creatorWithZine(extra: { accessCode?: string } = {}) {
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
      ...(extra.accessCode ? { visibility: "private" as const, accessCodeHash: await bcrypt.hash(extra.accessCode, 4) } : {}),
      pages: { create: [{ pageNumber: 1, content: { assetId: assets[0].id, caption: "Breakwater" } }] },
    },
  });
  return { user, zine, address: `/z/${user.publicId}/${zine.slug}` };
}

async function reader() {
  const user = await createUser();
  cleanup.push(user.id);
  await testDb.user.update({ where: { id: user.id }, data: { name: "Mia Reader" } });
  return user;
}

test("a reader comments, the creator deletes it and turns comments off", async ({ page, browser }) => {
  const { user: creator, zine, address } = await creatorWithZine();
  const mia = await reader();

  // Signed out: the comments section, empty, with a way to sign in.
  await page.goto(address);
  const comments = page.getByRole("region", { name: "Comments" });
  await expect(comments.getByText("No comments yet.")).toBeVisible();
  await expect(comments.getByRole("link", { name: "Sign in to comment" })).toBeVisible();

  await signIn(page, mia.email, mia.password);
  await page.goto(address);
  await comments.getByRole("textbox", { name: "Add a comment" }).fill("<b>Which lens?</b>");
  await comments.getByRole("button", { name: "Post comment" }).click();
  await expect(comments.getByRole("article")).toContainText("<b>Which lens?</b>");
  await page.reload();
  await expect(comments.getByRole("article")).toContainText("Mia Reader");
  expect(await comments.locator("b").count()).toBe(0);

  // The creator deletes it, then turns comments off from the editor.
  const studio = await browser.newContext();
  const creatorPage = await studio.newPage();
  await signIn(creatorPage, creator.email, creator.password);
  await creatorPage.goto(address);
  const creatorComments = creatorPage.getByRole("region", { name: "Comments" });
  await creatorComments.getByRole("button", { name: "Delete comment by Mia Reader" }).click();
  await creatorComments.getByRole("button", { name: "Yes, delete" }).click();
  await expect(creatorComments.getByText("No comments yet.")).toBeVisible();

  await creatorPage.goto(`/editor/${zine.id}?panel=share`);
  await creatorPage.getByRole("checkbox", { name: "Allow comments" }).uncheck();
  await expect(creatorPage.getByText("Comments are off.")).toBeVisible();
  await studio.close();

  await page.reload();
  await expect(comments.getByText("Comments are off for this zine.")).toBeVisible();
  await expect(comments.getByRole("textbox")).toHaveCount(0);
});

test("a reader of a private zine can comment once it is unlocked", async ({ page }) => {
  const { address } = await creatorWithZine({ accessCode: "harbor-dusk" });
  const mia = await reader();
  await signIn(page, mia.email, mia.password);
  await page.goto(address);
  await page.getByRole("textbox", { name: "Access code" }).fill("harbor-dusk");
  await page.getByRole("button", { name: "Open zine" }).click();

  const comments = page.getByRole("region", { name: "Comments" });
  await comments.getByRole("textbox", { name: "Add a comment" }).fill("Worth the code.");
  await comments.getByRole("button", { name: "Post comment" }).click();
  await expect(comments.getByRole("article")).toContainText("Worth the code.");
});
