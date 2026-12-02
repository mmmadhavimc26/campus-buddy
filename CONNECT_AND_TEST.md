# Connect the MVP and test it

The working folder is `campus-buddy`. The hosted website is https://campus-buddy-nymn.onrender.com/. The local preview is http://localhost:5176/.

## 1. Supabase project

1. Open https://supabase.com/dashboard and select your existing project. Resume it if paused.
2. Under the project's Connect dialog or Settings → API, copy the **Project URL** and **publishable key**. The URL must end in `.supabase.co`, without `/rest/v1/`.
3. Put them in this folder's `.env`. It currently contains the previously supplied project settings. On 2 December 2026, after the project became reachable, live checks confirmed authentication and campus locations work. The new walkway columns were missing, so complete the SQL step below.
4. Open the Supabase **SQL Editor**, create a query, paste the entire contents of `supabase/setup-mvp.sql`, and run it. This installs the tables, permissions, required-pin rule, walkway flags and publishing function together. Missing seed rows are added and existing rows are retained. These policies affect other app copies using the same database.
5. Under **Authentication → Users → Add user**, create `admin@example.com`, choose a password, and confirm the account. If it already exists, use that account. Keep its password private.
6. Run `supabase/admin-setup.sql` in SQL Editor. Its result should show the admin email.
7. Create a second confirmed user with an email you control to test ordinary access. Do not add that user to `admin_users`.

The app supports real email/password sign-in and self-service account creation. New registrations have ordinary user access. Administrator membership is granted only through the trusted SQL dashboard. With Supabase configured, demo account buttons are disabled.

### Enable account creation and confirmation emails

1. Under **Authentication → Sign In / Providers** (or the equivalent Auth settings page), enable the **Email** provider and **Allow new users to sign up**. Keep **Confirm email** enabled for public use.
2. Under **Authentication → URL Configuration**, set **Site URL** to your deployed website. While testing locally, use `http://localhost:5176/`.
3. Add these **Redirect URLs**:

   ```text
   http://localhost:5176/**
   http://127.0.0.1:5176/**
   https://campus-buddy-nymn.onrender.com/?account=confirm
   ```

   Replace the example hostname with your actual site. The app sends the confirmation return address automatically.

4. To send confirmation emails to ordinary visitors, configure **custom SMTP** in Supabase Authentication email settings. Enter the email provider's host, port, username, password and verified sender directly in Supabase. Do not put SMTP credentials in the website's `.env`.
5. Supabase's default email sender only sends to project-team addresses and has restrictive rate limits. For today's login test, create confirmed test users manually under **Authentication → Users**. That verifies real login without requiring email delivery. For a complete public-signup test, use custom SMTP and an inbox you control.
6. In the app, select **Sign in → Create an account**, enter an email and matching passwords (at least 8 characters), and submit. Confirm using the email link, then sign in with the password. Confirmation-return tokens are removed from the URL; the app requires explicit password login.

The app does not grant access from a name, email address, or user-supplied role. Passwords are sent directly to Supabase Auth and are not stored in browser storage or the app's location tables. Existing login persistence, token refresh, cross-tab logout and administrator checks remain enabled.

Google Maps setup is separate from account authentication. Password-reset screens are not included in this change.

### Google sign-in and student email rules

The app has **Continue with Google** alongside email/password sign-in. It uses Supabase's Google provider and a PKCE authorization-code exchange. Google login returns to the same tab, verifies the Supabase user, and restores the same account session used by the rest of the app.

- A confirmed email on exactly **mc.vjti.ac.in** receives the **Student** category.
- Other confirmed emails receive **Visitor**. A lookalike such as `mc.vjti.ac.in.example.com` does not qualify.
- The domain check runs in Supabase against the verified Auth email. A browser field or user-editable metadata cannot set the category.
- Administrator access still comes only from `admin_users`. Student and Visitor categories both retain ordinary map access.
- This establishes institutional email ownership, not current enrollment. If staff share the same domain, a separate roster or approval process would be needed to prove student status.

Run the updated `supabase/setup-mvp.sql`, or run only `supabase/student-access.sql` if the other MVP migrations have already been applied. The category refreshes on sign-in and session restore. There are no student-only campus features yet.

To enable Google login:

