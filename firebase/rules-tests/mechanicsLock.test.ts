import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
// Dependencies live in firebase/functions/node_modules; load them from there.
const req = createRequire(resolve(__dirname, "../functions/package.json"));
const { initializeTestEnvironment, assertFails, assertSucceeds } = req("@firebase/rules-unit-testing");
const { doc, setDoc, updateDoc } = req("firebase/firestore");
type RulesTestEnvironment = Awaited<ReturnType<typeof initializeTestEnvironment>>;

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-driver-saathi",
    firestore: { rules: readFileSync(resolve(__dirname, "../firestore.rules"), "utf8"), host: "127.0.0.1", port: 8085 } });
});
afterAll(() => env.cleanup());

const PHONE = { firebase: { sign_in_provider: "phone" } };
const seed = (uid: string) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `mechanics/${uid}`),
  { uid, name: "M", shopName: "S", phone: "9876543210", categories: ["car"], rating: 4.5, totalJobs: 12, isOnline: false, lat: 1, lng: 2, geohash: "abc", updated_at: "x" }));
const mech = (uid: string) => env.authenticatedContext(uid, PHONE).firestore();
let n = 0; const fresh = () => `m${++n}`;

describe("mechanics rating/totalJobs/uid lock", () => {
  it("1 DENY rating change", async () => { const u = fresh(); await seed(u); await assertFails(updateDoc(doc(mech(u), `mechanics/${u}`), { rating: 5 })); });
  it("2 DENY totalJobs change", async () => { const u = fresh(); await seed(u); await assertFails(updateDoc(doc(mech(u), `mechanics/${u}`), { totalJobs: 13 })); });
  it("3 DENY uid change", async () => { const u = fresh(); await seed(u); await assertFails(updateDoc(doc(mech(u), `mechanics/${u}`), { uid: "other" })); });
  it("4 DENY rating+totalJobs+uid together", async () => { const u = fresh(); await seed(u); await assertFails(updateDoc(doc(mech(u), `mechanics/${u}`), { rating: 5, totalJobs: 99, uid: "other" })); });
  it("5 ALLOW fcmToken", async () => { const u = fresh(); await seed(u); await assertSucceeds(updateDoc(doc(mech(u), `mechanics/${u}`), { fcmToken: "t", fcmTokenUpdatedAt: "2026-12-04T00:00:00.000Z" })); });
  it("6 ALLOW lat/lng/geohash", async () => { const u = fresh(); await seed(u); await assertSucceeds(updateDoc(doc(mech(u), `mechanics/${u}`), { lat: 3, lng: 4, geohash: "xyz" })); });
  it("7 ALLOW isOnline toggle", async () => { const u = fresh(); await seed(u); await assertSucceeds(updateDoc(doc(mech(u), `mechanics/${u}`), { isOnline: true })); });
  it("8 ALLOW post-#9 profile save shape (merge, same uid, no rating/totalJobs/isOnline)", async () => {
    const u = fresh(); await seed(u);
    await assertSucceeds(setDoc(doc(mech(u), `mechanics/${u}`), { uid: u, name: "N", shopName: "S2", phone: "9876543211", categories: ["car", "bike"], customServices: [], charges: null, workingHours: null, lat: 1, lng: 2, geohash: "abc", serviceRadiusKm: 10, updated_at: "y" }, { merge: true }));
  });
  it("9 ALLOW admin changing rating/totalJobs/uid", async () => {
    const u = fresh(); await seed(u);
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("adm", { admin: true }).firestore(), `mechanics/${u}`), { rating: 1, totalJobs: 0, uid: "x" }));
  });
  it("10 DENY create with rating or totalJobs", async () => {
    const a = fresh(), b = fresh();
    await assertFails(setDoc(doc(mech(a), `mechanics/${a}`), { uid: a, name: "M", categories: ["car"], rating: null }));
    await assertFails(setDoc(doc(mech(b), `mechanics/${b}`), { uid: b, name: "M", categories: ["car"], totalJobs: 0 }));
  });
  it("11 ALLOW create without rating/totalJobs", async () => { const u = fresh(); await assertSucceeds(setDoc(doc(mech(u), `mechanics/${u}`), { uid: u, name: "M", categories: ["car"], phone: "9876543210", lat: 1, lng: 2, geohash: "abc", updated_at: "z" })); });
  it("12 regression DENY status/warnings/isVerified/phoneVerified", async () => {
    const u = fresh(); await seed(u); const d = doc(mech(u), `mechanics/${u}`);
    await assertFails(updateDoc(d, { status: "held" })); await assertFails(updateDoc(d, { warnings: 3 }));
    await assertFails(updateDoc(d, { isVerified: true })); await assertFails(updateDoc(d, { phoneVerified: true }));
  });
});
