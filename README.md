# Campus Buddy

VJTI campus map, location directory and campus routes.

Features include search, category filters, building details, saved places, gate QR codes, location suggestions, administrator publishing, and walkway closures. Supabase handles accounts and shared data. Google sign-in classifies verified @mc.vjti.ac.in emails as Student and other emails as Visitor. Administrator access is assigned separately.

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

## Locations and distances

Suggestions become searchable after an administrator publishes them. Administrators can also add a place through Manage locations, set its pin, and choose its route connection.

Use the Google Maps walking preview for distance and time to VJTI or a supported destination pin. The campus map uses its walkway graph for internal routes. Campus walkway lengths and accessibility information need on-site verification.

## Checks

```sh
npm test
npm run test:browser
npm run check:connections
```

Browser tests use Microsoft Edge. The connection check is read-only. Local settings, setup notes and database administration files are excluded from this repository.

Map credits and the reference image license are in assets/ATTRIBUTION.md.

## Local verification and administration

Run `npm run audit:data` to check the bundled graph, unknown access flags and reference floors. This inventory does not inspect live data. The private project copy includes `AUDIT.md` for the baseline comparison and `DEPLOYMENT.md` for the release steps.

The default browser suite starts its own demo preview and uses local or intercepted data. Stop any preview using the same port first or select a different PORT. Edge remains the default. For Chrome on Windows use PowerShell.

~~~powershell
$env:CAMPUS_BROWSER = 'chrome'
$env:PORT = '5198'
npm run test:browser
~~~

Browser tests rebuild dist in demo mode. Run `npm run build` with the intended public settings afterwards. Never serve the repository root.

Administrators can open **Manage locations → Feedback inbox** to review reports, filter by status and store an internal response. Anonymous reporters receive no messages. Demo data stays in local browser storage. Avoid entering sensitive information in demo mode.

Connected administrators unlock management with an authenticator app after signing in. Use **Verify administrator** to enroll or enter a code. The private `supabase/admin-mfa.sql` migration adds database enforcement after the other admin migrations. Demo accounts use local data.

For **Manage locations → Add admin**, apply the private `supabase/admin-management.sql` migration after `admin-mfa.sql`. In the Supabase Table Editor, set `can_manage_admins` to true on the main administrator's existing `admin_users` row. Match the row to their UID in Authentication → Users. After signing back in and verifying their authenticator, the main admin can grant access to an existing, email-verified account. On the new admin's next sign-in, Campus Buddy opens the authenticator prompt automatically.

Cloud review requires the private feedback-inbox.sql migration after the base schema. An existing project only needs the reviewed upgrade. The full setup bundle is for a fresh project. The private SQL folder and generator remain outside public Git. If the migration is unavailable, public submission uses the original columns and the inbox reports an error. Preserve drafts before refreshing a conflicted review.

## Campus tools

From the parent folder run `npm --prefix .\campus-buddy run demo` in PowerShell. From the inner project use `npm run demo`. Open http://localhost:5176 and stop the server with Ctrl+C when finished. Demo and configured previews both rebuild dist, so run one at a time. Run npm run build with the intended configuration before publishing.

- **3D campus map** projects the traced polygons into a rotating model. Drag or use the rotation buttons, adjust tilt and magnification, then select a building for details. Find a route first to see its overlay. Heights are illustrative. Source attribution and CC BY-SA terms are in assets/ATTRIBUTION.md.
- **Compare routes** uses the Directions endpoints, closures and step-free filter. The panel shows connections, visited nodes, graph cost, mean time and the sequence including junctions. DFS depends on adjacency order. Timings are approximate and can round to zero. Reopen the view after an update to compare the latest graph.
- **Live GPS** requires browser permission and a secure origin such as localhost or HTTPS. The north-up plot uses device coordinates and approximate landmark pins. It keeps the last 120 fixes in memory and stops on hiding or closing. It does not align the device with individual rooms or corridors.
- **Lost and found** requires sign-in. Submit a Lost or Found listing, switch to an administrator to approve or hide it, then respond from another account. A response is shared with the poster and administrators. Arrange a safe meeting, check evidence and confirm the return manually. Use Refresh listings to pull new activity. Demo records are accessible in this browser's storage, so use fictional information only.

For shared listings, privately review and test supabase/lost-found.sql on staging after schema.sql. It adds lost_items, item_claims and change_lost_status. The fresh installation bundle includes it. Check unauthenticated denial, two unrelated accounts, poster and administrator visibility, duplicate claims and conflicting status changes before release. No push notifications, attachments or automatic ownership checks are provided.

## Getting to the Canteen and sharing a pin

Select **Canteen** in the directory or on the map. **Directions** immediately computes Dijkstra's lowest-cost campus route from the current starting point, initially Main Gate (North). Choose another start and press **Shortest campus route** to recalculate. **Use my GPS to suggest a start** offers a nearby mapped landmark for confirmation only when GPS accuracy is within 50 m and a reference pin is within 60 m. These are screening thresholds. The route begins at the confirmed landmark. No indoor or entrance-level precision is implied.

For places with matching geographic reference IDs, **Walk with Google Maps** passes a destination and walking mode to Google Maps. The device supplies the origin. **Share destination** sends a standalone pin via the system share sheet or copies a link. **Live GPS → Start tracking → Share my current location** shares a single current fix only when requested. Anyone with the link can view the pin. No campus account information is included. External programs can handle or retain shared links.

The links work without a Maps key. The optional in-app Google route preview uses the configured browser key and Maps services. Google directions do not receive internal walkway restrictions. Verify that the Canteen coordinates in reference-data/landmark-distance-estimates.json correspond to the pedestrian entrance on site. The SVG layout has no surveyed conversion to geographic coordinates.
