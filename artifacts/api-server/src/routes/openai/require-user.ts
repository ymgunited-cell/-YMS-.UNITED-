/**
 * Shared Clerk auth gate for protected API routes.
 * Fails closed (401) in production and whenever Clerk is not configured,
 * unless both NODE_ENV !== "production" AND YMS_DEV_GUEST_AUTH=true are active
 * (with Clerk keys unset).
 *
 * Never trust a user id from the request body or query string.
 */
import type { Request, Response } from "express";
import { getAuth } from "@clerk/express";

export function isClerkConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(
    env.CLERK_PUBLISHABLE_KEY?.trim() && env.CLERK_SECRET_KEY?.trim(),
  );
}

export function isDevGuestModeEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    env.NODE_ENV !== "production" &&
    (env.YMS_DEV_GUEST_AUTH || "").trim().toLowerCase() === "true" &&
    !isClerkConfigured(env)
  );
}

export function resolveAuthUserId(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): {
  userId: string | null;
  code?: "AUTH_NOT_CONFIGURED" | "UNAUTHENTICATED";
} {
  if (!isClerkConfigured(env)) {
    if (isDevGuestModeEnabled(env)) {
      return { userId: "guest-local" };
    }
    return { userId: null, code: "AUTH_NOT_CONFIGURED" };
  }

  try {
    const { userId } = getAuth(req);
    if (!userId) {
      return { userId: null, code: "UNAUTHENTICATED" };
    }
    return { userId };
  } catch {
    return { userId: null, code: "UNAUTHENTICATED" };
  }
}

/**
 * Returns the authenticated Clerk userId, or null after sending 401.
 */
export function requireUserId(
  req: Request,
  res: Response,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const result = resolveAuthUserId(req, env);
  if (!result.userId) {
    res.status(401).json({
      error: "Unauthorized",
      code: result.code ?? "UNAUTHENTICATED",
    });
    return null;
  }
  return result.userId;
}
