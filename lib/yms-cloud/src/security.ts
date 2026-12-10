import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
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

const LOOPBACK_HOSTNAMES = new Set(["localhost", "localhost.localdomain"]);

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "metadata.goog",
  "instance-data",
  "169.254.169.254",
  "100.100.100.200",
]);

const BLOCKED_INTERNAL_SUFFIXES = [
  ".local",
  ".internal",
  ".localhost",
  ".localdomain",
  ".home.arpa",
];

// Ports commonly associated with internal infrastructure / DBs / admin services
const BLOCKED_PORTS = new Set([
  21, 22, 23, 25, 53, 69, 110, 111, 135, 137, 138, 139, 143, 161, 389, 445, 512,
  513, 514, 636, 873, 993, 995, 1433, 1521, 2049, 2375, 2376, 3306, 3389, 5432,
  5900, 6379, 9200, 11211, 27017,
]);

export interface DnsAddressRecord {
  address: string;
  family: 4 | 6;
}

export type DnsLookupFn = (host: string) => Promise<DnsAddressRecord[]>;

interface DnsCacheEntry {
  addresses: DnsAddressRecord[];
  expiresAt: number;
}

const DNS_CACHE_MAX_ENTRIES = 256;
const DNS_CACHE_TTL_MS = 15_000;
const validatedDnsCache = new Map<string, DnsCacheEntry>();

export function clearValidatedDnsCache(): void {
  validatedDnsCache.clear();
}

function getCachedDns(host: string): DnsAddressRecord[] | null {
  const entry = validatedDnsCache.get(host);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    validatedDnsCache.delete(host);
    return null;
  }
  return entry.addresses;
}

function setCachedDns(host: string, addresses: DnsAddressRecord[]): void {
  if (validatedDnsCache.size >= DNS_CACHE_MAX_ENTRIES) {
    const oldestKey = validatedDnsCache.keys().next().value;
    if (oldestKey) validatedDnsCache.delete(oldestKey);
  }
  validatedDnsCache.set(host, {
    addresses,
    expiresAt: Date.now() + DNS_CACHE_TTL_MS,
  });
}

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

export function isLoopbackIp(ip: string): boolean {
  const cleanIp = ip.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const version = net.isIP(cleanIp);
  if (version === 4) {
    return cleanIp.startsWith("127.");
  }
  if (version === 6) {
    if (cleanIp === "::1") return true;
    if (cleanIp.startsWith("::ffff:")) {
      return isLoopbackIp(cleanIp.slice("::ffff:".length));
    }
    if (cleanIp === "0:0:0:0:0:0:0:1") return true;
  }
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleanIp = ip.replace(/^\[|\]$/g, "").split("%")[0];
  const version = net.isIP(cleanIp);
  if (!version) return true;

  if (version === 4) {
    const parts = cleanIp.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts;
    if (a === 0) return true; // 0.0.0.0/8 "this network"
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT / Alibaba metadata
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
    if (a >= 224) return true; // multicast & reserved 224.0.0.0/4+
    return false;
  }

  const lower = cleanIp.toLowerCase();
  if (
    lower === "::" ||
    lower === "::1" ||
    lower === "0:0:0:0:0:0:0:0" ||
    lower === "0:0:0:0:0:0:0:1"
  ) {
    return true;
  }
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA fc00::/7 (includes fd00:ec2::254 AWS IPv6 metadata)
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
    return true; // fe80::/10 link-local
  }
  if (lower.startsWith("ff")) return true; // ff00::/8 multicast
  if (lower.startsWith("2001:db8:")) return true; // documentation range
  if (lower.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(lower.slice("::ffff:".length));
  }
  if (lower.startsWith("64:ff9b:")) return true; // NAT64
  return false;
}

function isBlockedHostname(host: string): boolean {
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  return BLOCKED_INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function isAllowedPort(port: number, isLoopbackDev: boolean): boolean {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  if (BLOCKED_PORTS.has(port)) return false;
  if (port === 443) return true;
  if (isLoopbackDev && port === 80) return true;
  return port >= 1024;
}

export interface EndpointValidationOptions {
  allowLocalDev?: boolean;
  isProduction?: boolean;
  resolveDns?: boolean;
  useDnsCache?: boolean;
  lookupFn?: DnsLookupFn;
}

export interface EndpointValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  error?: string;
  pinnedAddress?: string;
  pinnedFamily?: 4 | 6;
  isDevLoopback?: boolean;
}

