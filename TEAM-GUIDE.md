# SabKaam / SaaraKaam: 2 mahine ka FREE live plan (team guide)

Yeh ek file team ke liye kaafi hai: plan kya hai, kaun kya karega, step-by-step setup, testing, risks, aur dikkat aaye to kya karna hai.
Free plans ki shartein badalti rehti hain. Yeh sab 5 November 2026 ko check kiya gaya tha. Live karne se pehle ek baar apne account ke pricing/terms page par dekh lena.

---

## 1. Plan ek nazar mein

```
Customer / Worker (phone ya browser)
        |
        v
  WEBSITE  ->  Cloudflare Workers (free)        frontend/ folder
        |
        v  (API calls)
  BACKEND  ->  Render free web service          backend/ folder
        |           ^
        |           |  UptimeRobot har ~10 min /health ko ping karta hai, taaki Render so na jaye
        v
  DATABASE + LOGIN -> Firebase (Firestore + Google sign-in), free Spark plan
```

| Cheez | Kahan | Kharcha | Commercial use |
|---|---|---|---|
| Website | Cloudflare Workers | Rs 0 | Free plan par allowed |
| Backend | Render free web service | Rs 0 | Free plan par allowed |
| Keep-awake | UptimeRobot free | Rs 0 | Allowed |
| Database + Google login | Firebase Spark | Rs 0 | Allowed |

**Vercel kyun nahi:** Vercel ka free Hobby plan sirf personal, non-commercial use ke liye hai. Marketplace jahan payments/commission hai, woh commercial maana jata hai. Netlify backend (Fastify) nahi chalata, Railway paid hai, aur Render ka free plan 15 minute idle ke baad so jata hai (uthne mein 30-60 second). Isi sone ki dikkat ka ilaaj UptimeRobot ping hai.

---

## 2. Kaun kya karega (suggestion)

| Role | Kaam |
|---|---|
| **Owner** (jiske naam Google/Firebase account hai) | Step 0 (key badalna) aur Step 1 (Firebase), `ADMIN_EMAILS` mein apna email |
| **Developer** | Step 2 se 5 (Render, UptimeRobot, Cloudflare, live-check) |
| **Tester** (1-2 log) | Section 8 ka test checklist, alag phones par |

---

## 3. Step 0: Pehle security (zaroori, 10 minute)

Purani Firebase admin key GitHub par commit ho chuki hai. Use **leak maano**.

1. Google Cloud Console > IAM & Admin > Service Accounts > `firebase-adminsdk...` > **Keys** > purani key **Delete**.
2. Firebase console > Project settings > Service accounts > **Generate new private key**. File apne computer par rakho, **repo ke bahar**.
3. Repo se secrets hatao (file computer par rehti hai, sirf git se hatti hai):
   ```
   git rm --cached backend/service-account.json frontend/.env
   git add -A
   git commit -m "Remove secrets, Render + Cloudflare setup"
   git push
   ```
4. GitHub repo ko **private** karo (Settings > Danger zone > Change visibility).
5. Aage se: `.env`, `service-account.json` kabhi commit nahi hongi (`.gitignore` mein daal diya hai). Key kisi ko chat/WhatsApp par mat bhejo.

---

## 4. Step 1: Firebase (ek baar)

- **Authentication > Sign-in method:** Google ko enable karo.
- **Firestore Database:** bana hona chahiye (region `asia-south1` Mumbai achha hai).
- Rules aur indexes deploy karo:
  ```
  cd backend
  npx firebase-tools login
  npx firebase-tools deploy --only firestore:rules,firestore:indexes --project <FIREBASE_PROJECT_ID>
  ```
- Frontend ke liye Firebase web app ki 4 values chahiye (Project settings > Your apps > Web app): API key, Auth domain, Project ID, App ID. (Yeh public hoti hain, secret nahi.)
- **Authorized domains** (Authentication > Settings) mein baad mein website ka domain jodna hai (Step 4).

---

## 5. Step 2: Backend ko Render par chalao

Repo ke root mein `render.yaml` hai, to ek-click setup chalega.

1. render.com par account banao (GitHub se login) aur apna repo connect karo.
2. **New > Blueprint** > repo chuno. Render `sabkaam-api` naam ka **Free** web service banayega (region Singapore).
3. Jo values puchhe (`sync: false` wali), bharo:

| Variable | Kya daalna hai |
|---|---|
| `ADMIN_EMAILS` | Owner ka Google email (admin area `/staff` ka pehla owner) |
| `CORS_ORIGINS` | Abhi `http://localhost` likh do, website ka address milne par Step 4 ke baad badal dena |
| `FIREBASE_PROJECT_ID` | Firebase Project ID |
| `FIREBASE_SERVICE_ACCOUNT` | **Nayi** key ka ek-line version (neeche dekho) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys` ka output (browser push ke liye) |
| `VAPID_SUBJECT` | `mailto:tumhari-email` |

`FIREBASE_SERVICE_ACCOUNT` ka ek-line version banane ke liye (apne computer par):
```
cd backend
npm install
npm run service-account -- C:\path\nayi-key.json
```
Jo ek lambi line chhapegi, wahi Render mein paste karo.

Baaki sab `render.yaml` apne aap lagata hai (`NODE_ENV=production`, `AUTH_PROVIDER=firebase`, `STORE=firestore`, `JWT_SECRET` random, `TRUST_PROXY=1`). Poori list `backend/.env.production.example` mein hai.

4. Deploy hone do (pehli baar 5-10 minute). Backend ka address milega, jaise `https://sabkaam-api.onrender.com`.
5. Browser mein `https://sabkaam-api.onrender.com/health` kholo: `{"ok":true,...}` aana chahiye.

