import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

// Plain TanStack Start config. Builds for Vercel by default; set NITRO_PRESET
// (for example "node-server") to deploy somewhere else.
export default defineConfig(({ command }) => ({
  server: { port: 8080 },
  css: { transformer: "lightningcss" },
  resolve: {
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  plugins: [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
      server: { entry: "server" },
      importProtection: { behavior: "error", client: { files: ["**/server/**"], specifiers: ["server-only"] } },
    }),
    ...(command === "build" ? [nitro({
          preset: process.env["NITRO_PRESET"] || "vercel",
          // Daily at 10:00 UTC (3 AM in Phoenix): end expired swaps and reset the demo. See src/routes/api.cron.daily.ts.
          vercel: { config: { version: 3, crons: [{ path: "/api/cron/daily", schedule: "0 10 * * *" }] } },
        })] : []),
    viteReact(),
  ],
}));
