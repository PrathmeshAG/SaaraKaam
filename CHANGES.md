# What changed in this version

**Booking and payments**
- New "Booking is processing" screen. A booking no longer shows "not found" while it travels to the server.
- Every action button (Accept, Decline, Left for visit, Start work, Confirm visit, Accept price, Pay, Cancel, Withdraw, Apply)
  shows a spinner and cannot be tapped twice.
- Payment (still demo): laptop shows a UPI QR; phone shows UPI app buttons and checks the payment when you come back.
  After paying, a "Confirming your booking" screen stays until the booking is updated.
- Server sync runs every 3 seconds while a booking is moving (8 seconds otherwise) and again when you return to the tab.
- Booking form is now 3 steps: Work, When & where, Review.

**Status and notifications**
- A small live status card sticks to the corner of every customer page: waiting, accepted (pay now), on the way,
  price received, work done, declined/expired.

**Money**
- Visit charge goes to the worker's wallet after the job is finished (or when the customer closes it after the visit code).
  The wallet now shows "On hold until the job is finished". Texts in the app and the legal pages now say this.
- Why no money came for the first visits: a new worker's first jobs have a free visit (visit charge Rs 0). The worker now sees
  this before accepting.
- Refund texts now say "usually within 2 to 24 hours (some banks up to 5 working days)". The cancel dialog says clearly when there
  is nothing to refund (free visit) and that the platform charge is not refunded.

**Admin**
- /admin and /staff use their own clean frame. No customer menu, worker links, notifications or bottom bar.

**Workers, jobs, hiring**
- Worker signup starts with the name from the Google / sign-in account.
- Job apply remembers phone, start date and expected pay. Posting a job has "Post like my last job".

**Look**
- New premium style layer at the end of `frontend/src/styles.css`, page transition animation, animated step bar,
  new cards and chips. Photos are optional: see `IMAGE_PROMPTS.md`, put files in `frontend/public/img/`.

**Round 2**
- Admin sidebar is now grouped: Overview, Operations, People, Money, Content, System (a scrolling strip on phones).
- Animated navigation: one pill slides between items in the top bar, the side rail and the phone bottom bar.
- Cards and sections rise into place as you scroll. Premium hero on Home, hover lift on cards, sticky "Book" bar on phone
  worker pages (it hides itself once the booking form is on screen).
- Fixed an older test that failed only in some time zones (it now builds the cancel time from the visit time).
- Checked in a real browser (Chromium): booking steps, live status card, UPI QR (laptop), UPI app buttons (phone),
  payment, admin sidebar, processing screen. No page errors.

**Round 3 (new look and fixes)**
- New layout: no left sidebar. Clean top header (logo, place, search, Services / Jobs / Explore / Activity, bell, messages,
  account menu), phone bottom bar, footer. New font (Plus Jakarta Sans), cards, spacing and colours across the site.
- New Home (hero with search, service tiles, three paths, top workers, how it works, jobs, shop band).
- New worker card, job card, worker profile header, and a Porter-style booking tracker (big status, progress bar, visit code).
- SaaraKaam loader (the S mark with a ring and tools circling it) replaces the grey shimmer boxes.
- Every Button now shows a spinner by itself whenever its click starts a request (feedback, work done, confirm, etc.).
- Average price removed: size ranges, "About Rs ..." and "The price is a guide" are gone. Customers see visit charge and platform
  charge; the worker tells the work price after the visit.
- Withdraw button: the amount is filled with the full balance, the UPI id is remembered, "Withdraw all" shortcut, and a clear
  reason is shown when it cannot be used.
- Reports: a worker report is now filed as a Worker report, and staff can suspend that worker from the report. Admin data
  refreshes by itself every 30 seconds, so new reports show up without pressing Sync.
- Admin has a new Businesses page (each business and its jobs, with Take down).
- Job posts by businesses go live straight away (no approval step). Posts with flagged words are still held.
- Images: files go in frontend/public/img/ with the names in IMAGE_PROMPTS.md (webp).

## Vercel serverless backend (2026-11-05)