Agar Blueprint nahi chalaya aur manually banana ho: New > Web Service, Root Directory `backend`, Build Command `npm install --include=dev && npm run build`, Start Command `node dist/index.js`, Health Check Path `/health`, Instance type **Free**, aur upar ke saare env variables.

Agar backend start nahi hota to browser mein JSON dikhta hai: `{"error":"Backend failed to start","detail":"..."}` ya Render Logs mein wajah milti hai (jaise kaunsa variable missing hai).

---

## 6. Step 3: UptimeRobot (backend ko jagaye rakhna)

1. uptimerobot.com par free account.
2. **Add New Monitor:** type `HTTP(s)`, URL `https://sabkaam-api.onrender.com/health`, interval **14 minute se kam** (jo sabse chhota free plan de, 5 minute ho to behtar). Render 15 minute idle par sulata hai.
3. Alert email lagao, taaki backend girne par pata chale.

Render free plan mein har mahine 750 instance-ghante milte hain, ek service ko poora mahina jagaye rakhne ke liye kaafi. **Is workspace mein koi aur free service mat chalao**, warna ghante kam padenge.

---

## 7. Step 4: Website ko Cloudflare par chalao

Website ek Cloudflare Worker (static files ke saath) ke roop mein banti hai. Build ka output `wrangler deploy` se verify kiya gaya hai.

1. cloudflare.com par free account. **Workers & Pages** mein jao.
2. **Create > Import a repository (Git)**, apna repo chuno. (Menu ke naam thode alag ho sakte hain.)
3. Settings:

| Setting | Value |
|---|---|
| Project/Worker name | `sabkaam` |
| Root directory | `frontend` |
| Build command | `npm install && npm run build` |
| Deploy command | `npx wrangler deploy` |

4. **Build variables** (Settings > Build > Variables):

| Variable | Value |
|---|---|
| `NODE_VERSION` | `22` |
| `VITE_API_URL` | Render ka address, jaise `https://sabkaam-api.onrender.com` (aakhir mein `/` nahi) |
| `VITE_FIREBASE_API_KEY` | Firebase web app se |
| `VITE_FIREBASE_AUTH_DOMAIN` | `<project-id>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project id |
| `VITE_FIREBASE_APP_ID` | Firebase web app id |

`VITE_` wali values **build ke waqt** website mein bhar jati hain. Inhe badalne ke baad **dobara build/deploy** karna padta hai.
Agar `VITE_API_URL` galti se localhost rakha to build **ruk jayega** aur wajah batayega (`frontend/scripts/check-env.mjs`).

5. Deploy ke baad website ka address milega, jaise `https://sabkaam.<tumhara-subdomain>.workers.dev`.
6. Ab teen jagah yeh address daalo:
   - **Render > Environment > `CORS_ORIGINS`** = yeh address (bina `/` ke). Save karo, Render apne aap restart hoga. Baad mein custom domain lage to comma laga ke dono likho.
   - **Firebase > Authentication > Settings > Authorized domains** mein sirf hostname jodo (`sabkaam.<subdomain>.workers.dev`), warna Google login nahi chalega.
   - Cloudflare mein kuch aur nahi.

**Cloudflare free plan ki seema (dhyan do):** Workers free plan mein roz 100,000 requests aur har request par 10 ms CPU ki limit hai. Static files (JS, CSS, images) is hisab mein tez aur sasti hain, lekin har page ka server-side render CPU leta hai. Kam traffic mein dikkat nahi aani chahiye. Agar kabhi error `1102` / "Worker exceeded CPU" dikhe to Workers Paid plan (lagbhag $5/mahina, price check karna) lena ya Netlify par jana (Plan B, section 11).

---

## 8. Step 5: Jaanch (live-check) aur testing

### 8.1 Auto check
```
cd backend
npm install
npm run live-check -- https://sabkaam-api.onrender.com https://sabkaam.<subdomain>.workers.dev
```
Sab **PASS** aana chahiye. Pehla check Render ko jagata hai, 1 minute tak lag sakta hai.

Agar yeh FAIL aaye:

