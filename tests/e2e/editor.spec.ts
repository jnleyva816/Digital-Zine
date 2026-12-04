import { expect, test, type Page } from "@playwright/test";
import { createUserWithPhotos, deleteUser, signIn, testDb, defaultBoardId } from "./helpers";
import { publicZinePath } from "../../src/lib/zine/public-zine-path";

test.afterAll(async () => {
  await testDb.$disconnect();
});

let cleanup: string[] = [];
test.afterEach(async () => {
  for (const id of cleanup) await deleteUser(id);
  cleanup = [];
});

async function creatorWithPhotos(page: Page) {
  const data = await createUserWithPhotos();
  cleanup.push(data.user.id);
  await signIn(page, data.user.email, data.user.password);
  return data;
}

/** New zine → title → Create and open, from the zines list (DIG-132). */
async function createZine(page: Page, title: string) {
  await page.goto("/editor");
  await page.getByRole("button", { name: "New zine" }).click();
  const dialog = page.getByRole("dialog", { name: "New zine" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create and open" }).click();
  await expect(page).toHaveURL(/\/editor\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
}

const pages = (page: Page) => page.getByRole("list", { name: "Pages" }).getByRole("listitem");

test("signed-out visitors are redirected from the editor", async ({ request }) => {
  const res = await request.get("/editor", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers().location).toMatch(/\/signin\?callbackUrl=%2Feditor$/);
});

test("lists the seeded creator's published zine", async ({ page }) => {
  await signIn(page);
  await page.goto("/editor");
  const item = page.getByRole("list", { name: "Zines" }).getByRole("listitem").filter({ hasText: "Golden Hour Field Notes — Issue 01" });
  await expect(item).toContainText("Published");
  await expect(item).toContainText("4 pages");
});

test("a new creator sees the empty state and can create a zine from their board", async ({ page }) => {
  await creatorWithPhotos(page);
  await page.goto("/editor");
  await expect(page.getByRole("heading", { name: "No zines yet" })).toBeVisible();

  await page.getByRole("button", { name: "New zine" }).click();
  const dialog = page.getByRole("dialog", { name: "New zine" });
  await expect(dialog.getByRole("button", { name: /^My board/ })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Create and open" }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Give the zine a title." })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await createZine(page, "Pickle Diaries");
  await expect(pages(page)).toHaveCount(3);
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();

  await page.goto("/editor");
  await expect(page.getByRole("list", { name: "Zines" }).getByRole("listitem")).toContainText(["Pickle Diaries"]);
});

test("edits pages in the three panes, warns about unsaved changes, and saves (DIG-128)", async ({ page }) => {
  await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");
  await expect(pages(page)).toHaveCount(3);
  await expect(page.getByRole("status")).toHaveText("Saved");

  const stage = page.getByRole("region", { name: /^Page \d+ of \d+$/ });
  await stage.getByLabel("Caption for page 1").fill("Persimmons, charred");
  await pages(page).nth(1).getByRole("button").click();
  await expect(stage).toHaveAccessibleName("Page 2 of 3");
  const pageTab = page.getByRole("tabpanel", { name: "Page" });
  await pageTab.getByRole("switch", { name: "Flip card" }).click();
  await expect(pageTab.getByRole("switch", { name: "Flip card" })).toHaveAttribute("aria-checked", "false");

  await pages(page).nth(2).getByRole("button").click();
  await pageTab.getByRole("button", { name: "Move earlier" }).click();
  await pages(page).nth(0).getByRole("button").click();
  await pageTab.getByRole("button", { name: "Remove this page" }).click();
  await page.getByRole("button", { name: /Add pages from/ }).click();
  await page.getByRole("tabpanel", { name: "Photos" }).getByRole("button", { name: "Add persimmon.jpg" }).click();
  await expect(stage).toHaveAccessibleName("Page 3 of 3");
  await expect(page.getByRole("status")).toHaveText("Unsaved changes");

  // In-app navigation asks before discarding changes.
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("unsaved changes");
    void dialog.dismiss();
  });
  await page.getByRole("link", { name: "Zines", exact: true }).first().click();
  await expect(page).toHaveURL(/\/editor\//);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);

  await page.reload();
  await page.getByRole("tab", { name: "Pages" }).click();
  await expect(pages(page)).toHaveCount(3);
  await expect(pages(page).nth(0)).toContainText("chili.jpg");
  await expect(pages(page).nth(1)).toContainText("cellar.jpg");
  await expect(pages(page).nth(1)).not.toContainText("flips");
  await expect(pages(page).nth(2)).toContainText("persimmon.jpg");
  await pages(page).nth(2).getByRole("button").click();
  await expect(stage.getByLabel("Caption for page 3")).toHaveValue("");
});

test("renames the zine in place and the list shows the new title (DIG-129)", async ({ page }) => {
  await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");
  await page.getByRole("textbox", { name: "Zine title" }).fill("Pickle Diaries, Vol. 2");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pickle Diaries, Vol. 2");
  await page.goto("/editor");
  await expect(page.getByRole("list", { name: "Zines" })).toContainText("Pickle Diaries, Vol. 2");
});

test("does not save an invalid draft", async ({ page }) => {
  await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");
  await page.getByRole("textbox", { name: "Zine title" }).fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Give the zine a title." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pickle Diaries");
});

