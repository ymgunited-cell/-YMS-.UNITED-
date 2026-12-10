import fs from "node:fs";
import path from "node:path";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import router from "./routes";
import { logger } from "./lib/logger";
import { isClerkConfigured, isDevGuestModeEnabled } from "./routes/openai/require-user";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
} from "./middlewares/clerkProxyMiddleware";

const VALID_HOST_HEADER_RE = /^[a-z0-9.-]+(:\d{1,5})?$/i;

function firstHeaderValue(val: string | string[] | undefined): string {
  const raw = Array.isArray(val) ? val[0] : val;
  return (raw ?? "").split(",")[0].trim();
}

function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const proto = firstHeaderValue(req.headers["x-forwarded-proto"]).toLowerCase();
  return proto === "https";
}

function isLoopbackRemoteAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  return (
    addr === "127.0.0.1" ||
    addr === "::1" ||
    addr === "::ffff:127.0.0.1"
  );
}

function isLoopbackOrigin(originUrl: URL): boolean {
  const host = originUrl.hostname.toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host === "::1"
  );
}

function isOriginAllowed(
  origin: string | undefined,
  req: Request,
  isProd: boolean,
): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }

  if (isProd && parsed.protocol !== "https:") {
    return false;
  }

  // Allow explicit allowlist from environment (comma-separated exact origins)
  const rawAllowed = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "*");
  if (rawAllowed.includes(parsed.origin)) {
    return true;
  }

  // Allow exact same host/scheme match against verified Host / X-Forwarded-Host
  const forwardedHost = firstHeaderValue(req.headers["x-forwarded-host"]);
  const rawHost = forwardedHost || (req.headers.host ?? "").trim();
  if (rawHost && VALID_HOST_HEADER_RE.test(rawHost)) {
    const reqProto = isRequestHttps(req) ? "https:" : "http:";
    if (parsed.host.toLowerCase() === rawHost.toLowerCase() && parsed.protocol === reqProto) {
      return true;
    }
  }

  // Allow loopback origins only in non-production
  if (!isProd && isLoopbackOrigin(parsed)) {
    return true;
  }

  return false;
}

const SPA_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://clerk.dev https://frontend-api.clerk.dev https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.clerk.accounts.dev https://clerk.dev https://frontend-api.clerk.dev",
  "frame-src 'self' blob: https://challenges.cloudflare.com https://*.clerk.accounts.dev",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

export function createApp(): Express {
  const app: Express = express();
  const isProd = process.env.NODE_ENV === "production";

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    pinoHttp({
      logger,
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url?.split("?")[0],
          };
        },
        res(res) {
          return {
            statusCode: res.statusCode,
          };
        },
      },
    }),
  );

  // Security headers, HTTPS boundary enforcement, and strict conditional HSTS
  app.use((req: Request, res: Response, next: NextFunction) => {
    const httpsActive = isRequestHttps(req);

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );

    if (isProd && httpsActive && process.env.YMS_HTTPS_CONFIRMED === "true") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains",
      );
    }

    if (req.path.startsWith("/api")) {
      if (!req.path.startsWith("/api/cloud/preview/")) {
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'none'; frame-ancestors 'none'",
        );
      }
    } else {
      res.setHeader("Content-Security-Policy", SPA_CSP);
    }

    if (isProd && !httpsActive) {
      const isLocalHealthProbe =
        req.path === "/api/healthz" &&
        isLoopbackRemoteAddress(req.socket?.remoteAddress);
      if (!isLocalHealthProbe) {
        if (req.path.startsWith("/api")) {
          res.status(403).json({
            error: "HTTPS is required in production",
            code: "HTTPS_REQUIRED",
          });
          return;
        }
        const host =
          firstHeaderValue(req.headers["x-forwarded-host"]) ||
          (req.headers.host ?? "").trim();
        if (
          (req.method === "GET" || req.method === "HEAD") &&
          host &&
          VALID_HOST_HEADER_RE.test(host)
        ) {
          res.redirect(308, `https://${host}${req.originalUrl}`);
          return;
        }
        res.status(403).json({
          error: "HTTPS is required in production",
          code: "HTTPS_REQUIRED",
        });
        return;
      }
    }

    next();
  });

  app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

  app.use((req: Request, res: Response, next: NextFunction) => {
    const corsMiddleware = cors({
      credentials: true,
      origin: (origin, callback) => {
        if (isOriginAllowed(origin, req, isProd)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
    });
    corsMiddleware(req, res, next);
  });

  app.use(express.json({ limit: "20mb" }));
  app.use(express.urlencoded({ extended: true, limit: "20mb" }));

  if (isClerkConfigured(process.env)) {
    app.use(
      clerkMiddleware({
        publishableKey: process.env.CLERK_PUBLISHABLE_KEY,
      }),
    );
  } else if (isDevGuestModeEnabled(process.env)) {
    logger.warn(
      "Clerk keys not set — development guest mode active because YMS_DEV_GUEST_AUTH=true",
    );
  } else {
    logger.warn(
      "Clerk keys not set — protected API routes will fail closed with 401",
    );
  }

  app.use("/api", router);

  const candidatePublicDirs = [
    path.resolve(import.meta.dirname ?? process.cwd(), "../../yms-ai/dist/public"),
    path.resolve(process.cwd(), "artifacts/yms-ai/dist/public"),
    path.resolve(process.cwd(), "../yms-ai/dist/public"),
  ];
  const frontendDir = candidatePublicDirs.find((dir) =>
    fs.existsSync(path.join(dir, "index.html")),
  );

  if (frontendDir) {
    app.use(express.static(frontendDir));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) {
        return next();
      }
      res.sendFile(path.join(frontendDir, "index.html"));
    });
  }

  return app;
}

const app: Express = createApp();
export default app;
