import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";

const rulesPath = new URL("../firestore.rules", import.meta.url);
const htmlPath = new URL("../../../index.html", import.meta.url);
let environment;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: "demo-umbra-financial-banking",
    firestore: { rules: fs.readFileSync(rulesPath, "utf8") }
  });
});
beforeEach(async () => environment.clearFirestore());
after(async () => environment.cleanup());

const profilePath = uid => `customers/${uid}`;
const accountPath = (uid, id = "current") => `customers/${uid}/accounts/${id}`;
const operationPath = (uid, accountId, id) => `customers/${uid}/accounts/${accountId}/transactions/${id}`;
const workspacePath = uid => `customers/${uid}/workspace/state`;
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
    await setDoc(doc(db, profilePath(uid)), {
      full_name: "Demo Customer", email: `${uid}@example.test`, customer_type: "personal",
      business_name: "", country: "United Kingdom", dob: "", address: ""
    });
    for (const id of ["current", "savings", "spaces"]) await setDoc(doc(db, accountPath(uid, id)), accountSeed(uid, id));
  });
}
function operation(uid, accountId, id, { type = "purchase", direction = "out", amountMinor = 5000, extra = {} } = {}) {
  const data = {
    account_id: accountId, user_id: uid, transaction_type: type, direction,
    amount_minor: amountMinor, amount: amountMinor / 100, currency: "GBP", status: "simulated",
    description: type === "transfer" ? "To Demo Recipient" : "Demo " + type,
    reference: "test", operation_id: id, created_at: serverTimestamp(), ...extra
  };
  if (type === "transfer") Object.assign(data, {
    recipient_name: "Demo Recipient", recipient_bank: "Test Bank",
    recipient_sort_code_last2: "00", recipient_account_last4: "0001"
  });
  return data;
}
async function commitOperation(db, uid, accountId, id, { type = "purchase", direction = "out", amountMinor = 5000, extra = {} } = {}) {
  const accountRef = doc(db, accountPath(uid, accountId));
  const opRef = doc(db, operationPath(uid, accountId, id));
  await runTransaction(db, async transaction => {
    const [accountSnapshot, operationSnapshot] = await Promise.all([transaction.get(accountRef), transaction.get(opRef)]);
    assert.equal(operationSnapshot.exists(), false);
    const current = accountSnapshot.data().balance_minor;
    const next = direction === "in" ? current + amountMinor : current - amountMinor;
    transaction.update(accountRef, { balance_minor: next, simulated_balance: next / 100, last_operation_id: id });
    transaction.set(opRef, operation(uid, accountId, id, { type, direction, amountMinor, extra }));
  });
}

test("inline application JavaScript parses", () => {
  const html = fs.readFileSync(htmlPath, "utf8");
  const start = html.indexOf("<script>", html.indexOf("firebase-web-config.js"));
  const end = html.indexOf("</script>", start);
  const source = html.slice(start + "<script>".length, end);
  assert.ok(source.trim());
  new vm.Script(source, { filename: fileURLToPath(htmlPath) });
});

test("customer can create a matching profile and only fixed synthetic accounts", async () => {
  const db = context("user-a");
  await assertSucceeds(setDoc(doc(db, profilePath("user-a")), {
    full_name: "Demo Customer", email: "user-a@example.test", customer_type: "personal",
    business_name: "", country: "United Kingdom", dob: "", address: ""
  }));
  const batch = writeBatch(db);
  for (const id of ["current", "savings", "spaces"]) batch.set(doc(db, accountPath("user-a", id)), accountSeed("user-a", id));
  await assertSucceeds(batch.commit());
  await assertFails(setDoc(doc(db, accountPath("user-a", "bonus")), accountSeed("user-a", "bonus")));
});

