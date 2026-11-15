// Starting text for the legal pages. DRAFTS: have a lawyer read and adapt them before launch.
// Staff edit them in Admin → Legal & careers. {{placeholders}} are filled from Admin → Settings → Company details.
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
  version: 1,
});

export const DEFAULT_PAGES: Omit<PageDoc, "updatedAt" | "updatedBy">[] = [
  P(
    "terms",
    "Terms & Conditions",
    `
## 1. Who we are
{{companyName}} ("SaaraKaam", "we") runs a website and app where people book local service workers (plumber, electrician, carpenter and similar) and find local jobs. Our address: {{companyAddress}}. GSTIN: {{gstin}}.

## 2. We are a marketplace
SaaraKaam only connects customers, workers and employers. Workers are independent people, not our employees. They decide their own prices, time and how they do the work. We do not guarantee the quality, safety or result of any work, but we help resolve complaints as described below.

## 3. Your account
You must be 18 or older. Sign in with your own Google account. Give true information. You are responsible for what happens on your account. We may pause an account that breaks these terms.

## 4. Booking and payment
- You ask a worker; the worker accepts or declines. After acceptance you pay the platform charge (GST included) and the worker's visit charge online.
- The visit charge is held by SaaraKaam. The worker enters your 4-digit visit code when they reach you, and the charge reaches the worker's wallet only after the job is finished and accepted.
- If the worker visits but you decide not to proceed, the agreed work price is not payable. The separate visit/inspection charge covers the visit and connection service and is handled under the Refund & Cancellation Policy.
- The price for the actual work is agreed directly between you and the worker before work begins. Pay that work amount directly to the worker. The visit/inspection charge is separate: it is not included in, added to, or deducted from the agreed work price.
- Prices shown include GST where it applies.

## 5. Cancellation and refunds
See our Refund & Cancellation Policy. Once the worker has entered the visit code at your place, the booking cannot be cancelled and the visit charge is not refunded.

## 6. Keep bookings on SaaraKaam
Do not share or ask for phone numbers, WhatsApp, Instagram or other contact details in chat, or take a booking off the platform to avoid charges. We block such messages and may pause accounts that repeat it. Call buttons unlock after a booking is confirmed.

## 7. Workers
Workers must have the right to work in India, be 18 or older, give true details and may be asked to complete an ID check. Any visit/inspection charge payable through SaaraKaam is separate from the work price. Workers and customers agree the work price directly; customers pay workers directly for the work. If a visit charge is collected through SaaraKaam, its settlement is handled separately from the work payment. Withdrawals have a minimum amount and a transfer fee plus GST, shown before you confirm. Workers are responsible for their own taxes.

## 8. Employers and job posts
Jobs must be genuine, current and lawful. Employers must accurately state the business identity, work location, duties, hours, vacancies and pay. SaaraKaam may request supporting business proof and manually verify the employer before a listing goes live.

Never ask candidates for registration, application, interview, placement, joining, training, uniform, document, security or any other fee, deposit or payment. Never ask for OTPs, bank credentials or original identity documents as a condition of applying or being selected. Fake vacancies, misleading salaries, unlawful work, impersonation, pyramid / money-circulation schemes and discriminatory eligibility conditions are prohibited. Do not publish another business's details without permission.

We may flag, hold, reject or remove a listing, request more information, suspend repeat offenders and report suspected unlawful activity. When we reject a paid job post, we restore one unused package credit. For eligible legacy single-post payments, we initiate a refund to the original payment method. We do not refund a whole multi-post bundle where other posts may already have been used.

## 9. Not allowed
Fake bookings or reviews, abuse, harassment, illegal work, work for anyone under 18, sharing another person's data, trying to break the service.

## 10. Reviews and content
Reviews must be honest and about the work. You allow us to show what you post on SaaraKaam. We may remove content that breaks these terms.

## 11. Liability
To the extent the law allows, SaaraKaam is not liable for the work, for damage or loss caused by a worker or customer, or for indirect loss. Our total liability for any booking is limited to the amount you paid us for that booking. Nothing here limits rights you have under the Consumer Protection Act, 2019.

## 12. Complaints
Write to our Grievance Officer (see the Grievance page). We acknowledge within 24 hours and aim to resolve within 15 days.

## 13. Law and courts
Indian law applies. Courts at {{jurisdiction}} have jurisdiction, without taking away any right you have as a consumer to approach your local consumer commission.

## 14. Changes
We may update these terms. The date and version are shown on this page; continuing to use SaaraKaam means you accept the new version.
`,
  ),
  P(
    "privacy",
    "Privacy Policy",
    `
This policy explains how {{companyName}} handles your personal data under the Digital Personal Data Protection Act, 2023 and other Indian law.

## What we collect
- Account: name, Google email, mobile number (if you add it), city and area.
- Bookings: address, date and time, messages, ratings and feedback, payment status (we never see your card or UPI PIN; Razorpay handles it).
- Workers: profile, skills, prices, service areas, ID type and last 4 characters of an ID (checked manually; no ID photo or number is stored), withdrawal UPI id.
- Job seekers: profile and resume details, including any PDF or Word resume uploaded. When you apply, your application and resume are shared with the employer for that vacancy.
- Device and usage: browser and error information. If you choose live location, we use your device location to show nearby services. Booking addresses and map pins are used to arrange the requested visit.

## Why we use it
To run bookings and jobs, take and refund payments, keep the platform safe (fraud, abuse), send you alerts you agreed to, meet tax and legal duties, and improve the service. We do not sell your data.

## Who sees it
- A worker receives the booking address, map pin and contact details when the booking reaches the confirmed, paid stage. The employer receiving your job application can view the application and resume you submit.
- Service providers who help us run the service: Google (sign-in, database, hosting), Razorpay (payments), SMS / WhatsApp / push providers, and error-monitoring tools.
- Authorities when the law requires.

## How long we keep it
We retain account and service data only as long as needed to provide the service, handle disputes and meet legal obligations. Payment, tax and accounting records may be retained for the period required by applicable law. Conversation history may remain available to participants for service and safety purposes.

## Your rights
You can request access to or correction of your personal data, manage optional notifications, and request account deletion in Settings when there are no open bookings, payments or withdrawals. Some records may need to be retained where the law requires it. You can complain to our Grievance Officer and use the applicable statutory grievance channels.

## Children
SaaraKaam is for people 18 and older. We do not knowingly collect data of children.

## Security
Data is encrypted in transit, access is limited, and we log staff actions. No system is perfectly safe; we will tell you and the authorities about a breach as the law requires.

## Contact
Grievance Officer: {{grievanceName}}, {{grievanceEmail}}, {{grievancePhone}}.
`,
  ),
  P(
    "refund",
    "Refund & Cancellation Policy",
    `
## Before the worker accepts
Nothing is charged. You can cancel any time.

## After you pay, before the worker reaches you
- Cancel at least {{freeCancelHours}} hours before the visit: the visit charge is refunded. Any separately disclosed platform charge is handled according to the payment terms shown at checkout.
- Later than that: the visit charge may be retained to cover the scheduled visit, subject to applicable law and the checkout terms.
- If the worker cancels or does not come: you get a full refund, including the platform charge.

## After the worker enters your visit code
The worker is at your place, so the booking cannot be cancelled and the visit charge is not refunded. The visit charge is separate from the work price. It is never added to or deducted from the final work bill. The customer and worker agree on the work price directly, and the customer pays the worker directly.

## Problems with the work
Use "Report a problem" within the confirmation window after the work is marked done. The SaaraKaam team looks at photos and both sides and decides: a refund or acceptance of the work.

## How refunds are paid
To the original payment method (UPI / card), usually within 2 to 24 hours after the refund is processed. Some banks take up to 5 working days. If it is not received, write to us with the booking number.

## Worker withdrawals
Wallet withdrawals are paid to your UPI id after staff approval. The minimum amount and the transfer fee plus GST are shown before you confirm.
`,
  ),
  P(
    "disclaimer",
    "Disclaimer",
    `
- SaaraKaam is a platform that connects people. Workers and employers are independent. We do not employ them and do not control how work is done.
- Ratings, "verified" badges and ID checks help you decide but are not a guarantee of skill, honesty or safety. A badge means we checked the thing it says, nothing more.
- Prices, estimates and arrival times are given by workers or calculated approximately (for example "~12 min away").
- Job posts are made by employers. We screen them but cannot promise any job, salary or selection. Never pay money to get a job.
- For electrical, gas, structural and similar risky work, use a licensed professional where the law requires one.
- Content on SaaraKaam is for general use and is not legal, medical or financial advice.
`,
  ),
  P(
    "rules",
    "Rules & Regulations",
    `
## For everyone
1. Be 18 or older and use your own account.
2. Be respectful. No abuse, threats, hate or harassment.
3. Keep chats about the work. No phone numbers, WhatsApp, Instagram or links in chat.
4. Report problems instead of settling them with threats.

## For customers
- Be present at the address at the booked time, keep your visit code private until the worker arrives, and tell it only to the worker at your door.
- Pay for the work as agreed. Do not ask workers to work outside the booking.

## For workers
- Reach on time, carry the right tools, do safe work, and ask for the visit code before starting.
- Agree the work price directly with the customer before starting. Do not add the visit/inspection charge to the work bill or describe it as an advance against the work.
- Do not take bookings off the platform. Do not share a customer's data.
- Keep your profile true. Photos and ID details must be yours.

## For employers
- Post genuine, current jobs with accurate duties, pay, hours, vacancies and workplace address.
- Complete business identity checks when requested. Keep the business name and supporting proof accurate.
- Never ask applicants for registration, application, interview, placement, joining, training, uniform, document, security or any other fee, deposit, OTP, bank credential or advance.
- Do not publish fake vacancies, misleading salaries, unlawful work, impersonation, pyramid schemes or discriminatory eligibility requirements.
- Follow labour and shops-and-establishments laws that apply to you, including minimum wages and no child labour.
- A job post rejected by SaaraKaam moderation receives one unused package credit back; eligible legacy single-post payments may be refunded.

## What happens if rules are broken
Warning, hiding of posts or profiles, pausing of the account, and reporting to the police or authorities where the law requires.
`,
  ),
  P(
    "grievance",
    "Grievance Redressal",
    `
In line with the Information Technology (Intermediary Guidelines) Rules, 2021 and the Consumer Protection (E-Commerce) Rules, 2020:

**Grievance Officer:** {{grievanceName}}
**Email:** {{grievanceEmail}}
**Phone:** {{grievancePhone}}
**Address:** {{companyAddress}}

We acknowledge every complaint within 24 hours and resolve it within 15 days. If you are not satisfied you can approach the National Consumer Helpline (1915 or consumerhelpline.gov.in) or your local consumer commission.
`,
  ),
];

export const fillPage = (text: string, vars: Record<string, unknown>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(vars[k] ?? ""));