- `backend/api/index.js` + `src/serverless.ts`: ek entry point jo Vercel par chalta hai. `src/app.ts` (jo `src/index.ts` se takrata tha) hata diya.
- `backend/vercel.json`, `tsconfig.build.json`, `public/`: build `dist/` mein, sab raste `/api` function par.
- `src/background.ts`: push/SMS/WhatsApp reply ke baad bhi poore hone tak (`waitUntil`).
- `src/config.ts`, `src/core.ts`: Vercel par chhote caches (`config.serverless`).
- Booking expiry (`sweep`) ab request ke saath chalti hai kyunki serverless mein timer nahi hota.
- Tests ke `buildApp` imports theek kiye, `sync-shared` script `.js` extension samajhta hai. 97/97 tests pass.
- `scripts/live-check.mjs`, `scripts/service-account-oneline.mjs`, `.env.vercel.example`.
- Frontend: `.env` git se hata (secrets/localhost URL), `.env.example` update, `scripts/check-env.mjs` galat `VITE_API_URL` par Vercel build rok deta hai, lint formatting theek, `package-lock.json` sync. 101/101 tests pass.
- Security: service-account key repo se hatao aur **rotate** karo (DEPLOY-VERCEL.md Step 0).

## Free plan: Render (backend) + Cloudflare (website) (2026-11-05)

- Vercel Hobby sirf non-commercial hai, isliye live plan badla. Poori guide: **TEAM-GUIDE.md**.
- `render.yaml`: backend ko Render ke free web service ke roop mein ek click mein banata hai (`node dist/index.js`).
- `TRUST_PROXY` setting + `/client-ip` route: proxy ke peeche har visitor ka asli address dikhe, warna sab log ek hi IP maane jate aur rate limit sabka ek saath lagta. `npm run live-check` isko jaanchta hai (asli address aur nakli X-Forwarded-For dono). Fastify ka number wala trustProxy is version mein kaam nahi karta, isliye function use kiya, test `test/proxy.test.ts`.
- Backend ka default Fastify ab body limit 200 KB (resume upload ka alag 900 KB limit pehle jaisa).
- Frontend: project ka naam `sabkaam` (Cloudflare worker ka naam), `scripts/check-env.mjs` ab Cloudflare/Netlify/CI par bhi galat `VITE_API_URL` pakadta hai.
- Vercel wali serverless files (`backend/api`, `vercel.json`, `src/serverless.ts`) plan B ke liye pade hain, Render par kaam nahi aati.
- `frontend/bun.lock` hata diya: Cloudflare `bun install --frozen-lockfile` chalata tha aur lock purana tha. Ab sirf `package-lock.json` (npm).

## Round 2 (2026-11-05)

- Demo hataya: production mein sample workers auto-remove, sirf asli reviews (`/workers/:id/reviews`), login ke bina private pages par "Sign in", live mode mein khali initial state.
- Location: header sirf live location; booking mein map pin zaroori (Leaflet + OpenStreetMap), kisi aur ke liye booking (naam + number), worker ko pin/map/directions payment ke baad.
- Razorpay: recharge (lead pack), Pro aur job post ab asli (`POST /payments/order` + verify). Pehle teeno demo the. UPI popup mein sabse upar, asli payment method record hota hai.
- Complaints: admin mein alag Complaints tab + badge + overview card, staff ko alert, split decision (refund + worker visit charge), notices dono ko.
- Withdrawal: RazorpayX se UPI payout (`POST /admin/payouts/:id/send`), webhook se result, "Processing" status, idempotent.
- Notification popup (toast) jab app khula ho.
- Naye env: `RAZORPAYX_ACCOUNT_NUMBER`, `SEED_SAMPLE`. `ALLOW_DEMO_PAYMENTS` render.yaml se hata.

## Round 3 (2026-11-07)

- **Payment/refund bug (important):** browser aur webhook ke race se paisa kat kar refund ho jata tha. Theek: koi bhi payment jo booking par pehle se laga ho kabhi refund nahi; ek payment par ek refund; 3 minute grace; bahut late payment turant refund + saaf message; customer ko webhook-confirmed payment par error nahi.
- Visit charge ab algorithm se ₹100-500 (doori, anubhav, rating, success rate); worker ka optional apna amount ₹100-500. Failed jobs ginte hain (unanswered request, complaint customer ke haq mein).
- "Start from" + worker ke price tiers.
- Cancel 1 ghanta pehle band / worker ke nikalte hi band; worker ka "customer not at home" report support ke paas; admin Complaints mein worker-origin label aur customer ka phone.
- SMS option hata; call/WhatsApp dhundhle jab tak payment na ho; Instagram/Facebook hamesha dikhte (server unhe hata deta tha).
- Visit code alerts mein 4 boxes; phone alerts ka ek baar prompt.
- Launch offer: list price struck-through, naye prices 99 par.
- Reviews 3-3 karke; map pin beech mein fix; admin mein demo reset live par hata.

