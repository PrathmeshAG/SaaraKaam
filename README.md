# SaaraKaam

- `frontend/`  website (TanStack Start / React). Demo mode when `VITE_API_URL` is empty.
- `backend/`   API (Node 22, Fastify, zod, Firebase Firestore via `firebase-admin`).

## Run (two terminals)

```
cd backend  && cp .env.example .env && npm install && npm run dev      # http://127.0.0.1:8787  (STORE=memory by default)
cd frontend && cp .env.example .env   # set VITE_API_URL=http://127.0.0.1:8787
cd frontend && npm install && npx vite dev --host 127.0.0.1 --port 5173
```
Set `CORS_ORIGINS` in `backend/.env` to the address the website runs on.

Tests: `cd backend && npm test`, `cd frontend && npx vitest run`.
Live check (backend + frontend running, `ADMIN_PASSCODE=admin-pass-12345`): `node frontend/e2e/live.mjs`.

## Using Firebase (login + database)
1. Firebase console → create a project (free Spark plan is enough to start).
2. Build → **Authentication** → Sign-in method → enable **Google** only. Settings → Authorized domains → add your website's domain.
3. Project settings → Your apps → add a **Web app** → copy the values into `frontend/.env`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`. With these set, the sign-in page shows only "Continue with Google" (no password, no OTP).
4. Build → **Firestore Database** → create (production mode). The Spark plan has a free daily quota; the server is written to stay inside it (see below).
5. Project settings → Service accounts → Generate new private key. Put the JSON on ONE line in `FIREBASE_SERVICE_ACCOUNT` in `backend/.env` (never commit it). Set `STORE=firestore`, `AUTH_PROVIDER=firebase`, a long `JWT_SECRET`, an `ADMIN_PASSCODE` of 10+ characters, `CORS_ORIGINS` = your site address. The server refuses to start in production with weak or test settings.
6. Deploy indexes and rules: `cd backend && npx firebase-tools deploy --only firestore` (`firestore.indexes.json`, `firestore.rules`; the rules block all direct access, only this server reads and writes).
7. Start the server. On the first start it fills the sample workers and categories.

How login works: the website signs in with Google through Firebase, sends the Firebase ID token to `POST /auth/firebase`, the server checks it with Firebase Admin and gives back its own 30-day token. Without Firebase configured (local testing only) the sign-in page shows a test form where any password works.

## What is on the server
Google login, workers + profiles, the whole booking flow (request, accept, pay window, visit code, quote, work, done, dispute, cancel/refund rules, ratings), lead credits, Pro top spot, referral credit, notifications, payments history, **jobs board** (post work/jobs, staff approval, applications, shortlist, interview invites and replies, saved jobs, business profile), **chat** (two people, unread counts, no phone numbers, last 40 messages kept), **shop reviews**, **reports and support requests** (staff reply shows up for the user), **categories and suggestions**, and the **admin screens** (`/auth/admin` with `ADMIN_PASSCODE`: overview, users, workers approve/reject, bookings, disputes, payments, listings, reports, support replies, categories, settings, audit log). Payments are DEMO: the server works out the amount and no money moves. Features plug in as modules, see `docs/MODULES.md`.

## How reads stay low (Firestore cost)
- `GET /sync?since=<rev>`: if nothing changed for the person it answers from memory with zero Firestore reads; the app polls it every 8 seconds (admin data every 15 s, public lists every 60 s).
- Live workers are held in server memory and topped up once a minute with only the changed ones; `/workers`, `/jobs` and `/social/public` are cached and support ETag.
- User records are cached for 2 minutes (and updated at once on every change made through this server), settings for 2 minutes; a changed snapshot is shared between a person's devices; the admin screens are built in parts (people, workers, bookings, payments, log, each module) and a part is read from the database again only when its own data changed (at most every 20 s). An open admin tab with nothing happening costs no reads. Analytics reads the whole period at most once every 30 minutes.
- A one-minute sweep reads only bookings whose waiting time ran out.
- Phone numbers of workers, a customer's address before payment, a job's HR phone before shortlisting, and the visit code (never to the worker) are removed on the server.
- Images and audio are not stored yet; inline data is stripped.

## Staff (admin) accounts
- Staff sign in at `/staff` with their **own Google account**. Put the first owner's email in `ADMIN_EMAILS`; owners add others on the **Team** page with a role: `owner` (everything + team), `admin` (users, bookings, disputes, settings + all reviewer work), `reviewer` (workers, ID checks, listings, reports, support, categories).
- Removing someone takes effect within a minute on every server.
- Every staff action is written to the **Activity log** with the person's name and email (approvals, rejections, refunds, settings, category and support changes, sign-ins, failed sign-in attempts). All staff see the same log.
- The shared `ADMIN_PASSCODE` works only while testing and is refused when `NODE_ENV=production`.

## Abuse control
- Per-address rate limits (reads, writes, sign-ins); chat, reports, tickets, listings and applications have their own per-person limits.
- A live listing or worker reported by `AUTO_HIDE_REPORTS` (default 3) different people is hidden at once for staff review and the reports are raised to High. The log shows "System (auto-hide)".
- **Worker ID check (manual):** a Live worker asks for it on their dashboard (ID type, last 4 characters, name on ID; no full number or photo is stored). Staff see it under Workers → "ID checks waiting" with the worker's phone, check the original ID on a call, then approve or reject with a reason. Only approval gives the green "ID verified" tick.

## Monitoring, backups, alerts
- **Errors:** set `SENTRY_DSN` (free sentry.io Node project) and server errors, crashes and browser script errors are reported. Without it they are written as JSON lines to the server log.
- **Uptime:** point UptimeRobot / Better Stack (free) at `GET /health` (is the server up) and `GET /ready` (can it reach the database; checked at most once a minute, so it costs almost no reads). Alert by email/WhatsApp when either fails.
- **Free quota:** the Admin overview shows today's reads/writes against the Spark limits (50,000 / 20,000) and the server logs a warning at 70% and 90% (also sent to Sentry). The counter resets when the server restarts.
- **Budget alert:** if you upgrade to Blaze, Google Cloud Console → Billing → Budgets & alerts → create a budget (for example ₹500) with email alerts at 50/90/100%. On Spark nothing can be billed; when the quota ends, requests fail until the next day, so watch the quota card.
- **Backups:** `cd backend && npm run backup` saves every collection to `backups/<date>/*.jsonl.gz` (it reads every document, so run it once a day, not often). Restore with `npx tsx scripts/backup.ts --restore backups/<date> --yes`. Keep the backup folder somewhere safe and private (it holds people's data). On a paid plan you can also use Firestore's managed export: `gcloud firestore export gs://<bucket>`.
  A daily run on GitHub Actions or a cron job on the server is the usual way; keep `FIREBASE_SERVICE_ACCOUNT` in secrets.

## Tests
Backend `cd backend && npm test` (57 tests, both memory store and a fake Firestore). Frontend `cd frontend && npx vitest run`. Live browser checks need backend (`ADMIN_PASSCODE=admin-pass-12345`, `CORS_ORIGINS` set) + frontend running with `VITE_API_URL`: `node frontend/e2e/live.mjs`, `live-admin.mjs`, `live-jobs.mjs`, `live-social.mjs`, `live-staff.mjs` (needs `ADMIN_EMAILS=boss@sab.in` on the backend); demo mode: `frontend/e2e/journeys.mjs`.

## Read cost, measured
Tests count database reads: an app polling every 8 s for 15 minutes costs about 8 reads (it was 112 before this fix); an admin tab polling every 15 s for 15 minutes costs about 8 reads; an idle server (one-minute sweep) costs about 3,000 reads a day. The free Spark quota is 50,000 reads and 20,000 writes a day. This assumes **one server instance**: with several, each keeps its own cache and a change made on another instance can take up to 2 minutes to show. For real traffic, switch Firebase to the Blaze plan (pay as you go; reads cost roughly $0.06 per 100,000) and set a budget alert.

## Security notes
- Browser answers for private routes carry `Cache-Control: no-store`; all answers carry `nosniff` and `no-referrer`.
- `npm audit` shows a high zod advisory (memory use on huge arrays). Requests are capped at 200 KB, which limits it; upgrade to zod 4 when convenient. The `@grpc/grpc-js` advisory comes from the Firebase web SDK's Firestore part, which this app does not use and which is not in the browser bundle.

## Not done yet
- Real payments (Razorpay), push notifications / WhatsApp.
- Images and voice intro storage.
- Analytics counts people, bookings, listings and booked value from the database; there is no visitor tracking yet, so the funnel starts at sign-ups.
- ID check is manual (a call by staff); there is no document upload.
- Sample workers, shops and jobs have no real person behind them: chats with them get automatic replies.
- Multi-server setups: the "nothing changed" check is cached for 4 seconds per server, so a change made on another server can show up that much later.
- **Real Firebase Auth (Google login) and real Firestore were not tested here** (no internet access to Firebase and no emulator in this sandbox). The code is tested with a test login and an in-memory fake Firestore. Do one real Google sign-in and one booking on your Firebase project before launch.

## Anti-leak, areas and ranking (how it works)
- **Chat guard**: phone numbers (also spaced, dotted, Devanagari or spelled-out digits), emails, links, `@handles` and "insta / WhatsApp / Telegram" hints are blocked in chat on the server (`findContactLeak` in `lib/contact.ts`). Three blocked tries in an hour file a report for staff and warn the person. The Call button works after the booking is confirmed.
- **No cancel after the visit code**: once the worker types the customer's 4-digit code the booking cannot be cancelled and the visit charge is not refunded (the screen hides the button, the server refuses).
- **Service areas** (Admin → Service areas): staff open or pause any service for any state, city, area or pincode in India. Most specific rule wins, "paused" wins a tie, and "Open everywhere by default" can be turned off to launch city by city. The booking form and the server both check it. Every change is in the activity log.
- **Location**: first visit asks for live location or a typed address; the header chip changes it later. Live location is used only to rank by distance and is never shown to others.
- **Ranking** (`lib/workers.ts`, `lib/ranking.ts`): Bayesian-average rating, experience, verification and response speed, plus exponential distance decay when a live location is known, ETA ("~12 min away"), fair exposure for new workers, and a weighted "Pick for me". `GeoIndex` (geohash grid + 9-cell ring + haversine) is ready for large worker counts and `dispatchPlan` gives the one-by-one offer order for urgent jobs.
