# SaaraKaam: kya bana hai, kya best hai, aage kya karna hai

Yeh sirf **UI build** hai. Backend nahi hai. Data aapke browser me save hota hai (localStorage). Payment test mode hai, asli paisa nahi hilta.

## Chalane ka tareeka
```
npm install
npm run dev          # http://localhost:5173
npm run lint && npx tsc --noEmit && npm test && npm run build
npm run test:e2e     # dev server chalu rakh ke, Playwright chahiye
```
Admin: `/staff` par jao (kahin link nahi hai). Dev passcode `sabkaam-admin`. **Live karne se pehle badlo**: apna passcode SHA-256 karke `.env` me `VITE_ADMIN_PASSCODE_SHA256=<hash>` daalo.

Test payment: UPI `success@razorpay` (pass) / `failure@razorpay` (fail). Card `4111 1111 1111 1111` (pass), `4000 0000 0000 0002` (fail), koi bhi future expiry aur CVV.

## Aapke 13 points: kya kahan hai
| # | Point | Kahan |
|---|---|---|
| 1 | Shops/Dominos ke liye billing, helper jobs | `/jobs`, `/post-job`, `/business` |
| 2 | Local workers khud register, location se book | `/worker/setup` (6 step), `/workers` |
| 3 | Mumbai jaana ya nahi | Worker profile me Travel: sirf apne shehar / aas-paas / kahin bhi + minimum order. Chhota order = door wala worker nahi dikhta. |
| 4 | Job listing ka payment | Starter ₹199 / 15 din, Growth ₹499 / 30 din, Pro ₹999 / 5 post, + 18% GST, pehli listing par 50% launch off. Admin badal sakta hai. |
| 5 | Worker profile + ek hi insaan worker aur user | Wizard + profile % meter. Same login se dono mode. |
| 6 | Razorpay jaisa payment | UPI / Card / Netbanking / Wallet sheet, validation, fail/refund, receipt. `src/lib/gateway.ts` me ek jagah real Razorpay lagega. |
| 7 | Plumber click, list, rating, random | `/workers?trade=plumber`. Neeche "Best option" dekho. Admin alag hai. |
| 8 | Call, SMS, WhatsApp, Instagram/Facebook | Worker page. Phone booking confirm hone ke baad khulta hai. Instagram/Facebook hamesha public. |
| 10 | Worker ko customer ki location, sirf Google Maps link | Booking me "Use my location" ya Maps link paste. Worker ko sirf link jaata hai, embedded map nahi. |
| 11 | Shop job: apply, response, interview, shop ki location, HR number, part-time | Job page par pura address + Maps, HR number (interview invite ke baad khulta hai), shift, perks, "Invite to interview" aur calendar file. |
| 12 | Worker ko pata kaise chale (free) | Neeche. |

## #7: Best kya hai: list + random dono
- Default **Best match** list: rating (kam reviews wale ko thoda neeche, taaki 1 review wala 5.0 upar na aa jaye), kitne kaam kiye, verified, aaj free, same area, jaldi reply.
- **Pick for me** button: top 5 me se weighted random. Faayda: naye achhe workers ko bhi kaam milta hai, customer ka decision time bachta hai.
- Customer ko hamesha dikhao kaun pick hua aur kyun. "Dusra dikhao" ka option rakha hai.
- Admin panel normal user ko dikhta hi nahi: `/admin` par seedha 404. Staff `/staff` se jaata hai.

**Zaroori sach:** yeh gate sirf front-end hai. Browser me sab code jaata hai, isliye koi bhi determined insaan bypass kar sakta hai. Asli suraksha backend par role check se aayegi. Tab tak data sirf demo hai, to risk kuch nahi.

## #12: Worker ko free me kaise pata chale (website band ho, login na ho)
Seedhi baat: browser band ho to sirf koi **bahar ka channel** kaam karega. Sabse sasta se mehnga:
1. **PWA push (free):** worker site ko phone ki home screen par install kare aur notification allow kare. Website band ho tab bhi alert aata hai (Android Chrome me pakka; iPhone me install karna zaroori, iOS 16.4+). Is build me install prompt, permission, test alert aur `sw.js` bana hai. Bhejne ke liye backend chahiye.
2. **WhatsApp:** Pehla free tareeka: booking ke baad customer ko **"Send details on WhatsApp"** button milta hai (wa.me link, customer ke phone se, zero cost). Yeh abhi chal raha hai. Automatic bhejna WhatsApp Business API se hota hai, usme per-message charge lagta hai. Rate Meta ki site par check karo, badalte rehte hain.
3. **Telegram bot (free):** optional. Worker bot start kare to turant message milta hai.
4. **SMS:** paid hai aur India me DLT registration chahiye. Isse backup rakho.
5. **Team ka call:** shuru me 10-20 workers par sabse bharosemand.

Mera suggestion: **PWA push + customer-wala WhatsApp button** se shuru karo (dono free). Jab bookings badhen, tab WhatsApp API.

## #9: Meri recommendations
- Pehle ek shehar (Nagpur) me 100 achhe workers aur 30 shops. Supply pehle, phir demand.
- Worker verification: Aadhaar sirf backend par, kabhi plain nahi. UI me "Verified" badge admin deta hai.
- Paise bahar se baat karne ka dar: isliye phone number booking ke baad khulta hai, job description me phone number likhne par rok hai.
- No-show rokne ke liye advance (20%, minimum ₹99). Worker 15 min me reply na kare to poora refund.
- Review sirf completed booking par.
- Pehle 3 mahine fee kam rakho. Commission 10% + customer fee 5% ek shuruaati andaaza hai, market dekh ke badlo (admin settings me).
- Marathi/Hindi bhasha ka dictionary chhota hai (navigation + home). Baaki pages abhi English.

