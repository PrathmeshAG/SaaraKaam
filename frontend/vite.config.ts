// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { defineConfig as defineNitroConfig } from "nitro";

export default defineConfig({
  // Build the TanStack Start server for Cloudflare Workers (module worker output),
  // not a static Pages asset directory. Wrangler deploys Nitro's generated worker config.
  nitro: defineNitroConfig({
    preset: "cloudflare_module",
    compatibilityDate: "2026-11-11",
  }),
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