async function defaultDnsLookup(host: string): Promise<DnsAddressRecord[]> {
  const records = await dns.lookup(host, { all: true });
  return records.map((r) => ({
    address: r.address,
    family: r.family === 6 ? 6 : 4,
  }));
}

export async function validateWorkerEndpoint(
  rawUrl: string,
  options: EndpointValidationOptions = {},
): Promise<EndpointValidationResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\s\r\n\0]/.test(trimmed)) {
    return { ok: false, error: "Invalid URL syntax" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only HTTPS (or approved dev loopback HTTP) URLs are allowed" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Embedded URL credentials are not allowed" };
  }

  if (parsed.hash) {
    return { ok: false, error: "URL fragments are not allowed" };
  }

  const isProd = options.isProduction ?? process.env.NODE_ENV === "production";
  const allowLocal =
    !isProd &&
    (options.allowLocalDev ?? process.env.YMS_CLOUD_ALLOW_LOCAL_WORKERS === "true");

  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isHttp = parsed.protocol === "http:";

  if (isHttp && isProd) {
    return {
      ok: false,
      error: "Plaintext HTTP endpoints are forbidden in production; HTTPS is required",
    };
  }

  if (isHttp && !allowLocal) {
    return {
      ok: false,
      error: "Plaintext HTTP is rejected for external endpoints; HTTPS is required",
    };
  }

  const hostIsIp = net.isIP(host) !== 0;
  const isHostExplicitLoopback =
    LOOPBACK_HOSTNAMES.has(host) || (hostIsIp && isLoopbackIp(host));

  if (isHttp && !isHostExplicitLoopback) {
    return {
      ok: false,
      error: "Development HTTP is restricted strictly to loopback addresses",
    };
  }

  if (isBlockedHostname(host) && !(allowLocal && LOOPBACK_HOSTNAMES.has(host))) {
    return {
      ok: false,
      error: "Destination host is blocked under SSRF protection",
    };
  }

  const effectivePort = parsed.port
    ? Number(parsed.port)
    : isHttp
      ? 80
      : 443;

  if (!isAllowedPort(effectivePort, isHttp && allowLocal)) {
    return {
      ok: false,
      error: "Destination port is not permitted by outbound security policy",
    };
  }

  const normalizedUrl = parsed.toString().replace(/\/$/, "");

  if (hostIsIp) {
    if (allowLocal && isLoopbackIp(host)) {
      return {
        ok: true,
        normalizedUrl,
        pinnedAddress: host,
        pinnedFamily: net.isIP(host) === 6 ? 6 : 4,
        isDevLoopback: true,
      };
    }
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        error: "Private, loopback, or reserved IP destination rejected by SSRF policy",
      };
    }
    return {
      ok: true,
      normalizedUrl,
      pinnedAddress: host,
      pinnedFamily: net.isIP(host) === 6 ? 6 : 4,
      isDevLoopback: false,
    };
  }

  if (options.resolveDns === false) {
    return {
      ok: true,
      normalizedUrl,
      isDevLoopback: isHttp && isHostExplicitLoopback && allowLocal,
    };
  }

  const useCache =
    options.useDnsCache !== false && !options.lookupFn && !isHostExplicitLoopback;
  const lookupFn = options.lookupFn ?? defaultDnsLookup;

  let records: DnsAddressRecord[] | null = useCache ? getCachedDns(host) : null;
  if (!records) {
    try {
      records = await lookupFn(host);
    } catch {
      return { ok: false, error: "Hostname resolution failed" };
    }
  }

  if (!records || records.length === 0) {
    return { ok: false, error: "Hostname did not resolve to any address" };
  }

  if (allowLocal && isHostExplicitLoopback) {
    // Development loopback: every resolved IP MUST be loopback (prevents DNS rebinding of localhost)
    for (const rec of records) {
      if (!isLoopbackIp(rec.address)) {
        return {
          ok: false,
          error: "Loopback-only policy rejected non-loopback address resolution",
        };
      }
    }
    return {
      ok: true,
      normalizedUrl,
      pinnedAddress: records[0].address,
      pinnedFamily: records[0].family,
      isDevLoopback: true,
    };
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      // Never cache blocked/rebinding DNS records
      validatedDnsCache.delete(host);
      return {
        ok: false,
        error: "Destination resolved to a blocked private or reserved network address",
      };
    }
  }

  if (useCache) {
    setCachedDns(host, records);
  }

  return {
    ok: true,
    normalizedUrl,
    pinnedAddress: records[0].address,
    pinnedFamily: records[0].family,
    isDevLoopback: false,
  };
}

