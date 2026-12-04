// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZineDiscoverToggle } from "./ZineDiscoverToggle";

// DIG-116: the creator keeps a zine out of Discover from the editor's Share settings.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("ZineDiscoverToggle", () => {
  it("turns Discover off and says so", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    render(<ZineDiscoverToggle zineId="z1" initial />);
    const box = screen.getByRole("checkbox", { name: "Show in Discover" });
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(box).not.toBeChecked();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/zines/z1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ inDiscover: false }) })
    );
    expect(await screen.findByText("This zine is not listed in Discover.")).toBeInTheDocument();
  });

  it("puts the setting back and shows the error when saving fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "Zine not found" }), { status: 404 }));
    render(<ZineDiscoverToggle zineId="z1" initial={false} />);
    const box = screen.getByRole("checkbox", { name: "Show in Discover" });
    await userEvent.click(box);
    expect((await screen.findByRole("alert")).textContent).toMatch(/zine not found/i);
    expect(box).not.toBeChecked();
  });

  it("explains that private zines never appear", () => {
    render(<ZineDiscoverToggle zineId="z1" initial />);
    expect(screen.getByText(/private zines never appear/i)).toBeInTheDocument();
  });
});