| Message | Matlab / Fix |
|---|---|
| `Server sees your real address` FAIL, `10.x` address dikha | `TRUST_PROXY` abhi 0 hai. Render mein `TRUST_PROXY=1` rakho |
| Wahi FAIL par address Cloudflare jaisa | `TRUST_PROXY=2` karo |
| `A made-up X-Forwarded-For...` FAIL | `TRUST_PROXY` ek kam karo (2 se 1) |
| CORS FAIL | `CORS_ORIGINS` mein website ka exact address daalo, bina `/` ke |
| `/ready` FAIL | Firebase key/project id galat, ya Firestore bana nahi |
| Staff passcode wala FAIL | Server production mode mein nahi, `NODE_ENV=production` dekho |

Yeh `TRUST_PROXY` isliye zaroori hai ki rate limit har visitor ke address par lagta hai. Galat rakha to sabhi log ek hi address maane jayenge aur ek ke kaaran sabka limit lag sakta hai.

### 8.2 Hath se test (checklist)
Do alag phones/accounts par karo (ek customer, ek worker), slow network par bhi.

- [ ] Google se login, logout, dobara login
- [ ] Naya worker profile banana; admin (`/staff`, Google se, `ADMIN_EMAILS` wala email) se approve karna
- [ ] Customer se booking, worker accept, visit code, kaam complete
- [ ] Booking cancel, job post, job par apply
- [ ] Chat (phone number nahi dikhna chahiye)
- [ ] Notification: app khula ho to 8 second mein dikhe. Account mein push ON karke (Chrome/Android) doosre account se booking karo, alert aana chahiye. iPhone par pehle "Add to Home Screen"
- [ ] Admin: users, workers, disputes, settings, activity log
- [ ] Browser console mein koi red error nahi
- [ ] Idle ke 20 minute baad bhi pehla page jaldi khule (UptimeRobot kaam kar raha hai)

---

## 9. Notifications aur payments ki sachchai

- **App ke andar alerts** chalte hain (khula ho to ~8 second mein sync).
- **Browser/phone push** tab chalega jab VAPID keys lagi hon (Step 2). iPhone par sirf home screen par install ki hui app mein.
- **SMS aur WhatsApp** abhi band hain. SMS ke liye India mein DLT registration aur WhatsApp ke liye approved template chahiye, isme din lagte hain. Launch ke baad jodna.
- **Payments:** teeno Razorpay keys lagi hon to booking, recharge, Pro aur job post sab asli Razorpay se chalte hain (section 15). Test keys (`rzp_test_`) se asli paisa nahi katta. Live keys ke liye KYC chahiye.

---

## 10. Live (purso) se pehle ka checklist

- [ ] Step 0 poora: purani key delete, nayi key sirf Render mein, repo private
- [ ] `live-check` mein sab PASS
- [ ] Test checklist (8.2) poori
- [ ] `ADMIN_EMAILS` mein sahi owner, aur doosre staff `/staff` > Team page se jode
- [ ] UptimeRobot active, alert email aa raha hai
- [ ] Firebase console mein **Usage** dekho (Spark: Firestore 50,000 reads aur 20,000 writes roz). Zyada log aaye to Blaze plan par jao (free limit wahan bhi rehti hai, par card chahiye)
- [ ] Ek baar backup lo: `cd backend && npm run backup` (roz ek baar se zyada mat chalao, yeh sab documents padhta hai)
- [ ] Payments ka faisla (section 9) aur logon ko sahi bolna
- [ ] Privacy/terms pages dekh lo (app mein hain)

---

## 11. Jaankari: limits, risks, aur Plan B

| Risk | Asar | Kya karna |
|---|---|---|
| Render free so jata hai agar ping band ho | Pehli request 30-60 sec | UptimeRobot dekhte raho |
| Render free: kam CPU, 512 MB RAM, kabhi restart | Thodi slow ho sakti hai | 2 mahine ke test/launch ke liye theek |
| Render free mein ek hi instance | Scale nahi hoga | Zyada log aayein to Render Starter (lagbhag $7/mahina) |
| Firebase Spark limits | Limit paar karne par database rukega | Usage dekho, Blaze par jao |
| Cloudflare free CPU limit | Error 1102 | Workers Paid ya Plan B |
| Rate limit ek instance mein memory mein hai | Restart par reset | Theek hai |
| Free plans ki shartein badal sakti hain | Kabhi bhi | Mahine mein ek baar pricing page dekho |

**Plan B (frontend):** Netlify free plan commercial use allow karta hai. Is project ka build Netlify par bhi auto-detect hota hai, lekin yeh humne **test nahi kiya**. Zarurat padi to alag se dekhna padega.
**Plan B (backend):** Google Cloud Run (free tier hai par billing account/card chahiye). Iske liye code mein thoda badlav lagega.
**Vercel wali files:** `backend/api`, `backend/vercel.json`, `backend/src/serverless.ts` purane Vercel plan ki hain. Render par inka koi kaam nahi, chhor do.

---

## 12. Dikkat aaye to

