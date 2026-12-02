SaaraKaam round 6: copy these files over your project (same folders). 44 files (new files marked below).
Run the tests after copying:  cd backend && npm test   and   cd frontend && npm test

Safe to deploy in this order: backend first (Render), then frontend.

After deploy, check:
 1. Admin > Settings > Company details: save, then open /legal/terms: your company name should show.
 2. Register a test worker: government ID section is required; after saving, name and ID are locked.
 3. Worker phone: allow alerts, send a booking request: alert should have Accept / Reject buttons.
New backend env switch: REQUIRE_WORKER_ID (default on). Set it to 0 only to turn the rule off.