test("profile validation permits profile fields but rejects ownership changes", async () => {
  const db = context("user-a");
  await assertFails(setDoc(doc(db, profilePath("user-a")), {
    full_name: "Demo Customer", email: "other@example.test"
  }));
  await seed();
  await assertSucceeds(updateDoc(doc(db, profilePath("user-a")), { full_name: "Renamed Demo", address: "Demo address" }));
  await assertFails(updateDoc(doc(db, profilePath("user-a")), { role: "admin" }));
  await assertFails(updateDoc(doc(db, profilePath("user-a")), { email: "attacker@example.test" }));
});

test("customer reads are isolated and unauthenticated reads fail", async () => {
  await seed("user-a"); await seed("user-b");
  const dbA = context("user-a");
  await assertSucceeds(getDoc(doc(dbA, profilePath("user-a"))));
  await assertSucceeds(getDoc(doc(dbA, accountPath("user-a"))));
  await assertFails(getDoc(doc(dbA, profilePath("user-b"))));
  await assertFails(getDoc(doc(dbA, accountPath("user-b"))));
  await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), profilePath("user-a"))));
  await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), operationPath("user-a", "current", "x"))));
});

test("workspace metadata persists only for its signed-in owner", async () => {
  await seed("user-a"); await seed("user-b");
  const dbA = context("user-a");
  const path = workspacePath("user-a");
  await assertSucceeds(setDoc(doc(dbA, path), { bills: [{ id: "bill-1", name: "Demo bill" }], cardFrozen: false }));
  await assertSucceeds(getDoc(doc(dbA, path)));
  await assertFails(getDoc(doc(dbA, workspacePath("user-b"))));
  await assertFails(setDoc(doc(dbA, "customers/user-a/workspace/other"), { cardFrozen: false }));
  await assertFails(setDoc(doc(dbA, path), { role: "admin" }));
});

test("direct balance edits and standalone transaction writes fail", async () => {
  await seed(); const db = context("user-a");
  await assertFails(updateDoc(doc(db, accountPath("user-a")), { balance_minor: 1 }));
  await assertFails(setDoc(doc(db, operationPath("user-a", "current", "forged")), operation("user-a", "current", "forged")));
  await assertFails(updateDoc(doc(db, profilePath("user-a")), { user_id: "user-b" }));
});

test("atomic simulated transfer debit and transaction are allowed", async () => {
  await seed(); const db = context("user-a");
  await commitOperation(db, "user-a", "current", "transfer-1", { type: "transfer" });
  const account = (await getDoc(doc(db, accountPath("user-a")))).data();
  assert.equal(account.balance_minor, 240075);
  assert.equal(account.simulated_balance, 2400.75);
  assert.equal(account.last_operation_id, "transfer-1");
  assert.equal((await getDoc(doc(db, operationPath("user-a", "current", "transfer-1")))).data().amount_minor, 5000);
  await assertFails(setDoc(doc(db, operationPath("user-a", "current", "transfer-1")), operation("user-a", "current", "transfer-1", { type: "transfer" })));
});

test("atomic synthetic deposit credit is allowed and paired", async () => {
  await seed(); const db = context("user-a");
  await commitOperation(db, "user-a", "current", "deposit-1", {
    type: "deposit", direction: "in", amountMinor: 12000,
    extra: { income_type: "other", tax_withheld_minor: 0 }
  });
  assert.equal((await getDoc(doc(db, accountPath("user-a")))).data().balance_minor, 257075);
});

test("atomic purchase debit is allowed; negative and oversized operations fail", async () => {
  await seed(); const db = context("user-a");
  await commitOperation(db, "user-a", "current", "purchase-1", { type: "purchase" });
  const accountRef = doc(db, accountPath("user-a"));
  await assertFails(updateDoc(accountRef, { balance_minor: -1, simulated_balance: -0.01, last_operation_id: "negative" }));
  await assertFails(setDoc(doc(db, operationPath("user-a", "current", "big")), operation("user-a", "current", "big", { amountMinor: 10000001 })));
  await assertFails(setDoc(doc(db, operationPath("user-a", "current", "unpaired")), operation("user-a", "current", "unpaired")));
});
