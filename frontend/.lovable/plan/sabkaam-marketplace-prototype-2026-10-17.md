# SaaraKaam marketplace prototype

## Outcome
Build a polished, responsive frontend prototype for SaaraKaam, a local work and services marketplace. Use realistic Indian mock data, INR amounts, clear simulation notices, and client-side state only. Do not connect a backend, real authentication, AI service, or payment provider.

## Build plan
1. Replace the template screen with a distinctive marketplace home and a shared app shell: accessible navigation, mobile bottom bar, desktop section navigation, search, notifications, locality, and visible demo-mode cues.
2. Add routed, usable sections for finding work, job details and applying; hiring and editable simulated AI drafts; service discovery, booking and demo checkout; Explore; Activity; messaging; notifications; profile/settings; business workspace; support; and clearly labeled admin prototype.
3. Add reusable mock data, INR formatting, responsive layouts, form validation, meaningful dialogs/actions, local demo state where useful, and empty/success/error states. Add focused tests for concrete application and payment total rules from the supplied brief.
4. Verify primary flows in the running preview, run relevant tests, and check the latest build status.

## Technical details
- Preserve TanStack Start and file-based TanStack Router; create a leaf route for each major section rather than replacing routing with another framework.
- Keep all behavior client-side and simulated; no Cloud/backend setup, remote auth, real OTP, server AI, or real payment processing.
- Define the light neutral, deep-blue, and restrained teal visual system through semantic CSS tokens, then use the existing shadcn controls where appropriate.
