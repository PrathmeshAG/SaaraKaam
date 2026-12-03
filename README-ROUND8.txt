SaaraKaam round 8 (includes everything from round 6). Copy these files over your project, same folders.
Then run the tests:  cd backend && npm test    and    cd frontend && npm test

BEFORE you deploy the backend:
  Set ID_ENCRYPTION_KEY on Render (24+ random characters). render.yaml now generates one if you sync the blueprint.
  It seals worker ID numbers and photos. Set it ONCE and NEVER change or delete it, or stored IDs cannot be read.
  Without it the production server refuses to start (on purpose).
Deploy order: backend first, then frontend.

Quick checks after deploy:
 1. Register a test worker: ID type, number, and photo are all required. Admin > ID checks > open: number and photo show.
 2. Worker taps done on a booking. Customer sees Confirm / Report a problem. Wait 3 hours (or confirm): the visit charge reaches the wallet. Rating is separate.
 3. Booking screen: five-step tracker with the dotted line drawing step by step.
 4. Worker: "customer not at home" is always visible after "I have left", and works from 15 minutes before the booked time.

NEW in round 8: support can change a worker's name (Admin > Users > pick the person > "Change name (support)").
If the ID on file no longer matches the new name, the ID and its photo are cleared and the worker gives them again.

IMPORTANT: these files still use the OLD wording (worker / SabKaam). If you already renamed worker->workman and
SabKaam->SaaraKaam in your project, do NOT copy files over blindly: copy, then run your rename again, or apply only
the files you need. FILES-CHANGED.txt lists every file in this zip.
