# UMBRA Financial Banking Firebase Rebuild Report

Updated: 2026-12-31

## Architecture

The static single-page UMBRA demonstration banking interface uses Firebase Authentication for customer identity and Firestore for customer profiles, synthetic accounts, integer-pence balances, transaction records, and owner-scoped workspace state. No historical customer or transaction data was imported. Browser storage is not used as the authoritative customer database.

The browser configuration targets Firebase project `umbra-financial-banking` and web app `1:696244002607:web:ba79d200e36540e6c90bda`. The Firebase web configuration is public client configuration and contains no service-account credentials.

## Rewritten and supporting files

- `index.html`: Firebase registration, verification gating, login/logout, reset flow, persistent session restoration, profile and workspace reads/writes, demo account operations, transactions, bills, purchases, and the existing responsive banking interface.
- `migration/firebase/firebase-web-config.js`: public app bootstrap and explicit localhost-only emulator selection.
- `migration/firebase/firestore.rules`: owner isolation, profile/workspace validation, fixed fictional account seeds, and paired atomic transaction/balance rules.
- `migration/firebase/firebase.json`, `package.json`, and emulator documentation: Auth/Firestore emulator configuration and test commands.
- `migration/firebase/test/firestore.rules.test.mjs`: rule and application script checks.
- `migration/firebase/test/app.e2e.test.mjs`: Chromium integration coverage for customer registration, verification, login, account seeding, simulated credit/purchase/transfer, bills, profile update, refresh, a second mobile session, logout, password reset, and console/network errors.
- `.github/workflows/firebase-rules-tests.yml`: emulator and browser test workflow.
- `sw.js`: updated cache version.

## Feature verification

| Feature | Implemented | Emulator tested | Live Firebase verified | Production deployed |
| --- | --- | --- | --- | --- |
| Registration, verification, login, logout, password reset, session restore | Yes | In current CI run | No | No |
| Profile and account seeding | Yes | In current CI run | No | No |
| Owner-only reads and workspace state | Yes | Rules suite; current CI run | No | No |
| Paired synthetic credit, purchase, and simulated debit | Yes | Rules and browser tests; current CI run | No | No |
| Bills, profile update, second browser session, mobile layout | Yes | Browser integration; current CI run | No | No |
| Firestore rules deployment | Rules prepared | Rules suite; current CI run | No | No |
| GitHub Pages publication | Prepared on migration branch | Not applicable | No | No |

The latest CI run is [run 52961560777](https://github.com/Umbra-Holdings/umbra-holdings.github.io/actions/runs/52961560777) for commit `36709e02d0c2b0363395953ab962fde04a2a0940`. A second run, [run 52961560777](https://github.com/Umbra-Holdings/umbra-holdings.github.io/actions/runs/52961560777), contains the rules change at the branch tip `ac8d3053fddf2d5d0e7a93f98265ba19d2a3b030` by the time this report was written. Both were still in progress when checked. Earlier runs failed; those failures were corrected in the latest commits, so the full suite is not yet reported as passing.

## Safety and limitations

The product is a demonstration only. Synthetic credits/debits do not move funds; no recipient is credited, and no real payment service is connected. Firebase Spark is the intended plan; no billing change was made.

The work environment has no Firebase CLI, gcloud CLI, application default credentials, or authenticated Firebase owner session. Therefore the live project’s Firestore database state, Auth provider/email configuration, authorized domains, Spark status, and deployed rules cannot be verified from this session. Firestore rules have not been deployed. The live website has not been switched to this branch, and no merge or GitHub Pages publish was performed. This avoids exposing a browser app that depends on unverified live rules and Auth settings.

## Exact next step to unblock production

An owner must provide a secure authenticated Firebase CLI session in the deployment environment (install the free Firebase CLI if needed, then run `firebase login` interactively; do not paste credentials into chat). With that session, verify the existing project is on Spark, Email/Password Auth is enabled, `umbra-holdings.github.io` is an authorized domain, and Firestore is available; deploy the rules; run live smoke checks; then merge the migration branch to the configured GitHub Pages source branch and verify the live website.

No secrets were committed. No historical records were imported. No paid services were enabled.
