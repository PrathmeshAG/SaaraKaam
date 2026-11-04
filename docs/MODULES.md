# How to add a feature to the server (modules)

Read this first, then `backend/src/core.ts`, `backend/src/domain/engine.ts` (pure rules), `backend/test/helpers.ts`,
`frontend/src/lib/server-sync.ts`, `frontend/src/lib/modules.ts`, and `frontend/src/lib/demo-state.tsx`.

## The shape
- Server: Fastify + `Store` (Firestore in production, `MemoryStore` in tests and `FakeFirestore` for a Firestore-shaped test).
  A feature is a `Module` (`backend/src/modules/index.ts`): `register(app, core, helpers)` adds routes; `snapshot(userId, user)` is
  that person's data, returned inside `GET /sync` as `x[name]`; `adminSnapshot()` is returned by `GET /admin/data` as `modules[name]`.
  Write pure rules in a `backend/src/domain/*.ts` file (no database), and the module only loads, calls the rule, saves.
- Collections already exist (`COLLS` in `backend/src/store/types.ts`): listings, applications, interviews, saved, businesses,
  conversations, messages, shopReviews, reports, tickets, suggestions, categories. Add a name there if you really need one.
- After any write that someone's screens must pick up, call `core.touch([userId, ...])`. `/sync` answers "nothing changed" without
  reading the database until a person's version moves, so forgetting `touch` means the screen never updates.
- Reads cost money (Firestore free plan: 50K reads/day). Every list is limited (`limit`), every public list is cached in memory
  with a short TTL (see `TtlCache`, `WorkerIndex` in `core.ts`), snapshots are small. Add the composite indexes you need to
  `backend/firestore.indexes.json`. Never scan a whole collection per request.
- Money is DEMO: the server computes the amount, no gateway. Reuse `core.recordPayment`-style `PaymentDoc` rows (see `core.ts`).
- Privacy and safety: check ownership on the server for every write; strip other people's phone numbers/addresses; strip
  `data:` images/audio (images are not stored yet); validate every body with zod; clean text with `cleanText`; reject phone numbers
  in free text where the frontend does (`containsPhoneNumber`); rate-limit anything that can be spammed (chat, reports, tickets).
- Frontend: the screens keep reading `AppState`. A `ClientModule` (`frontend/src/lib/modules.ts`) has `apply(state, x)` which puts
  the server data into the state slices the screens already use, `applyAdmin`, and `send(action, ctx)` which turns an existing
  action (for example `{type:"apply"}`) into an API call. Return `true` when the server took it (no local change; the next sync
  brings the result), `undefined` when the action is not yours. Demo mode (no `VITE_API_URL`) must keep working exactly as before:
  `send` only runs when the person is signed in to the server, and the existing reducer cases stay untouched.
- Chosen ids: the screen creates ids with `uid()`; send them to the server so a retry does not create a duplicate (idempotent create).
- Moderation, status changes and anything an admin decides is done only by the server with the admin token (`helpers.admin`).
- Seed (static sample) data in `src/lib/sabkaam.ts` and `admin-data.ts` stays on the screens as examples for the demo; in server mode
  the server's real records replace the sample records for that person (and for admin).

## Rules for working in parallel (three people are editing at once)
- Create your own files. Edit shared files only with small surgical `Edit`s (one registration line in each `modules/index.ts`
  / `modules.ts`, a type field in `store.ts` if a new state slice is unavoidable). Re-read a shared file right before editing it.
- Do not run `eslint --fix`, `prettier --write` or other whole-project rewrites; format only your own files
  (`npx eslint --fix <your files>`), because others are editing the rest.
- Use your own ports (given in your brief) and kill only by port: `kill $(lsof -ti :PORT)`. Never `pkill`.
- Playwright lives in `/tmp/claude-0/-home-claude/ff2df0f0-cd48-5e4b-8dbc-9e8dc78369c0/scratchpad/e2erun` (copy your script there under
  a unique name and run with `node`). `frontend/e2e/live.mjs` shows the pattern: browser for the customer, API calls for the other side,
  dev sign-in token `dev:<email>:<name>` (backend `AUTH_PROVIDER` defaults to dev; frontend without Firebase env uses it).
  Start the backend with `cd backend && PORT=<p> CORS_ORIGINS=http://127.0.0.1:<fp> ADMIN_PASSCODE=admin-pass-12345 npx tsx src/index.ts`
  and the frontend with `cd frontend && VITE_API_URL=http://127.0.0.1:<p> npx vite dev --port <fp> --host 127.0.0.1`.
- Done means: backend `npx tsc --noEmit` and `npx vitest run` pass; frontend `npx tsc --noEmit`, `npx vitest run` pass; your live e2e
  passes against the real backend; the existing demo e2e (`frontend/e2e/journeys.mjs`, against a frontend with empty `VITE_API_URL`)
  still passes; every endpoint has a test that includes the failure cases (not signed in, not the owner, bad input, already done).
