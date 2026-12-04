// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlockButton } from "./BlockButton";

// DIG-114: block or unblock someone from their profile or the account page.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("BlockButton", () => {
  it("asks first, then blocks, and offers to unblock", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { blocked: true }));
    render(<BlockButton publicId="abcd1234" name="Mia" initialBlocked={false} />);
    await user.click(screen.getByRole("button", { name: "Block Mia" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Yes, block" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/users/abcd1234/block", expect.objectContaining({ method: "PUT" }));
    expect(await screen.findByRole("button", { name: "Unblock Mia" })).toBeInTheDocument();
  });

  it("unblocks straight away and shows errors", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json(429, { error: "You've blocked or unblocked too many people." }));
    render(<BlockButton publicId="abcd1234" name="Mia" initialBlocked />);
    await user.click(screen.getByRole("button", { name: "Unblock Mia" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/users/abcd1234/block", expect.objectContaining({ method: "DELETE" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too many people");
    expect(screen.getByRole("button", { name: "Unblock Mia" })).toBeInTheDocument();
  });
});
