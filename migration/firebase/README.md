# Firebase demo backend

This directory contains the Firebase configuration, Firestore security rules, and emulator tests for the Umbra Financial demo.

## Runtime design

- Firebase Authentication identifies each demo customer.
- Firestore stores each customer's profile, synthetic account balances, and supported simulated transactions.
- Account balances use integer pence in `balance_minor`. The displayed decimal amount is a compatibility field for the interface.
- Registration creates a profile and three clearly fictional demo accounts. No real money or real banking data is used.
- The current client supports a persisted simulated outgoing transfer from the signed-in customer's own account. A transfer and its matching transaction record are committed atomically.
- Client-side local storage may hold interface preferences and demo-only features that have not yet been moved to Firestore. It is not authoritative for the supported Firestore account balances.

## Local security tests

From this directory, run:

```sh
npm install
npm test
```

The test suite starts the Firestore emulator and uses a demo project ID. It does not connect to a production Firebase project.

## Firebase project setup and deployment

Before enabling a live Firebase connection, an authorized project owner must confirm the project ID, web app configuration, Authentication providers, authorized domains, and Spark plan. Deploy the rules only after reviewing them against that project and confirming the demo account seeding behavior. Do not add service account keys or other private credentials to this repository.

The browser Firebase configuration is public client configuration. Firestore rules provide the access control; the configuration does not grant administrative access.

## Current scope

The rules restrict customer reads to the authenticated customer's UID path, permit only the fixed synthetic account seeds at account creation, and enforce a bounded atomic debit paired with its matching simulated transaction. Direct balance changes, unmatched transaction writes, cross-customer access, and customer deletion are denied. Cross-customer payments and server-driven features are not part of this Spark-only client.

No historical records are part of this setup. New demo registrations create fresh Firebase records.
