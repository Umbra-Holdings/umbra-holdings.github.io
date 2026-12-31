# Firebase emulator and browser tests

Run the automated suite from this directory:

```sh
npm install
npx playwright install chromium
npm test
```

The test command starts only the local Firebase Authentication and Firestore emulators with project ID `demo-umbra-financial-banking`, then serves the static application on localhost for Chromium. It never connects to production Firebase. The application connects to emulators only with the explicit localhost query flag `?firebaseEmulator=1`.

The Firestore rules suite checks private owner reads, cross-customer and unauthenticated denial, profile validation, fixed synthetic account creation, workspace isolation, direct balance-write denial, atomic debit and synthetic-credit operations, and invalid or oversized operations.

The browser integration test exercises registration, email verification gating, sign-in, Firebase profile and account seeding, persisted synthetic credits and purchases, bills, refresh restoration, a second mobile browser session, logout, and mobile width overflow. GitHub Actions installs Chromium and runs both suites on the migration branch. Production Authentication email delivery, live Firestore rules, and live deployment require an authorized Firebase project session and are not covered by the emulator workflow.
