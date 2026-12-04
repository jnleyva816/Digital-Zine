// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FollowButton } from "./FollowButton";

// DIG-115: follow a creator from their profile or a zine.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const base = { publicId: "own12345", name: "Mia", signInHref: "/signin?callbackUrl=%2Fu%2Fmia" };

describe("FollowButton", () => {
  it("shows a signed-out reader the counts and a sign-in link", () => {
    render(<FollowButton {...base} viewer={{ state: "signed-out" }} initial={{ following: false, followers: 3 }} followingCount={1} />);
    expect(screen.getByRole("link", { name: "Sign in to follow Mia" })).toHaveAttribute("href", base.signInHref);
    expect(screen.getByText("3 followers")).toBeInTheDocument();
    expect(screen.getByText("1 following")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the creator their own counts and no control", () => {
    render(<FollowButton {...base} viewer={{ state: "self" }} initial={{ following: false, followers: 1 }} followingCount={0} />);
    expect(screen.getByText("1 follower")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("asks an unverified reader to confirm their email, without sending anything", async () => {
    render(<FollowButton {...base} viewer={{ state: "unverified" }} initial={{ following: false, followers: 0 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Follow Mia" }));
    expect(screen.getByRole("status")).toHaveTextContent(/confirm your email address to follow/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows, then unfollows, with the count from the server", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { following: true, followers: 5 }));
    fetchMock.mockResolvedValueOnce(json(200, { following: false, followers: 4 }));
    render(<FollowButton {...base} viewer={{ state: "verified" }} initial={{ following: false, followers: 4 }} />);

    const button = screen.getByRole("button", { name: "Follow Mia" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveTextContent("Follow");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveTextContent("Following");
    expect(await screen.findByText("5 followers")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/users/own12345/follow", expect.objectContaining({ method: "PUT" }));

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(await screen.findByText("4 followers")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/users/own12345/follow", expect.objectContaining({ method: "DELETE" }));
  });

  it("says which zine the follow came from, for Trending (DIG-116)", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { following: true, followers: 1 }));
    render(<FollowButton {...base} counts={false} sourceZineId="zine-1" viewer={{ state: "verified" }} initial={{ following: false, followers: 0 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Follow Mia" }));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/users/own12345/follow",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ sourceZineId: "zine-1" }) })
    );
  });

  it("can leave the counts out, as in a zine's byline", () => {
    render(<FollowButton {...base} counts={false} viewer={{ state: "verified" }} initial={{ following: true, followers: 9 }} />);
    expect(screen.getByRole("button", { name: "Follow Mia" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/followers/)).not.toBeInTheDocument();
  });

  it("puts the follow back and says why when the server refuses", async () => {
    fetchMock.mockResolvedValueOnce(json(403, { error: "You can't follow this account.", code: "blocked" }));
    render(<FollowButton {...base} viewer={{ state: "verified" }} initial={{ following: false, followers: 2 }} />);
    const button = screen.getByRole("button", { name: "Follow Mia" });
    await userEvent.click(button);
    expect(await screen.findByRole("status")).toHaveTextContent("You can't follow this account.");
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("2 followers")).toBeInTheDocument();
  });

  it("puts the follow back when the network fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<FollowButton {...base} viewer={{ state: "verified" }} initial={{ following: true, followers: 2 }} />);
    const button = screen.getByRole("button", { name: "Follow Mia" });
    await userEvent.click(button);
    expect(await screen.findByRole("status")).toHaveTextContent(/couldn't save/i);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("ignores a second click while the first is still saving", async () => {
    let resolve: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    render(<FollowButton {...base} viewer={{ state: "verified" }} initial={{ following: false, followers: 0 }} />);
    const button = screen.getByRole("button", { name: "Follow Mia" });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-busy", "true");
    resolve(json(200, { following: true, followers: 1 }));
    expect(await screen.findByText("1 follower")).toBeInTheDocument();
  });
});
