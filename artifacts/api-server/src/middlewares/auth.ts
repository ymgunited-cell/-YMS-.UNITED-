import type { NextFunction, Request, Response } from "express";
import { requireUserId } from "../routes/openai/require-user";

export function requireAuthenticatedUser(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const userId = requireUserId(req, res);
  if (!userId) return;
  res.locals.userId = userId;
  next();
}

export function getAuthenticatedUserId(
  req: Request,
  res: Response,
): string | null {
  if (typeof res.locals.userId === "string" && res.locals.userId.length > 0) {
    return res.locals.userId;
  }
  return requireUserId(req, res);
}
