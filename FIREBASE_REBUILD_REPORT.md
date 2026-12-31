# UMBRA Financial Banking Firebase Rebuild Report

Updated: 2026-12-31

## Previous and new architecture

The starting site was a static single-page banking prototype whose interactive state was not backed by a complete Firebase data model.

The migration branch now connects Firebase Authentication for customer identity and Firestore for profiles, synthetic accounts, integer-pence balances, transaction records, and owner-scoped workspace state. Browser storage is not the authoritative customer database. No historical customer or transaction data was imported.

The browser configuration targets Firebase project `umbra-financial-banking` and web app `1:696244002607:web:ba79d200e36540e6c90bda`. It contains public client configuration only, with no service-account credentials.

## Files rewritten or added

- `index.html`: Firebase registration, verification gating, login/logout, password reset, session restoration, profile and workspace reads/writes, demo account operations, transactions, bills and purchases, existing responsive banking interface, and accessible account-switch navigation.
- `migration/firebase/firebase-web-config.js`: public Firebase app bootstrap and explicit localhost-only emulator selection.
- `migration/firebase/firestore.rules`: owner isolation, profile/workspace validation, fixed fictional account seeds, and paired atomic transaction/balance rules.
- `migration/firebase/firebase.json`, `package.json`, and emulator documentation: Authentication/Firestore emulator configuration and test commands.
- `migration/firebase/test/firestore.rules.test.mjs`: inline script and Firestore security-rule tests.
- `migration/firebase/test/app.e2e.test.mjs`: Chromium integration coverage for registration, email verification, login, account seeding, simulated credit, purchase, bill, transfer, profile update, refresh, second mobile session, logout, password reset, and runtime/network errors.
- `.github/workflows/firebase-rules-tests.yml`: emulator and Chromium workflow.
- `sw.js`: updated cache version.
- `FIREBASE_REBUILD_REPORT.md`: this implementation and deployment status report.

## Feature status

| Feature | Implemented | Emulator tested | Live Firebase verified | Production deployed |
| --- | --- | --- | --- | --- |
| Registration, email verification, login, logout, password reset, session restore | Yes | Yes | No | No |
| Profile and fictional account creation | Yes | Yes | No | No |
| Owner-only records and workspace state | Yes | Yes | No | No |
| Paired synthetic credit, purchase, and simulated debit | Yes | Yes | No | No |
| Bills, profile updates, cross-session persistence, mobile layout | Yes | Yes | No | No |
| Firestore rules deployment | Prepared | Rules tests passed | No | No |
| GitHub Pages publication | Prepared on migration branch | Not applicable | No | No |

The passing [GitHub Actions run 52966122603](https://github.com/Umbra-Holdings/umbra-holdings.github.io/actions/runs/52966122603) tested migration commit `6220d48f7a784e0f288c00ceae48fa55ea9187e8`. It passed the full 10-test command: nine Firestore rules tests plus the browser integration test. The rules tests include owner isolation, unauthenticated denial, profile validation, fixed account seeds, direct balance-edit denial, atomic synthetic debit/credit, and rejection of invalid operations.

## Firebase services and demonstration limits

Firebase Authentication and Firestore are implemented and emulator tested. Synthetic credits and debits do not move funds; no recipient is credited, and no real payment service is connected. All activity remains a demonstration with no monetary value. No billing change or paid service was made.

Live Firebase Auth settings, email delivery, Firestore database availability, deployed rules, authorized domains, and Spark plan have not been verified. The work environment has no Firebase CLI, gcloud CLI, application default credentials, or authenticated Firebase owner session. Firestore rules are therefore not deployed.

## Website and deployment status

The live URL remains [https://umbra-holdings.github.io/](https://umbra-holdings.github.io/). The rewritten Firebase site has not been merged to the Pages source branch or published. The existing public site was observed still serving the prior prototype.

No merge, rules deployment, or Pages publication was performed because the Firebase project’s live configuration and rules could not be verified. The migration code is committed to branch `migration/firebase-full-2026-12-30`; it is not the production branch.

## Exact next step to unblock production

An owner must provide a secure authenticated Firebase CLI session in the deployment environment (install the free Firebase CLI if needed, then run `firebase login` interactively; do not paste credentials into chat). From that session, verify the existing project remains on Spark, Email/Password Auth is enabled, `umbra-holdings.github.io` is an authorized domain, and Firestore is available. Then deploy the rules, run live smoke checks, merge the migration branch to the configured GitHub Pages source branch, and verify the production URL.

No secrets were committed. No historical records were imported. No paid services were enabled.
