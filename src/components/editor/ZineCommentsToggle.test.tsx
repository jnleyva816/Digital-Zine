// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZineCommentsToggle } from "./ZineCommentsToggle";

// DIG-114: the owner can turn comments off. The switch saves on its own, apart from Update zine.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("ZineCommentsToggle", () => {
  it("saves the new setting and says so", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { zine: {} }));
    render(<ZineCommentsToggle zineId="z1" initial={true} />);
    const box = screen.getByRole("checkbox", { name: "Allow comments" });
    expect(box).toBeChecked();
    await user.click(box);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/zines/z1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ commentsEnabled: false }) })
    );
    expect(box).not.toBeChecked();
    expect(await screen.findByText("Comments are off.")).toBeInTheDocument();
  });

  it("puts the switch back and shows the error when saving fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(429, { error: "You're making changes too quickly." }));
    render(<ZineCommentsToggle zineId="z1" initial={true} />);
    await user.click(screen.getByRole("checkbox", { name: "Allow comments" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too quickly");
    expect(screen.getByRole("checkbox", { name: "Allow comments" })).toBeChecked();
  });
});
