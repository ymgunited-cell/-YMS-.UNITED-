import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

const rawPort = process.env.VITE_PORT ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid VITE_PORT value: "${rawPort}"`);
}

const rawApiPort = process.env.API_PORT ?? "8081";
const apiPort = Number(rawApiPort);

if (Number.isNaN(apiPort) || apiPort <= 0) {
  throw new Error(`Invalid API_PORT value: "${rawApiPort}"`);
}

const apiTarget =
  process.env.VITE_API_PROXY_TARGET ?? `http://127.0.0.1:${apiPort}`;

const basePath = process.env.BASE_PATH ?? "/";
const normalizedBase = basePath.replace(/\/$/, "");
const baseApiPath = normalizedBase ? `${normalizedBase}/api` : "/api";

const proxy: Record<string, string | ProxyOptions> = {
  "/api": {
    target: apiTarget,
    changeOrigin: false,
    ws: true,
  },
  ...(baseApiPath !== "/api"
    ? {
        [baseApiPath]: {
          target: apiTarget,
          changeOrigin: false,
          ws: true,
          rewrite: (reqPath) => reqPath.slice(normalizedBase.length),
        },
      }
    : {}),
};

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss({ optimize: false }),
    runtimeErrorOverlay(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR === "true" ? false : undefined,
    proxy,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
