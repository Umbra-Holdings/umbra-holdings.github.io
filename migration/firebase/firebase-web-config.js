/* UMBRA FINANCIAL BANKING — Firebase web app configuration
 * Public client configuration only. Safe for browser use.
 * Never place service-account credentials, private keys, or Admin SDK secrets here.
 * Analytics is intentionally not initialised: it is not needed for authentication/data.
 */
const UMBRA_FIREBASE_CONFIG = Object.freeze({
  apiKey: "AIzaSyAhHp-6cgMOrRAKx8fM1xckXsgyflrCWik",
  authDomain: "umbra-financial-banking.firebaseapp.com",
  projectId: "umbra-financial-banking",
  storageBucket: "umbra-financial-banking.firebasestorage.app",
  messagingSenderId: "696244002607",
  appId: "1:696244002607:web:ba79d200e36540e6c90bda"
});

// Static-site compatible Firebase v10 compat bootstrap.
// This file is staged for the migration branch; it does not switch the live app.
(function () {
  if (!window.firebase) {
    console.error("Firebase SDK has not been loaded. Load the Firebase app/auth/firestore compat SDKs first.");
    return;
  }
  if (!firebase.apps.length) firebase.initializeApp(UMBRA_FIREBASE_CONFIG);
  window.umbraFirebase = Object.freeze({
    app: firebase.app(),
    auth: firebase.auth(),
    db: firebase.firestore()
  });
})();