## Round 4 (2026-11-09)

- Images: zip ki saari images ab screens par (hero, welcome, empty states, booking stages, wallet, business, job cards). `hero-home.webp` ki galat CSS theek.
- 3 workers: pehla accept jeeta (409 "Another worker was faster" baaki ko), haarne walon ko alert + 25 second ka "pick another" card.
- Fraud check (`domain/risk.ts`): sasti/mehngi booking, nayi account, bursts, shared phone, apna profile. High par visit charge hold, admin "clear" se release. Customer/worker ko dikhta nahi.
- Phone UI: location header mein wapas, safe area, bottom-sheet dialogs, tap targets, no fixed background.

**Round 4 (launch work on your updated zip)**
- Backend did not compile (a stray `\n` in `verification.ts`, and `bad()` was not typed so TypeScript lost track). Fixed; tests that had gone stale were updated. Backend 155 tests, frontend 128 tests, both build.
- Shared rule files (`payments`, `contact`, `legal-defaults`) were out of step between frontend and backend; reconciled.
- New admin setting "Check business ID before a job goes live" (default on). Turn it off for fully open job posting.
- Settings reads cut: the two one-time migration flags are no longer re-read every 2 minutes.
- Cloudflare R2 storage for photos and voice (server checks type, size and real file signature; per-user folder; delete on replace).
- Profile photo compulsory; 5 work photos (Pro 10); Instagram and Facebook for Pro only (locked in the form, hidden when Pro ends).
- Google Maps replaces OpenStreetMap/Leaflet (pin picker, address search, address from pin).
- Production mode now hides every demo control and demo label (Simulate, Reset demo data, demo profile tag, sample booking, demo referral, sample FAQ), and old demo data is not restored from a browser save.
- Staff get an in-app/push alert for a new report, support request, ID check and withdrawal request.
- `public/_headers` (caching and safe headers for Cloudflare), lazy-loaded avatars and thumbnails.
- `LAUNCH.md`: key rotation, R2, Maps, free-limit budget, checklist.

**Round 5 (plans, chat, applicant limits)**
- Worker plans (customers, not time): Mistri Rs 129 (3 customers), Karigar Rs 199 (5), Ustaad Rs 499 (10), GST included. Perks last until the plan's customers are used. Karigar and Ustaad unlock Instagram/Facebook and 10 work photos; Karigar gets a lift in the list; Ustaad gets a gold tag and a place among the first 3 workers. A lower plan cannot be bought while a higher one runs; buying again tops up or upgrades.
- Business plans (monthly): Basic Rs 499 (2 posts, 40 applications per job), Pro Rs 999 (5 posts, 100 per job), Premium Rs 1999 (12 posts, 250 per job), GST included. The server stops applications at the limit. Stored plans in the live database are replaced once with these.
- "Verified business" tag on jobs of businesses whose ID staff approved.
- Free typing in chat now closes again after a booking is completed, declined, cancelled or disputed; only ready-made messages remain. Before a booking it is already ready-made messages only.
- Staff are told when a withdrawal goes to a UPI ID the worker has not used before.

**Round 5b**
- Free card: workers see "Free: 1 customer" before the paid plans; businesses see "Free: 1 job post" before Basic, Pro and Premium (Business page and the post-job screen).
- Business plan cards show the final price with GST (499, 999, 1999 per month) and the applicant limit per job. New businesses now see the paid plans too (greyed, "from your next post").
- The free first job post always gets the smallest plan's days and application limit, even if Premium was picked on screen.

**Round 6 (no-show rule, About, legal)**
- If a worker has not entered the visit code one hour after the booked time (urgent bookings: two hours after payment), the booking is cancelled automatically, the customer gets a full refund (visit charge and platform charge), the worker loses 1 customer, gets a failed job and a missed-booking strike. The third strike pauses the profile and alerts staff. Both sides get an alert; the booking page and the worker dashboard show a notice.
- New About page (/about) with how it works, trust and safety, worker and business plans, and the fair rules; linked in the footer.
- Terms, Privacy, Refund & Cancellation, Disclaimer, Rules and Grievance pages rewritten for the whole project (plans, no-show rule, platform charge never refunded after the visit code, photos in R2, Google Maps, chat rules). Version 2. Pages a team member saved before this are replaced by the new text; later edits are kept.
