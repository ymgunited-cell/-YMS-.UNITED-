import dns from "node:dns/promises";
import net from "node:net";
import path from "node:path";

const BLOCKED_SECRET_PATTERNS = [
  /^\.env(\.|$)/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /id_rsa/i,
  /id_ed25519/i,
  /service[-_]?account.*\.json$/i,
  /^secrets?\//i,
];

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "169.254.169.254",
  "100.100.100.200",
]);

export function sanitizeRelativePath(inputPath: string): string {
  const normalized = inputPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!normalized || normalized.includes("\0")) {
    throw new Error("Invalid file path");
  }
  const segments = normalized.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      throw new Error(`Path traversal rejected: ${inputPath}`);
    }
  }
  const clean = segments.join("/");
  for (const pat of BLOCKED_SECRET_PATTERNS) {
    if (pat.test(clean) || segments.some((s) => pat.test(s))) {
      throw new Error(`Sensitive or secret file blocked: ${clean}`);
    }
  }
  return clean;
}

export function resolveSafePath(baseDir: string, relativePath: string): string {
  const clean = sanitizeRelativePath(relativePath);
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, clean);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error(`Path escapes isolated workspace: ${relativePath}`);
  }
  return resolvedTarget;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleanIp = ip.replace(/^\[|\]$/g, "").split("%")[0];
  const version = net.isIP(cleanIp);
  if (!version) return true;

  if (version === 4) {
    const parts = cleanIp.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  const lower = cleanIp.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
  if (lower.startsWith("fe80:")) return true; // link-local
  if (lower.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(lower.slice("::ffff:".length));
  }
  return false;
}

export interface EndpointValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  error?: string;
}

export async function validateWorkerEndpoint(
  rawUrl: string,
  options: { allowLocalDev?: boolean; resolveDns?: boolean } = {},
): Promise<EndpointValidationResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only HTTP/HTTPS worker URLs are allowed" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Embedded URL credentials are not allowed" };
  }

  const host = parsed.hostname.toLowerCase();
  const allowLocal =
    options.allowLocalDev ?? process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS === "true";

  if (!allowLocal && BLOCKED_HOSTNAMES.has(host)) {
    return {
      ok: false,
      error: `Blocked host (${host}) under SSRF protection`,
    };
  }

  if (net.isIP(host)) {
    if (!allowLocal && isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        error: `Blocked private/reserved IP (${host}) under SSRF protection`,
      };
    }
    return { ok: true, normalizedUrl: parsed.toString().replace(/\/$/, "") };
  }

  if (options.resolveDns !== false) {
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records.length) {
        return { ok: false, error: `Hostname did not resolve: ${host}` };
      }
      if (!allowLocal) {
        for (const rec of records) {
          if (isPrivateOrReservedIp(rec.address)) {
            return {
              ok: false,
              error: `Hostname ${host} resolves to blocked private IP (${rec.address})`,
            };
          }
        }
      }
    } catch {
      return { ok: false, error: `DNS lookup failed for ${host}` };
    }
  }

  return { ok: true, normalizedUrl: parsed.toString().replace(/\/$/, "") };
}
