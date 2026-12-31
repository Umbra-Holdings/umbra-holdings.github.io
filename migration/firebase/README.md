# UMBRA FINANCIAL BANKING — Firebase migration kit

Status: Firebase frontend integrated on this migration branch only. No production deployment, Supabase change, customer import, or live cutover has occurred.

## Non-negotiable controls
- Firebase project must remain on the no-cost Spark plan. Do not add a billing account or upgrade to Blaze.
- Do not place service-account JSON, private keys, Supabase secret/service-role keys, password hashes, customer exports, or other private data in GitHub.
- Run migration scripts only in a trusted private environment (for example, the owner's authenticated Google Cloud Shell), never in the browser.
- Keep Supabase unchanged until Firebase authentication and Firestore data have been independently verified.
- The current public app is a demo. Import only the existing demo/customer records and do not treat balances as real money.

## Findings from the current app
- The migration-branch frontend now uses Firebase Authentication (Email/Password) with explicit LOCAL browser persistence, email verification, resend-verification, password-reset and password-confirmation flows.
- The migration-branch frontend reads the signed-in customer's profile and nested demo accounts from Firestore under `customers/{uid}` and `customers/{uid}/accounts/{accountId}`.
- New demo registrations create a Firebase Auth user, a Firestore customer profile, and three fixed fictional accounts. Display-name changes update Firebase Auth and Firestore. Optional profile fields, document filenames, and other simulator activity remain browser-local.
- The app's Supabase browser client and Supabase Auth calls have been removed from the migration-branch `index.html`. This is not a production cutover.
- Historical Supabase source tables for a future controlled migration: `profiles` and `demo_accounts`.
- Firestore is authoritative for the three demo-account balances. A simulated outgoing payment updates its balance and creates its transaction document in one Firestore transaction; rules require that paired debit and record. Imported historical transactions are read from Firestore. Other simulator activity (incoming examples, purchases, bills, subscriptions, pots, and requests) remains in per-user browser `localStorage` and is explicitly not cross-device persistent.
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
7. Firebase client integration is now implemented on `migration/firebase-full-2026-12-30`; it has not been browser-tested against the live Firebase project.
8. Run the automated Firestore Emulator Suite tests from this directory with `npm install && npm test`; GitHub Actions repeats them on the migration branch. Browser-level Auth email delivery, session restoration, mobile, and live-project checks still require the owner's Firebase authorization and a browser session.
9. Confirm the actual app hostname is listed in Firebase Authentication > Settings > Authorized domains, and verify the Firebase email action links return to the app.
10. Only after all tests, data reconciliation and security review pass may a separate explicit cutover decision be considered. Keep a rollback plan and do not delete the Supabase project or exports until the founder confirms migration success.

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
- Firebase SDKs and the staged web config are loaded by `index.html` on this migration branch. The service-worker cache was bumped to `umbra-financial-banking-v25` so the new frontend can be fetched.
- This branch is not the live website. Supabase remains unchanged and available for rollback; no production deployment has been made.
- Browser-level end-to-end testing, emulator compatibility tests, customer-data migration, and explicit cutover approval remain outstanding.

## Live Supabase inventory check (31 December 2026)

A read-only inventory was run against the connected Supabase project. Counts only were inspected; no customer rows, emails, password hashes, sessions, or other personal data were exported or changed.

| Source | Current rows |
|---|---:|
| `public.profiles` | 1 |
| `public.demo_accounts` | 3 |
| `public.demo_transactions` | 0 |
| Active non-anonymous `auth.users` | 1 |
| Bcrypt password hashes | 1 |

The single Auth user is currently **not email-confirmed**. Its password hash is bcrypt-formatted, so the existing Auth import script can preserve it using Firebase Admin SDK's BCRYPT import option, provided the private export includes `encrypted_password`. The import must preserve the unverified status; the customer must complete Firebase email verification before entering the workspace.

Referential-integrity checks returned zero profiles without Auth users, zero Auth users without profiles, zero accounts without profile owners, and zero transactions without accounts. No duplicate normalized Auth emails or missing password hashes were found. Re-run all counts and checks immediately before export because source data can change.

## Compatibility remediation on the migration branch

- Firestore profile validation now accepts the immutable `migrated_from: "supabase"` marker while preventing client updates to that marker.
- Profile validation now rejects empty names, caps `created_at` length, and guards for a missing Auth email claim.
- Firestore reads remain restricted to the signed-in owner's UID path. Unverified users can technically read only their own demo records; the frontend blocks workspace entry until email verification. This is a demo-data policy, not a production banking-data policy.
- The Firestore importer now maps account IDs to their owner IDs and rejects any transaction whose exported owner does not match its account owner.

These changes have been committed on `migration/firebase-full-2026-12-30` but have **not** been deployed to Firebase. Emulator compatibility tests and browser tests are still required before import or cutover.


## Persisted demo transfers and emulator tests

The account balance is stored as integer `balance_minor` (pence); legacy `simulated_balance` is retained during import for compatibility. The client can only decrease an account balance in the same atomic Firestore transaction that creates its matching simulated outgoing transaction. Firestore rules reject direct balance edits, credits, unpaired transactions, cross-customer access, oversized amounts, and transaction updates/deletes. These rules support an account holder's own simulated outgoing payment; they do not authorize a transfer to another customer's account. Cross-customer transfer would require a trusted backend, which this Spark-only migration intentionally does not add.

Run the emulator-only security tests with `npm install && npm test` in `migration/firebase`. The GitHub Actions workflow runs the same suite. It never connects to the production Firebase project. Do not deploy the staged rules until these tests pass and the live project is checked by its owner.
