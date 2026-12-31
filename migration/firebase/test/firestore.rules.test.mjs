import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";

const rulesPath = new URL("../firestore.rules", import.meta.url);
const htmlPath = new URL("../../../index.html", import.meta.url);
const projectId = "demo-umbra-financial-banking";
let environment;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: fs.readFileSync(rulesPath, "utf8") }
  });
});
beforeEach(async () => environment.clearFirestore());
after(async () => environment.cleanup());

const profilePath = uid => `customers/${uid}`;
const accountPath = (uid, id = "current") => `customers/${uid}/accounts/${id}`;
const transferPath = (uid, id, transferId) => `customers/${uid}/accounts/${id}/transactions/${transferId}`;
const accountSeed = (uid, id = "current") => ({
  user_id: uid, currency: "GBP", created_at: new Date(),
  ...(id === "current" ? { account_name: "Current account", balance_minor: 245075, simulated_balance: 2450.75 } :
      id === "savings" ? { account_name: "Savings pot", balance_minor: 520000, simulated_balance: 5200 } :
      { account_name: "Everyday pot", balance_minor: 38540, simulated_balance: 385.40 })
});
const context = (uid, email = `${uid}@example.test`) =>
  environment.authenticatedContext(uid, { email }).firestore();

async function seed(uid = "user-a") {
  await environment.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, profilePath(uid)), { full_name: "Demo Customer", email: `${uid}@example.test` });
    await setDoc(doc(db, accountPath(uid)), accountSeed(uid));
  });
}

function validTransfer(uid, accountId, transferId, amountMinor = 5000) {
  return {
    account_id: accountId, user_id: uid, transaction_type: "transfer", direction: "out",
    amount_minor: amountMinor, amount: amountMinor / 100, currency: "GBP", status: "simulated",
    description: "To Demo Recipient", recipient_name: "Demo Recipient", recipient_bank: "Test Bank",
    recipient_sort_code_last2: "00", recipient_account_last4: "0001", reference: "test",
    transfer_id: transferId, created_at: serverTimestamp()
  };
}

test("inline application JavaScript parses", () => {
  const html = fs.readFileSync(htmlPath, "utf8");
  const scriptStart = html.indexOf("<script>", html.indexOf("firebase-web-config.js"));
  const scriptEnd = html.indexOf("</script>", scriptStart);
  const scripts = [html.slice(scriptStart + "<script>".length, scriptEnd)].filter(source => source.trim());
  assert.equal(scripts.length, 1, "expected one inline application script");
  for (const source of scripts) new vm.Script(source, { filename: fileURLToPath(htmlPath) });
});

test("customer can create a matching profile and only fixed synthetic accounts", async () => {
  const db = context("user-a");
  await assertSucceeds(setDoc(doc(db, profilePath("user-a")), {
    full_name: "Demo Customer", email: "user-a@example.test"
  }));
  const batch = writeBatch(db);
  for (const id of ["current", "savings", "spaces"]) batch.set(doc(db, accountPath("user-a", id)), accountSeed("user-a", id));
  await assertSucceeds(batch.commit());
  await assertFails(setDoc(doc(db, accountPath("user-a", "bonus")), accountSeed("user-a", "bonus")));
});

test("profile rejects mismatched email and protected-field changes", async () => {
  const db = context("user-a");
  await assertFails(setDoc(doc(db, profilePath("user-a")), {
    full_name: "Demo Customer", email: "other@example.test"
  }));
  await seed();
  await assertSucceeds(updateDoc(doc(db, profilePath("user-a")), { full_name: "Renamed Demo" }));
  await assertFails(updateDoc(doc(db, profilePath("user-a")), { migrated_from: "attacker" }));
});

test("customer reads are isolated from other customer profiles and accounts", async () => {
  await seed("user-a");
  await seed("user-b");
  const dbA = context("user-a");
  await assertSucceeds(getDoc(doc(dbA, profilePath("user-a"))));
  await assertSucceeds(getDoc(doc(dbA, accountPath("user-a"))));
  await assertFails(getDoc(doc(dbA, profilePath("user-b"))));
  await assertFails(getDoc(doc(dbA, accountPath("user-b"))));
});

test("direct balance edits and standalone transactions are denied", async () => {
  await seed();
  const db = context("user-a");
  await assertFails(updateDoc(doc(db, accountPath("user-a")), { balance_minor: 1 }));
  await assertFails(setDoc(doc(db, transferPath("user-a", "current", "forged")), validTransfer("user-a", "current", "forged")));
});

test("atomic simulated debit and matching transaction are allowed", async () => {
  await seed();
  const db = context("user-a");
  const accountRef = doc(db, accountPath("user-a"));
  const transactionRef = doc(db, transferPath("user-a", "current", "transfer-1"));
  await assertSucceeds(runTransaction(db, async transaction => {
    const accountSnapshot = await transaction.get(accountRef);
    const duplicateSnapshot = await transaction.get(transactionRef);
    assert.equal(duplicateSnapshot.exists(), false);
    const current = accountSnapshot.data().balance_minor;
    transaction.update(accountRef, { balance_minor: current - 5000, last_transfer_id: "transfer-1" });
    transaction.set(transactionRef, validTransfer("user-a", "current", "transfer-1"));
  }));
  const savedAccount = await getDoc(accountRef);
  const savedTransaction = await getDoc(transactionRef);
  assert.equal(savedAccount.data().balance_minor, 240075);
  assert.equal(savedAccount.data().last_transfer_id, "transfer-1");
  assert.equal(savedTransaction.data().amount_minor, 5000);
  await assertFails(setDoc(transactionRef, validTransfer("user-a", "current", "transfer-1")));
});

test("negative balance, unpaired debit, and duplicate transaction are denied", async () => {
  await seed();
  const db = context("user-a");
  const accountRef = doc(db, accountPath("user-a"));
  await assertFails(updateDoc(accountRef, { balance_minor: -1, last_transfer_id: "negative" }));
  await assertFails(updateDoc(accountRef, { balance_minor: 240075, last_transfer_id: "missing" }));
  const transactionRef = doc(db, transferPath("user-a", "current", "duplicate"));
  const oversized = validTransfer("user-a", "current", "duplicate", 10000001);
  await assertFails(setDoc(transactionRef, oversized));
});