export class OutboundSecurityError extends Error {
  readonly code:
    | "SSRF_BLOCKED"
    | "REDIRECT_BLOCKED"
    | "TIMEOUT"
    | "RESPONSE_TOO_LARGE"
    | "TRANSPORT_ERROR";

  constructor(
    code:
      | "SSRF_BLOCKED"
      | "REDIRECT_BLOCKED"
      | "TIMEOUT"
      | "RESPONSE_TOO_LARGE"
      | "TRANSPORT_ERROR",
    message: string,
  ) {
    super(message);
    this.name = "OutboundSecurityError";
    this.code = code;
  }
}

export interface SecureRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  validation?: EndpointValidationOptions;
}

export interface SecureBufferedResponse {
  status: number;
  ok: boolean;
  headers: http.IncomingHttpHeaders;
  bodyText: string;
}

function createPinnedRequest(
  targetUrl: string,
  validation: EndpointValidationResult,
  opts: SecureRequestOptions,
): { req: http.ClientRequest; parsed: URL } {
  const parsed = new URL(targetUrl);
  const pinnedAddr = validation.pinnedAddress;
  const pinnedFamily = validation.pinnedFamily ?? 4;
  const isHttps = parsed.protocol === "https:";

  const customLookup: http.ClientRequestArgs["lookup"] = pinnedAddr
    ? ((
        _hostname: string,
        lookupOpts: unknown,
        callback: (err: NodeJS.ErrnoException | null, address: unknown, family?: number) => void,
      ) => {
        const wantAll =
          typeof lookupOpts === "object" &&
          lookupOpts !== null &&
          "all" in lookupOpts &&
          Boolean((lookupOpts as { all?: boolean }).all);
        if (wantAll) {
          callback(null, [{ address: pinnedAddr, family: pinnedFamily }]);
        } else {
          callback(null, pinnedAddr, pinnedFamily);
        }
      }) as http.ClientRequestArgs["lookup"]
    : undefined;

  const commonOptions: https.RequestOptions = {
    protocol: parsed.protocol,
    hostname: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : isHttps ? 443 : 80,
    path: `${parsed.pathname}${parsed.search}`,
    method: opts.method ?? "GET",
    headers: {
      ...(opts.headers ?? {}),
      ...(opts.body ? { "Content-Length": String(Buffer.byteLength(opts.body)) } : {}),
    },
    lookup: customLookup,
    ...(isHttps
      ? {
          rejectUnauthorized: true,
          minVersion: "TLSv1.2" as const,
          servername: parsed.hostname,
        }
      : {}),
  };

  const req = isHttps
    ? https.request(commonOptions)
    : http.request(commonOptions);

  req.on("socket", (socket) => {
    socket.on("connect", () => {
      const remoteAddr = socket.remoteAddress;
      if (!remoteAddr) {
        req.destroy(
          new OutboundSecurityError("SSRF_BLOCKED", "Missing remote socket address"),
        );
        return;
      }
      if (validation.isDevLoopback) {
        if (!isLoopbackIp(remoteAddr)) {
          req.destroy(
            new OutboundSecurityError(
              "SSRF_BLOCKED",
              "Connection-time check rejected non-loopback address",
            ),
          );
        }
      } else if (isPrivateOrReservedIp(remoteAddr)) {
        req.destroy(
          new OutboundSecurityError(
            "SSRF_BLOCKED",
            "Connection-time check rejected private or reserved destination",
          ),
        );
      }
    });
  });

  return { req, parsed };
}

/**
 * Outbound HTTP/HTTPS request with:
 * - Strict SSRF & scheme validation
 * - DNS IP pinning + socket connect IP re-verification (anti DNS-rebinding TOCTOU)
 * - Redirect rejection (redirect: "error" semantics)
 * - TLS certificate + hostname verification enforced (rejectUnauthorized: true)
 * - Bounded timeout and max response bytes
 */
