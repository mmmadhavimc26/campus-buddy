# MVP setup

For the current Supabase + Google Maps walkthrough, use [CONNECT_AND_TEST.md](CONNECT_AND_TEST.md). You can run `supabase/setup-mvp.sql` instead of the individual schema/seed/MVP migrations below. Assign the admin account separately afterwards.

## Supabase

For a new database, run supabase/schema.sql followed by supabase/seed.sql in the Supabase SQL Editor.

For your existing campus database, run these additive migrations in order.

1. supabase/location-suggestions.sql
2. supabase/mvp-features.sql
3. supabase/student-access.sql

For the required-pin update, rerun supabase/location-suggestions.sql in your existing database. It requires coordinates for new visitor submissions while keeping old requests readable. This policy affects every version connected to that same database.

Create admin@example.com under Authentication > Users, choose its password, and confirm the account. Run supabase/admin-setup.sql to grant administrator access. Create a regular user to test signed-in visitor access.

Copy .env.example to .env and fill the values.

```dotenv
SUPABASE_URL=https://xgvzrlnzfqckvqphqfyv.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
GOOGLE_MAPS_API_KEY=your_restricted_browser_key
```

Restart the local server after changing settings. Confirm About this map reports a database connection. Supabase holds shared data for all copies connected to the same project.

## Render

Publish this folder in its own repository, or set its folder as the Root Directory in a repository containing several versions. Create a Render Static Site.

- Build command `npm ci && npm run build`
- Publish directory `dist`
- Environment variables SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and GOOGLE_MAPS_API_KEY

Deploy after adding the environment settings. The frontend uses Supabase for authentication and database access. This version uses the campus graph for directions.

## Test on the deployed site

1. Sign in as a regular user and open the QR link in a new tab of the same browser. Confirm the account is retained.
2. Open the QR in a private window. Confirm the map and directions work as a guest.
3. Submit a missing-location request with a pin as a guest. Open it as the administrator, verify the position and route connection, and publish. Confirm another browser sees the place after refresh.
4. Close a walkway as administrator. Confirm a visitor's active route updates. Reopen it and test again.
5. Sign out in one tab. Confirm another signed-in tab switches to guest access.
6. Download the gate QR from the public HTTPS site for printing.

Verify the real campus walkways before marking accessibility or metre distances as confirmed. A new published place is connected by a schematic line to the selected anchor, so the admin must verify that connection.