| Dikkat | Kya dekho |
|---|---|
| Website par "Cannot reach SaaraKaam" | `VITE_API_URL` sahi hai? Backend `/health` khulta hai? Build variable badalne ke baad dobara deploy kiya? |
| Browser console mein CORS error | `CORS_ORIGINS` mein website ka exact address, bina `/` ke, aur Render restart ho gaya |
| Google login popup "unauthorized domain" | Firebase > Authorized domains mein website ka hostname |
| Login ho jata par fir bahar | `JWT_SECRET` badla to sabke login reset hote hain (normal) |
| `Backend failed to start` | `detail` padho, kaunsa env variable galat hai |
| Pehla load bahut slow | UptimeRobot chal raha hai? Render dashboard par service "sleeping" to nahi? |
| Build `lockfile had changes, but lockfile is frozen` (bun) | Repo mein `frontend/bun.lock` purana tha, Cloudflare use `bun install --frozen-lockfile` se chalata hai. Is zip mein `bun.lock` hata diya hai, ab sirf `package-lock.json` (npm) use hota hai. Apne repo mein bhi `git rm frontend/bun.lock` karke push karo |
| Build `VITE_API_URL ... your own computer` bolkar ruka | Cloudflare Build variables mein sahi address daalo |
| Push nahi aa raha | VAPID keys dono lagi hain? `/config` mein `push.publicKey` dikhta hai? iPhone par home screen par install? |
| Admin `/staff` mein jaa nahi pa rahe | Wahi Google email jo `ADMIN_EMAILS` mein hai. Production mein passcode login band hai |

---

## 13. Is zip mein kya naya/badla

- `render.yaml` (Render ek-click), `backend/.env.production.example` (env list)
- `backend/src/config.ts`, `backend/src/app-builder.ts`: `TRUST_PROXY` + `/client-ip`
- `backend/scripts/live-check.mjs`, `backend/scripts/service-account-oneline.mjs`
- `backend/test/proxy.test.ts` aur toote hue purane tests/`sync-shared` ki marammat. Tests: backend 101/101, frontend 101/101 pass
- `frontend/scripts/check-env.mjs`, `frontend/.env.example`, frontend ka naam `sabkaam`, lint formatting, `package-lock.json`
- `frontend/bun.lock` hata diya (purana tha, Cloudflare ka build tod raha tha). Ab sirf `package-lock.json`: lock badalna ho to `npm install` chalao aur `package-lock.json` commit karo
- `.gitignore` (root, backend, frontend): secrets kabhi commit nahi honge
- `CHANGES.md` mein poora hisaab

**Zip mein tumhare secrets nahi hain** (`service-account.json`, `backend/.env`, `frontend/.env` shamil nahi). Apni local `.env` files computer par jaisi hain waisi rakho.

---

## 14. Team ko bhejne ke liye chhota message

> Hum Vercel chhod rahe hain (free plan commercial ke liye allowed nahi). Naya plan: backend Render free par, website Cloudflare Workers par, database Firebase par, aur UptimeRobot backend ko jagaye rakhega. Pehle TEAM-GUIDE.md ka Step 0 (purani Firebase key delete + nayi banana) karo, phir Step 1 se 5. Aaj `live-check` pass karna hai, kal poora testing checklist, purso live.

---

## 15. Round 2: naye badlav aur unka setup

### 15.1 Naye environment variables (Render)
| Variable | Kaam |
|---|---|
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Teeno saath. Booking, recharge, Pro aur job post ka paisa. Pehle test keys (`rzp_test_`), baad mein live |
| `RAZORPAYX_ACCOUNT_NUMBER` | Optional. RazorpayX ka account number. Ho to admin ek click mein worker ka withdrawal UPI par bhej sakta hai |
| `SEED_SAMPLE` | Khali chhodo. `1` sirf demo server ke liye (nakli workers bhar deta hai) |

### 15.2 Demo data hata diya
- Production mein server ke start par nakli (sample) workers **ek baar hata** diye jate hain. Jis nakli worker par koi booking ban chuki thi use delete nahi, sirf Suspended kiya jata hai, taaki history na tute.
- Worker ke profile par ab sirf **asli customers ke reviews** dikhte hain (sirf pehla naam, stars aur jo likha). Review na ho to "No reviews yet".
- Jo login nahi hai use profile, business, messages, notifications, bookings, activity, payments, settings par **"Sign in to continue"** dikhta hai, koi dummy data nahi.
- Purane test accounts, test bookings aur test payments Firestore mein jaise the waise hain. Launch se pehle Firebase console mein `bookings`, `payments`, `notifications`, `payouts`, `users` ke test records haath se hata do (ya alag naya Firebase project lo).

### 15.3 Location
- Header/home par ab **sirf live location** hai (typed address aur city-list hata di).
- Booking mein **pin zaroori** hai: map par address search karo, live location lo, ya pin ko drag karo. Bina pin ke booking nahi banti (server bhi mana karta hai). Pin India ke andar hona chahiye.
- Worker ko **payment ke baad** hi address aur pin dikhta hai: chhota map, "Open the pin in Google Maps" aur "Directions".
- **Kisi aur ke liye booking:** "Someone else" chuno, us jagah ka address + pin, aur us vyakti ka naam aur 10 digit number do. Worker ko wahi naam/number dikhta hai (call/WhatsApp wahin jaata hai). Customer ka apna number worker ko nahi jaata.
- Map aur address search OpenStreetMap ke free services se chalte hain (Leaflet + Nominatim). Free policy: halka istemaal. Bahut zyada traffic aaye to paid map/geocoding service lagani hogi.

