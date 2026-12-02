# Campus Buddy

VJTI campus map, location directory and campus routes.

Features include search, category filters, building details, saved places, gate QR codes, location suggestions, administrator publishing, walkway closures, and floor-aware distance estimates. Supabase handles accounts and shared data. Google sign-in classifies verified @mc.vjti.ac.in emails as Student and other emails as Visitor. Administrator access is assigned separately.

Directions offer BFS for the fewest path connections and Dijkstra for the lowest total stored path length. Both exclude closed paths and support the verified step-free filter. Unmeasured path weights remain estimates, so Dijkstra does not guarantee the shortest real-world walk until the graph lengths and connections are checked.

## Run locally

Use Node.js 24. Copy .env.example to .env and enter the project URL and publishable key for an existing, configured Supabase database. Leave both empty for local demo mode.

```sh
npm ci
npm run dev
```

Open http://localhost:5176/.

## Deploy

Create a Render Static Site connected to this repository.

- Build: npm ci && npm run build
- Publish directory: dist
- Environment: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY
- Optional Google directions: GOOGLE_MAPS_API_KEY

Allow the deployed website in Supabase's authentication redirect settings. Configure Google OAuth credentials in the Supabase Google provider. Use a browser-restricted Maps key for optional Google directions.

## Locations and estimates

Suggestions become searchable after an administrator publishes them. Administrators can also add a place through Manage locations, set its pin, and choose its route connection.

The distance calculator uses published landmark pins and explicit assumptions for ground travel, stairs and corridors. Its ranges are estimates. Campus walkways and accessibility information need on-site verification.

## Checks

```sh
npm test
npm run test:browser
npm run check:connections
```

Browser tests use Microsoft Edge. The connection check is read-only. Local settings, setup notes and database administration files are excluded from this repository.

Map credits and the reference image license are in assets/ATTRIBUTION.md.
