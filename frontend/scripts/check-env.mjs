// Runs before "npm run build". Stops an online build (Cloudflare, Netlify, Vercel...) that would ship a site pointing at the developer's own computer.
import { existsSync, readFileSync } from "node:fs";

function fromFiles(name) {
  // Same order Vite uses (real environment variables win over files).
  for (const f of [".env.production.local", ".env.production", ".env.local", ".env"]) {
    if (!existsSync(f)) continue;
    const m = readFileSync(f, "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return "";
}
const api = (process.env.VITE_API_URL ?? fromFiles("VITE_API_URL")).trim();
// Online build servers set one of these. Your own computer sets none of them.
const online = Boolean(
  process.env.CI ||
  process.env.WORKERS_CI ||
  process.env.CF_PAGES ||
  process.env.NETLIFY ||
  process.env.VERCEL,
);

if (online && /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(api)) {
  console.error(
    `\nBuild stopped: VITE_API_URL is "${api}", which is your own computer.\n` +
      `Set VITE_API_URL in the build variables of your host (Cloudflare: Settings > Build > Variables) to the backend address, e.g. https://sabkaam-api.onrender.com, then redeploy.\n`,
  );
  process.exit(1);
}
if (online && !api) {
  console.warn(
    "\nNote: VITE_API_URL is empty, so this build runs in DEMO mode (no backend, nothing is saved).\n",
  );
}