### 15.4 Razorpay: booking ke alawa recharge, Pro, job post bhi
- Pehle sirf booking asli Razorpay se chalti thi, baaki teen demo thay. Ab teeno asli hain. Server khud rate tay karta hai, screen ka amount nahi maanta.
- Razorpay keys ho aur paisa verify na ho (galat signature, adha payment, dusre ka order, dobara use) to server kuch nahi deta. Ek order sirf ek baar chalta hai.
- **UPI popup mein nahi dikh raha?** Razorpay popup wahi tarike dikhata hai jo aapke Razorpay account mein **on** hain. Dashboard > Settings (Configuration) > Payment Methods mein UPI on karo (Test Mode mein bhi). UPI popup mein ab sabse upar rakha gaya hai, par account mein on na ho to nahi dikhega. Test UPI ID: `success@razorpay` (fail ke liye `failure@razorpay`).
- Agar customer paise de kar browser band kar de to booking ko webhook sambhal leta hai. Recharge/Pro/job post ke liye abhi aisa webhook nahi hai: Razorpay dashboard mein capture hua par credit na mila ho to admin se haath se dekhna padega.

### 15.5 Complaint, refund aur worker ko visit charge
- Customer ko "Awaiting confirmation" par "Report a problem" milta hai. Ye complaint ab **Admin > Complaints** tab mein aati hai (badge ke saath) aur Overview mein bhi card dikhta hai. Pehle ye Bookings page ke bilkul neeche chhupi thi.
- Admin ke paas teen faisle hain:
  1. **Refund customer fully:** customer ko poora paisa wapas, worker ko kuch nahi.
  2. **Work is fine, pay worker:** worker ko visit charge wallet mein.
  3. **Split:** dono rupaye khud chuno (jaise platform charge refund aur visit charge worker ko). Worker ko visit charge se zyada nahi, aur dono milake customer ke diye paise se zyada nahi. Karan likhna zaroori hai.
- Faisle ke baad customer aur worker dono ko alert jaata hai.
- Complaint aane par staff ko alert tabhi jaata hai jab staff ka Google email wahi ho jisse wo app mein normal user ki tarah bhi login hai (aur push on ho). Warna Complaints tab dekhna padega. Email/WhatsApp alert abhi nahi hai.

### 15.6 Worker ka withdrawal
- Worker wallet se UPI ID daal kar withdrawal maangta hai (kam se kam ₹300, fee + GST kat ke). Wallet usi waqt ghat jata hai, rejected ho to wapas.
- **Bina RazorpayX:** admin khud UPI/bank se bhejta hai aur "I paid it" mein UTR likhta hai (pehle jaisa).
- **RazorpayX ke saath (asli Razorpay payout):** RazorpayX alag product hai, uska account activate karna padta hai (KYC aur account mein balance chahiye). Activate hone ke baad: `RAZORPAYX_ACCOUNT_NUMBER` Render mein daalo. Admin ke withdrawal screen par "Send via RazorpayX" button aata hai: worker ka net amount UPI par jaata hai. Statuses: Waiting for approval, Being sent to your UPI, Paid.
- RazorpayX dashboard mein webhook banao (URL wahi `https://sabkaam-api.onrender.com/webhooks/razorpay`, secret wahi `RAZORPAY_WEBHOOK_SECRET`) aur events `payout.processed`, `payout.rejected`, `payout.reversed` (aur `payout.failed` agar ho) chuno. Bank ka nateeja isi se aata hai.
- Bhej nahi paya to withdrawal "Requested" par wapas aa jata hai, wallet ghata hi rehta hai, admin dobara bhej sakta hai ya haath se paid/reject kar sakta hai. Do baar "Send" dabane par paisa do baar nahi jaata.

### 15.7 Notification: popup aur phone
- App khula ho to nayi notification ab **screen par popup** (toast) ki tarah aati hai, sirf dot nahi. Purani notifications dobara nahi aati. Settings mein alerts off ho to popup nahi.
- **Phone mein install:** Android Chrome mein "Add to Home screen / Install app", iPhone Safari mein Share > Add to Home Screen. Phir app mein Notifications ON karo.
- Install aur ON karne ke baad **app band ho tab bhi** phone par push aata hai (Web Push). Zaroori: VAPID keys backend mein lagi hon (live-check mein "browser push ON"). iPhone par iOS 16.4 ya naya, aur app home screen se khuli ho. Android par battery saver app ko rok sakta hai.
- SMS/WhatsApp abhi band hain (DLT/template chahiye).