export async function secureOutboundRequest(
  targetUrl: string,
  opts: SecureRequestOptions = {},
): Promise<SecureBufferedResponse> {
  const validation = await validateWorkerEndpoint(targetUrl, {
    ...(opts.validation ?? {}),
    resolveDns: true,
  });
  if (!validation.ok || !validation.pinnedAddress) {
    throw new OutboundSecurityError(
      "SSRF_BLOCKED",
      validation.error ?? "Outbound destination blocked by security policy",
    );
  }

  const timeoutMs = Math.max(500, Math.min(opts.timeoutMs ?? 8000, 60_000));
  const maxBytes = Math.max(1024, Math.min(opts.maxBytes ?? 1_048_576, 10 * 1024 * 1024));

  return new Promise<SecureBufferedResponse>((resolve, reject) => {
    let settled = false;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    const { req } = createPinnedRequest(targetUrl, validation, opts);

    const timer = setTimeout(() => {
      req.destroy(new OutboundSecurityError("TIMEOUT", "Outbound request timed out"));
    }, timeoutMs);

    req.on("error", (err) => {
      if (err instanceof OutboundSecurityError) {
        finishErr(err);
      } else {
        finishErr(
          new OutboundSecurityError("TRANSPORT_ERROR", "External endpoint connection failed"),
        );
      }
    });

    req.on("response", (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.destroy();
        req.destroy();
        finishErr(
          new OutboundSecurityError(
            "REDIRECT_BLOCKED",
            "Redirects are blocked on outbound worker and AI connections",
          ),
        );
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      res.on("data", (chunk: Buffer) => {
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          res.destroy();
          req.destroy();
          finishErr(
            new OutboundSecurityError(
              "RESPONSE_TOO_LARGE",
              "External response exceeded maximum allowed size",
            ),
          );
          return;
        }
        chunks.push(chunk);
      });

      res.on("end", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({
          status,
          ok: status >= 200 && status < 300,
          headers: res.headers,
          bodyText: Buffer.concat(chunks).toString("utf8"),
        });
      });

      res.on("error", () => {
        finishErr(
          new OutboundSecurityError("TRANSPORT_ERROR", "External response stream failed"),
        );
      });
    });

    if (opts.body) {
      req.write(opts.body);
    }
    req.end();
  });
}

/**
 * Streaming outbound HTTP/HTTPS request preserving SSE streaming with identical
 * SSRF, DNS-pinning, no-redirect, TLS, timeout, and max-bytes protections.
 */
export async function openSecureOutboundStream(
  targetUrl: string,
  opts: SecureRequestOptions = {},
): Promise<{
  status: number;
  stream: AsyncGenerator<string, void, unknown>;
}> {
  const validation = await validateWorkerEndpoint(targetUrl, {
    ...(opts.validation ?? {}),
    resolveDns: true,
  });
  if (!validation.ok || !validation.pinnedAddress) {
    throw new OutboundSecurityError(
      "SSRF_BLOCKED",
      validation.error ?? "Outbound AI destination blocked by security policy",
    );
  }

  const timeoutMs = Math.max(1000, Math.min(opts.timeoutMs ?? 20_000, 60_000));
  const maxBytes = Math.max(1024, Math.min(opts.maxBytes ?? 2 * 1024 * 1024, 10 * 1024 * 1024));

  const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
    let settled = false;
    const { req } = createPinnedRequest(targetUrl, validation, opts);
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        req.destroy(new OutboundSecurityError("TIMEOUT", "Outbound stream connect timed out"));
      }
    }, timeoutMs);

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        err instanceof OutboundSecurityError
          ? err
          : new OutboundSecurityError("TRANSPORT_ERROR", "External AI endpoint connection failed"),
      );
    });

    req.on("response", (incoming) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const status = incoming.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        incoming.destroy();
        req.destroy();
        reject(
          new OutboundSecurityError(
            "REDIRECT_BLOCKED",
            "Redirects are blocked on outbound AI connections",
          ),
        );
        return;
      }
      resolve(incoming);
    });

    if (opts.body) {
      req.write(opts.body);
    }
    req.end();
  });

  const status = res.statusCode ?? 0;
  async function* iterateChunks(): AsyncGenerator<string, void, unknown> {
    let totalBytes = 0;
    const decoder = new TextDecoder();
    for await (const chunk of res as AsyncIterable<Buffer | string>) {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        res.destroy();
        throw new OutboundSecurityError(
          "RESPONSE_TOO_LARGE",
          "Outbound stream exceeded maximum allowed size",
        );
      }
      yield decoder.decode(buf, { stream: true });
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  }

  return {
    status,
    stream: iterateChunks(),
  };
}
