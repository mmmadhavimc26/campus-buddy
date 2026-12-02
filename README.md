# Campus Buddy MVP

A focused version covering original checklist items 5, 6, 7 and 8.

- Returning users open the Main Gate QR link with their saved login in the same browser and website.
- Visitors open the map and directions without registration.
- Distance estimates compare 11 public landmark pins, with editable room floors and direct/via-ground stair scenarios. Values are explicitly assumption-based ranges, separate from verified route metres.
- Users can create an account through Supabase, confirm their email, and sign in. Administrator access is assigned separately through the database.
- Google sign-in uses the same Supabase session. Verified `@mc.vjti.ac.in` addresses receive Student classification; other addresses receive Visitor. Google provider setup and the student-access migration are required.
- Administrators close or reopen walkways and mark step-free access. Active routes update with the current data.
- Visitors suggest a place with a required map pin, with zoom and drag controls to choose its position. Administrators review and publish it into the directory and routing graph.
- Google Maps walking directions to VJTI accept an address or the visitor's current location and show Google's route, distance and time estimates when configured.

See [CONNECT_AND_TEST.md](CONNECT_AND_TEST.md) for Supabase, Google Maps, Render, and joint testing instructions. Run `npm run check:connections` for a read-only database connection check. The combined SQL setup is `supabase/setup-mvp.sql`.

The shared foundation includes the 2D campus map, directory, search, category filters, BFS directions, building information, favourites, recent places, feedback, and administrator editing.

## Run

Use Node.js 24. Run `npm ci`, then `npm run dev`. Open http://localhost:5176/.

With empty Supabase settings, use the built-in demo student and admin buttons. Demo changes stay in browser storage. Returning-login behavior applies within the same browser profile and origin. A phone, another browser, private browsing, or a different deployment has its own login. Sign out on shared devices.

Sessions are persisted in localStorage. Existing tab sessions migrate on first load. Real sessions are checked with Supabase, and administrator membership comes from the database. Refreshes are coordinated across tabs using Web Locks when available. Signing out propagates to other open tabs.

## Shared data and deployment

Follow DEPLOYMENT.md. New databases use schema.sql and seed.sql first. Apply location-suggestions.sql and mvp-features.sql to enable the focused features. Real location updates refresh every 10 seconds while the page is visible and on window focus.

The QR uses the current site address. Generate printed QR codes from the deployed HTTPS site. Path geometry and distances need campus verification before real navigation.

## Verification

Run `npm test` and `npm run test:browser`. Browser checks use Microsoft Edge, demo data, and simulated Supabase responses. Set CAMPUS_LIVE_TESTS=1 for the base campus tests against a configured real project. See BROWSER_TEST_REPORT.md for results and limits.
