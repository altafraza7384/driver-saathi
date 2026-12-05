import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  type Firestore,
} from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getFunctions, type Functions } from "firebase/functions";
import { Capacitor } from "@capacitor/core";
import { initAppCheck } from "./appCheck";

// Firebase WEB app config (Firebase console > Project settings > Your apps >
// Web app). These are public identifiers, not secrets. Values come from
// VITE_FIREBASE_* env vars — see firebase/.env.example.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

// App Check (monitor mode, init only). Must run right after initializeApp and
// before the other Firebase services are created. Fail-soft, see appCheck.ts.
initAppCheck(firebaseApp);

export const firebaseAuth: Auth = getAuth(firebaseApp);

/**
 * Firestore instance. On web, use the persistent (IndexedDB) local cache
 * with the multi-tab manager: repeat app opens render straight from the
 * local cache and sync in the background, instead of a cold network read
 * of every collection on every launch. Native (Capacitor) previously
 * kept the default in-memory instance, so the native app — the MAIN
 * distribution — re-read everything from the network on every launch
 * and showed loading/empty states offline (audit 2026-10-24). Native
 * now gets the persistent cache too, with the single-tab manager
 * (the multi-tab manager is a browser concept). Any failure (private
 * mode, missing IndexedDB, an already-initialized instance) falls back
 * to the default in-memory-cache instance.
 *
 * `let`, not `const`, on purpose: after terminate() (logout cache clear,
 * or a failed clear) the instance is dead and the app needs a fresh one
 * over the same IndexedDB store. reinitializeFirestore() below reassigns
 * this live binding, so every importer that reads `firebaseDb` at call
 * time (the adapter does) gets the new instance. Modules must NOT
 * capture it into their own const at import time.
 */
function createFirestore(app: FirebaseApp): Firestore {
  if (typeof indexedDB !== "undefined") {
    try {
      return initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: Capacitor.isNativePlatform()
            ? persistentSingleTabManager(undefined)
            : persistentMultipleTabManager(),
        }),
      });
    } catch (e) {
      console.warn("Firestore persistent cache unavailable; using default cache", e);
    }
  }
  return getFirestore(app);
}

export let firebaseDb: Firestore = createFirestore(firebaseApp);

/**
 * Rebuild the Firestore client over the same IndexedDB store, after the
 * previous instance was terminated (logout cache clear, or a clear that
 * failed after terminate). The local data — including any pending
 * unsynced writes — is still in IndexedDB, so nothing is discarded: the
 * new instance resumes syncing it. createFirestore() already falls back
 * to getFirestore() when the old instance is somehow still alive, so
 * this is safe to call even when terminate() itself failed.
 */
export function reinitializeFirestore(): void {
  firebaseDb = createFirestore(firebaseApp);
}

/**
 * Logout write gate (PR #30 fix 1). Between the pending-writes check and
 * terminate()+clear during sign-out, a new write landing in the queue
 * would be silently destroyed by the clear — the check already passed.
 * The sign-out flow closes this gate BEFORE the check and reopens it
 * right after, so the adapter rejects writes in that window with a
 * retryable error instead of losing them. It is closed only for that
 * short window (and never in normal operation), so no UI string or
 * behaviour changes anywhere else.
 */
let logoutWriteGateClosed = false;

export function closeLogoutWriteGate(): void {
  logoutWriteGateClosed = true;
}

export function openLogoutWriteGate(): void {
  logoutWriteGateClosed = false;
}

export function isLogoutWriteGateClosed(): boolean {
  return logoutWriteGateClosed;
}
export const firebaseStorage: FirebaseStorage = getStorage(firebaseApp);
// Staged Cloud Functions (firebase/functions) are deployed in asia-south1.
export const firebaseFunctions: Functions = getFunctions(firebaseApp, "asia-south1");