test("publishes into the Share tab, locks the address, updates, and unpublishes (DIG-129, DIG-130)", async ({ page }) => {
  const { user } = await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");

  await page.getByRole("tab", { name: "Zine", exact: true }).click();
  await page.getByLabel("Web address").fill("pickles-vol-1");
  await page.getByRole("tab", { name: "Page", exact: true }).click();
  for (let n = 3; n >= 1; n--) await page.getByRole("tabpanel", { name: "Page" }).getByRole("button", { name: "Remove this page" }).click();
  await expect(page.getByRole("button", { name: "Publish" })).toBeDisabled();

  await page.getByRole("button", { name: "Add photos" }).click();
  await page.getByRole("button", { name: "Add cellar.jpg" }).click();
  // Publishing saves pending edits first, then shows the link.
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Published", { exact: true })).toBeVisible();
  const share = page.getByRole("tabpanel", { name: "Share" });
  await expect(share).toContainText("Live at your link");
  await expect(share.getByRole("link", { name: publicZinePath(user.publicId, "pickles-vol-1") })).toBeVisible();

  const update = page.getByRole("button", { name: "Update zine" });
  await expect(update).toBeDisabled();
  await page.getByRole("region", { name: "Page 1 of 1" }).getByLabel("Caption for page 1").fill("Cellar door");
  await update.click();
  await expect(update).toBeDisabled();

  await page.getByRole("tab", { name: "Zine", exact: true }).click();
  await expect(page.getByLabel("Web address")).toHaveAttribute("readonly", "");
  await expect(page.getByText("The address is locked because this zine has been published.")).toBeVisible();

  await page.getByRole("tab", { name: "Share" }).click();
  await share.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();

  await page.reload();
  await expect(pages(page)).toHaveCount(1);
  await page.getByRole("tab", { name: "Zine", exact: true }).click();
  await expect(page.getByLabel("Web address")).toHaveValue("pickles-vol-1");
});

test("previews the zine as readers see it (DIG-129)", async ({ page }) => {
  await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");
  await page.getByRole("region", { name: "Page 1 of 3" }).getByLabel("Caption for page 1").fill("Not saved yet");
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("button", { name: "Preview" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Reader preview" })).toContainText("Not saved yet");
});

test("the zines list's Download PDF… opens the editor on the Share tab (DIG-131)", async ({ page }) => {
  const { user, assets } = await creatorWithPhotos(page);
  await testDb.zine.create({
    data: {
      ownerId: user.id,
      boardId: await defaultBoardId(user.id),
      title: "Shared Roll",
      slug: `shared-${user.id}`,
      published: true,
      publishedAt: new Date(),
      pages: { create: [{ pageNumber: 1, content: { assetId: assets[0]!.id, caption: "" } }] },
    },
  });
  await page.goto("/editor");
  await page.getByRole("button", { name: "Actions for Shared Roll" }).click();
  await page.getByRole("menuitem", { name: "Download PDF…" }).click();
  await expect(page.getByRole("tab", { name: "Share" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Share" }).getByRole("heading", { name: "PDF" })).toBeVisible();
});

test("deletes a zine only after typing its title", async ({ page }) => {
  await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");
  await page.getByRole("tab", { name: "Share" }).click();
  await page.getByRole("button", { name: "Delete zine…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this zine?" });
  const confirm = dialog.getByRole("button", { name: "Delete forever" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type Pickle Diaries to confirm").fill("Pickle");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type Pickle Diaries to confirm").fill("Pickle Diaries");
  await confirm.click();
  await expect(page).toHaveURL("/editor");
  await expect(page.getByRole("heading", { name: "No zines yet" })).toBeVisible();
});

test("another creator's zine is not found", async ({ page }) => {
  const seededZine = await testDb.zine.findFirstOrThrow({ where: { slug: "golden-hour-field-notes-issue-01" } });
  await creatorWithPhotos(page);
  const res = await page.goto(`/editor/${seededZine.id}`);
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Zine not found" })).toBeVisible();
});

test("the editor fits a 390px phone screen", async ({ page }) => {
  await creatorWithPhotos(page);
  await createZine(page, "Pickle Diaries");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  // Phones get the page strip (DIG-160).
  await expect(page.getByRole("list", { name: "Pages" }).getByRole("button").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("a Free creator with one zine is offered Pro instead of a second zine (DIG-32)", async ({ page }) => {
  const { user, assets } = await createUserWithPhotos();
  try {
    await testDb.zine.create({
      data: {
        ownerId: user.id,
        boardId: await defaultBoardId(user.id),
        title: "Only zine",
        slug: `only-${user.id}`,
        pages: { create: [{ pageNumber: 1, content: { assetId: assets[0]!.id, caption: "" } }] },
      },
    });
    await signIn(page, user.email, user.password);
    await page.goto("/editor");
    // The limit shows before anything is filled in (DIG-131, DIG-132).
    await expect(page.getByText("1 of 1 zine on Free")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upgrade to make more zines" })).toHaveAttribute("href", "/billing");
    await expect(page.getByRole("button", { name: "New zine" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Only zine/ })).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});
