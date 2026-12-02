# Accounts

Google sign-in and email/password sign-in both use Supabase. Configure Google OAuth in Supabase using CONNECT_AND_TEST.md. Run supabase/student-access.sql (also included in setup-mvp.sql) to classify the verified calling user's email. The exact student domain is mc.vjti.ac.in. Other emails receive Visitor, and admin membership remains separate. User-editable metadata never grants Student or Administrator status.

Demo mode uses local browser data. Use the form's Fill student login or Fill admin login button.

- Student email student@demo.local, password Student123!
- Administrator email admin@demo.local, password Admin123!

For real accounts, follow CONNECT_AND_TEST.md. Users can choose Sign in → Create an account, confirm their email, and sign in with their password. New users have ordinary access. Public confirmation emails require a configured email sender in Supabase. For initial login testing, create confirmed users directly in Supabase Authentication. Run supabase/admin-setup.sql to grant admin@example.com administrator access.

Use Authentication → URL Configuration to allow the local and deployed confirmation return URLs described in the setup guide. The confirmation return clears callback tokens and prompts for password sign-in. Passwords are never saved in browser storage. No database password or service-role key belongs in the frontend.

Login persists across tabs and browser restarts on the same website in the same browser profile. An account is required for administrator actions. QR visitors can browse and submit suggestions as guests. Signing out updates other open tabs. Sessions stored by the earlier version in sessionStorage migrate when that tab loads this version.