## Backend ke time kya lagana hai (aage)
1. Auth: phone OTP (Firebase Auth ya MSG91), role `admin` server par.
2. Database + file storage (worker photos). Supabase/Firebase dono free tier se shuru.
3. Razorpay Orders API: order server par banao, payment ke baad signature verify karo, webhook se status. Client ka kuch bhi bharosemand nahi.
4. Push/WhatsApp bhejne wala server function.
5. Geolocation ki jagah Google Places autocomplete (billing chahiye) ya yahi Maps-link tareeka rakho (free).

## Ek bug jo mila aur theek hua
Original `normalizeIndianMobile` un valid numbers ko galat kaat deta tha jo `91` se shuru hote hain (jaise 9198765432). Ab sirf tab hata hai jab pura 10 digit bache.

## Phase 3: booking lifecycle and new features

**Day and time.** A customer picks any of the next 14 days (days off, blocked dates and "not free today" are greyed with the reason) and a slot inside the worker's hours. "Abhi chahiye" is shown only when the worker takes urgent jobs and is on duty right now.

**Reply window (worker asleep, bathing, on a ladder).** Urgent bookings get the short window (`workerResponseMins`). Planned bookings get `scheduledResponseMins` counted only inside the worker's working hours, and never later than 30 minutes before the appointment. The worker can snooze ("busy 30 min / 1 h / 2 h / till tomorrow") and block dates under Worker space → My time & area. No reply = the request expires and nothing was charged.

**Fair chance for new workers.** "Best match" puts well-rated workers first but `fairOrder` mixes a new worker (under 15 jobs and 10 reviews) into every third place. Pro workers appear in a separate "Featured" strip (max 3), never inside the ranking.

**Job size.** Each trade has size choices a customer can picture (table / bed or wardrobe / full-home furniture…), each with a price range. Big or unclear work is "visit first": the customer pays a small visit charge, the worker sends a total price and days, and the customer accepts or says no. Saying no keeps the visit charge with the worker; nothing more is due. After accepting, the customer cannot cancel (they can report a problem).

**Done, proof and confirmation.** Worker starts (optional before-photos) → marks done with final price, what was already received directly, a note and at least one after-photo → customer confirms or reports a problem. Days taken is counted from start to done. If the customer says nothing for `confirmHours` (default 24), the work is accepted automatically. SaaraKaam takes no commission: the job price is settled directly between customer and worker.

**Disputes.** A problem report freezes the booking. Admin → Bookings → Open disputes shows both sides and the photos: refund the customer, or release the money to the worker.

**Other additions.** Shop pages (`/shops/<name>`): photos, hours, openings and reviews. In-app chat blocks phone numbers. "Book again" (one click, address pre-filled). Referral codes (credit is set aside when the worker accepts and returned if the customer does not pay in time or cancels before paying). Worker Pro (30 days, price in admin settings, plus GST). Voice introduction (record or choose an audio file, up to 30 s). Service areas (mohallas). All new numbers are in Admin → Settings.

**Still not real (needs a backend):** admin gate, payments (test mode), push/WhatsApp/SMS sending, real worker answers (the "Demo controls" stand in), one reply per urgent broadcast to many workers, photo storage (photos live in the browser), moderation of reviews and voice clips.

## Phase 4: money and booking model (request → accept → pay → visit code)

1. **Request first, nothing charged.** The customer sends a request to 1 worker, or up to 3 together ("also ask other workers"). The first to accept gets the job; the others show "Taken by another worker".
2. **Pay only after a worker accepts.** The customer has `payWindowMins` (10) minutes. Then the booking is Expired and the worker is released; referral credit is returned.
3. **Customer pays = platform charge (`platformCharge`, ₹59 incl. GST) + visit charge** (₹150–500, set by the worker). Admin → Settings shows where the platform charge goes: GST, Razorpay (~2% + GST), and the remainder for server, database, marketing and team.
4. **New workers (fewer than `newWorkerVisits` = 5 jobs) give a free visit.** The customer pays only the platform charge. Limit: one free-visit booking per customer per week.
5. **Visit code.** After payment a 4-digit code is shown to the customer. The worker enters it on arrival: only then is the visit charge released. The visit charge is adjusted in the final bill; the rest of the job is paid directly to the worker. No commission.
6. **Cancel rules.** Before the worker accepts or before paying: nothing charged. After paying: visit charge refunded if cancelled at least `freeCancelHours` (2) before the visit (urgent: within 10 minutes of acceptance); the platform charge is never refunded. After the visit: no cancel, only "report a problem". Worker no-show: report a problem, the team refunds.
7. **Worker side.** First customer free (`freeLeads`), then a pack of `leadPackCredits` (5) customers for `leadPackPrice` (₹100 + GST). A customer uses one credit when the worker enters the visit code; a worker with no credit left cannot accept. Worker Space → Customers and Pro.
8. **Trust for new workers.** Cards and profile show "On SaaraKaam since", years of experience and a "Free visit" badge; Pick for me and the ranking keep giving new workers a place.

**Not built yet:** customer no-show rating, response/completion rate in ranking, paid ID badge, a "kaam hua ya nahi?" question after the visit. **Still needs a backend:** holding and splitting real money (Razorpay Route + compliance), real alerts to workers, group requests across devices.
