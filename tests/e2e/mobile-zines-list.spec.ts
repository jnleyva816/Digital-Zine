import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createUserWithPhotos, defaultBoardId, deleteUser, makePro, signIn, testDb } from "./helpers";

// DIG-159: the zines list on a phone, at both widths the ticket names.
const cards = (page: Page) => page.getByRole("list", { name: "Zines" }).getByRole("listitem");
const noSideways = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** Visible controls smaller than 44 px either way. */
const small = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("a, button, [role=button], [role=menuitem], input, select")]
      .filter((el) => el.checkVisibility() && !el.closest("[hidden], nextjs-portal"))
      .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 1 && (r.width < 43.9 || r.height < 43.9))
      .map(({ name, r }) => `${name}: ${Math.round(r.width)}x${Math.round(r.height)}`)
  );

/** A Pro creator with a published zine (cover from its first page), a draft, and an empty draft. */
async function creatorWithZines() {
  const { user, assets } = await createUserWithPhotos();
  await makePro(user.id);
  const boardId = await defaultBoardId(user.id);
  const zine = (title: string, published: boolean, assetIds: string[]) =>
    testDb.zine.create({
      data: {
        ownerId: user.id,
        boardId,
        title,
        slug: `z-${randomUUID().slice(0, 8)}`,
        published,
        publishedAt: published ? new Date() : null,
        pages: { create: assetIds.map((assetId, i) => ({ pageNumber: i + 1, content: { assetId, caption: "" } })) },
      },
    });
  await zine("Winter Roll", false, []);
  await zine("Night Walks", false, [assets[1].id]);
  await zine("Golden Hour", true, [assets[0].id, assets[2].id]);
  return user;
}

test.afterAll(() => testDb.$disconnect());

for (const width of [360, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });

    test("shows a two-column cover grid with counted filters, 44 px targets, under the Zines tab", async ({ page }) => {
      const user = await creatorWithZines();
      try {
        await signIn(page, user.email, user.password);
        await page.goto("/editor");
        await expect(page.getByRole("heading", { level: 1, name: "Zines" })).toBeVisible();
        await expect(page.getByRole("navigation", { name: "Studio" }).getByRole("link", { name: "Zines" })).toHaveAttribute(
          "aria-current",
          "page"
        );
        await expect(cards(page)).toHaveCount(3);
        const xs = await cards(page).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
        expect(new Set(xs).size).toBe(2);
        await expect(cards(page).filter({ hasText: "Golden Hour" })).toContainText("Published");
        await expect(cards(page).filter({ hasText: "Golden Hour" }).locator('img[alt=""]')).toHaveCount(1);
        await expect(cards(page).filter({ hasText: "Winter Roll" })).toContainText("No pages yet");
        // The inline form is for wide screens only.
        await expect(page.getByRole("button", { name: "Create zine" })).toBeHidden();
        expect(await small(page)).toEqual([]);
        await noSideways(page);

        await page.getByRole("button", { name: "Drafts 2" }).tap();
        await expect(cards(page)).toHaveCount(2);
        await page.getByRole("button", { name: "Published 1" }).tap();
        await expect(cards(page)).toHaveText([/Golden Hour/]);
      } finally {
        await deleteUser(user.id);
      }
    });

    test("the ⋯ menu offers the public page for a published zine, and a long press opens it too", async ({ page }) => {
      const user = await creatorWithZines();
      try {
        await signIn(page, user.email, user.password);
        await page.goto("/editor");
        const trigger = page.getByRole("button", { name: "Actions for Golden Hour" });
        await trigger.tap();
        const menu = page.getByRole("menu");
        await expect(menu.getByRole("menuitem")).toHaveText(["Open", "View public page", "Delete"]);
        await expect.poll(() => small(page)).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        await expect(trigger).toBeFocused();

        const card = cards(page).filter({ hasText: "Night Walks" });
        const box = (await card.locator("img").boundingBox())!;
        const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
        await expect(menu.getByRole("menuitem")).toHaveText(["Open", "Delete"]);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        // Lifting the finger keeps the menu and the list: the press did not open the zine.
        await expect(menu).toBeVisible();
        await expect(page).toHaveURL(/\/editor$/);
      } finally {
        await deleteUser(user.id);
      }
    });

    test("+ New opens the form in a bottom sheet that closes with Esc and creates a zine", async ({ page }) => {
      const user = await creatorWithZines();
      try {
        await signIn(page, user.email, user.password);
        await page.goto("/editor");
        await page.getByRole("button", { name: "New zine" }).tap();
        const sheet = page.getByRole("dialog", { name: "New zine" });
        await expect(sheet).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);

        await page.getByRole("button", { name: "New zine" }).tap();
        await sheet.getByLabel("Title").fill("Harbor Lights");
        await expect.poll(() => small(page)).toEqual([]);
        await sheet.getByRole("button", { name: "Create zine" }).tap();
        await expect(page).toHaveURL(/\/editor\/[a-z0-9]+$/);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Harbor Lights");
      } finally {
        await deleteUser(user.id);
      }
    });
  });
}
