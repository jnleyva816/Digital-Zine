// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardAsset } from "@/components/board/types";
import { MobileZineEditor } from "./MobileZineEditor";
import { useZineEditor, type EditorZine, type ZineEditorProps } from "./useZineEditor";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
// next/font only works under the Next compiler.
vi.mock("./pdf-web-fonts", () => ({ webFontFamily: (family: string) => family }));
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  refresh.mockReset();
});

const asset = (id: string, name: string): BoardAsset => ({
  id,
  publicUrl: `/api/media/users/u/${id}.jpg`,
  originalName: `${id}.jpg`,
  name,
  kind: "photo",
  exif: { cameraMake: "FUJIFILM", cameraModel: "X100V", iso: 400 } as BoardAsset["exif"],
  recipe: null,
  recipeId: null,
  sizeBytes: 1000,
  status: "ready",
  processingError: null,
  blurDataUrl: null,
  edit: null,
  width: 3000,
  height: 3750,
});
const photos = [asset("a1", "Harbor"), asset("a2", "Market"), asset("a3", "Alley"), asset("a4", "Ferry")];

const zineWith = (assetIds: string[], extra: Partial<EditorZine> = {}): EditorZine => ({
  id: "z1",
  title: "Golden Hour",
  description: null,
  slug: "golden-hour",
  published: false,
  publishedAt: null,
  pages: assetIds.map((assetId, i) => ({ pageNumber: i + 1, flipEnabled: i === 0, content: { assetId, caption: i === 0 ? "First light" : "" } })),
  ...extra,
});

function Harness(props: ZineEditorProps) {
  const state = useZineEditor(props);
  return <MobileZineEditor props={props} state={state} />;
}

const renderEditor = (zine = zineWith(["a1", "a2", "a3"])) =>
  render(
    <Harness
      zine={zine}
      ownerPublicId="abc123"
      board={{ id: "b1", name: "Tokyo" }}
      boards={[{ id: "b1", name: "Tokyo" }]}
      boardAssets={photos}
      tier="pro"
    />
  );

const strip = () => within(screen.getByRole("list", { name: "Pages" })).getAllByRole("button");
const bar = () => screen.getByRole("toolbar", { name: "Page actions" });

describe("MobileZineEditor (DIG-160)", () => {
  it("shows one page large with its caption, a strip to move between pages, and a saved status", async () => {
    renderEditor();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Golden Hour");
    expect(screen.getByText("Draft · Saved")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Harbor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit caption for page 1" })).toHaveTextContent("First light");
    expect(strip().map((b) => b.getAttribute("aria-label"))).toEqual(["Page 1", "Page 2", "Page 3"]);
    expect(strip()[0]).toHaveAttribute("aria-current", "true");
    // Nothing to save yet.
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    await userEvent.click(strip()[1]);
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit caption for page 2" })).toHaveTextContent("Add a caption");
  });

  it("edits the caption in a sheet, marks the zine unsaved, and saves only when asked", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { pages: { assetId: string; caption: string; flipEnabled: boolean }[] };
      return Response.json({
        zine: {
          ...zineWith([]),
          pages: body.pages.map((p, i) => ({ pageNumber: i + 1, flipEnabled: p.flipEnabled, content: { assetId: p.assetId, caption: p.caption } })),
        },
      });
    });
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: "Edit caption for page 1" }));
    const sheet = await screen.findByRole("dialog", { name: "Caption, page 1" });
    const box = within(sheet).getByLabelText("Caption for page 1");
    await userEvent.clear(box);
    await userEvent.type(box, "Last ferry");
    expect(within(sheet).getByText("10/400")).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(screen.getByText("Draft · Unsaved changes")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Draft · Saved")).toBeInTheDocument());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/zines/z1");
    expect(JSON.parse(String(init?.body)).pages[0]).toEqual({ assetId: "a1", caption: "Last ferry", flipEnabled: true });
    // The same page stays on screen after the save gives pages new keys.
    expect(screen.getByRole("button", { name: "Edit caption for page 1" })).toHaveTextContent("Last ferry");
  });

  it("turns the flip card on and off from the bar; Back shows the camera details only when it is on", async () => {
    renderEditor();
    const flip = within(bar()).getByRole("button", { name: "Flip card" });
    expect(flip).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Plate 01")).toBeInTheDocument();

    await userEvent.click(flip);
    expect(flip).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("Plate 01")).toBeNull();
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    expect(screen.getByText("Turn on Flip card to show a back.")).toBeInTheDocument();
  });

  it("removes the page on screen and shows the next one", async () => {
    renderEditor();
    await userEvent.click(strip()[1]);
    await userEvent.click(within(bar()).getByRole("button", { name: "Remove" }));
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Alley" })).toBeInTheDocument();
    expect(screen.getByText("Page 2 removed.")).toBeInTheDocument();
  });

  it("reorders pages in a sheet, and the page on screen follows its move", async () => {
    renderEditor();
    await userEvent.click(within(bar()).getByRole("button", { name: "Reorder" }));
    const sheet = await screen.findByRole("dialog", { name: "Reorder pages" });
    expect(within(sheet).getByRole("button", { name: "Move page 1 earlier" })).toBeDisabled();
    await userEvent.click(within(sheet).getByRole("button", { name: "Move page 1 later" }));
    const rows = within(within(sheet).getByRole("list", { name: "Page order" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("Market"), expect.stringContaining("Harbor"), expect.stringContaining("Alley")]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Harbor" })).toBeInTheDocument();
  });

  it("adds pages from the board in a photo sheet, each as the next page", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: "Add pages" }));
    const sheet = await screen.findByRole("dialog", { name: "Add pages" });
    expect(within(sheet).getByText("3 pages")).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "Add Ferry" }));
    expect(within(sheet).getByText("4 pages")).toBeInTheDocument();
    expect(screen.getByText("Page 4 of 4")).toBeInTheDocument();
    expect(screen.getByText("Draft · Unsaved changes")).toBeInTheDocument();
  });

  it("starts empty with a way to add photos, and cannot publish until there is a page", async () => {
    renderEditor(zineWith([]));
    expect(screen.getByRole("heading", { name: "No pages yet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(screen.getByText("Add a page to publish.")).toBeInTheDocument();
    for (const name of ["Reorder", "Flip card", "Remove"]) expect(within(bar()).getByRole("button", { name })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Add photos" }));
    expect(await screen.findByRole("dialog", { name: "Add pages" })).toBeInTheDocument();
  });

  it("keeps the title, URL, and delete under Zine, and the public page and unpublish under Share", async () => {
    renderEditor(zineWith(["a1"], { published: true, publishedAt: new Date().toISOString() }));
    expect(screen.getByText("Published · Saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    await userEvent.click(within(bar()).getByRole("button", { name: "Zine" }));
    const sheet = await screen.findByRole("dialog", { name: "Zine settings" });
    expect(within(sheet).getByRole("tab", { name: "Zine" })).toHaveAttribute("aria-selected", "true");
    expect(within(sheet).getByLabelText("Public URL")).toHaveAttribute("readonly");
    await userEvent.type(within(sheet).getByLabelText("Title"), " II");
    expect(screen.getByText("Published · Unsaved changes")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Delete zine" })).toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole("tab", { name: "Share" }));
    expect(within(sheet).getByRole("link", { name: "View public page" })).toHaveAttribute("href", "/z/abc123/golden-hour");
    expect(within(sheet).getByRole("button", { name: "Unpublish" })).toBeInTheDocument();
  });
});
