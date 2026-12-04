import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Rate limits (DIG-28). Fixed-window counters in Postgres, shared by every app instance.
 * The numbers are the owner's "balanced" choice of 19 Nov 2026; admins get the same limits.
 */
export type RateLimitRule =
  | "signin-email"
  | "signin-ip"
  | "signup-ip"
  | "resend-email"
  | "resend-ip"
  | "forgot-email"
  | "forgot-ip"
  | "reset-ip"
  | "account-delete"
  | "admin-read"
  | "admin-action"
  | "admin-reauth"
  | "csp-report"
  | "upload"
  | "write"
  | "pdf"
  | "unlock-ip"
  | "unlock-zine"
  | "comment"
  | "comment-read"
  | "report"
  | "block"
  | "like"
  | "follow"
  | "view-ip";

export const RATE_LIMITS: Record<RateLimitRule, { limit: number; windowSeconds: number }> = {
  /** Failed sign-in tries per email address from one IP (DIG-37). */
  "signin-email": { limit: 5, windowSeconds: 15 * 60 },
  /** Failed sign-in tries per client IP, across all emails. */
  "signin-ip": { limit: 20, windowSeconds: 15 * 60 },
  /** Signup attempts per client IP (DIG-94). Each one sends an email. */
  "signup-ip": { limit: 10, windowSeconds: 60 * 60 },
  /** Verification emails sent again, per email address. */
  "resend-email": { limit: 3, windowSeconds: 60 * 60 },
  /** Verification emails sent again, per client IP, across all addresses. */
  "resend-ip": { limit: 20, windowSeconds: 60 * 60 },
  /**
   * Password reset requests per email address (DIG-107). Each one sends an email, so this stops a
   * mailbox being flooded. It applies to addresses with no account too, so the limit reveals nothing.
   */
  "forgot-email": { limit: 3, windowSeconds: 60 * 60 },
  /** Password reset requests per client IP, across all addresses. */
  "forgot-ip": { limit: 20, windowSeconds: 60 * 60 },
  /** Attempts to use a reset link per client IP, good or bad, so a link cannot be guessed at. */
  "reset-ip": { limit: 20, windowSeconds: 60 * 60 },
  /** Attempts to delete an account per creator (DIG-108), right or wrong, so a password cannot be guessed here. */
  "account-delete": { limit: 5, windowSeconds: 60 * 60 },
  /** Searches and pages of the admin panel's lists, per admin (DIG-136). */
  "admin-read": { limit: 120, windowSeconds: 60 },
  /** Changes to other people's accounts, per admin, allowed or refused. */
  "admin-action": { limit: 60, windowSeconds: 60 * 60 },
  /** Passwords given to confirm an admin action. A right one clears the count, so this counts guesses. */
  "admin-reauth": { limit: 5, windowSeconds: 15 * 60 },
  /** CSP violation reports per client IP (DIG-104). A browser sends a few; more is noise or abuse. */
  "csp-report": { limit: 60, windowSeconds: 60 },
  /** Upload presigns per user. */
  upload: { limit: 300, windowSeconds: 60 * 60 },
  /** Edits, reorders, and creates or deletes of photos, zines, boards, and recipes, per user. */
  write: { limit: 120, windowSeconds: 60 },
  /** PDF exports per user; each one is CPU-heavy. */
  pdf: { limit: 10, windowSeconds: 60 * 60 },
  /** Tries at a private zine's code per client IP, right or wrong (DIG-112). */
  "unlock-ip": { limit: 10, windowSeconds: 15 * 60 },
  /** Wrong codes per private zine, from any IP, so guesses spread over many IPs are still capped. */
  "unlock-zine": { limit: 30, windowSeconds: 15 * 60 },
  /** Comments posted per person (DIG-114). */
  comment: { limit: 30, windowSeconds: 60 * 60 },
  /** Pages of a zine's comments per client IP. */
  "comment-read": { limit: 120, windowSeconds: 60 },
  /** Comments reported per person. */
  report: { limit: 20, windowSeconds: 60 * 60 },
  /** Blocks and unblocks per person. */
  block: { limit: 30, windowSeconds: 60 * 60 },
  /** Likes and unlikes per person, zines and photos together (DIG-113, decision 0032). */
  like: { limit: 120, windowSeconds: 60 * 60 },
  /** Follows and unfollows per person (DIG-115, decision 0033). */
  follow: { limit: 60, windowSeconds: 60 * 60 },
  /** Zine views counted per client IP (DIG-116). A reader sends one per zine they open. */
  "view-ip": { limit: 120, windowSeconds: 60 },
};

