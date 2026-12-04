import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createUserWithPhotos, defaultBoardId, deleteUser, signIn, testDb } from "./helpers";

// DIG-160: the zine editor on a phone.
const noSideways = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** Visible controls smaller than 44 px either way. A radio or checkbox counts its whole label, which also selects it. */
const small = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("a, button, [role=button], [role=tab], [role=menuitem], input, select, textarea")]
      .filter((el) => el.checkVisibility() && !el.closest("[hidden], nextjs-portal"))
      .map((el) => (el.matches("input[type=radio], input[type=checkbox]") ? (el.closest("label") ?? el) : el))
      .map((el) => ({ name: el.getAttribute("aria-label") ?? el.textContent, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 1 && (r.width < 43.9 || r.height < 43.9))
      .map(({ name, r }) => `${name}: ${Math.round(r.width)}x${Math.round(r.height)}`)
  );

/** A creator with three photos and a draft zine of the first two. */
async function creatorWithDraft() {
  const { user, assets } = await createUserWithPhotos();
  const boardId = await defaultBoardId(user.id);
  const zine = await testDb.zine.create({
    data: {
      ownerId: user.id,
      boardId,
      title: "Harbor Notes",
      slug: `harbor-${randomUUID().slice(0, 8)}`,
      pages: {
        create: [assets[0], assets[1]].map((a, i) => ({ pageNumber: i + 1, flipEnabled: false, content: { assetId: a.id, caption: "" } })),
      },
    },
  });
  return { user, zineId: zine.id };
}

const bar = (page: Page) => page.getByRole("toolbar", { name: "Page actions" });

test.afterAll(() => testDb.$disconnect());

test.describe("at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("edits a caption, adds, reorders and flips pages, warns before leaving, then publishes", async ({ page }) => {
    const { user, zineId } = await creatorWithDraft();
    try {
      await signIn(page, user.email, user.password);
      await page.goto(`/editor/${zineId}`);
      await expect(page.getByText("Page 1 of 2")).toBeVisible();
      await expect(page.getByText("Draft · Saved")).toBeVisible();
      // The editor's own bar replaces the studio tabs.
      await expect(page.getByRole("navigation", { name: "Studio" })).toHaveCount(0);

      // Caption in a sheet.
      await page.getByRole("button", { name: "Edit caption for page 1" }).tap();
      const caption = page.getByRole("dialog", { name: "Caption, page 1" });
      await caption.getByLabel("Caption for page 1").fill("Persimmons on the sill");
      await expect.poll(() => small(page)).toEqual([]);
      await caption.getByRole("button", { name: "Done" }).tap();
      await expect(caption).toHaveCount(0);
      await expect(page.getByText("Draft · Unsaved changes")).toBeVisible();

      // Leaving with unsaved changes asks first; saying no stays in the editor.
      page.once("dialog", (dialog) => {
        expect(dialog.message()).toBe("You have unsaved changes. Leave without saving?");
        void dialog.dismiss();
      });
      await page.getByRole("link", { name: "All zines" }).tap();
      await expect(page).toHaveURL(new RegExp(`/editor/${zineId}$`));

      // Add the third photo; it becomes page 3 and shows.
      await page.getByRole("button", { name: "Add pages" }).tap();
      const add = page.getByRole("dialog", { name: "Add pages" });
      await add.getByRole("button", { name: "Add chili.jpg" }).tap();
      await expect(add.getByText("3 pages")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(add).toHaveCount(0);
      await expect(page.getByText("Page 3 of 3")).toBeVisible();

      // Move it to the front.
      await bar(page).getByRole("button", { name: "Reorder" }).tap();
      const reorder = page.getByRole("dialog", { name: "Reorder pages" });
      await reorder.getByRole("button", { name: "Move page 3 earlier" }).tap();
      await reorder.getByRole("button", { name: "Move page 2 earlier" }).tap();
      await expect.poll(() => small(page)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(reorder).toHaveCount(0);
      await expect(page.getByText("Page 1 of 3")).toBeVisible();

      // A new page has its flip card on; Back shows the camera details.
      const flip = bar(page).getByRole("button", { name: "Flip card" });
      await expect(flip).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "Back" }).tap();
      await expect(page.getByText("Plate 01")).toBeVisible();
      // Turn it on for page 2 as well.
      await page.getByRole("button", { name: "Page 2", exact: true }).tap();
      await expect(flip).toHaveAttribute("aria-pressed", "false");
      await flip.tap();
      await expect(flip).toHaveAttribute("aria-pressed", "true");

      await page.getByRole("button", { name: "Publish" }).tap();
      await expect(page.getByText("Published · Saved")).toBeVisible();
      await expect(page.getByRole("button", { name: "Publish" })).toHaveCount(0);

      // The public page has the new order and caption.
      await bar(page).getByRole("button", { name: "Zine" }).tap();
      const settings = page.getByRole("dialog", { name: "Zine settings" });
      await settings.getByRole("tab", { name: "Share" }).tap();
      await expect.poll(() => small(page)).toEqual([]);
      await settings.getByRole("link", { name: "View public page" }).tap();
      await expect(page).toHaveURL(/\/z\/[a-z0-9]+\/harbor-/);
      await expect(page.getByText("Persimmons on the sill")).toBeVisible();

      const saved = await testDb.zine.findUniqueOrThrow({ where: { id: zineId }, include: { pages: { orderBy: { pageNumber: "asc" } } } });
      expect(saved.published).toBe(true);
      expect(saved.pages.map((p) => p.flipEnabled)).toEqual([true, true, false]);
      expect(saved.pages.map((p) => (p.content as { caption: string }).caption)).toEqual(["", "Persimmons on the sill", ""]);
    } finally {
      await deleteUser(user.id);
    }
  });
});

for (const width of [360, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 740 }, hasTouch: true, isMobile: true });

    test("every control is at least 44 px and nothing scrolls sideways, on the page and in the settings sheet", async ({ page }) => {
      const { user, zineId } = await creatorWithDraft();
      try {
        await signIn(page, user.email, user.password);
        await page.goto(`/editor/${zineId}`);
        await expect(page.getByText("Page 1 of 2")).toBeVisible();
        expect(await small(page)).toEqual([]);
        await noSideways(page);
        // The action bar stays on screen.
        const barBox = (await bar(page).boundingBox())!;
        expect(barBox.y + barBox.height).toBeLessThanOrEqual(740);

        await bar(page).getByRole("button", { name: "Zine" }).tap();
        const settings = page.getByRole("dialog", { name: "Zine settings" });
        await expect(settings.getByLabel("Title")).toHaveValue("Harbor Notes");
        await expect.poll(() => small(page)).toEqual([]);
        await settings.getByRole("tab", { name: "Share" }).tap();
        await expect.poll(() => small(page)).toEqual([]);
        await noSideways(page);
      } finally {
        await deleteUser(user.id);
      }
    });
  });
}
