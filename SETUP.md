# SaaraKaam — Install aur Setup (step by step)

## 0. Pehle ye install karo (ek baar)
1. **Node.js 22 ya naya** — https://nodejs.org (LTS ya Current). Check: `node -v` (v22 se upar dikhna chahiye).
2. **VS Code** (optional) — https://code.visualstudio.com

## 1. Folder kholo
`sabkaam.zip` ko extract karo. Andar do folder hain: `frontend/` (website) aur `backend/` (server).
Terminal (Windows: PowerShell, Mac/Linux: Terminal) kholo aur folder me jao:
```
cd sabkaam
```

## 2. Sirf demo dekhna hai (server ke bina) — 2 minute
```
cd frontend
npm install
npx vite dev --host 127.0.0.1 --port 5173
```
Browser me kholo: http://127.0.0.1:5173 — sab kuch browser me chalta hai, koi account nahi banta.

## 3. Asli server ke saath chalana (test mode, Firebase ke bina)
Do terminal kholo.

**Terminal 1 — backend**
```
cd sabkaam/backend
npm install
```
`.env` file banao (copy karo):
- Mac/Linux: `cp .env.example .env`
- Windows PowerShell: `copy .env.example .env`

`.env` kholo aur ye likho:
```
PORT=8787
CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
STORE=memory
AUTH_PROVIDER=dev
ADMIN_PASSCODE=admin-pass-12345
ADMIN_EMAILS=boss@sab.in
PAYMENTS_MODE=demo
```
(`ADMIN_EMAILS` = Google email(s) of the owner(s) of the admin area. `ADMIN_PASSCODE` is only for testing.)
Phir chalao:
```
npm run dev
```
Check: http://127.0.0.1:8787/health pe `{"ok":true}` dikhna chahiye.
(STORE=memory me server band karne par data chala jata hai. Sirf testing ke liye.)

**Terminal 2 — frontend**
```
cd sabkaam/frontend
npm install
```
`.env` banao (`cp .env.example .env` / `copy .env.example .env`) aur ye rakho (Firebase wali lines khali chhodo):
```
VITE_API_URL=http://127.0.0.1:8787
```
```
npx vite dev --host 127.0.0.1 --port 5173
```
Kholo http://127.0.0.1:5173/welcome — email aur koi bhi password daalo (test mode), sign in ho jayega.
Admin: http://127.0.0.1:5173/admin — passcode `admin-pass-12345`.

## 4. Asli Firebase (Google login + Firestore) lagana
1. https://console.firebase.google.com → **Add project** (free Spark plan chalega).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable** (sirf Google on rakho). **Settings → Authorized domains** me `localhost` aur `127.0.0.1` rehne do, live site ka domain baad me jodna.
3. **Project settings (gear) → General → Your apps → Web (</>)** → app register karo. Jo config dikhe, usse `frontend/.env` me bharo:
```
VITE_API_URL=http://127.0.0.1:8787
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_APP_ID=...
```
4. **Build → Firestore Database → Create database** → production mode, apna region (Mumbai `asia-south1`).
5. **Project settings → Service accounts → Generate new private key** → JSON file download hogi. Uska poora content **ek hi line me** `backend/.env` me daalo:
```
STORE=firestore
AUTH_PROVIDER=firebase
FIREBASE_PROJECT_ID=<tumhara project id>
FIREBASE_SERVICE_ACCOUNT={"type":"service_account", ... poora JSON ek line me ...}
JWT_SECRET=<koi lamba random text, 40+ characters>
ADMIN_EMAILS=<aapka Google email, owner banega>
NODE_ENV=production
SENTRY_DSN=<optional, sentry.io se>
CORS_ORIGINS=http://127.0.0.1:5173,http://localhost:5173
```
Ye JSON file kisi ko mat bhejo, git/zip me mat daalo.
6. Rules aur indexes deploy karo (ek baar):
```
cd backend
npx firebase-tools login
npx firebase-tools use <tumhara project id>
npx firebase-tools deploy --only firestore
```
7. Backend dobara chalao (`npm run dev`) aur frontend bhi. Ab welcome page pe sirf **Continue with Google** dikhega.

## 4b. Staff login (admin)
`/staff` par apne Google account se sign in karo (wahi email jo `ADMIN_EMAILS` me hai). Team page se baaki staff ko role ke saath add karo. Production me passcode kaam nahi karta.

## 4c. Monitoring aur backup
Details README me hain: Sentry (`SENTRY_DSN`), uptime monitor (`/health`, `/ready`), roz ka backup (`cd backend && npm run backup`), aur Admin overview me free quota card.

## 5. Tests chalana
```
cd backend  && npm test
cd frontend && npx vitest run
```

## 6. Live site par daalna (jab taiyaar ho)
- Server ko bahar se chalane ke liye `HOST=0.0.0.0` set karo (default sirf local `127.0.0.1`).
- Backend ko Cloud Run / Render / Railway par deploy karo, env variables wahi daalo, aur `NODE_ENV=production` rakho (tab dev login aur kamzor secrets band ho jaate hain).
- Frontend: `cd frontend && npx vite build`, phir Vercel/Netlify/Cloudflare par deploy karo; `VITE_API_URL` me backend ka https address daalo.
- Backend ke `CORS_ORIGINS` me site ka address, aur Firebase Authorized domains me site ka domain jodo.

## Dikkat aaye to
- `npm install` fail: Node version dekho (`node -v`, 22+).
- Page khule par login nahi ho raha: `VITE_API_URL` sahi hai? backend chal raha hai? `.env` badalne ke baad frontend restart kiya?
- "CORS" error: backend `.env` ke `CORS_ORIGINS` me wahi address hona chahiye jo browser me dikh raha hai.
- Port busy: dusra port do (`--port 5180`) aur `CORS_ORIGINS` me bhi wahi likho.

## Real payments (Razorpay)
1. Make a Razorpay account. In Test mode copy the Key Id and Key Secret into `backend/.env` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. In Razorpay → Webhooks add `https://YOUR-API/webhooks/razorpay`, choose events `payment.captured`, `payment.failed`, `refund.processed`, set a secret and put it in `RAZORPAY_WEBHOOK_SECRET`.
3. Restart the server. The checkout now opens the real Razorpay window; the server checks the signature and asks Razorpay if the money was really captured. Test cards/UPI are in Razorpay's docs.
4. Before going live with real money, read `docs/LEGAL-INDIA.md` (holding the visit charge, GST, TDS).
5. Staff can run Admin → Payouts & accounts → "Run check" any time to find payments and bookings that disagree.

## Free phone alerts (browser push)
`cd backend && npx web-push generate-vapid-keys`, then put the two keys in `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`. People turn it on in Settings → Phone alerts.

## SMS / WhatsApp
Fill `SMS_*` (MSG91 + DLT template) and/or `WHATSAPP_*` (Cloud API with an approved template). People opt in from Settings; nothing is sent without it and a phone number.

## Load test
`cd backend && npm run loadtest -- 1000` pretends 1000 people use the app and prints speed per route and Firestore reads per person.

## Google sign-in popup: show "SaaraKaam" and the logo
The name and logo in the Google popup are not set in the website code. Set them here:
1. Firebase Console → Project settings → General → **Public-facing name**: `SaaraKaam`.
2. Google Cloud Console → APIs & Services → **OAuth consent screen** → App name `SaaraKaam`, upload the logo (120x120 PNG), add support email, save.
3. Firebase Console → Authentication → Settings → Authorized domains: add your real domain.
Until the OAuth consent screen is published, Google may show the project's auth domain; use a custom domain for `authDomain` later to hide the project id.
