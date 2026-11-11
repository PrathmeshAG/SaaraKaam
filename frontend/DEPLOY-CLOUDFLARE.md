# Deploy the frontend to Cloudflare Workers

This repository is a monorepo. The Vite/TanStack application and its lockfile live in `frontend/`; the repository root is not a Node app and has no Wrangler configuration.

## Cloudflare Workers Builds settings

Set the Worker build configuration to:

- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Deploy command: `npx wrangler deploy`
- Build output directory: leave unset (Nitro generates the Worker entry, Wrangler config and static asset manifest).

Use Node.js 22 or newer. Do not use `npx wrangler deploy` as the build command, and do not run it from the repository root.

## Build-time frontend variable

Set `VITE_API_URL` under the Worker's build variables to the public URL of the separately hosted SaaraKaam API (for example, the Render API URL). Do not set it to localhost. If it is empty, the frontend intentionally builds in demo mode and booking/job data will not persist.

## Why

The app uses TanStack Start with Nitro's `cloudflare_module` preset. Run the frontend build first; Nitro generates the Cloudflare Worker deployment configuration and bundled static assets. Wrangler then deploys that generated Worker. Running Wrangler from the monorepo root without building first produces the "Could not detect a directory containing static files" error.

Official Nitro instructions: https://nitro.build/deploy/providers/cloudflare