### 15.8 Jo maine asli duniya mein test nahi kiya
Backend ke 144 aur frontend ke 125 tests pass hain, lekin ye sab **nakli Razorpay/RazorpayX** ke saath hain. Asli test aapko karna hai:
- Test card/UPI se booking, recharge, Pro, job post ka payment. Razorpay Dashboard mein payment dikhe, aur worker ko credit mile.
- Complaint > admin decision > customer ko refund Razorpay dashboard mein dikhe.
- Map: phone par pin lagana, search, live location, aur worker ko map/directions dikhna (maine map asli browser mein nahi dekha, sirf code test kiya).
- Kisi aur ke liye booking aur worker ko sahi naam/number dikhna.
- RazorpayX payout (jab account activate ho).

---

## 16. Round 3: kya badla (payment ka bug, visit charge, privacy, UI)

### 16.1 Payment ho gaya aur refund bhi ho gaya: bug mil gaya aur theek kiya
Sabse pehle isko dekha. Razorpay paisa lete hi **do jagah se** booking ko bolta hai: browser (customer ka payment-ho-gaya jawab) aur webhook (Razorpay ka server). Dono lagbhag ek hi second mein aate hain. Purane code mein ye galtiyan thi:
1. Dono ek saath aate to ek ka confirm fail ho jata aur webhook use "bhatka hua payment" maan kar **turant refund** kar deta. Yani paisa bhi gaya aur refund bhi.
2. Booking agle step par (worker ne code verify kar diya) pahunch chuki ho to late webhook ko bhi "bhatka hua" maan liya jata tha, refund.
3. Webhook ke do events (`payment.captured` aur `order.paid`) ek hi payment par do refund bana dete the.
4. Customer bank ke page par OTP daal raha ho aur 10 minute ka payment time beech mein khatam ho jaye, to paisa kat kar booking expire.
5. Webhook pehle confirm kar de aur browser ka jawab baad mein aaye (aur booking aage badh chuki ho), to customer ko **galat error** dikhta tha, jabki payment sahi tha.

Ab: payment jo bhi booking par pehle se laga hai use kabhi refund nahi karte; do events par ek hi refund; payment window ke baad bhi **3 minute ki grace** agar customer ne bank ka page khol rakha tha; bahut late aaya paisa turant refund hota hai aur customer ko saaf likha jata hai ("booking band ho chuki thi, paisa wapas aa raha hai"). 6 naye tests ye sab cases chalate hain.

### 16.2 Visit charge: ₹100 se ₹500, platform nikalta hai (worker ko kuch nahi daalna)
Worker ko kuch likhne ki zaroorat nahi. Har booking par visit charge is tarah banta hai:

| Hissa | Kitna |
|---|---|
| Base | ₹100 sabke liye |
| Doori (customer ke pin se worker ke area tak) | 3 km tak kuch nahi, uske baad har km ₹7 (25 km tak ginti). Doori na pata ho to ₹20 |
| Anubhav (jobs done) | Naye worker ko kuch nahi. Purane ko jobs ke hisab se ₹60 tak (log scale: 100 jobs par poora ₹60) |
| Rating | 4.2 se upar jaate hi ₹60 tak. Kam reviews ho to rating dabi rehti hai (1 review ka zyada asar nahi). Naye worker ko kuch nahi |
| Reliability | Anubhav aur rating wale extras ko success rate se guna karte hain. Success rate = jobs done ÷ (jobs done + failed jobs). 95% ya zyada: kuch nahi kata. 70% ya kam: extras zero. 5 se kam jobs par koi faisla nahi |

Total ₹10 ke step mein round hota hai aur hamesha ₹100 se ₹500 ke beech. Naya worker pehli kuch visit (admin setting `newWorkerVisits`) free karta hai.
**Failed job kise maante hain:** (1) worker ne request ka jawab hi nahi diya aur woh expire ho gayi, (2) complaint ka faisla customer ke haq mein (full refund) hua. Customer ka paisa na dene se booking expire hone ko worker ki galti nahi maante. Complaint worker ke haq mein jaaye to kuch nahi ginta.
Worker chahe to apna fixed amount ₹100 se ₹500 ke beech daal sakta hai (khali chhode to automatic). Pehle ₹0 se ₹2000 tak chal sakta tha, ab nahi.

### 16.3 "Start from" aur price tiers
Worker form mein **Other prices** (optional) jod sakta hai: jaise "20 se 50 log" ₹10,000, "50 se 100 log" ₹3,000. Card par ek hi **Start from ₹X** dikhta hai: base price aur sab tiers mein sabse kam. Worker ke profile par saari prices ki list dikhti hai.

### 16.4 Complaint, "customer ghar par nahi tha", aur cancel
- **Cancel:** customer visit se **1 ghanta pehle tak** hi cancel kar sakta hai. Uske baad, ya worker ke "I have left" dabate hi, button gayab ho jata hai aur likha aata hai kyun. Urgent booking mein accept ke 10 minute ke baad cancel band. Server bhi yahi rule lagata hai.
- **Customer ghar par nahi:** worker "I have left" dabane ke baad address par pahunch kar **"I reached but the customer is not at home"** dabata hai (booked time se 30 minute pehle se). Booking support ke paas **Complaints** mein jati hai (worker ki taraf se label ke saath, customer ka phone number dikhta hai taaki team call kare). Customer ko alert jata hai ki team call karegi.
  - Customer maan le (not home): **"Customer confirmed not home: pay worker"** dabao, worker ko visit charge.
  - Customer kahe ghar par tha: **"Customer was home: refund"**, customer ko poora paisa.

