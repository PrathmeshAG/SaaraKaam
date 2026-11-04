# SaaraKaam on the Play Store (and as an installable app)

## 1. Installable app (PWA) — works today, free
The site already has a manifest, icons, a service worker (offline page, alerts) and an "Install SaaraKaam" button in Settings.
Android Chrome shows the install prompt; on iPhone use Share → Add to Home Screen. Push alerts on iPhone need the app installed to the Home Screen (iOS 16.4+).

## 2. Play Store listing using a Trusted Web Activity (TWA)
A TWA is the website shown full screen inside an Android app. No code rewrite.
1. Host the site on HTTPS on your own domain (for example https://saarakaam.in).
2. Make a Google Play developer account (one-time US$25).
3. On any computer with Node: `npm i -g @bubblewrap/cli`, then `bubblewrap init --manifest=https://saarakaam.in/manifest.webmanifest` and `bubblewrap build`. It makes an `.aab` file and a signing key (keep the key safe, back it up).
4. Digital Asset Links: Bubblewrap prints a SHA-256 fingerprint. Put this file at `frontend/public/.well-known/assetlinks.json` and redeploy:
   ```json
   [{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"in.sabkaam.app","sha256_cert_fingerprints":["PASTE:THE:FINGERPRINT"]}}]
   ```
   (Also add the Play App Signing fingerprint shown in Play Console → App integrity.)
5. Upload the `.aab` in Play Console, fill in the Data safety form (location optional, personal info: name, email, phone; payments by Razorpay), add the Privacy Policy link `https://saarakaam.in/legal/privacy`, and the account deletion link `https://saarakaam.in/settings` (Play requires a way to delete the account from inside the app and on the web).
6. Play asks for a test account for reviewers: give a Google account that can sign in.

Play policy points to remember: accurate Data safety answers, a working account-deletion path, and no real-money gambling-like features.
