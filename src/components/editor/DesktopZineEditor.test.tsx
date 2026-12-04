// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardAsset } from "@/components/board/types";
import { DesktopZineEditor } from "./DesktopZineEditor";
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
  pages: assetIds.map((assetId, i) => ({
    pageNumber: i + 1,
    flipEnabled: i === 0,
    content: { assetId, caption: i === 0 ? "First light" : "" },
  })),
  ...extra,
});

/** Answers a save with the zine as sent, published when asked. */
function echoSaves(base: EditorZine) {
  fetchMock.mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as {
      title?: string;
      published?: boolean;
      pages?: { assetId: string; caption: string; flipEnabled: boolean }[];
    };
    const published = body.published ?? base.published;
    return Response.json({
      zine: {
        ...base,
        title: body.title ?? base.title,
        published,
        publishedAt: published ? new Date().toISOString() : base.publishedAt,
        pages: (body.pages ?? []).map((p, i) => ({ pageNumber: i + 1, flipEnabled: p.flipEnabled, content: { assetId: p.assetId, caption: p.caption } })),
      },
    });
  });
}

function Harness(props: ZineEditorProps & { initialPanel?: "share" }) {
  const state = useZineEditor(props);
  return <DesktopZineEditor props={props} state={state} initialPanel={props.initialPanel} />;
}

const renderEditor = (zine = zineWith(["a1", "a2", "a3"]), extra: Partial<ZineEditorProps & { initialPanel?: "share" }> = {}) =>
  render(
    <Harness
      zine={zine}
      ownerPublicId="abc123"
      board={{ id: "b1", name: "Tokyo" }}
      boards={[{ id: "b1", name: "Tokyo" }]}
      boardAssets={photos}
      tier="pro"
      {...extra}
    />
  );

const pagesList = () => screen.getByRole("list", { name: "Pages" });
const pageRows = () => within(pagesList()).getAllByRole("button", { name: /^Page \d+/ });
const stage = () => screen.getByRole("region", { name: /^Page \d+ of \d+$/ });
const settings = () => screen.getByRole("tablist", { name: "Settings" });