### 16.5 Privacy aur contact
- **SMS option hata diya** (chat hai). Call aur WhatsApp **payment ke baad** hi chalte hain. Payment se pehle dono dikhte hain par dhundhle, "unlocks after you pay" ke saath. Jis channel ko worker ne on nahi kiya woh bhi dhundhla.
- **Instagram aur Facebook** hamesha dikhte hain (worker ka purana kaam dekhne ke liye): handle ho to link khulta hai, na ho to dhundhla button. Pehle server inhe pehle hi hata deta tha, wo bug tha.
- Payment se pehle chat mein customer sirf taiyaar (template) message bhej sakta hai, apna likha nahi. Ye pehle se tha, check kar liya.
- Worker ki **exact location customer ko kahin nahi bheji jati**. Customer ko sirf worker ka area/city aur "kitni door" ka andaza dikhta hai.

### 16.6 Notification
- Visit code wali notification mein code ab **4 bade boxes** mein dikhta hai (popup aur notifications list dono mein).
- Login ke kuch second baad ek baar "Turn on alerts" ka sawal aata hai (phone par alerts, app band hone par bhi).

### 16.7 Launch offer, prices
- Launch prices ke saath upar kati hui **purani (list) price** aur "Launch offer · X% off" dikhta hai (Admin > Settings mein list prices badal sakte ho).
- Naye prices: 5 customer pack **₹99** (list ₹149), Pro 7 din **₹99** (list ₹149), Pro 30 din **₹199** (list ₹299), job plans **₹199 / ₹499 / ₹999** (list ₹299 / ₹799 / ₹1499), platform charge **₹59** (list ₹99). Sab 99 par khatam hote hain (platform charge ke alawa). Prices GST se pehle ki hain, GST checkout par alag dikhta hai.

### 16.8 Review, map, admin
- Worker ke reviews ab **3 3 karke** dikhte hain, "Show 3 more" se agle 3.
- Booking ka map pin ab **beech mein fix** hai: map ko hilate ho, pin wahi rehta hai, us jagah ka address neeche dikhta hai. Address search aur live location bhi chalte hain.
- Admin mein live site par "Reset demo data" button nahi dikhta.

### 16.9 (purani list, ab 17 dekho) Abhi baaki tha
Ye sab abhi nahi hua. Isme se kaunsa pehle chahiye batao:
1. **Login popup** (naye screen ki jagah) aur **Google login par naam "SaaraKaam"**: naam ka hissa **Firebase console ka setting** hai (Authentication > Settings > Public-facing name, aur Google Cloud > OAuth consent screen > App name). Code se nahi badalta. Images zip mein jodna alag kaam hai.
2. **Mobile UI** poori tarah app jaisa (bottom bar, bade tap area), aur installed app mein rendering theek karna.
3. **3 worker ko ek saath request** par pehle accept karne wale ko booking, baaki do ko turant batana. (Pehle accept karne wale ko booking dene ka logic pehle se hai. Baaki workers ko "pick another within 25 sec" wala nayi screen aur SMS nahi bana. SMS ke liye DLT chahiye, app mein alert jata hai.)
4. **Accept hone ka waqt**: algorithm pehle se hai (worker ke aam jawab ke 2.5 guna, 10 se 30 minute ke beech). Customer ke liye 10 minute se kam rakhna ho to batao.
5. **UPI ka QR / app chunna** Razorpay ke popup ka hissa hai. Live mode mein QR aata hai (test mode mein QR nahi). Dashboard mein UPI on rakho. Hamari taraf se popup mein UPI sabse upar rakha hai.
6. **"Aur algorithms"**: jahan jahan ab algorithm hai: worker ranking (doori, rating, response), visit charge, accept window, complaint scoring (failed jobs). Aage: worker ki "no-show" pehchan, sasti/mehngi booking par fraud check, demand ke hisab se peak-time charge. Batao kaunsa chahiye.

---

## 17. Round 4: images, 3 workers ek saath, fraud check, phone UI

### 17.1 Images ab code mein judi hain
Zip mein `frontend/public/img/` ki images pehle kisi screen par lagi hi nahi thi (sirf trades ki). Ab:

| Image | Kahan dikhti hai |
|---|---|
| `hero-banner` | Home ka bada banner (CSS purani, na-maujood `hero-home.webp` dhoondh rahi thi, theek kiya) |
| `family-welcome` | Welcome / login page |
| `notifications` | Khali notifications |
| `schedule-service` | Khali bookings / activity |
| `secure-payments` | Checkout khali |
| `booking-confirmed` | Booking confirm hone par booking page |
| `booking-verified` | Visit code verify hone ke baad / kaam chalu |
| `rate-review` | Kaam khatam, rating baaki |
| `quick-payout` | Worker ka wallet |
| `worker-profile`, `worker-handshake` | Worker setup aur dashboard ke khali screen |
| `shop-owner-counter` | Business page |
| `shop-owner-tablet`, `shop-front-hiring` | Business ke job post / sign-in screen |
| `jobs/*` (6) | Job card par category ke hisab se (delivery, security, kitchen, event, office, store). Category match na ho to koi image nahi, galat image kabhi nahi |

