# SaaraKaam: launch guide (Render + Cloudflare + R2 + Google Maps)

## 0. Pehle yeh karo: secret keys badlo (zaroori)

Aapke zip me `backend/service-account.json` (Firebase ki private key) thi aur wo **git history me bhi hai** (pehla commit "project"). Isliye us key ko leaked maano:

1. Google Cloud Console > IAM > Service Accounts > aapka `firebase-adminsdk` account > **Keys**. Purani key **Delete** karo. **Add key > JSON** se nayi banao.
2. Nayi key sirf Render ke env me daalo (`FIREBASE_SERVICE_ACCOUNT`, ek line ka JSON, ya TEAM-GUIDE ka tareeka). Kabhi git me mat daalo (`.gitignore` ab ise rokta hai).
3. `JWT_SECRET`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `VAPID_PRIVATE_KEY`, SMS/WhatsApp keys: agar kabhi chat, screenshot ya repo me gayi hon to badal do. (`JWT_SECRET` badalne se sab log dobara sign in karenge, theek hai.)
4. Repo private rakho. Agar kabhi public tha to history saaf karo (`git filter-repo --path backend/service-account.json --path frontend/.env --invert-paths`) ya naya repo banao.
5. Firebase web key (`AIza...`) public hoti hai, par Google Cloud > APIs & Services > Credentials me use **HTTP referrer** se apni website tak seemit karo.
6. Google Maps key alag banao: HTTP referrer = aapki website, API = sirf *Maps JavaScript API* + *Geocoding API*. Billing alert $5 par lagao.

## 1. Cloudflare R2 (photos aur voice, sirf yahi)

1. Cloudflare > R2 > Create bucket (jaise `sabkaam-media`).
2. Bucket > Settings > **Custom domain** (jaise `media.aapkadomain.in`) jodo. Yeh public address hai.
3. R2 > Manage API tokens > **Object Read & Write**, sirf isi bucket ke liye. `Access Key ID` aur `Secret` copy karo.
4. Render env me daalo: `R2_ACCOUNT_ID` (Cloudflare dashboard ke right side me), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE=https://media.aapkadomain.in`.
5. Deploy ke baad `https://aapka-backend/uploads/config` kholo: `{"enabled":true,...}` aana chahiye.

Kaise chalta hai: phone photo ko chhota (~100 KB) karke server ko bhejta hai, server type, size aur asli file check karke R2 me `u/<user>/...` folder me rakhta hai. Worker sirf apni hi file ka link profile me laga sakta hai. Purani/delete ki hui photo R2 se hat jaati hai.

Niyam (server pe lagte hain): profile photo compulsory, kaam ki photos 5 (Pro ko 10), Instagram/Facebook sirf Pro ko. Admin bina photo wale worker ko approve nahi kar sakta.

## 2. Google Maps
Frontend env (Cloudflare build variables): `VITE_GOOGLE_MAPS_API_KEY`. Map sirf tab load hota hai jab koi pin chunta hai (har load ka paisa lagta hai). Key na ho to map nahi dikhta, par address likhna chalta hai.

## 3. Demo band, asli data
- Backend: `NODE_ENV=production`, `AUTH_PROVIDER=firebase`, `STORE=firestore`, `SEED_SAMPLE` mat do. Nakli workers apne aap hat jaate hain.
- Frontend: `VITE_API_URL` zaroor set ho. Tab "demo" wali cheezein (demo notice, Simulate, Reset demo data, sample reviews, demo profile tag) nahi dikhti.
- Agar aapke live Firestore me pehle se nakli jobs/workers hain: Firebase console > Firestore me `listings` me `source: "seed"` wale aur nakli `workers` delete karo.

## 4. Free limits me chalne ke liye (pehle 2 mahine)
| Cheez | Free limit | Aapka use / kya karna hai |
|---|---|---|
| Render free | 750 ghante/mahina, 512 MB, sust CPU | UptimeRobot **har 5 minute** `/health` ping kare (free plan ka minimum). Sote hue server ka pehla request 30-60 sec le sakta hai. |
| Firestore (Spark) | 50k reads, 20k writes din me | Server caching se bahut kam reads lagte hain. `GET /admin/...` har 30 sec; settings 2 min cache. Console > Usage dekhte raho. 35k reads par alert lagao. |
| R2 | 10 GB, 1M writes, 10M reads mahina | 1 photo ~100 KB, to 10 GB = ~1 lakh photos. Bandwidth (egress) free hai. |
| Cloudflare Workers (frontend) | 100k requests/din, **10 ms CPU/request** | Site SSR hai, isliye har page ek request. Agar error 1102 aaye ya limit paas ho, Workers Paid ($5/mahina) le lo. Static files (js/css/img) is limit me nahi aati. |
| Google Maps | Har product par mahine ke kuch hazaar calls free (Google ki pricing page par check karo, ye badalta rehta hai) | Map sirf pin chunte waqt load hota hai. Billing budget alert zaroor lagao. |

Speed ke liye jo ab laga hai: images lazy-load, photo upload se pehle chhoti, R2 files 1 saal cache, build files 1 saal cache (`public/_headers`), public lists par `ETag` + short cache, busy booking me 3 sec polling, baaki 8 sec, tab chhupa ho to polling band.

## 5. Launch se pehle checklist
- [ ] Section 0 poora (keys badli).
- [ ] Render env: `CORS_ORIGINS` = sirf aapki website. `ADMIN_EMAILS` = aapki Google email. `npm run live-check` (backend folder) sab OK.
- [ ] `/health` browser me OK, UptimeRobot monitor ON (5 min).
- [ ] Ek poora test: naya Google account se sign up > worker banao (photo ke saath) > admin se approve > dusre account se book > worker accept > payment > visit code > complete > review > cancel/refund.
- [ ] Payment ka faisla: Razorpay **test mode** me checkout par "TEST MODE" dikhta hai. Asli customers ke liye ya to Razorpay KYC karke live keys lagao, ya pehle hafte "free beta" rakho (platform charge 0, aur customers ko batao).
- [ ] Notification: ek phone par site "Install" karke push allow karo, booking karke alert aata hai ya nahi dekho. iPhone par push sirf installed app me chalta hai. SMS/WhatsApp ke liye DLT template chahiye, to launch par in-app + push par bharosa rakho.
- [ ] Admin account se alert aate hain (report, ID check, withdrawal): admin email se bhi ek normal sign in karo aur push allow karo.
- [ ] Terms, Privacy, Refund page me aapka asli business naam, address, support email/phone.
- [ ] Support email/phone chalu aur koi roz dekhne wala.
- [ ] Firestore backup: `backend/src/backup.ts` ka tareeka TEAM-GUIDE me dekho, hafte me ek baar export.