describe("DesktopZineEditor: three panes (DIG-128)", () => {
  it("lists pages with their photo and caption state, and shows the selected page in the middle", async () => {
    renderEditor();
    expect(pageRows().map((r) => r.textContent)).toEqual([
      expect.stringContaining("Harbor"),
      expect.stringContaining("Market"),
      expect.stringContaining("Alley"),
    ]);
    expect(pageRows()[0]).toHaveTextContent("Caption · flips");
    expect(pageRows()[1]).toHaveTextContent("No caption");
    expect(pageRows()[0]).toHaveAttribute("aria-current", "true");
    expect(stage()).toHaveAccessibleName("Page 1 of 3");
    expect(within(stage()).getByRole("img", { name: "Harbor" })).toBeInTheDocument();

    await userEvent.click(pageRows()[1]);
    expect(stage()).toHaveAccessibleName("Page 2 of 3");
    expect(within(stage()).getByRole("img", { name: "Market" })).toBeInTheDocument();
    // The Page tab follows the selection.
    expect(screen.getByRole("tabpanel", { name: "Page" })).toHaveTextContent("Market");
  });

  it("has Pages and Photos as real tabs that move with the arrow keys", async () => {
    renderEditor();
    const pagesTab = screen.getByRole("tab", { name: "Pages" });
    expect(pagesTab).toHaveAttribute("aria-selected", "true");
    pagesTab.focus();
    await userEvent.keyboard("{ArrowRight}");
    const photosTab = screen.getByRole("tab", { name: "Photos" });
    expect(photosTab).toHaveFocus();
    expect(photosTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Photos" })).toBeInTheDocument();
  });

  it("adds a free photo as the last page and selects it; a used photo shows its page and jumps there", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: /Add pages from Tokyo/ }));
    const panel = screen.getByRole("tabpanel", { name: "Photos" });
    expect(within(panel).getByRole("button", { name: "Market, page 2" })).toHaveTextContent("p. 2");

    await userEvent.click(within(panel).getByRole("button", { name: "Add Ferry" }));
    expect(stage()).toHaveAccessibleName("Page 4 of 4");
    expect(within(stage()).getByRole("img", { name: "Ferry" })).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Photos" }));
    await userEvent.click(within(screen.getByRole("tabpanel", { name: "Photos" })).getByRole("button", { name: "Market, page 2" }));
    expect(stage()).toHaveAccessibleName("Page 2 of 4");
  });

  it("edits the caption under the page and counts it against the limit", async () => {
    renderEditor();
    const caption = within(stage()).getByLabelText("Caption for page 1");
    expect(caption).toHaveValue("First light");
    await userEvent.type(caption, "!");
    expect(within(stage()).getByText("12/400")).toBeInTheDocument();
    expect(pageRows()[0]).toHaveTextContent("Caption · flips");
  });

  it("moves between pages with previous and next", async () => {
    renderEditor();
    expect(within(stage()).getByRole("button", { name: "Previous page" })).toBeDisabled();
    await userEvent.click(within(stage()).getByRole("button", { name: "Next page" }));
    expect(stage()).toHaveAccessibleName("Page 2 of 3");
  });

  it("shows the back of a flip card", async () => {
    renderEditor();
    await userEvent.click(within(stage()).getByRole("button", { name: "Back" }));
    expect(within(stage()).getByText("Plate 01")).toBeInTheDocument();
  });

  it("starts an empty zine with a way to add photos", async () => {
    renderEditor(zineWith([]));
    expect(screen.getByRole("heading", { name: "No pages yet" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add photos" }));
    expect(screen.getByRole("tab", { name: "Photos" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("DesktopZineEditor: editor bar (DIG-129)", () => {
  it("renames the zine in place, shows it unsaved, and saves the new title", async () => {
    echoSaves(zineWith(["a1", "a2", "a3"]));
    renderEditor();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zines" })).toHaveAttribute("href", "/editor");
    const title = screen.getByRole("textbox", { name: "Zine title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Blue Hour");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({ title: "Blue Hour" });
    expect(refresh).toHaveBeenCalled();
  });

  it("publishes, then offers Update zine instead of Publish and switches to the Share tab", async () => {
    echoSaves(zineWith(["a1", "a2", "a3"]));
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(screen.getByText("Published")).toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Share" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Share" })).toHaveTextContent("Live at your link");
    const update = screen.getByRole("button", { name: "Update zine" });
    expect(update).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();

    await userEvent.type(within(stage()).getByLabelText("Caption for page 1"), " again");
    expect(update).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("can't publish an empty zine, and says why", () => {
    renderEditor(zineWith([]));
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish" })).toHaveAccessibleDescription("Add a page to publish.");
  });

  it("toggles a reader preview that shows unsaved changes", async () => {
    renderEditor();
    await userEvent.type(within(stage()).getByLabelText("Caption for page 1"), ", unsaved");
    const preview = screen.getByRole("button", { name: "Preview" });
    expect(preview).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(preview);
    expect(preview).toHaveAttribute("aria-pressed", "true");
    const frame = screen.getByRole("region", { name: "Reader preview" });
    expect(frame).toHaveTextContent("First light, unsaved");
    await userEvent.click(preview);
    expect(screen.queryByRole("region", { name: "Reader preview" })).toBeNull();
  });
});

describe("DesktopZineEditor: settings panel (DIG-130)", () => {
  it("has Page, Zine, and Share tabs, and keeps the tab when the page changes", async () => {
    renderEditor();
    expect(within(settings()).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Page", "Zine", "Share"]);
    await userEvent.click(screen.getByRole("tab", { name: "Zine" }));
    await userEvent.click(pageRows()[2]);
    expect(screen.getByRole("tab", { name: "Zine" })).toHaveAttribute("aria-selected", "true");
  });

  it("turns the flip card on and off with a switch, and says what the back shows", async () => {
    renderEditor();
    const panel = screen.getByRole("tabpanel", { name: "Page" });
    expect(panel).toHaveTextContent("FUJIFILM X100V");
    const flip = within(panel).getByRole("switch", { name: "Flip card" });
    expect(flip).toHaveAttribute("aria-checked", "true");
    expect(panel).toHaveTextContent("The back shows the camera settings.");
    await userEvent.click(flip);
    expect(flip).toHaveAttribute("aria-checked", "false");
    expect(pageRows()[0]).not.toHaveTextContent("flips");
  });

  it("moves, replaces, and removes the selected page from the Page tab", async () => {
    renderEditor();
    const panel = () => screen.getByRole("tabpanel", { name: "Page" });
    expect(within(panel()).getByRole("button", { name: "Move earlier" })).toBeDisabled();
    await userEvent.click(within(panel()).getByRole("button", { name: "Move later" }));
    expect(pageRows()[1]).toHaveTextContent("Harbor");
    expect(stage()).toHaveAccessibleName("Page 2 of 3");

    await userEvent.click(within(panel()).getByRole("button", { name: "Replace photo…" }));
    const photosPanel = screen.getByRole("tabpanel", { name: "Photos" });
    expect(photosPanel).toHaveTextContent("Pick the new photo for page 2.");
    await userEvent.click(within(photosPanel).getByRole("button", { name: "Use Ferry" }));
    expect(pageRows()[1]).toHaveTextContent("Ferry");
    expect(within(stage()).getByLabelText("Caption for page 2")).toHaveValue("First light");

    await userEvent.click(within(panel()).getByRole("button", { name: "Remove this page" }));
    expect(pageRows()).toHaveLength(2);
    expect(stage()).toHaveAccessibleName("Page 2 of 2");
  });

  it("edits the title, description, and web address in the Zine tab", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("tab", { name: "Zine" }));
    const panel = screen.getByRole("tabpanel", { name: "Zine" });
    expect(within(panel).getByLabelText("Description")).toHaveAccessibleDescription("Shown when the zine is shared. Optional.");
    await userEvent.clear(within(panel).getByLabelText("Web address"));
    await userEvent.type(within(panel).getByLabelText("Web address"), "golden-01");
    expect(panel).toHaveTextContent("/z/abc123/");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("locks the web address once published", async () => {
    renderEditor(zineWith(["a1"], { published: true, publishedAt: new Date().toISOString() }));
    await userEvent.click(screen.getByRole("tab", { name: "Zine" }));
    expect(within(screen.getByRole("tabpanel", { name: "Zine" })).getByLabelText("Web address")).toHaveAttribute("readonly");
  });

  it("shares a published zine: its link with Copy, the PDF, Unpublish, and Delete", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderEditor(zineWith(["a1"], { published: true, publishedAt: new Date().toISOString() }));
    await userEvent.click(screen.getByRole("tab", { name: "Share" }));
    const panel = screen.getByRole("tabpanel", { name: "Share" });
    expect(within(panel).getByRole("link", { name: /z\/abc123\/golden-hour/ })).toHaveAttribute("href", "/z/abc123/golden-hour");
    await userEvent.click(within(panel).getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/z/abc123/golden-hour`);
    expect(within(panel).getByRole("button", { name: "Style your PDF" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Unpublish" })).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: "Delete zine…" }));
    expect(await screen.findByRole("dialog", { name: "Delete this zine?" })).toBeInTheDocument();
  });

  it("says a draft is not published yet", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("tab", { name: "Share" }));
    expect(screen.getByRole("tabpanel", { name: "Share" })).toHaveTextContent("Not published yet");
  });

  it("opens on the Share tab when asked, as from the zines list's Download PDF…", () => {
    renderEditor(zineWith(["a1"], { published: true, publishedAt: new Date().toISOString() }), { initialPanel: "share" });
    expect(screen.getByRole("tab", { name: "Share" })).toHaveAttribute("aria-selected", "true");
  });
});