1. Open **Google Cloud Console → Google Auth Platform**. Configure Branding with the application name, support email and developer contact.
2. Set **Audience** to **External** so ordinary Google accounts can sign in too. While the OAuth app is in Testing, add the Google accounts you will use as test users, including the VJTI account if it is a Google account.
3. Under **Clients**, create an OAuth client of type **Web application**. Add `http://localhost:5176` and your exact deployed origin under authorized JavaScript origins, without paths.
4. Set the authorized redirect URI to your Supabase callback. For the currently configured project it is:

   ```text
   https://xgvzrlnzfqckvqphqfyv.supabase.co/auth/v1/callback
   ```

   Prefer copying the callback from Supabase's Google provider settings, especially if the project changes.

5. In **Supabase → Authentication → Sign In / Providers → Google**, enable Google and paste the OAuth **Client ID** and **Client Secret**. Keep the client secret in Supabase only. Leave nonce checks enabled. Save.
6. Under Supabase **URL Configuration**, allow `http://localhost:5176/**`, `http://127.0.0.1:5176/**`, and `https://campus-buddy-nymn.onrender.com/**`. Keep the Site URL set to the intended website. Replace the example with the exact hostname.
7. Refresh the preview, choose **Sign in → Continue with Google**, and use an allowed test account. Google sign-in does not need the Maps API key or Maps billing setup.

If a VJTI mailbox is not available as a Google account, use email/password registration with that address and verify its email instead. Do not restrict the entire Google OAuth application to VJTI accounts; that would block visitors.

Google credentials are different: the **Maps API key** belongs in `.env` as `GOOGLE_MAPS_API_KEY`, while the **OAuth Client ID and Client Secret** belong in Supabase's Google provider settings.

Test Google login with one `@mc.vjti.ac.in` account and one personal Google account. Expect Student and Visitor respectively, no admin controls for either, persistence after reload, and correct logout. Also cancel Google sign-in once and confirm email login remains available. If the category is missing, run the student-access SQL and sign out/in again.

## 2. Google Maps

1. Open https://console.cloud.google.com/ and create or select a project.
2. Attach a billing account. Google requires billing for this integration. Usage can incur charges beyond applicable free allowances.
3. In **APIs & Services → Library**, enable **Maps JavaScript API** and **Routes API** in the same project.
4. Open **APIs & Services → Credentials → Create credentials → API key**.
5. Edit the key. Under **Application restrictions**, select **Websites** and allow:

   ```text
   http://localhost:5176/*
   http://127.0.0.1:5176/*
   https://campus-buddy-nymn.onrender.com/*
   ```

   Replace the Render example with your actual hostname. Do not authorize every Render site.

6. Under **API restrictions**, restrict the key to **Maps JavaScript API** and **Routes API**. Save and allow time for the change to take effect.
7. Add the key to `.env` as `GOOGLE_MAPS_API_KEY`.
8. Set usage quotas where available and a billing budget alert. A budget alert does not automatically cap spending.

This uses Google's browser Maps and Routes libraries. A Render Static Site is sufficient. No database password, Supabase service-role key, Google service-account file, or separate Render Web Service is needed.

Google Maps estimates a walking route **to VJTI**. The campus SVG uses schematic positions, so its building pins cannot be treated as latitude/longitude. Indoor directions, verified campus metres, and step-free verification are not supplied by this integration.

## 3. Local settings and restart

```dotenv
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR-PUBLISHABLE-KEY
GOOGLE_MAPS_API_KEY=YOUR-RESTRICTED-BROWSER-KEY
```

Keep the real values in `.env`, which is ignored by Git. Both browser keys are included in the built website by design. Supabase access is controlled by database permissions and row policies. The Google key needs website and API restrictions.

In a terminal opened in this folder:

```powershell
npm run check:connections
npm run build
npm run dev
```

If the preview is already running, `npm run build` and a browser refresh are sufficient after `.env` changes. Run `npm run dev` only when the server is stopped. The checker is read-only and never prints keys.

## 4. Test together, in this order

