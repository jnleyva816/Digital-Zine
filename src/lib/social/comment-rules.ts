/**
 * Comment rules (DIG-114), shared by the server and the comment form. Client-safe: no imports.
 * Comments are plain text; React escapes them when they render, so markup shows as typed.
 */

/** The owner's limit, 4 Dec 2026. */
export const COMMENT_MAX = 1000;
/** An optional note with a report. */
export const REPORT_REASON_MAX = 500;

/** Control and bidi-override characters, except the line break. */
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/** What is stored: line breaks unified, invisible characters dropped, at most one blank line in a row. */
export function normalizeCommentBody(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Why `text` cannot be posted, or null when it can. */
export function commentBodyProblem(text: string): string | null {
  const body = normalizeCommentBody(text);
  if (!body) return "Write something first.";
  if (body.length > COMMENT_MAX) return `A comment can be at most ${COMMENT_MAX.toLocaleString("en-US")} characters.`;
  return null;
}
