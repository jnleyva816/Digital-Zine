import { describe, expect, it } from "vitest";
import { COMMENT_MAX, commentBodyProblem, normalizeCommentBody } from "./comment-rules";

// DIG-114: comments are plain text with a length limit (1,000 characters, owner 4 Dec 2026).
describe("normalizeCommentBody", () => {
  it("trims, keeps single line breaks, and folds long runs of blank lines", () => {
    expect(normalizeCommentBody("  Lovely light.\r\n\r\n\r\n\r\nWhich lens?  ")).toBe("Lovely light.\n\nWhich lens?");
  });

  it("drops control characters but keeps markup as plain text", () => {
    expect(normalizeCommentBody("a\u0000b\u0007c‮d")).toBe("abcd");
    expect(normalizeCommentBody("<script>alert(1)</script>")).toBe("<script>alert(1)</script>");
  });
});

describe("commentBodyProblem", () => {
  it("refuses an empty comment", () => {
    expect(commentBodyProblem("   \n ")).toMatch(/write something/i);
  });

  it("refuses a comment over the limit, counted after normalizing", () => {
    expect(commentBodyProblem("x".repeat(COMMENT_MAX))).toBeNull();
    expect(commentBodyProblem("x".repeat(COMMENT_MAX + 1))).toMatch(/1,000 characters/);
    expect(commentBodyProblem(`  ${"x".repeat(COMMENT_MAX)}  `)).toBeNull();
  });
});