Image na mile to wo jagah khali rehti hai, page nahi tootta. Naya image jodna ho to `frontend/public/img/<naam>.webp` rakho aur `frontend/src/components/illustration.tsx` ki list mein naam jodo.

### 17.2 3 workers ko ek saath request: pehle accept karne wala jeete (train ticket jaisa)
- Customer 3 workers chun kar ek hi request bhejta hai.
- **Pehla accept karne wale ko booking milti hai.** Baaki do ki request turant band ho jati hai (customer ke saamne sirf ek booking rehti hai).
- **Do ya teen worker ek hi pal par Accept dabayein** to bhi sirf ek jeetta hai (database transaction ek-ek karke chalata hai, jaise train ki ek hi seat). Doosre ko seedha jawab: "Another worker was faster", error code 409. 3 worker ek saath dabane wala test hai.
- **Haarne wale workers ko:** turant alert ("Another worker was faster... answer another request in the next 25 seconds") aur unki screen par **25 second ka countdown wala card**, jisme baaki khuli requests ke "Open" button hain. 25 second baad card hat jata hai.
- SMS nahi (aapke kehne par). Alert app ke andar aur phone push se jata hai.

### 17.3 Sasti / mehngi booking par fraud check (algorithm)
Har nayi booking par server ek score banata hai (0 se 100). Ye kabhi akela faisla nahi leta: sirf team ko batata hai, aur sabse upar wale score par worker ka visit charge rok deta hai jab tak team dekh na le.

| Signal | Score |
|---|---|
| Fixed price booking jo us kaam ki aam price se bahut kam (aam price ke 40% se neeche) | +30 |
| Aam price ke upper range ke 2 guna se zyada | +30 |
| ₹1,00,000 se bada amount | +20 |
| Nayi account (1 din se kam) aur ₹20,000 ya zyada | +25 |
| 1 ghante mein 6 ya zyada bookings (ya 10 minute mein 3) | +30 / +20 |
| 4 ya zyada bookings unpaid (bina payment expire/pending) | +15 |
| Is hafte 3 ya zyada cancel | +15 |
| Wahi phone number doosre account par bhi (1 / 3 ya zyada) | +20 / +35 |
| Customer ka number worker ka apna number | +70, aur booking **band** ("You cannot book your own profile") |

Level: **35 se** medium (team ko alert), **70 se** high (alert + visit charge hold). "Aam price" us trade ke job sizes ki table se aati hai (`sizesOf`), isliye har kaam ki apni sasti/mehngi hoti hai. Visit wali bookings par job price nahi hota, isliye price check nahi lagta.
- **Team ko:** Complaints page par upar "Flagged by the fraud check" section, saare karan likhe hue, badge mein ginti, aur alert.
- **Customer aur worker ko ye kabhi dikhta nahi.**
- **High risk par:** kaam khatam hone par visit charge wallet mein nahi jata ("short check" ka message). Team "Looks fine, clear it" dabaye to usi pal wallet mein aa jata hai, ek hi baar. Team complaint "release" kare to hold apne aap hat jata hai.
- Thresholds aur weights `backend/src/domain/risk.ts` mein hain. 8 tests hain. Shuru mein ye andaze hain: kuch galat flag aaye to unhe `RISK_MEDIUM` / `RISK_HIGH` aur weights se badal sakte ho.

### 17.4 Phone par app jaisa UI
Maine ye badla (asli phone par dekha nahi, sirf code aur build check hue):
- **Location header se gayab ho jati thi** phone par (CSS use chhupa deti thi). Ab chhoti hokar dikhti hai.
- Screen ke upar/neeche ke safe area (notch, home bar) ab sahi se lagte hain (`viewport-fit=cover`), header status bar ke neeche aata hai.
- Dialog ab phone par **neeche se slide hone wali sheet** ki tarah khulte hain.
- Input 16px (iPhone zoom nahi karega), buttons ki tap-jagah 44px, bottom bar mein bade tap area, pull-to-bounce band, hero ki fixed background (phone par jhatka deti thi) hata di.
- Install karne par app standalone chalti hai (manifest pehle se tha).
**Dhyan:** phone par ek baar poora chala kar dekho (Android Chrome aur iPhone Safari dono). Kuch aadha-adhura dikhe to screenshot bhejo, main wahi theek kar dunga.

### 17.5 Ab bhi baaki
1. **Login popup** (naye screen ki jagah) aur Google login par naam "SaaraKaam" (naam Firebase / Google Cloud ka setting hai, code ka nahi).
2. UPI ka QR / app chunna (Razorpay popup ka hissa, live mode mein).
3. Mobile UI ka aur gehra kaam (har page ko ek ek karke phone par dekh kar). Pehle phone par dekho, jo bura lage uski list bhejo.

