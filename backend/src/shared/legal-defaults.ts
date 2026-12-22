// Starting text for the legal pages. DRAFTS: have a lawyer read and adapt them before launch.
// Staff edit them in Admin → Legal & careers. {{placeholders}} are filled from Admin → Settings → Company details.
// Version 3 adds urgent hours, night jobs, SOS and Aadhaar masking. Pages a team member edited before that are replaced by it.
export type PageDoc = {
  id: string;
  title: string;
  body: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
};

const P = (id: string, title: string, body: string): Omit<PageDoc, "updatedAt" | "updatedBy"> => ({
  id,
  title,
  body: body.trim(),
  version: 3,
});

export const DEFAULT_PAGES: Omit<PageDoc, "updatedAt" | "updatedBy">[] = [
  P(
    "terms",
    "Terms & Conditions",
    `
## 1. Who we are
**Last updated: 22 December 2026**

{{companyName}} ("SaaraKaam", "we") runs a website and app where customers book local service workers (plumber, electrician, carpenter, painter, photographer, cleaner and similar). Our address: {{companyAddress}}. By using SaaraKaam you accept these terms, the Refund & Cancellation Policy, the Privacy Policy and the Rules & Regulations.

## 2. We are a marketplace
SaaraKaam connects customers with independent workers. Workers set their own work price, time and method. We do not do the work, we do not guarantee its quality, and we are not a party to the agreement between a customer and a worker. We do our best to keep people safe (ID checks, visit code, reviews, reports), but you must use your own judgement.

## 3. Your account
Customers and workers must be at least 18 years old. A worker gives a date of birth, a government ID, the name printed on it (which must match the account name) and a live selfie. You choose the ID. Aadhaar is optional: PAN, Voter ID, Driving Licence or Passport can be used instead. For Aadhaar we take only the last 4 digits and a masked front-side photo, never the full number. For other IDs we take the ID number and a photo. Our team checks these and may call you. Once the ID is on file, the worker cannot change it or the account name; to change either, contact support. Under-18 registrations are not eligible. You sign in with Google or email. Give true details and keep them up to date. One person, one account. You are responsible for what happens under your account. Tell us at once if someone else uses it.

## 3A. Google Maps
SaaraKaam includes Google Maps features and content for map display and place search. Your use of Google Maps features and content is subject to the current [Google Maps/Google Earth Additional Terms of Service](https://maps.google.com/help/terms_maps/) and [Google Privacy Policy](https://policies.google.com/privacy). Google Geocoding results are used only to pan the Google Map and are not copied, exported or stored by SaaraKaam. Search results from Google Geocoding are used only to move the map; SaaraKaam does not save their returned address, area, city or coordinates. A device GPS location or map pin you explicitly place or confirm may be used for nearby matching and bookings. Do not use Google Maps features if you do not agree to Google's terms.

## 4. Booking a worker (customers)
1. You send a request to a worker with the work, date, time and address.
2. The worker accepts or declines within the time shown on the request, which is never more than 10 minutes. Nothing is charged until the worker accepts. For an **urgent booking** your request goes to up to three suitable workers at once, and to more workers if none accepts in time. The first worker who accepts gets the job and you see only that worker. The others are not told anything about you and nothing is charged for them.
3. After the worker accepts, you pay within the time shown. You pay two things: the **visit charge** (held safely and released to the worker after the job is finished) and a **platform charge** (our service fee). Both are shown before you pay.
4. When the worker arrives, you give the 4-digit **visit code**. This confirms the visit happened.
5. The **visit charge is a separate fee for the worker’s visit and initial assessment**. It is between **₹50 and ₹200**, set by SaaraKaam from the worker’s experience, rating and reliability, and shown before you pay. Distance does not affect this charge; it is used only to match and rank nearby workers. New workers receive up to 3 visit-charge-free arrivals. Each is counted once when the customer shares the visit code and the worker enters it; work completion is not required. Declined or cancelled bookings, no-shows and customer-not-at-home reports do not consume a free visit. It is not free labour and is not included in, deducted from, adjusted against, or merged with the final work/service payment.
6. The **work price** is agreed with the worker separately and paid to the worker directly (cash or UPI). SaaraKaam takes no commission on the work price and does not collect it. The visit charge remains separate from the final service bill.
7. After the work, tap **Confirm** if it is fine. If you do nothing, the job is accepted automatically **3 hours** after the worker marks the work done, and the visit charge goes to the worker. If something went wrong, report a problem within those 3 hours instead. Rating the worker is separate and optional: it neither releases nor holds the visit charge, and you can rate after the job is complete.
The platform charge is not refunded, except in the cases in the Refund & Cancellation Policy.

## 5. Workers
- **Profile.** A clear profile photo is compulsory. The green "ID verified" tick means our team checked the ID details and photo that the worker sent. It is not a police or background check, and it is not verification by UIDAI or any government authority. Do not use someone else's photo or identity.
- **Plan customer credits.** Your first customer lead is free; after that you need a plan to take more customers. A plan customer is used when you enter the customer's visit code. This is separate from the first 3 visit-charge-free arrivals described above.
- **Plans.** Basic ₹129: 3 customers, 5 work photos. Pro ₹199: 5 customers, Instagram and Facebook on your profile, 10 work photos, Pro badge, a lift in the list, priority support. Premium ₹499: 10 customers, Premium tag, a place among the first 3 workers shown, priority for booking requests, special support, Instagram and Facebook, 10 work photos. The perks of a plan last until its customers are used. A higher plan can be added or upgraded; a lower plan cannot be bought while a higher one is running, and the plan that is running is shown as your current plan. You can still receive urgent requests with no customers left; the count never goes below zero. A plan cannot be refunded once any of its customers has been used.
- **Wallet.** The visit charge of a finished job is added to your wallet after the customer confirms it, or automatically 3 hours after you mark the work done if no problem is reported. You can withdraw when the balance reaches the minimum shown. The payout fee is shown before you confirm and deducted once from the withdrawal amount; the remaining amount is sent to your own UPI ID. Money is sent to the UPI ID you enter, which must be your own. Small withdrawals to a UPI ID we have already paid you on are sent automatically; a new UPI ID or a larger amount is checked by our team first. We may check, delay or refuse a payout if something looks wrong.
- **Urgent jobs.** From 5 AM to 10 PM urgent requests go to workers who are within their working time. From 10 PM to 1 AM they go only to electricians and plumbers whose working time includes that hour, with a verified ID, at least 10 completed jobs, a rating of 4 or more, no missed bookings and night jobs switched on. There are no urgent requests from 1 AM to 5 AM. All times are India time. A customer needs a 10-digit mobile number for a night booking; we do not verify it by OTP.
- **Arrive on time.** If you have not entered the visit code within one hour after the booked time (for urgent bookings: within two hours after the customer pays), the booking is cancelled automatically, the customer gets a full refund including the platform charge, you lose one customer, and a missed booking is added to your record. Three missed bookings pause your profile for review. If you report that nobody was at home and the team finds the customer was home, it counts as a missed booking too. Message the customer in chat if you will be late.

## 6. Repeat Booking Perks
Visit Code Safety and the Service Guarantee are available only when you book through the SaaraKaam app or website. If you contact or hire a worker directly outside the SaaraKaam app or website, SaaraKaam is not responsible or liable for that service, and Visit Code Safety and the Service Guarantee do not apply.

## 7. Chat and contact details
Before a booking, you can talk to a worker only with ready-made messages. When a booking is made, normal typing opens. When the booking is completed, declined, cancelled or in dispute, typing closes again and only ready-made messages remain. Phone numbers and social links are shared only as the app allows. Do not try to take the booking or payment off SaaraKaam.

## 7A. SOS
During an active booking, the customer and the worker have an SOS button. It sends your name, phone, the booking details and, if you allow it, your location to the SaaraKaam team. It also shows the team the other person’s name and phone. Location is updated only while the page stays open and your phone allows it. **SOS is not an emergency service. We cannot promise that someone will see it at once. In danger, call 112 first.** Do not raise false alarms.

## 8. Payments
Online payments are processed by our payment partner (Razorpay). We do not store card or UPI details. If a payment fails or is charged twice, the extra amount is returned.

## 9. What you upload
Photos, voice introductions and messages you add stay yours. You allow us to store and show them as the app is meant to (for example your photo on your profile). Do not upload anything illegal, offensive, false or that belongs to someone else. We may remove content that breaks these terms.

## 10. Not allowed
Cheating, fake accounts, fake reviews, abuse, harassment, sharing contact details to take a booking or payment outside SaaraKaam, using the service for anything illegal, trying to break or overload the service, or collecting other people's data.

## 11. Suspension
We may warn, limit, pause or close an account, or remove content, if these terms are broken, if there are repeated complaints or missed bookings, or to keep people safe. You can close your account any time from Settings.

## 12. Our responsibility
We provide the service "as is". To the extent the law allows, we are not responsible for the work, behaviour, injury or loss caused by a worker or customer, or for delays outside our control. Our total liability to you for any one booking or purchase is limited to the amount you paid us for it.

## 13. Changes
We may change these terms. We will show the new version and ask you to accept it again when the change is important. Using SaaraKaam after that means you accept it.

## 14. Law and contact
Indian law applies. Courts at {{jurisdiction}} have jurisdiction. Questions or complaints: {{grievanceName}}, {{grievanceEmail}}, {{grievancePhone}}.
`,
  ),
  P(
    "privacy",
    "Privacy Policy",
    `
## 1. What this covers
**Last updated: 22 December 2026**

{{companyName}} ("SaaraKaam", "we") respects your privacy. This policy explains what we collect, why, who sees it, and your choices. It follows Indian law, including the Digital Personal Data Protection Act, 2023.

## 2. What we collect
- **Account:** name, email and profile picture from Google sign-in (or the email you register with); phone number if you add it.
- **Location:** coordinates from your device GPS only after you grant the browser location permission or press “Use my live location”, or from a map pin you explicitly place or confirm; city and area text you type or confirm; and the exact booking address you enter. Google Geocoding search results are used only to move the Google map. We do not save Geocoding-returned formatted addresses, address components, area/city text or coordinates.
- **Workers:** date of birth, profile photo, work photos, voice introduction, trade, prices, working time, service areas, night-job choice, and ID details (see 2A).
- **SOS:** if you press SOS, your name, phone, booking details and the location your device gives while you share it.
- **Bookings and payments:** bookings, amounts, payment and refund records, withdrawal requests and the UPI ID you give. We do not store full card or UPI credentials. Our payment partner does.
- **Messages and reports:** chat, reports and support requests.
- **Device and usage:** basic technical data, notification settings and security logs.

## 2A. ID check: Aadhaar, other IDs and live selfie
We use these only to check a worker’s identity, and only with the worker’s consent.
- **Aadhaar is optional.** You may use PAN, Voter ID, Driving Licence or Passport instead. For those we keep the ID number and photo.
- **What we take from Aadhaar:** only the **last 4 digits** and a **masked front-side photo**. We do not ask for, receive or store the full Aadhaar number.
- **Masking happens on your own phone or computer, before upload.** The first 8 digits are covered. The app also tries to cover the QR code, barcode, VID and enrolment number. The original photo is not sent to our server.
- **Check before you send.** Automatic masking can miss blurred, tilted or small items. You see the result first and must cover anything still visible. If you find that something was left uncovered, write to us and we will delete that photo.
- **Live selfie:** taken with your front camera. Our team compares it with your ID. It is not shown to customers or on your profile.
- Masked photos, ID details and selfies are stored encrypted, opened only by authorised verification staff, and access is recorded. We do not use them for advertising and do not sell them.
- We do not connect to UIDAI, and our ID tick is not Aadhaar authentication.
- You can withdraw consent by writing to us or deleting your account. Without an ID check you may not get the ID tick or features that need it.

## 3. Why we use it
To run bookings, use approximate distance for nearby-worker matching and ranking (not visit-charge calculation), take payments and refunds, send alerts, keep the service safe (fraud checks, ID checks, reviews, reports), give support, meet legal duties, and improve the service.

## 3A. Website translation
When you choose a language other than English, SaaraKaam uses the GTranslate website translation widget to machine-translate visible page text. GTranslate and the translation service provider it uses may process that text and related technical information to provide the feature. The widget may store a googtrans cookie in your browser to remember your language choice. Translation is provided for convenience only; the English version is official and automated translations may contain errors. You can return to English using the Language selector.

## 4. Who sees what
- A worker sees the customer's phone and exact address only after accepting and (where the app says so) after payment. A customer sees a worker's phone only as the worker allows after a booking.
- Your profile photo, work photos, voice introduction, name, trade, prices and reviews are public on the worker's page. Instagram and Facebook links show only for Pro and Premium plans.
- Your account and verification details are used only as described in this policy and are not shown to other customers or workers.
- The last 4 Aadhaar digits and masked Aadhaar photo, or other government ID details, are seen only by authorised verification staff, never by customers or other workers.
- SOS alerts and location are seen by the SaaraKaam team, not by the other person on the booking. We may share them with police or emergency services where needed for someone’s safety or where the law requires.
- We do not sell your personal data.

## 5. Who helps us run SaaraKaam
Google (Firebase sign-in and database, Google Maps Platform Maps JavaScript and Geocoding services for maps and place search), Cloudflare (website hosting and storage of photos and voice introductions), Render (server hosting), Razorpay (payments), and message providers for SMS, WhatsApp and push alerts. They process data only to give us their service.

## 6. How long we keep it
We keep your data while your account is open. When you ask to delete your account, it is deactivated and you have up to 60 days to sign in and restore it. After that, your profile, photos, ID details and selfie are deleted, and other personal details are deleted or anonymised. Payment, refund and tax records, and SOS and safety records, may be kept as long as the law or a safety matter requires. Payment and other service providers may keep their own records under their legal duties. You can also ask us in writing to remove ID details earlier.

## 7. Your choices
You can see and correct your details in Profile, change a saved location pin in the location picker, deny or revoke browser location permission in your browser settings, switch notifications and profile visibility in Settings, and delete your account from Settings. To ask for a copy of your data or for anything else, write to {{grievanceEmail}}.

You may also ask us to correct or erase your data, withdraw consent, name a person to exercise your rights if you die or cannot act, and complain. Rights under the Digital Personal Data Protection Act, 2023 apply as they come into force; after using our grievance process you may approach the Data Protection Board of India where that law allows.

## 8. Security
Data is sent over HTTPS. Our database is not open to the public. Uploaded files are checked before they are stored. No system is perfectly safe, so tell us at once if you suspect misuse. If a data breach affects you, we will inform you and the authorities as the law requires.

## 9. Children
SaaraKaam is for people 18 and older. We do not knowingly collect data from children.

## 10. Local storage and alerts
We keep a small amount of data in your browser (for example, to keep you signed in). Alerts on your phone are sent only if you allow them.

## 11. Contact
{{grievanceName}}, {{grievanceEmail}}, {{grievancePhone}}. {{companyAddress}}. We may update this policy and will show the new version.
`,
  ),
  P(
    "refund",
    "Refund & Cancellation Policy",
    `
## 1. The two charges
**Last updated: 22 December 2026**

When you book a worker you pay a **visit charge** and a **platform charge**, both shown before you pay. The visit charge (₹50 to ₹200) is compensation for the worker’s visit and initial assessment; it is a separate fee and is **not distance-based** and is **not included in, deducted from, adjusted against or merged with the final work/service payment**. New workers receive up to 3 visit-charge-free arrivals, counted once when the customer shares the visit code and the worker enters it; completion is not required. Declined/cancelled bookings, no-shows and customer-not-at-home reports do not consume a free visit. The visit charge is held safely and goes to the worker when you confirm the finished job, when it is accepted automatically 3 hours after the worker marks the work done (if you report no problem in that time), or when the booking is closed under the applicable policy. Rating the worker is separate and does not affect it. The platform charge is our service fee. The **work price** is agreed with the worker separately and paid to the worker directly, so SaaraKaam cannot refund it.

## 2. Repeat Booking Perks
Visit Code Safety and the Service Guarantee are available only when you book through the SaaraKaam app or website. If you contact or hire a worker directly outside the SaaraKaam app or website, SaaraKaam is not responsible or liable for that service, and these protections do not apply.

## 3. Before you pay
If the worker does not reply, declines, or you do not pay in time, nothing is charged. If you cancel before paying, nothing is charged.

## 4. If you cancel after paying
- **{{freeCancelHours}} hours or more before the booked time** (for urgent bookings, within the short window shown on the booking): the visit charge is refunded. The platform charge is not refunded.
- **Less than that:** the visit charge goes to the worker for keeping the time free. The platform charge is not refunded.
- **Cancelling closes** one hour before the booked time, and once the worker has left for your place. An urgent booking can be cancelled only in the first 10 minutes after the worker accepts. After that, tell the worker in chat or contact support.

## 5. If the worker does not come (no-show)
If the worker has not entered the visit code within **one hour after the booked time** (for urgent bookings: within two hours after you pay), the booking is cancelled automatically and you get a **full refund: the visit charge and the platform charge**. The worker is penalised and you see an alert on the booking. You do not need to do anything.

## 6. After the worker has arrived (visit code entered)
Once the visit code is entered, the visit has happened. The visit charge is compensation for the worker’s visit and initial assessment; it is separate from the final work/service price and will not be included in, deducted from, or adjusted against that final payment. From then on:
- The **platform charge is never refunded**, even if the booking is cancelled or closed afterwards.
- The **visit charge** is released to the worker when you confirm the finished job, when it is accepted automatically 3 hours after the worker marks the work done (if you report no problem in that time), or when the booking is closed. Rating the worker is separate and does not affect it.
- If the worker **reaches your address and you are not available**, the app asks you to confirm. If you were not available, the visit charge goes to the worker and the platform charge is not refunded. If you were home, our team checks with both sides and you are refunded in full, including the platform charge.
- If the worker **does not arrive** within one hour after the booked time (two hours after payment for urgent bookings), the booking is cancelled automatically and you are refunded in full, including the platform charge. If you raise an issue (for example, the work was not done as agreed, the person was not the one booked, or there was unsafe or improper behaviour), our team reviews it and may refund all, part or none of the visit charge, or release it to the worker, based on what happened.

## 7. Issues and disputes
Raise an issue from the booking page or report the worker. Our team looks at both sides and the chat, and aims to decide within 2 working days. Our decision on the visit charge is final inside SaaraKaam. We cannot decide money that was paid to the worker directly.

## 8. How refunds are paid
Refunds go back to the **same payment method** (UPI or card) used to pay, automatically, usually within 2 to 24 hours. Some banks take up to 5 working days. We cannot send a refund to a different account. If a refund fails we try again.

## 9. Plans and purchases
- **Worker plans** (Basic, Pro, Premium) are not refundable once any customer from the plan has been used.
- A double charge or a payment that went through but did not give you what you bought is refunded in full.
- Worker withdrawals: the transfer fee shown at withdrawal is not refunded.

## 10. Contact
Write to {{grievanceEmail}} or call {{grievancePhone}}. Please send the booking details.
`,
  ),
  P(
    "disclaimer",
    "Disclaimer",
    `
**Last updated: 22 December 2026**

SaaraKaam is a platform that connects customers with independent workers. We do not employ workers, supervise their work, or guarantee the quality, price, safety, timing or result of any service.

**Your safety.** Check the worker's profile, reviews and ID tick. Share the visit code only when the worker has arrived. Do not pay the worker anything beyond the agreed work price. For emergencies (fire, gas leak, injury, danger) call 112 first. The SOS button only alerts the SaaraKaam team and is not a replacement for police, ambulance or fire services.

**Prices.** Visit and platform charges are shown before you pay. The work price is the worker's own and is paid to the worker directly.

**Information.** Profiles, reviews, distances and times are shown in good faith and may be wrong or late. Maps and addresses come from third parties.

**Third parties.** We are not responsible for payment partners, banks, telecom or internet problems, or for websites linked from SaaraKaam.

To the extent the law allows, SaaraKaam is not liable for loss or damage from the use of the service beyond what the Terms say.
`,
  ),
  P(
    "rules",
    "Rules & Regulations",
    `
## For everyone
**Last updated: 22 December 2026**

- Be polite. No abuse, threats, hate, harassment or sexual remarks.
- Use your own account, your own photo and true details.
- Press SOS only when you need help. A false alarm can lead to action on your account.
- Never ask another person for their Aadhaar number, ID photo or OTP.
- Keep bookings and payments on SaaraKaam. Do not share phone numbers, links or payment details in chat to avoid fees.
- Before a booking, chat uses ready-made messages. Normal typing opens when a booking is made and closes again when it is completed, declined, cancelled or in dispute.
- Reviews must be about a real booking and honest.

## Customers
- Give the right address and be there at the booked time.
- Book only for a genuine service need and be available for the visit. Do not summon workers unnecessarily or expect free labour.
- The visit charge pays for the worker’s visit and initial assessment. It is separate and is not included in or deducted from the final work/service payment.
- Share the visit code only when the worker arrives.
- Pay the agreed work price to the worker after the work. Do not cancel after the worker has come only to avoid paying.

## Workers
- Do the work you listed, at the price you agreed.
- Turn night jobs on only if you really can go. Night jobs are for electricians and plumbers who meet the conditions in the Terms.
- The visit charge is separate compensation for your visit and initial assessment. Do not present it as part of, include it in, or deduct it from your final work/service price. Clearly agree the final service price separately with the customer.
- Reach the customer on time. One hour after the booked time without the visit code, the booking is cancelled and fully refunded, you lose 1 customer and a missed booking is recorded. Three missed bookings pause your profile.
- Give your own government ID when you register. It cannot be changed afterwards; for a correction contact support.
- Keep your profile photo clear and real. Work photos must be your own work (5 photos; 10 with Pro or Premium).
- Do not take extra money, ask for advance payment off the app, or take the customer away from SaaraKaam.

## What happens if rules are broken
We may remove content, warn, limit features, pause or close the account, hold or refuse a payout, and report illegal acts to the authorities. Reports are reviewed by our team, usually within 2 working days.
`,
  ),
  P(
    "grievance",
    "Grievance Redressal",
    `
**Last updated: 22 December 2026**

If you have a complaint about a booking, a payment, a refund, a worker, content on SaaraKaam, or your data, write to our Grievance Officer.

**Grievance Officer:** {{grievanceName}}
**Email:** {{grievanceEmail}}
**Phone:** {{grievancePhone}}
**Address:** {{companyAddress}}

**What to send:** your name, the phone or email on your account, the booking (if any), what happened, and screenshots if you have them.

**What we do:** we acknowledge your complaint within 24 hours and send you a copy of the complaint as we recorded it. We aim to decide booking and refund matters within 2 working days, and to resolve complaints about content, your account or your data within 7 days. Every consumer complaint is resolved within one month. If you are not satisfied, you may call the National Consumer Helpline (1915) or approach the consumer commission or other authority under Indian law.

You can also use "Report" on a worker or chat, or "Help & support" in the app.
`,
  ),
];

export const fillPage = (text: string, vars: Record<string, unknown>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(vars[k] ?? ""));