1. **Connection:** refresh the preview, open About this map, and confirm “Connected to the campus database.” A configuration being present is not proof of a working connection.
2. **Visitor suggestion:** as a guest, submit without a pin and confirm rejection. Add a pin and a name beginning “TEST”, then submit. Confirm “Suggestion sent for review.”
3. **Admin:** sign in as `admin@example.com`, open Manage locations → Missing-location requests, and check the name, details and pin. Publish the test place with a sensible route connection.
4. **Another browser:** open a private window. Confirm the published place appears after refresh, can be searched, and works as a destination. This proves the result is shared rather than browser-only.
5. **Permissions:** sign in as the regular user and confirm management controls are absent. Existing automated tests cover simulated role enforcement. For live database verification, inspect the protected table policies in Supabase as well.
6. **Walkways:** as admin, close a path used by a route in the private window. Within about 10 seconds, the route should change or show no available route. Reopen it immediately after the check.
7. **Google address route:** select Get to VJTI · Google Maps, enter “Matunga railway station, Mumbai”, and select Show walking route. Confirm a Google map, distance/time estimate and any supplied instructions and warnings.
8. **GPS:** select Use my location and allow permission, then request a route. Try denying permission in a fresh browser context and confirm manual address entry still works. On a deployed phone, HTTPS is required for location permission.
9. **Recovery:** change the starting address after a result. The old route should disappear. An invalid place, missing API key, or network failure should give a usable message and an external Google Maps link.
10. **Login and QR:** reload after login, open the gate QR link in a new tab, then sign out and check the second tab. Download a QR from the deployed HTTPS website before testing it on a phone.
11. **Registration:** after email setup, register a new ordinary user, confirm the email, and sign in. Try mismatched passwords and an incorrect login password. Check that management controls remain hidden. Check that the signup confirmation URL no longer contains tokens after returning to the app.
12. **Distance estimates:** open Distance estimates below the map. MCA (floor 3) to Canteen (ground) should show an assumption-based 125–195 m range. Change the destination to Library and compare via-ground with a direct indoor connection only if you know one exists. Destinations with undocumented floors must ask for the room floor before showing a total. These are illustrative models from public pins, not Google walking routes, measured campus distances, or accessibility guarantees. Sources and chosen assumptions are linked in the dialog. No Google key or database migration is needed for this tool.

Remove clearly marked test requests/locations through the trusted Supabase dashboard when finished. Avoid changing real campus entries just to test.

## 5. Render

Use the MVP folder as the service's Root Directory if your repository contains several copies. Keep the service type **Static Site**, build command `npm ci && npm run build`, and publish directory `dist`.

Set all three environment variables in Render, then deploy again. They are read at build time. Add the exact deployed hostname to the Google key's website restrictions. Verify About this map and one real Google route on the deployed site.

## Troubleshooting

- **Project hostname does not resolve:** check project status and recopy its URL. This is not a SQL-table error.
- **Invalid API key / HTTP 401:** use the publishable key from the same project as the URL.
- **Missing table/column/function:** run the combined setup file. If the existing database has a different campus layout version, stop and inspect it rather than deleting data.
- **Admin controls missing:** confirm email/password login works, then run the admin setup file for that account.
- **Google map says development only / key rejected:** check billing, both APIs, browser restrictions, and the active project. Look in the browser console for Google's specific error code.
- **Demo buttons disappeared:** expected when Supabase is configured. Use the real accounts you created.
- **Email address not authorized / email rate limit:** configure custom SMTP or use a project-team address for the email test. Confirmed users created manually in Authentication → Users can still test password login.

## What to share for the joint test

- The exact Render website URL, or say that testing is local only.
- Confirmation that the setup SQL and admin setup SQL ran successfully (or their error messages).
- The admin email only if you changed it from `admin@example.com`.
- Confirmation that you saved the Google browser key in `.env`, and whether email delivery is configured.
- Confirmation that the Google OAuth provider and test users are configured. No OAuth client secret is needed in this chat.
- If the Supabase project changed, update its URL and publishable key in `.env` and tell me.

Do not send account passwords, database passwords, service-role keys, OAuth client secrets, SMTP passwords, confirmation links containing tokens, or session tokens. Enter passwords yourself in the browser during the joint test.

Google sign-in references: [Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls), [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow).

Official references: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Password-based authentication](https://supabase.com/docs/guides/auth/passwords), [Supabase email delivery](https://supabase.com/docs/guides/auth/auth-smtp), [Google Routes setup](https://developers.google.com/maps/documentation/javascript/routes/start), [Google key restrictions](https://developers.google.com/maps/api-security-best-practices), [Google Maps billing](https://developers.google.com/maps/documentation/javascript/usage-and-billing).
