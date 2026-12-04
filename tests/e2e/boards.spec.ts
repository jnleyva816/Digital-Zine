import { expect, test, type Page } from "@playwright/test";
import {
  BOARD_URL,
  boardCards,
  createUserWithPhotos,
  defaultBoardId,
  deleteUser,
  makePro,
  signIn,
  testDb,
} from "./helpers";

/** DIG-25: several Vision Boards per creator, each zine built from one. */

/** The board cards, without the New board card that ends the desktop grid (DIG-133). */
const boardRows = (page: Page) => page.getByRole("list", { name: "Boards" }).locator(":scope > li:not([data-new-board])");

/** Picks an item from a board's ⋯ menu (DIG-158). */
async function menu(page: Page, board: string, item: string) {
  await page.getByRole("button", { name: `Actions for ${board}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.afterAll(async () => {
  await testDb.$disconnect();
});

test("a Pro creator creates, renames, reorders, and deletes boards, keeping the photos", async ({ page }) => {
  const { user } = await createUserWithPhotos();
  try {
    await makePro(user.id);
    await signIn(page, user.email, user.password);
    await page.getByRole("link", { name: "Boards /" }).click();
    await expect(page).toHaveURL("/boards");
    await expect(boardRows(page)).toHaveCount(1);
    await expect(boardRows(page).first()).toContainText("My board");
    await expect(boardRows(page).first()).toContainText("3 photos · 0 zines");

    // Desktop: New board makes "Untitled board" and renames it in place; Enter saves (DIG-133).
    for (const name of ["Tokyo", "Kyoto"]) {
      await page.getByRole("button", { name: "New board" }).first().click();
      const field = page.getByLabel("Board name", { exact: true });
      await expect(field).toBeFocused();
      await field.fill(name);
      await field.press("Enter");
      await expect(page.getByRole("link", { name })).toBeVisible();
    }

    await menu(page, "Kyoto", "Rename");
    await page.getByLabel("Board name", { exact: true }).fill("Osaka");
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(page.getByRole("link", { name: "Osaka" })).toBeVisible();

    const reordered = page.waitForResponse((r) => r.url().endsWith("/api/boards/reorder"));
    await menu(page, "Osaka", "Move earlier");
    expect((await reordered).ok()).toBe(true);
    await page.reload();
    await expect(boardRows(page)).toHaveText([/My board/, /Osaka/, /Tokyo/]);

    // Drag a card's handle onto the first card.
    const dragged = page.waitForResponse((r) => r.url().endsWith("/api/boards/reorder"));
    await page.getByRole("button", { name: "Reorder Tokyo" }).dragTo(boardRows(page).first());
    expect((await dragged).ok()).toBe(true);
    await page.reload();
    await expect(boardRows(page)).toHaveText([/Tokyo/, /My board/, /Osaka/]);

    // DIG-134: the dialog moves the photos to the board I pick.
    await menu(page, "My board", "Delete…");
    const dialog = page.getByRole("alertdialog", { name: "Delete “My board”?" });
    await expect(dialog.getByRole("button", { name: "Keep board" })).toBeFocused();
    await dialog.getByLabel("Move its photos to").selectOption({ label: "Tokyo" });
    await dialog.getByRole("button", { name: "Delete board" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(boardRows(page)).toHaveCount(2);
    await page.reload();
    await expect(boardRows(page)).toHaveText([/Tokyo.*3 photos/, /Osaka/]);

    await page.getByRole("link", { name: "Tokyo" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tokyo" })).toBeVisible();
    // A new board opens in free form on a wide screen (DIG-86).
    await page.getByRole("button", { name: "Grid", exact: true }).click();
    await expect(boardCards(page)).toHaveCount(3);
  } finally {
    await deleteUser(user.id);
  }
});

test("moving a photo says which zines use it, and the zine keeps the photo", async ({ page }) => {
  const { user, assets } = await createUserWithPhotos();
  try {
    await makePro(user.id);
    const tokyo = await testDb.board.create({ data: { ownerId: user.id, name: "Tokyo", sortOrder: 1 } });
    const zine = await testDb.zine.create({
      data: {
        ownerId: user.id,
        boardId: await defaultBoardId(user.id),
        title: "Harbor Notes",
        slug: `harbor-${user.id}`,
        pages: { create: [{ pageNumber: 1, content: { assetId: assets[0].id, caption: "" } }] },
      },
    });

    await signIn(page, user.email, user.password);
    await page.getByRole("button", { name: "Move persimmon.jpg to another board" }).click();
    const panel = page.getByRole("group", { name: "Move persimmon.jpg" });
    await expect(panel).toContainText("This photo is used in “Harbor Notes”.");
    await panel.getByLabel("Move to board").selectOption({ label: "Tokyo" });
    await panel.getByRole("button", { name: "Move photo" }).click();
    await expect(boardCards(page)).toHaveCount(2);
    await expect(boardCards(page).filter({ hasText: "persimmon.jpg" })).toHaveCount(0);
    await expect(page.getByText("persimmon.jpg moved to Tokyo.")).toBeAttached();

    await page.goto(`/boards/${tokyo.id}`);
    await expect(boardCards(page)).toHaveCount(1);
    await expect(boardCards(page).first()).toContainText("persimmon.jpg");

    // The zine's page still shows the photo in the editor.
    await page.goto(`/editor/${zine.id}`);
    const pages = page.getByRole("list", { name: "Pages" }).getByRole("listitem");
    await expect(pages).toHaveCount(1);
    await expect(pages.first()).toContainText("persimmon.jpg");
    await expect(page.getByRole("region", { name: "Page 1 of 1" }).getByRole("img", { name: "persimmon.jpg" })).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});

test("a new zine is built from the board I pick, and its board can change until it has pages", async ({ page }) => {
  const { user, assets } = await createUserWithPhotos();
  try {
    await makePro(user.id);
    const tokyo = await testDb.board.create({ data: { ownerId: user.id, name: "Tokyo", sortOrder: 1 } });
    await testDb.mediaAsset.update({ where: { id: assets[2].id }, data: { boardId: tokyo.id } });
    await testDb.board.create({ data: { ownerId: user.id, name: "Empty", sortOrder: 2 } });

    await signIn(page, user.email, user.password);
    // DIG-132: boards are picked by their photos; an empty board is shown but cannot be picked.
    await page.goto("/editor");
    await page.getByRole("button", { name: "New zine" }).click();
    const dialog = page.getByRole("dialog", { name: "New zine" });
    await expect(dialog.getByRole("button", { name: /^Empty/ })).toHaveAttribute("aria-disabled", "true");
    await dialog.getByRole("button", { name: /^Tokyo/ }).click();
    await expect(dialog.getByRole("button", { name: /^Tokyo/ })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByLabel("Title").fill("Tokyo Issue");
    await dialog.getByRole("button", { name: "Create and open" }).click();
    await expect(page).toHaveURL(/\/editor\/[a-z0-9]+$/);
    await expect(page.getByRole("list", { name: "Pages" }).getByRole("listitem")).toHaveCount(1);
    await page.getByRole("tab", { name: "Photos" }).click();
    const photos = page.getByRole("tabpanel", { name: "Photos" });
    await expect(photos.getByRole("button")).toHaveCount(1);
    await expect(photos.getByRole("button", { name: "chili.jpg, page 1" })).toBeVisible();
    await page.getByRole("tab", { name: "Zine", exact: true }).click();
    await expect(page.getByText(/Built from/)).toContainText("Tokyo");

    // An empty zine can still change its board.
    await page.goto("/editor");
    await page.getByRole("button", { name: "New zine" }).click();
    await dialog.getByRole("button", { name: /^Tokyo/ }).click();
    await dialog.getByLabel("Title").fill("Empty Issue");
    await dialog.getByRole("radio", { name: "An empty zine" }).check();
    await dialog.getByRole("button", { name: "Create and open" }).click();
    await expect(page.getByRole("heading", { name: "No pages yet" })).toBeVisible();

    await page.getByRole("tab", { name: "Zine", exact: true }).click();
    await page.getByLabel("Board", { exact: true }).selectOption({ label: "My board" });
    await page.getByRole("button", { name: "Use this board" }).click();
    await page.getByRole("tab", { name: "Photos" }).click();
    await expect(photos.getByRole("button", { name: "Add persimmon.jpg" })).toBeVisible();
  } finally {
    await deleteUser(user.id);
  }
});

test("a Free creator keeps one board and is offered Pro for more", async ({ page }) => {
  const { user } = await createUserWithPhotos();
  try {
    await signIn(page, user.email, user.password);
    await page.goto("/boards");
    await expect(boardRows(page)).toHaveCount(1);
    await expect(page.getByLabel("New board name")).toHaveCount(0);
    await expect(page.getByText("Free includes 1 board. Upgrade to Pro for unlimited boards.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upgrade to Pro" })).toHaveAttribute("href", "/billing");
  } finally {
    await deleteUser(user.id);
  }
});

test("another creator's board is a 404", async ({ page }) => {
  const mine = await createUserWithPhotos();
  const theirs = await createUserWithPhotos();
  try {
    await signIn(page, mine.user.email, mine.user.password);
    await expect(page).toHaveURL(BOARD_URL);
    const res = await page.goto(`/boards/${await defaultBoardId(theirs.user.id)}`);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Board not found" })).toBeVisible();
  } finally {
    await deleteUser(mine.user.id);
    await deleteUser(theirs.user.id);
  }
});

test("deleting a board with its photos removes their pages and moves its zine (DIG-134)", async ({ page }) => {
  const { user, assets } = await createUserWithPhotos();
  try {
    await makePro(user.id);
    const from = await defaultBoardId(user.id);
    const keep = await testDb.board.create({ data: { ownerId: user.id, name: "Keep", sortOrder: 1 } });
    const zine = await testDb.zine.create({
      data: {
        ownerId: user.id,
        boardId: from,
        title: "Harbor Notes",
        slug: "harbor-notes",
        pages: { create: assets.slice(0, 2).map((a, i) => ({ pageNumber: i + 1, content: { assetId: a.id, caption: "" } })) },
      },
    });

    await signIn(page, user.email, user.password);
    await page.goto("/boards");
    await menu(page, "My board", "Delete…");
    const dialog = page.getByRole("alertdialog", { name: "Delete “My board”?" });
    await expect(dialog).toContainText("It has 3 photos and is used by 1 zine.");
    await dialog.getByRole("radio", { name: "Delete the photos too" }).check();
    await expect(dialog).toContainText("Pages that use them are removed from your zines.");
    await expect(dialog.getByLabel("Move its zines to")).toHaveValue(keep.id);
    await dialog.getByRole("button", { name: "Delete board" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(boardRows(page)).toHaveText([/Keep.*0 photos · 1 zine/]);

    const moved = await testDb.zine.findUniqueOrThrow({ where: { id: zine.id }, include: { pages: true } });
    expect(moved.boardId).toBe(keep.id);
    expect(moved.pages).toHaveLength(0);
    expect(await testDb.mediaAsset.count({ where: { ownerId: user.id } })).toBe(0);
  } finally {
    await deleteUser(user.id);
  }
});
