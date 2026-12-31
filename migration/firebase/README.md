# Firebase demo application

This directory contains the browser Firebase configuration, Firestore rules, emulator configuration, and automated tests for the UMBRA Financial Banking demonstration.

## Architecture

- Firebase Authentication handles account creation, email verification, sign-in, password reset, session restoration, and sign-out.
- Firestore stores customer profile fields, synthetic accounts, integer-pence balances, account-scoped transaction records, and owner-scoped workspace data such as bills, subscriptions, payment requests, saved recipients, card settings, and document metadata.
- Every browser-side balance operation is paired with an immutable transaction record in one Firestore transaction. Supported operations are a synthetic incoming credit, a simulated outgoing payment, a purchase, and a due simulated bill or subscription.
- A simulated outgoing payment records only the customer's own debit. It never credits another customer or sends a real payment.
- Browser storage is not used for customer financial or profile persistence. The optional local test mode connects only when the page is opened on localhost with `?firebaseEmulator=1`.

## Security model

Firestore rules require authentication, bind every customer document to the signed-in UID, permit only the fixed fictional account seeds, and validate paired transaction/account writes. Direct balance edits, unpaired or duplicate operation writes, cross-customer access, profile ownership changes, and record deletion are denied. Workspace metadata is owner-only and limited to the app's supported fields.

The demonstration client permits a signed-in customer to add a bounded fictional credit to their own account. Those balances are synthetic and have no financial value. Cross-customer transfers and real payments are not implemented.

## Tests

From this directory:

```sh
npm install
npx playwright install chromium
npm test
```

The test script starts only the local Authentication and Firestore emulators. It runs the Firestore rules suite and Chromium browser integration tests against a local static server. It does not connect to production Firebase.

## Project setup and deploy

The public browser configuration targets Firebase project `umbra-financial-banking` and app ID `1:696244002607:web:ba79d200e36540e6c90bda`. No server credentials are stored here.

An authenticated Firebase project owner must deploy `firestore.rules` to the existing project and verify Email/Password Auth, email templates, the `umbra-holdings.github.io` authorized domain, and the Firestore database before a production website cutover. This repository does not enable billing or provision paid services. No historical customer records are imported.
