// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LikeButton } from "./LikeButton";

// DIG-113: the like control for a zine and for each photo in it.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const base = {
  endpoint: "/z/own12345/harbor/likes",
  signInHref: "/signin?callbackUrl=%2Fz%2Fown12345%2Fharbor",
  label: "Like this zine",
};

describe("LikeButton", () => {
  it("shows a signed-out reader the count and a sign-in link, not a button", () => {
    render(<LikeButton {...base} viewer={{ state: "signed-out" }} initial={{ count: 3, liked: false }} />);
    expect(screen.getByRole("link", { name: "Sign in to like this zine" })).toHaveAttribute("href", base.signInHref);
    expect(screen.getByText("3 likes")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks an unverified reader to confirm their email, without sending anything", async () => {
    render(<LikeButton {...base} viewer={{ state: "unverified" }} initial={{ count: 0, liked: false }} />);
    await userEvent.click(screen.getByRole("button", { name: "Like this zine" }));
    expect(screen.getByRole("status")).toHaveTextContent(/confirm your email address to like/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("likes, then unlikes, with the count from the server", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { liked: true, count: 5 }));
    fetchMock.mockResolvedValueOnce(json(200, { liked: false, count: 4 }));
    render(<LikeButton {...base} viewer={{ state: "verified" }} initial={{ count: 4, liked: false }} />);

    const button = screen.getByRole("button", { name: "Like this zine" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("5 likes")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(base.endpoint, expect.objectContaining({ method: "PUT", body: "{}" }));

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(await screen.findByText("4 likes")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(base.endpoint, expect.objectContaining({ method: "DELETE" }));
  });

  it("sends the photo's asset ID for a photo like, and says 1 like", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { liked: true, count: 1 }));
    render(
      <LikeButton {...base} label="Like photo 2" assetId="asset-1" viewer={{ state: "verified" }} initial={{ count: 0, liked: false }} />
    );
    await userEvent.click(screen.getByRole("button", { name: "Like photo 2" }));
    expect(await screen.findByText("1 like")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(base.endpoint, expect.objectContaining({ body: JSON.stringify({ assetId: "asset-1" }) }));
  });

  it("puts the like back and says why when the server refuses", async () => {
    fetchMock.mockResolvedValueOnce(json(429, { error: "You've liked or unliked too many times this hour." }));
    render(<LikeButton {...base} viewer={{ state: "verified" }} initial={{ count: 2, liked: false }} />);
    const button = screen.getByRole("button", { name: "Like this zine" });
    await userEvent.click(button);
    expect(await screen.findByRole("status")).toHaveTextContent("too many times this hour");
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("2 likes")).toBeInTheDocument();
  });

  it("puts the like back when the network fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<LikeButton {...base} viewer={{ state: "verified" }} initial={{ count: 2, liked: true }} />);
    const button = screen.getByRole("button", { name: "Like this zine" });
    await userEvent.click(button);
    expect(await screen.findByRole("status")).toHaveTextContent(/couldn't save/i);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("ignores a second click while the first is still saving", async () => {
    let resolve: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    render(<LikeButton {...base} viewer={{ state: "verified" }} initial={{ count: 0, liked: false }} />);
    const button = screen.getByRole("button", { name: "Like this zine" });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-busy", "true");
    resolve(json(200, { liked: true, count: 1 }));
    expect(await screen.findByText("1 like")).toBeInTheDocument();
  });
});
