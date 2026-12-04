import { expect, test, type Page } from "@playwright/test";
import { createUserWithPhotos, deleteUser, makePro, signIn, testDb } from "./helpers";

// DIG-158: the boards list on a phone, at both widths the ticket names.
const rows = (page: Page) => page.getByRole("list", { name: "Boards" }).getByRole("listitem");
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

test.afterAll(() => testDb.$disconnect());

for (const width of [360, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });

    test("lists boards as collage rows with 44 px targets, under the Boards tab", async ({ page }) => {
      const { user } = await createUserWithPhotos();
      try {
        await makePro(user.id);
        await signIn(page, user.email, user.password);
        await page.goto("/boards");
        await expect(page.getByRole("heading", { level: 1, name: "Boards" })).toBeVisible();
        await expect(page.getByRole("navigation", { name: "Studio" }).getByRole("link", { name: "Boards" })).toHaveAttribute(
          "aria-current",
          "page"
        );
        await expect(rows(page)).toHaveCount(1);
        await expect(rows(page).first()).toContainText("3 photos · 0 zines");
        await expect(rows(page).first()).toContainText(/Updated (just now|\dm ago)/);
        await expect(rows(page).first().locator('img[alt=""]')).toHaveCount(3);
        await expect(page.getByRole("meter", { name: "Storage" })).toBeVisible();
        expect(await small(page)).toEqual([]);
        await noSideways(page);
      } finally {
        await deleteUser(user.id);
      }
    });

    test("the ⋯ menu has 44 px items, closes with Esc, and hands focus back", async ({ page }) => {
      const { user } = await createUserWithPhotos();
      try {
        await makePro(user.id);
        await signIn(page, user.email, user.password);
        await page.goto("/boards");
        const trigger = page.getByRole("button", { name: "Actions for My board" });
        await trigger.tap();
        const menu = page.getByRole("menu");
        await expect(menu.getByRole("menuitem")).toHaveText([
          "Open board",
          "Rename",
          "Make a zine from it",
          "Move earlier",
          "Move later",
          "Delete…",
        ]);
        // The menu opens from 95% scale; measure once it has settled.
        await expect.poll(() => small(page)).toEqual([]);
        await noSideways(page);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        await expect(trigger).toBeFocused();
      } finally {
        await deleteUser(user.id);
      }
    });

    test("+ New opens a dialog that creates a board", async ({ page }) => {
      const { user } = await createUserWithPhotos();
      try {
        await makePro(user.id);
        await signIn(page, user.email, user.password);
        await page.goto("/boards");
        await page.getByRole("button", { name: "New board" }).tap();
        const dialog = page.getByRole("dialog", { name: "New board" });
        await dialog.getByLabel("New board name").fill("Harbor");
        await expect.poll(() => small(page)).toEqual([]);
        await dialog.getByRole("button", { name: "Create board" }).tap();
        await expect(dialog).toHaveCount(0);
        await expect(rows(page)).toHaveCount(2);
        await expect(rows(page).last()).toContainText("No photos yet");
      } finally {
        await deleteUser(user.id);
      }
    });
  });
}
