# UMBRA FINANCIAL BANKING — Firebase migration kit

Status: preparation only. This branch does not change the live site or Supabase project.

## Non-negotiable controls
- Firebase project must remain on the no-cost Spark plan. Do not add a billing account or upgrade to Blaze.
- Do not place service-account JSON, private keys, Supabase secret/service-role keys, password hashes, customer exports, or other private data in GitHub.
- Run migration scripts only in a trusted private environment (for example, the owner's authenticated Google Cloud Shell), never in the browser.
- Keep Supabase unchanged until Firebase authentication and Firestore data have been independently verified.
- The current public app is a demo. Import only the existing demo/customer records and do not treat balances as real money.

## Findings from the current app
- Current frontend authenticates through Supabase Auth.
- Supabase public tables currently used by the app: `profiles` and `demo_accounts`.
- The app reads account seed balances from `demo_accounts`, but most demo activity (including simulated transfers and transaction history) is currently stored in per-user browser `localStorage`. Those browser-local records are not in Supabase and cannot be bulk-exported centrally; users' own browsers would need an authenticated one-time sync if we later choose to migrate that local state.
- The app contains a reference to `demo_transactions` in the known Supabase schema, but current frontend code does not query it. Export it anyway if it contains records.

## Password migration feasibility
Supabase Auth stores bcrypt hashes in `auth.users.encrypted_password`. Firebase Admin SDK supports importing bcrypt password hashes. The Supabase normal Auth user-list API does not expose password hashes; use the Supabase SQL Editor to export the column. Do not send the export to ChatGPT or commit it to this repository.

Run this query in Supabase SQL Editor and download the result as CSV to a private location:
```sql
select
  id,
  email,
  encrypted_password,
  (email_confirmed_at is not null) as email_verified,
  raw_user_meta_data,
  created_at
from auth.users
where deleted_at is null
  and coalesce(is_anonymous, false) = false
  and email is not null;
```
The hash column is sensitive authentication material. Restrict access, do not email it, and securely delete temporary exports after verified import. Firebase import supports up to 1,000 users per call and uses the existing Supabase UUID as Firebase UID to preserve references.

If Supabase SQL export does not include `encrypted_password`, stop; do not attempt to obtain it through the public API. The fallback is a customer password-reset journey.

## Required data exports
Export these result sets as CSV from Supabase SQL Editor:
```sql
select id, full_name, email, created_at from public.profiles;
```
```sql
select id, user_id, account_name, currency, simulated_balance, created_at
from public.demo_accounts;
```
```sql
select t.id, t.account_id, a.user_id, t.transaction_type, t.description,
       t.amount, t.status, t.created_at
from public.demo_transactions t
join public.demo_accounts a on a.id = t.account_id;
```
The last query preserves the owner relationship for transaction records.

## Planned Firestore layout
- `customers/{supabaseUserId}` — profile
- `customers/{supabaseUserId}/accounts/{accountId}` — demo account
- `customers/{supabaseUserId}/accounts/{accountId}/transactions/{transactionId}` — existing demo transaction

Using the original UUID as Firebase UID and Firestore customer document ID preserves the existing ownership references. Do not change account IDs.

## Free-plan constraints
- Firebase Authentication Spark email/password verification: up to 1,000 verification emails/day.
- Password reset emails: up to 150/day.
- Account creation: 100 new accounts/hour per IP.
- Firestore free quota: 1 GiB stored, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day, 10 GiB outbound/month.
- Quota exhaustion can disable the affected product until the quota period resets. This is not unlimited capacity.
- Do not enable Identity Platform, Cloud Functions, paid Google Cloud products, or Blaze billing for this migration.

## Cutover gates
1. Owner creates a Firebase project on Spark and registers the web app.
2. Owner exports the Supabase CSV files privately.
3. Verify hash column exists and bcrypt values look valid; never print the hash values.
4. Run Auth import and check all users, verified states, and import errors.
5. Import profiles/accounts/transactions into Firestore and compare row counts and IDs.
6. Deploy and test Firebase security rules in the Firebase Rules Playground / Emulator.
7. Implement and test Firebase client integration on a separate branch.
8. Test existing users, new registration, verification, password reset, logout, session restore, customer isolation, and Firestore reads.
9. Only after all gates pass, replace Supabase client code and publish. Keep a rollback plan and do not delete the Supabase project or exports until the founder confirms migration success.

## What is not migrated automatically
- Existing browser-local `umbraMoneyDemoV1:{uid}` records (simulated activity, pots, requests, cards, bills, subscriptions and other local state).
- Supabase Auth sessions. Customers will need to sign in again after cutover.
- Any unexported records or files.

## Security
The migration runner must use Application Default Credentials from the owner's authenticated environment. Never use a Firebase service-account private key in frontend code or GitHub. Do not put customer exports in this repository.

## Firebase web app configuration staged
- Web app registered: `a Financial Banking`.
- App ID: `1:696244002607:web:ba79d200e36540e6c90bda`.
- Project ID: `umbra-financial-banking`.
- Public browser configuration is stored in `firebase-web-config.js` on this migration branch.
- Analytics is intentionally not initialised; it is not required for authentication or Firestore and is not needed for this migration.
- The bootstrap is not yet loaded by the live app. Supabase remains the active authentication/data backend until customer import, rules verification, frontend integration tests, and explicit cutover readiness are complete.
