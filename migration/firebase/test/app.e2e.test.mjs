import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const root = path.resolve(new URL("../../../", import.meta.url).pathname);
const configText = fs.readFileSync(path.join(root, "migration/firebase/firebase-web-config.js"), "utf8");
const apiKey = configText.match(/apiKey:\s*"([^"]+)"/)?.[1];
let server, browser, origin;
before(async () => {
  server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const allowed = new Set(["/", "/index.html", "/sw.js", "/manifest.webmanifest", "/icon.svg", "/migration/firebase/firebase-web-config.js"]);
    if (!allowed.has(pathname)) { res.writeHead(404); res.end("Not found"); return; }
    const file = pathname === "/" ? "index.html" : pathname.slice(1);
    const full = path.join(root, file);
    res.writeHead(200, { "Content-Type": file.endsWith(".js") ? "text/javascript" : file.endsWith(".svg") ? "image/svg+xml" : "text/html" });
    fs.createReadStream(full).pipe(res);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  await new Promise(resolve => server?.close(resolve));
});

test("browser registration, verification gate, Firebase records, activities, refresh, second session, and responsive layout", { timeout: 120000 }, async () => {
  assert.ok(apiKey, "public Firebase web configuration is present");
  const email = `demo-${Date.now()}@example.test`, password = "DemoPass!8765";
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await desktop.newPage();
  const pageErrors = [], consoleErrors = [], requestErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("requestfailed", request => { const reason = request.failure()?.errorText; if (reason !== "net::ERR_ABORTED") requestErrors.push(request.url()+": "+reason); });
  await page.goto(origin + "/?firebaseEmulator=1");
  await page.locator("#registerTab").click();
  await page.locator("#customerName").fill("Emulator Demo Customer");
  await page.locator("#customerEmail").fill(email);
  await page.locator("#registerPass").fill(password);
  await page.locator('#registerForm button[type="submit"]').click();
  await page.locator("#loginEmail").waitFor({ state: "visible", timeout: 20000 });
  const registrationMessage = await page.locator("#authMessage").innerText();
  assert.match(registrationMessage, /ready|verify.*email/i, "registration should create or resume the Firebase customer: "+registrationMessage+"; console="+consoleErrors.join(" | ")+"; requests="+requestErrors.join(" | "));
  const codesResponse = await fetch("http://127.0.0.1:9099/emulator/v1/projects/demo-umbra-financial-banking/oobCodes");
  assert.equal(codesResponse.ok, true, "Auth Emulator exposes the pending verification email");
  const codes = await codesResponse.json();
  const verification = codes.oobCodes.find(code => code.email === email && code.requestType === "VERIFY_EMAIL");
  assert.ok(verification?.oobLink, "registration requested an email verification link");
  const verifyResponse = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=${apiKey}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oobCode: verification.oobCode })
  });
  assert.equal(verifyResponse.ok, true, "generated verification code completes email verification");
  assert.equal((await verifyResponse.json()).emailVerified, true, "Auth Emulator marks the account verified");

  await page.locator("#loginEmail").fill(email);
  await page.locator("#loginPass").fill(password);
  await page.locator('#loginForm button[type="submit"]').click();
  try{await page.locator("body.session-active").waitFor({ timeout: 20000 });}
  catch(error){const state=await page.evaluate(()=>({message:document.querySelector("#authMessage")?.textContent,status:document.querySelector("#workspaceStatus")?.textContent,user:window.umbraFirebase.auth.currentUser?{emailVerified:window.umbraFirebase.auth.currentUser.emailVerified,email:window.umbraFirebase.auth.currentUser.email}:null}));throw new Error("Firebase login did not open the workspace: "+JSON.stringify(state)+"; console="+consoleErrors.join(" | ")+"; requests="+requestErrors.join(" | "));}
  let records = await page.evaluate(async () => {
    const uid = window.umbraFirebase.auth.currentUser.uid, customer = window.umbraFirebase.db.collection("customers").doc(uid);
    const [profile, accounts] = await Promise.all([customer.get(), customer.collection("accounts").get()]);
    return { uid, profile: profile.data(), accounts: accounts.docs.map(doc => ({ id: doc.id, balance_minor: doc.data().balance_minor })) };
  });
  assert.equal(records.profile.full_name, "Emulator Demo Customer");
  assert.deepEqual(records.accounts.map(account => account.id).sort(), ["current", "savings", "spaces"]);

  await page.locator('[data-go="receive"]:visible').first().click();
  await page.locator("#receiveAmount").fill("12.34");
  await page.locator("#receiveReference").fill("Emulator synthetic credit");
  await page.locator('#receiveForm button[type="submit"]').click();
  await page.locator("#receiveMessage").getByText(/saved to Firebase/i).waitFor({ timeout: 20000 });
  records = await page.evaluate(async () => {
    const uid = window.umbraFirebase.auth.currentUser.uid, ref = window.umbraFirebase.db.collection("customers").doc(uid).collection("accounts").doc("current");
    const account = await ref.get(), transactions = await ref.collection("transactions").get();
    return { balance_minor: account.data().balance_minor, transactions: transactions.size };
  });
  assert.equal(records.balance_minor, 246309);
  assert.equal(records.transactions, 1);

  await page.locator('.bottom [data-go="menu"]').click();
  await page.locator('#menu [data-go="subscriptions"]').click();
  await page.locator("#purchaseName").fill("Demo purchase");
  await page.locator("#purchaseAmount").fill("3.25");
  await page.locator('#purchaseForm button[type="submit"]').click();
  await page.locator("#purchaseMessage").getByText(/saved to Firebase/i).waitFor({ timeout: 20000 });
  await page.reload();
  await page.locator("body.session-active").waitFor({ timeout: 20000 });
  records = await page.evaluate(async () => {
    const uid = window.umbraFirebase.auth.currentUser.uid, ref = window.umbraFirebase.db.collection("customers").doc(uid).collection("accounts").doc("current");
    const account = await ref.get(), transactions = await ref.collection("transactions").get();
    return { balance_minor: account.data().balance_minor, transactions: transactions.size };
  });
  assert.equal(records.balance_minor, 245984);
  assert.equal(records.transactions, 2);

  await page.locator('.bottom [data-go="menu"]').click();
  await page.locator('#menu [data-go="bills"]').click();
  await page.locator("#billName").fill("Demo bill");
  await page.locator("#billAmount").fill("4.50");
  await page.locator("#billNextDate").fill("2099-01-01");
  await page.locator('#billForm button[type="submit"]').click();
  await page.getByText(/Recurring bill saved/i).waitFor({ timeout: 10000 });
  const workspaceSaved = await page.evaluate(async () => {
    const uid = window.umbraFirebase.auth.currentUser.uid;
    const snap = await window.umbraFirebase.db.collection("customers").doc(uid).collection("workspace").doc("state").get();
    return snap.exists && snap.data().bills?.some(bill => bill.name === "Demo bill");
  });
  assert.equal(workspaceSaved, true);

  await page.locator('.bottom [data-go="menu"]').click();
  await page.locator('#menu [data-go="transfer"]').click();
  await page.locator("#from").selectOption("current");
  await page.locator("#amount").fill("1.00");
  await page.locator("#payeeName").fill("Demo Recipient");
  await page.locator("#payeeBank").fill("Demo bank");
  await page.locator("#sortCode").fill("123456");
  await page.locator("#accountNumber").fill("12345678");
  await page.locator("#transferForm button[type=submit]").click();
  await page.locator("#confirmTransfer").click();
  await page.getByText(/No money was sent to the recipient/i).waitFor({ timeout: 20000 });
  records = await page.evaluate(async () => {
    const uid = window.umbraFirebase.auth.currentUser.uid, ref = window.umbraFirebase.db.collection("customers").doc(uid).collection("accounts").doc("current");
    const account = await ref.get(), transactions = await ref.collection("transactions").get();
    return { balance_minor: account.data().balance_minor, transactions: transactions.size };
  });
  assert.equal(records.balance_minor, 245884);
  assert.equal(records.transactions, 3);

  await page.locator('.bottom [data-go="menu"]').click();
  await page.locator('#menu [data-go="profile"]').click();
  await page.locator("#profileName").fill("Updated Emulator Customer");
  await page.locator('#profileForm button[type="submit"]').click();
  await page.getByText(/profile details were saved to Firebase/i).waitFor({ timeout: 20000 });
  assert.equal(await page.evaluate(async () => {
    const uid=window.umbraFirebase.auth.currentUser.uid;
    return (await window.umbraFirebase.db.collection("customers").doc(uid).get()).data().full_name;
  }), "Updated Emulator Customer");

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(origin + "/?firebaseEmulator=1");
  await mobilePage.locator("#loginEmail").fill(email);
  await mobilePage.locator("#loginPass").fill(password);
  await mobilePage.locator('#loginForm button[type="submit"]').click();
  await mobilePage.locator("body.session-active").waitFor({ timeout: 20000 });
  const mobileCheck = await mobilePage.evaluate(() => ({ viewport: innerWidth, pageWidth: document.documentElement.scrollWidth }));
  assert.ok(mobileCheck.pageWidth <= mobileCheck.viewport + 2, `mobile layout overflows: ${JSON.stringify(mobileCheck)}`);
  assert.equal(await mobilePage.evaluate(async () => {
    const uid = window.umbraFirebase.auth.currentUser.uid;
    return (await window.umbraFirebase.db.collection("customers").doc(uid).collection("accounts").doc("current").get()).data().balance_minor;
  }), 245884);
  await mobilePage.locator("#signOut").click();
  await mobilePage.waitForFunction(() => !document.body.classList.contains("session-active"), null, { timeout: 10000 });
  await page.locator("#signOut").click();
  await page.waitForFunction(() => !document.body.classList.contains("session-active"), null, { timeout: 10000 });
  await page.locator("#forgotPassword").click();
  await page.locator("#resetEmail").fill(email);
  await page.locator('#resetPasswordForm button[type="submit"]').click();
  await page.getByText(/password reset link has been sent/i).waitFor({ timeout: 20000 });
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(requestErrors, []);
  await mobile.close(); await desktop.close();
});
