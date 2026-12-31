/**
 * Import exported Supabase public demo tables into Firestore.
 * Run only after Auth import and only against a new/empty Firestore database.
 *
 * Required: npm install firebase-admin csv-parse
 * Auth: gcloud auth application-default login
 * Env: GCLOUD_PROJECT=<Firebase project id>
 * Inputs: ./private/profiles.csv, ./private/demo_accounts.csv,
 *         ./private/demo_transactions.csv
 */
const fs = require("node:fs");
const { parse } = require("csv-parse/sync");
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const projectId = process.env.GCLOUD_PROJECT;
const dir = process.argv[2] || "./private";
if (!projectId) throw new Error("Set GCLOUD_PROJECT to the Firebase project ID.");
function readCsv(name) {
  const path = require("node:path").join(dir, name);
  if (!fs.existsSync(path)) throw new Error("Missing private export: " + name);
  return parse(fs.readFileSync(path), { columns: true, skip_empty_lines: true, bom: true });
}
initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore();

function required(row, field, file) {
  const value = String(row[field] ?? "").trim();
  if (!value) throw new Error("Missing " + field + " in " + file + "; import stopped.");
  return value;
}
function numeric(row, field, file) {
  const value = Number(row[field]);
  if (!Number.isFinite(value)) throw new Error("Invalid " + field + " in " + file + "; import stopped.");
  return value;
}
function minorUnits(row, field, file) {
  const value = numeric(row, field, file);
  const minor = Math.round(value * 100);
  if (!Number.isSafeInteger(minor) || minor < 0 || Math.abs(value * 100 - minor) > 0.000001) {
    throw new Error("Invalid " + field + " minor-unit amount in " + file + "; import stopped.");
  }
  return minor;
}
async function commitChunks(ops) {
  for (let i = 0; i < ops.length; i += 450) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + 450)) batch.set(op.ref, op.data, { merge: false });
    await batch.commit();
  }
}

(async () => {
  const existing = await db.collection("customers").limit(1).get();
  if (!existing.empty) throw new Error("Firestore customers collection is not empty. Refusing to overwrite.");
  const profiles = readCsv("profiles.csv");
  const accounts = readCsv("demo_accounts.csv");
  const transactions = readCsv("demo_transactions.csv");

  const profileIds = new Set();
  const profileOps = profiles.map(row => {
    const id = required(row, "id", "profiles.csv");
    if (profileIds.has(id)) throw new Error("Duplicate profile ID; import stopped.");
    profileIds.add(id);
    return {
      ref: db.collection("customers").doc(id),
      data: {
        full_name: String(row.full_name || ""),
        email: String(row.email || ""),
        created_at: String(row.created_at || ""),
        migrated_from: "supabase",
      },
    };
  });

  const accountIds = new Set();
  const accountOwners = new Map();
  const accountOps = accounts.map(row => {
    const id = required(row, "id", "demo_accounts.csv");
    const userId = required(row, "user_id", "demo_accounts.csv");
    if (!profileIds.has(userId)) throw new Error("Account owner has no exported profile; import stopped.");
    if (accountIds.has(id)) throw new Error("Duplicate account ID; import stopped.");
    accountIds.add(id);
    accountOwners.set(id, userId);
    return {
      ref: db.collection("customers").doc(userId).collection("accounts").doc(id),
      data: {
        user_id: userId,
        account_name: required(row, "account_name", "demo_accounts.csv"),
        currency: String(row.currency || "GBP").trim(),
        simulated_balance: numeric(row, "simulated_balance", "demo_accounts.csv"),
        balance_minor: minorUnits(row, "simulated_balance", "demo_accounts.csv"),
        created_at: String(row.created_at || ""),
        migrated_from: "supabase",
      },
    };
  });

  const transactionIds = new Set();
  const transactionOps = transactions.map(row => {
    const id = required(row, "id", "demo_transactions.csv");
    const accountId = required(row, "account_id", "demo_transactions.csv");
    const userId = required(row, "user_id", "demo_transactions.csv");
    if (!accountIds.has(accountId) || !profileIds.has(userId)) throw new Error("Transaction owner/account is missing from exports; import stopped.");
    if (accountOwners.get(accountId) !== userId) throw new Error("Transaction owner does not match the owning account; import stopped.");
    if (transactionIds.has(id)) throw new Error("Duplicate transaction ID; import stopped.");
    transactionIds.add(id);
    return {
      ref: db.collection("customers").doc(userId).collection("accounts").doc(accountId).collection("transactions").doc(id),
      data: {
        account_id: accountId,
        user_id: userId,
        transaction_type: required(row, "transaction_type", "demo_transactions.csv"),
        description: String(row.description || ""),
        amount: numeric(row, "amount", "demo_transactions.csv"),
        status: String(row.status || "simulated"),
        created_at: String(row.created_at || ""),
        migrated_from: "supabase",
      },
    };
  });

  await commitChunks([...profileOps, ...accountOps, ...transactionOps]);
  console.log(JSON.stringify({
    projectId,
    profiles: profileOps.length,
    demo_accounts: accountOps.length,
    demo_transactions: transactionOps.length,
    firestoreDocumentsWritten: profileOps.length + accountOps.length + transactionOps.length,
  }));
})().catch(error => {
  console.error("Firestore import stopped:", error.message);
  process.exitCode = 1;
});