export const rateLimitKey = (rule: RateLimitRule, id: string) => `${rule}:${id}`;

export type RateLimitResult = { ok: boolean; retryAfterSeconds: number };

function result(rule: RateLimitRule, count: number, windowStart: Date): RateLimitResult {
  const { limit, windowSeconds } = RATE_LIMITS[rule];
  if (count <= limit) return { ok: true, retryAfterSeconds: 0 };
  const endsAt = windowStart.getTime() + windowSeconds * 1000;
  return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((endsAt - Date.now()) / 1000)) };
}

/**
 * Counts one request and says whether it is allowed. One atomic upsert: a window that has ended
 * starts again at 1, so concurrent requests are all counted and never both slip through.
 */
export async function consumeRateLimit(rule: RateLimitRule, id: string): Promise<RateLimitResult> {
  const now = new Date();
  const windowEndsBefore = new Date(now.getTime() - RATE_LIMITS[rule].windowSeconds * 1000);
  const [row] = await prisma.$queryRaw<{ count: number; windowStart: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart")
    VALUES (${rateLimitKey(rule, id)}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" <= ${windowEndsBefore} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" <= ${windowEndsBefore} THEN ${now} ELSE "RateLimit"."windowStart" END
    RETURNING "count", "windowStart"`;
  return result(rule, row.count, row.windowStart);
}

/** Whether one more request would be allowed, without counting one. */
export async function peekRateLimit(rule: RateLimitRule, id: string): Promise<RateLimitResult> {
  const row = await prisma.rateLimit.findUnique({ where: { key: rateLimitKey(rule, id) } });
  if (!row || row.windowStart.getTime() + RATE_LIMITS[rule].windowSeconds * 1000 <= Date.now()) {
    return { ok: true, retryAfterSeconds: 0 };
  }
  return result(rule, row.count + 1, row.windowStart);
}

export async function clearRateLimit(rule: RateLimitRule, id: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key: rateLimitKey(rule, id) } });
}

const MESSAGES: Record<RateLimitRule, string> = {
  "signin-email": "Too many sign-in attempts.",
  "signin-ip": "Too many sign-in attempts.",
  "signup-ip": "Too many accounts created from this network.",
  "resend-email": "That email has been sent the link too many times.",
  "resend-ip": "Too many verification emails requested.",
  "forgot-email": "That email address has been sent a reset link too many times.",
  "forgot-ip": "Too many password resets requested.",
  "reset-ip": "Too many attempts to reset a password.",
  "account-delete": "You have tried to delete your account too many times.",
  "admin-read": "You're searching too quickly.",
  "admin-action": "You've made too many changes to accounts.",
  "admin-reauth": "Too many password attempts.",
  "csp-report": "Too many reports.",
  upload: "You've reached the limit of 300 uploads an hour.",
  write: "You're making changes too quickly.",
  pdf: "You've reached the limit of 10 PDF exports an hour.",
  "unlock-ip": "Too many tries at the code.",
  "unlock-zine": "This zine has had too many wrong codes.",
  comment: "You've reached the limit of 30 comments an hour.",
  "comment-read": "Too many requests for comments.",
  report: "You've reported too many comments.",
  block: "You've blocked or unblocked too many people.",
  like: "You've liked or unliked too many times this hour.",
  follow: "You've followed or unfollowed too many times this hour.",
  "view-ip": "Too many requests.",
};

/** "in 45 seconds", "in 1 minute", "in 30 minutes". */
function waitText(seconds: number): string {
  if (seconds < 60) return `in ${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/**
 * Counts a request against `rule` for `id`. Returns the 429 response to send when it is over the
 * limit, or null to carry on. The body is `{ error, code: "rate_limited" }`, which the UI shows.
 */
export async function limitRequest(rule: RateLimitRule, id: string): Promise<NextResponse | null> {
  const check = await consumeRateLimit(rule, id);
  if (check.ok) return null;
  return rateLimitedResponse(rule, check.retryAfterSeconds);
}

/** The 429 for `rule`, for a route that checked the limit itself (for example with `peekRateLimit`). */
export function rateLimitedResponse(rule: RateLimitRule, retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: `${MESSAGES[rule]} Try again ${waitText(retryAfterSeconds)}.`, code: "rate_limited" },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}
