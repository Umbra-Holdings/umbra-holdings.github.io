/**
 * Import Supabase bcrypt password hashes into Firebase Authentication.
 * Run only in a private, authenticated environment. Never commit source CSVs.
 *
 * Required: npm install firebase-admin csv-parse
 * Auth: gcloud auth application-default login
 * Env: GCLOUD_PROJECT=<Firebase project id>
 * Input: ./private/supabase-auth-users.csv
 */
const fs = require("node:fs");
const { parse } = require("csv-parse/sync");
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const projectId = process.env.GCLOUD_PROJECT;
const input = process.argv[2] || "./private/supabase-auth-users.csv";
if (!projectId) throw new Error("Set GCLOUD_PROJECT to the Firebase project ID.");
if (!fs.existsSync(input)) throw new Error("Private auth CSV not found.");

initializeApp({ credential: applicationDefault(), projectId });
const auth = getAuth();

function parseBool(value) {
  return value === true || String(value).toLowerCase() === "true" || value === "t" || value === "1";
}

(async () => {
  const rows = parse(fs.readFileSync(input), { columns: true, skip_empty_lines: true, bom: true });
  if (!rows.length) throw new Error("No user rows found.");
  const seenUids = new Set();
  const seenEmails = new Set();
  const records = rows.map((row, index) => {
    const uid = String(row.id || "").trim();
    const email = String(row.email || "").trim().toLowerCase();
    const hash = String(row.encrypted_password || "").trim();
    if (!uid || !email || !hash) throw new Error(`Missing UID, email or password hash at CSV row ${index + 2}; import stopped.`);
    if (!/^\$2[aby]\$\d{2}\$/.test(hash)) throw new Error(`Password hash at CSV row ${index + 2} does not look like bcrypt; import stopped.`);
    if (seenUids.has(uid) || seenEmails.has(email)) throw new Error("Duplicate UID/email in export; import stopped.");
    seenUids.add(uid); seenEmails.add(email);
    let metadata = {};
    try { metadata = row.raw_user_meta_data ? JSON.parse(row.raw_user_meta_data) : {}; } catch { metadata = {}; }
    const displayName = String(metadata.full_name || "").trim();
    return {
      uid,
      email,
      emailVerified: parseBool(row.email_verified),
      ...(displayName ? { displayName: displayName.slice(0, 256) } : {}),
      passwordHash: Buffer.from(hash, "utf8"),
    };
  });

  // Avoid Firebase importUsers replacing existing UIDs or creating duplicate emails.
  let pageToken;
  let existing = 0;
  do {
    const page = await auth.listUsers(1000, pageToken);
    existing += page.users.length;
    pageToken = page.pageToken;
  } while (pageToken);
  if (existing > 0) throw new Error(`Firebase Auth already contains ${existing} users. Refusing to overwrite or merge automatically.`);

  let imported = 0;
  let failed = 0;
  for (let i = 0; i < records.length; i += 1000) {
    const result = await auth.importUsers(records.slice(i, i + 1000), { hash: { algorithm: "BCRYPT" } });
    imported += records.slice(i, i + 1000).length - result.errors.length;
    failed += result.errors.length;
    for (const error of result.errors) {
      // Do not log record contents or hashes.
      console.error("Import failure at batch index:", error.index, "reason:", error.error?.message || error.reason || "unknown");
    }
  }
  console.log(JSON.stringify({ total: records.length, imported, failed, projectId }));
  if (failed) process.exitCode = 2;
})().catch(error => {
  console.error("Auth import stopped:", error.message);
  process.exitCode = 1;
});
