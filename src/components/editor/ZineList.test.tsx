// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZineList, type ZineCard } from "./ZineList";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  refresh.mockReset();
});

const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
const zine = (id: string, title: string, published = false, pageCount = 0, withCover = pageCount > 0): ZineCard => ({
  id,
  title,
  published,
  pageCount,
  updatedAt: twoHoursAgo,
  cover: withCover ? { src: `/api/media/users/u/${id}.jpg`, width: 3000 } : null,
  publicPath: published ? `/z/abc/${id}` : null,
});

const all = [zine("a", "Golden Hour", true, 6), zine("b", "Night Walks", false, 4), zine("c", "Winter Roll", false, 0)];
const cards = () => within(screen.getByRole("list", { name: "Zines" })).queryAllByRole("listitem");

async function pick(title: string, item: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${title}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

describe("ZineList (DIG-159)", () => {
  it("shows each zine as a card: cover or placeholder, status, title, pages, and when it changed", () => {
    render(<ZineList zines={all} />);
    expect(cards()).toHaveLength(3);
    const [golden, night, winter] = cards();
    expect(within(golden).getByRole("link", { name: /Golden Hour/ })).toHaveAttribute("href", "/editor/a");
    expect(within(golden).getByText("Published")).toBeInTheDocument();
    expect(within(golden).getByText("6 pages · 2h ago")).toBeInTheDocument();
    expect(golden.querySelector('img[alt=""]')).not.toBeNull();
    expect(within(night).getByText("Draft")).toBeInTheDocument();
    expect(within(winter).getByText("No pages yet")).toBeInTheDocument();
    expect(within(winter).getByText("0 pages · 2h ago")).toBeInTheDocument();
  });

  it("filters by status with counted chips that say which is on", async () => {
    render(<ZineList zines={all} />);
    const allChip = screen.getByRole("button", { name: "All 3" });
    expect(allChip).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Drafts 2" }));
    expect(screen.getByRole("button", { name: "Drafts 2" })).toHaveAttribute("aria-pressed", "true");
    expect(allChip).toHaveAttribute("aria-pressed", "false");
    expect(cards().map((c) => within(c).getByRole("link").textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining("Night Walks"), expect.stringContaining("Winter Roll")])
    );
    expect(cards()).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Published 1" }));
    expect(cards()).toHaveLength(1);
  });

  it("says so when a filter has nothing in it", async () => {
    render(<ZineList zines={[zine("b", "Night Walks")]} />);
    await userEvent.click(screen.getByRole("button", { name: "Published 0" }));
    expect(screen.getByText("No published zines yet.")).toBeInTheDocument();
  });

  it("offers Open and Delete, and View public page only when published; Esc closes and gives focus back", async () => {
    render(<ZineList zines={all} />);
    const trigger = screen.getByRole("button", { name: "Actions for Golden Hour" });
    await userEvent.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Open", "View public page", "Delete"]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    await userEvent.click(screen.getByRole("button", { name: "Actions for Night Walks" }));
    const draftMenu = await screen.findByRole("menu");
    expect(within(draftMenu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Open", "Delete"]);
  });

  it("deletes a zine after the typed confirmation, and drops its card", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    render(<ZineList zines={all} />);
    await pick("Night Walks", "Delete");
    await userEvent.type(screen.getByLabelText("Type Night Walks to confirm"), "Night Walks");
    await userEvent.click(screen.getByRole("button", { name: "Delete forever" }));
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledWith("/api/zines/b", expect.objectContaining({ method: "DELETE" }));
    expect(screen.getByRole("button", { name: "Drafts 1" })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps the zine and shows the server's reason when a delete fails", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "Zine not found." }, { status: 404 }));
    render(<ZineList zines={all} />);
    await pick("Night Walks", "Delete");
    await userEvent.type(screen.getByLabelText("Type Night Walks to confirm"), "Night Walks");
    await userEvent.click(screen.getByRole("button", { name: "Delete forever" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Zine not found."));
    expect(cards()).toHaveLength(3);
  });
});
