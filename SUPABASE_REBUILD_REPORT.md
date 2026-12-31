# Umbra Supabase rebuild

## Result

The live repository's `main` branch now uses Supabase for authentication and the full demo workspace. The app no longer writes banking state, profile details, document metadata, recipients, bills, subscriptions, payment requests, or card display settings to browser local storage.

Supabase project: `dlzetcuuflxcsccjsgkz` (existing project, eu-west-1). The migration extended the existing schema and retained all existing rows.

## Data paths

- Account balances and account ownership: `public.demo_accounts`
- Transaction history: `public.demo_transactions`
- Customer profile: `public.profiles`
- Requests, recipients, recurring schedules, card state, document metadata, and demo card event metadata: `public.demo_workspaces`
- Balance-changing demo actions use the authenticated `record_demo_operation` RPC. A single database transaction locks the caller's account, validates the amount and operation, checks available balance, updates the balance, and inserts the transaction. The RPC validates the account owner and uses an operation UUID as the transaction key.
- Existing row-level security remains enabled. Workspace rows are owner-only. Account and transaction reads remain scoped to the signed-in owner. The trigger-only profile/account initializer is no longer callable by API roles.

Files:
- `supabase/migrations/20261231000000_umbra_supabase_backend_complete.sql`
- `supabase/migrations/20261231000001_validate_demo_operation_enums.sql`

## Verification

- JavaScript parsed successfully before commit.
- Confirmed the HTML contains no `localStorage` references or Firebase references.
- A rollback integration query credited and debited £0.01 through the RPC and verified the balance returned to its original value. The transaction was rolled back; no test transaction remains.
- Supabase security checks no longer report the public `SECURITY DEFINER` function. The remaining warning is the project's existing disabled leaked-password protection setting.

## Deployment

The app and service worker cache update are committed to `main`. GitHub Pages should publish from that branch; the public site could not be loaded by the available browser fetch, so this report does not claim a verified production page refresh.
