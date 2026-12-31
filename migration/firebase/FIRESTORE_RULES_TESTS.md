# Firestore security rules tests

Run the automated emulator suite from this directory:

```sh
npm install
npm test
```

The test command starts only the local Firestore emulator with project ID
`demo-umbra-financial-banking`; it never connects to the production Firebase
project. GitHub Actions runs the same tests on pushes to the migration branch.

The suite checks owner reads, cross-customer denial, profile validation,
restricted account seeding, direct balance-write denial, atomic simulated
outgoing payments, negative balances, forged transaction records and duplicate
transaction IDs. It does not test live Firebase Authentication email delivery
or the production deployment.
