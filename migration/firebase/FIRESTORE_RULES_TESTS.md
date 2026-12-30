# Firestore Security Rules test plan

Project: `umbra-financial-banking`
Rules file: `firestore.rules`
Scope: synthetic/demo data only.

## Before deployment

Use the Firebase Console Rules Playground / Rules Simulator against the proposed rules. Do not treat a static review as an executed test. Use two distinct test UIDs (for example, `user-a` and `user-b`) and an email claim for each authenticated test.

## Expected results

| Test | Auth context | Operation | Path / data | Expected |
|---|---|---|---|---|
| 1 | Signed out | Get | `customers/user-a` | Deny |
| 2 | UID `user-a` | Get | `customers/user-a` | Allow |
| 3 | UID `user-a` | Get | `customers/user-b` | Deny |
| 4 | UID `user-a` | List | `customers/user-a/accounts` | Allow |
| 5 | UID `user-a` | Get | `customers/user-a/accounts/account-1/transactions/txn-1` | Allow |
| 6 | UID `user-a` | Get | `customers/user-b/accounts/account-2` | Deny |
| 7 | UID `user-a` | Create | `customers/user-a`, with `full_name`, matching `email`, optional string `created_at` | Allow |
| 8 | UID `user-a` | Create | `customers/user-a`, with an email different from auth token email | Deny |
| 9 | UID `user-a` | Update | Own profile, changing only `full_name` or matching `email` | Allow |
| 10 | UID `user-a` | Update | Own profile, changing `created_at` or adding another field | Deny |
| 11 | UID `user-a` | Delete | `customers/user-a` | Deny |
| 12 | UID `user-a` | Create / Update / Delete | Own account or transaction document | Deny |
| 13 | UID `user-a` | Get / List / Write | Any unlisted collection path | Deny |

## Important implementation notes

- Customer profile document IDs must equal Firebase Authentication UIDs.
- Account and transaction documents are nested beneath the matching customer's UID path.
- Client reads are owner-scoped. Client writes to account and transaction records are blocked; trusted Admin SDK migration/import bypasses Firestore client rules.
- Profile creation requires `full_name` and an `email` matching the signed-in Firebase Auth token. Profile updates may change only `full_name` and/or matching `email`.
- These rules are an initial demo-data access policy, not a production banking security certification.
- Do not deploy until the simulator checks above pass. After deployment, repeat a minimal signed-in owner / cross-user denial check against the deployed rules.
