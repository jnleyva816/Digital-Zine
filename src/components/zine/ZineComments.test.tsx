// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommentView } from "@/lib/social/comments";
import { ZineComments, type CommentViewer } from "./ZineComments";

// DIG-114: comments under a public zine.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const comment = (over: Partial<CommentView> = {}): CommentView => ({
  id: "c1",
  body: "Lovely light.",
  createdAt: "2026-12-01T10:00:00.000Z",
  author: { publicId: "abcd1234", name: "Mia", handle: "mia" },
  mine: false,
  canDelete: false,
  ...over,
});

const signedIn: CommentViewer = { state: "verified" };
const base = { owner: "own12345", slug: "harbor", signInHref: "/signin?callbackUrl=%2Fz%2Fown12345%2Fharbor" };

function renderComments(viewer: CommentViewer, comments: CommentView[] = [], extra: { enabled?: boolean; nextCursor?: string | null } = {}) {
  return render(
    <ZineComments {...base} viewer={viewer} initial={{ enabled: extra.enabled ?? true, comments, nextCursor: extra.nextCursor ?? null }} />
  );
}

describe("ZineComments", () => {
  it("shows the empty state and a sign-in link to readers who are signed out", () => {
    renderComments({ state: "signed-out" });
    expect(screen.getByRole("heading", { name: "Comments" })).toBeInTheDocument();
    expect(screen.getByText("No comments yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in to comment" })).toHaveAttribute("href", base.signInHref);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("asks an unverified reader to confirm their email", () => {
    renderComments({ state: "unverified" });
    expect(screen.getByText(/confirm your email address to comment/i)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("says when comments are off, and shows no form", () => {
    renderComments(signedIn, [], { enabled: false });
    expect(screen.getByText("Comments are off for this zine.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("renders markup in a comment as text", () => {
    renderComments(signedIn, [comment({ body: "<b>bold</b>" })]);
    expect(screen.getByText("<b>bold</b>")).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
  });

  it("refuses an empty comment without sending it", async () => {
    const user = userEvent.setup();
    renderComments(signedIn);
    await user.click(screen.getByRole("button", { name: "Post comment" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Add a comment" })).toHaveAttribute("aria-invalid", "true");
  });

  it("posts a comment to the zine and shows it first", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(201, { comment: comment({ id: "new", body: "Which lens?", mine: true, canDelete: true }) }));
    renderComments(signedIn, [comment()]);
    await user.type(screen.getByRole("textbox", { name: "Add a comment" }), "Which lens?");
    await user.click(screen.getByRole("button", { name: "Post comment" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/z/own12345/harbor/comments",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ body: "Which lens?" }) })
    );
    const items = screen.getAllByRole("article");
    expect(items[0]).toHaveTextContent("Which lens?");
    expect(screen.getByRole("textbox", { name: "Add a comment" })).toHaveValue("");
  });

  it("shows the server's error and keeps the text", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(429, { error: "You've reached the limit of 30 comments an hour." }));
    renderComments(signedIn);
    await user.type(screen.getByRole("textbox", { name: "Add a comment" }), "Hi");
    await user.click(screen.getByRole("button", { name: "Post comment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("30 comments an hour");
    expect(screen.getByRole("textbox", { name: "Add a comment" })).toHaveValue("Hi");
  });

  it("deletes a comment after confirming", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    renderComments(signedIn, [comment({ mine: true, canDelete: true })]);
    await user.click(screen.getByRole("button", { name: "Delete comment by Mia" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(fetchMock).toHaveBeenCalledWith("/z/own12345/harbor/comments/c1", expect.objectContaining({ method: "DELETE" }));
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("reports someone else's comment with an optional reason", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    renderComments(signedIn, [comment()]);
    const item = screen.getByRole("article");
    await user.click(within(item).getByRole("button", { name: "Report comment by Mia" }));
    await user.type(within(item).getByRole("textbox", { name: "Reason (optional)" }), "spam");
    await user.click(within(item).getByRole("button", { name: "Send report" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/z/own12345/harbor/comments/c1/report",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "spam" }) })
    );
    expect(await within(item).findByText("Reported. Thank you.")).toBeInTheDocument();
  });

  it("blocks the author and hides their comments", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { blocked: true }));
    renderComments(signedIn, [comment(), comment({ id: "c2", author: { publicId: "zzzz9999", name: "Kai", handle: null } })]);
    await user.click(screen.getByRole("button", { name: "Block Mia" }));
    await user.click(screen.getByRole("button", { name: "Yes, block" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/users/abcd1234/block", expect.objectContaining({ method: "PUT" }));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("article")).toHaveTextContent("Kai");
  });

  it("loads more comments", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(json(200, { enabled: true, comments: [comment({ id: "c9", body: "older" })], nextCursor: null }));
    renderComments(signedIn, [comment()], { nextCursor: "c1" });
    await user.click(screen.getByRole("button", { name: "Show older comments" }));
    expect(fetchMock).toHaveBeenCalledWith("/z/own12345/harbor/comments?cursor=c1");
    expect(await screen.findByText("older")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show older comments" })).not.toBeInTheDocument();
  });
});
