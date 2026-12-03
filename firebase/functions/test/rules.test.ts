import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { initializeTestEnvironment, assertFails, assertSucceeds, RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-driver-saathi",
    firestore: { rules: readFileSync(resolve(__dirname, "../../firestore.rules"), "utf8"), host: "127.0.0.1", port: 8085 } });
});
afterAll(() => env.cleanup());

describe("per-user isolation", () => {
  it("owner can write own transaction", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("alice").firestore(), "users/alice/transactions/t1"), { user_id: "alice", amount: 100 }));
  });
  it("other user cannot read it", async () => {
    await assertFails(getDoc(doc(env.authenticatedContext("bob").firestore(), "users/alice/transactions/t1")));
  });
  it("cannot spoof user_id", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), "users/alice/notes/n1"), { user_id: "bob" }));
  });
  it("client cannot touch AI quota", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), "users/alice/aiUsage/x"), { request_count: 0 }));
  });
  it("chat messages are append-only", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice/chat_messages/m1"), { user_id: "alice", content: "hi" }));
    await assertFails(updateDoc(doc(db, "users/alice/chat_messages/m1"), { content: "x" }));
  });
});

describe("admin & plans", () => {
  it("user cannot self-grant roles", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), "roles/alice"), { roles: ["admin"] }));
  });
  it("non-admin cannot write plans", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), "subscription_plans/p"), { billing_interval: "free", price_inr: 0, is_active: true }));
  });
  it("admin cannot create free plan with price", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("adm", { admin: true }).firestore(), "subscription_plans/p"), { billing_interval: "free", price_inr: 99, is_active: true }));
  });
  it("admin can create valid plan", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("adm", { admin: true }).firestore(), "subscription_plans/p"), { billing_interval: "free", price_inr: 0, is_active: true }));
  });
});

// Owner decision 2026-11-21: an email/password account with an unverified
// email cannot read or write its own data until verified. Google sign-in is
// verified by Google; phone sign-in (mechanics) has no email and stays
// exempt; admin paths are unaffected.
const PW_UNVERIFIED = { email_verified: false, firebase: { sign_in_provider: "password" } };
const PW_VERIFIED = { email_verified: true, firebase: { sign_in_provider: "password" } };
const GOOGLE = { email_verified: true, firebase: { sign_in_provider: "google.com" } };
const PHONE = { firebase: { sign_in_provider: "phone" } };

describe("email verification gate (owner decision 2026-11-21)", () => {
  it("unverified password user cannot READ their own profile doc", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/alice"), { user_id: "alice", full_name: "A" }));
    await assertFails(getDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "users/alice")));
  });
  it("unverified password user cannot WRITE their own profile doc", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "users/alice"), { user_id: "alice", full_name: "A" }));
  });
  it("unverified password user cannot READ their own collection data", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/alice/transactions/t1"), { user_id: "alice", amount: 100 }));
    await assertFails(getDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "users/alice/transactions/t1")));
  });
  it("unverified password user cannot WRITE their own collection data", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "users/alice/transactions/t1"), { user_id: "alice", amount: 100 }));
  });
  it("unverified password user cannot create their own insurance lead", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "insurance_leads/l1"), { user_id: "alice", consent: true, status: "new", name: "D" }));
  });
  it("unverified password user cannot create an SOS request", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "sos_requests/r1"), { driverId: "alice", status: "pending", category: "car" }));
  });
  it("unverified password user cannot create SOS details even for their own existing request (gate applies before ownership)", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "sos_requests/r2"),
      { driverId: "alice", status: "pending", category: "car", approxLat: 18.5, approxLng: 73.8 }));
    await assertFails(setDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "sos_request_details/r2"),
      { id: "r2", requestId: "r2", driverId: "alice", driverPhone: "9876543210" }));
  });
  it("unverified password user CAN cancel their own existing SOS (narrow closure: status to cancelled only)", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "sos_requests/r3"),
      { driverId: "alice", status: "pending", category: "car", approxLat: 18.5, approxLng: 73.8 }));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "sos_requests/r3"),
      { status: "cancelled", updated_at: "2026-11-22T00:00:00.000Z" }));
  });
  it("unverified password user CANNOT mark their own SOS completed (completion + rating need a verified email)", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "sos_requests/r4"),
      { driverId: "alice", status: "accepted", category: "car", approxLat: 18.5, approxLng: 73.8 }));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "sos_requests/r4"),
      { status: "completed", updated_at: "2026-11-22T00:00:00.000Z" }));
  });
  it("unverified password user CANNOT change any other field while cancelling (narrow closure is not an open update)", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "sos_requests/r5"),
      { driverId: "alice", status: "pending", category: "car", approxLat: 18.5, approxLng: 73.8 }));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "sos_requests/r5"),
      { status: "cancelled", rating: 1, updated_at: "2026-11-22T00:00:00.000Z" }));
  });
  it("unverified password user CANNOT cancel someone else's SOS", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "sos_requests/r6"),
      { driverId: "bob", status: "pending", category: "car", approxLat: 18.5, approxLng: 73.8 }));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "sos_requests/r6"),
      { status: "cancelled", updated_at: "2026-11-22T00:00:00.000Z" }));
  });
  it("verified password user CAN read and write their own profile and data", async () => {
    const db = env.authenticatedContext("alice", PW_VERIFIED).firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice"), { user_id: "alice", full_name: "A" }));
    await assertSucceeds(getDoc(doc(db, "users/alice")));
    await assertSucceeds(setDoc(doc(db, "users/alice/transactions/t1"), { user_id: "alice", amount: 100 }));
    await assertSucceeds(getDoc(doc(db, "users/alice/transactions/t1")));
  });
  it("Google sign-in user CAN read and write their own data (Google verifies the email)", async () => {
    const db = env.authenticatedContext("alice", GOOGLE).firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice"), { user_id: "alice", full_name: "A" }));
    await assertSucceeds(setDoc(doc(db, "users/alice/transactions/t1"), { user_id: "alice", amount: 100 }));
  });
  it("phone sign-in user (mechanic flow) stays exempt: can create own mechanic profile", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("mech1", PHONE).firestore(), "mechanics/mech1"), { name: "M", categories: ["car"] }));
  });
  it("verified user still CANNOT read another user's data (non-owner denied)", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/alice/transactions/t1"), { user_id: "alice", amount: 100 }));
    await assertFails(getDoc(doc(env.authenticatedContext("bob", PW_VERIFIED).firestore(), "users/alice/transactions/t1")));
  });
  it("admin CAN still read an unverified user's profile (admin paths unaffected)", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users/alice"), { user_id: "alice", full_name: "A" }));
    await assertSucceeds(getDoc(doc(env.authenticatedContext("adm", { admin: true }).firestore(), "users/alice")));
  });
  it("unverified user cannot read their own insurance lead, admin can", async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "insurance_leads/l1"), { user_id: "alice", consent: true, status: "new", name: "D" }));
    await assertFails(getDoc(doc(env.authenticatedContext("alice", PW_UNVERIFIED).firestore(), "insurance_leads/l1")));
    await assertSucceeds(getDoc(doc(env.authenticatedContext("adm", { admin: true }).firestore(), "insurance_leads/l1")));
  });
});

describe("malformed-data hardening", () => {
  it("owner cannot create a profile with an object-valued full_name", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), "users/alice"), { full_name: { bad: true } }));
  });
  it("owner can create a normal profile", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("alice").firestore(), "users/alice"), { full_name: "Test Driver", phone: "+919999999999" }));
  });
  it("owner cannot update full_name to an object", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice"), { full_name: "A" }));
    await assertFails(updateDoc(doc(db, "users/alice"), { full_name: { bad: true } }));
  });
  it("owner can still update a normal profile field", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice"), { full_name: "A" }));
    await assertSucceeds(updateDoc(doc(db, "users/alice"), { full_name: "B", vehicle_number: "MH12AB1234" }));
  });
  it("lead with an object-valued name is rejected", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), "insurance_leads/ml1"), { user_id: "alice", consent: true, status: "new", name: { bad: true } }));
  });
  it("normal lead is accepted", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("alice").firestore(), "insurance_leads/ml1"), { user_id: "alice", consent: true, status: "new", name: "Driver", phone: "+919999999999" }));
  });
  it("admin cannot update a lead text field to an object", async () => {
    const adb = env.authenticatedContext("adm", { admin: true }).firestore();
    await assertSucceeds(setDoc(doc(env.authenticatedContext("alice").firestore(), "insurance_leads/l2"), { user_id: "alice", consent: true, status: "new", name: "Driver" }));
    await assertFails(updateDoc(doc(adb, "insurance_leads/l2"), { name: { bad: true } }));
  });
  it("admin can still update lead status and commission", async () => {
    const adb = env.authenticatedContext("adm", { admin: true }).firestore();
    await assertSucceeds(setDoc(doc(env.authenticatedContext("alice").firestore(), "insurance_leads/l3"), { user_id: "alice", consent: true, status: "new", name: "Driver" }));
    await assertSucceeds(updateDoc(doc(adb, "insurance_leads/l3"), { status: "contacted", commission_amount: 500, commission_note: "ok" }));
  });
});

// Profile-email consistency (audit H-M1): the profile email must equal the
// caller's Auth token email, so a user cannot write another account's
// identity (e.g. the admin-only address) into their profile. Fresh doc ids
// throughout — the emulator persists state across tests.
describe("profile-email consistency (audit H-M1)", () => {
  const ADMIN_EMAIL = "altafraza7384@gmail.com";
  it("owner CAN create a profile with email == own Auth email", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("pec1", { email: "pec1@example.com" }).firestore(), "users/pec1"), { email: "pec1@example.com", full_name: "A" }));
  });
  it("owner CANNOT create a profile with someone else's email (admin-only address)", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("pec2", { email: "pec2@example.com" }).firestore(), "users/pec2"), { email: ADMIN_EMAIL, full_name: "A" }));
  });
  it("owner CANNOT create a profile with any email when the token has none", async () => {
    await assertFails(setDoc(doc(env.authenticatedContext("pec3").firestore(), "users/pec3"), { email: "pec3@example.com" }));
  });
  it("owner CAN still create a profile with no email field (and with null when the token has none)", async () => {
    await assertSucceeds(setDoc(doc(env.authenticatedContext("pec4").firestore(), "users/pec4"), { full_name: "A" }));
    await assertSucceeds(setDoc(doc(env.authenticatedContext("pec5").firestore(), "users/pec5"), { email: null }));
  });
  it("owner CANNOT change their profile email to someone else's", async () => {
    const db = env.authenticatedContext("pec6", { email: "pec6@example.com" }).firestore();
    await assertSucceeds(setDoc(doc(db, "users/pec6"), { email: "pec6@example.com" }));
    await assertFails(updateDoc(doc(db, "users/pec6"), { email: ADMIN_EMAIL }));
  });
  it("owner CAN still update other fields without touching email", async () => {
    const db = env.authenticatedContext("pec7", { email: "pec7@example.com" }).firestore();
    await assertSucceeds(setDoc(doc(db, "users/pec7"), { email: "pec7@example.com", full_name: "A" }));
    await assertSucceeds(updateDoc(doc(db, "users/pec7"), { full_name: "B", vehicle_number: "MH12AB1234" }));
  });
  it("admin CAN still set any profile email (block/plan admin paths unaffected)", async () => {
    const adb = env.authenticatedContext("adm", { admin: true }).firestore();
    await assertSucceeds(setDoc(doc(env.authenticatedContext("pec8", { email: "pec8@example.com" }).firestore(), "users/pec8"), { email: "pec8@example.com" }));
    await assertSucceeds(updateDoc(doc(adb, "users/pec8"), { email: "corrected@example.com" }));
  });
});

// Car SOS request rules: no quotas (owner decision 2026-11-22 — no new
// limits on any SOS, existing behaviour preserved). Covers the preserved
// pre-existing behaviour plus the sos_request_details privacy hardening:
// a details doc (exact coords + driver phone) may be created only against
// an existing sos_requests doc owned by the caller. NOTE: every test uses
// FRESH doc ids — the emulator persists state across tests, and setDoc on
// an existing doc is an update (denied), not a create.
describe("Car SOS request rules (P0-2: create only via createSosRequest)", () => {
  let n = 0;
  const fresh = () => `rq${++n}`;
  const sosPayload = (id: string, over: Record<string, unknown> = {}) => ({
    id, driverId: "alice", category: "car", description: null,
    approxLat: 18.5, approxLng: 73.8, geohash: "tejvx", areaText: "Pune",
    status: "pending", mechanicId: null, mechanicName: null,
    mechanicPhone: null, chargesAgreed: null, rating: null, ...over,
  });
  it("P0-2: a signed-in driver can NOT create an SOS request directly, even a perfectly valid one (quota bypass closed)", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), sosPayload(id)));
  });
  it("direct create is denied with a spoofed driverId", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), sosPayload(id, { driverId: "bob" })));
  });
  it("direct create is denied with a non-pending status", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), sosPayload(id, { status: "accepted" })));
  });
  it("REGRESSION: a create carrying a phone number or exact coords is denied (2026-10-24 privacy hardening kept)", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}a`), sosPayload(`${id}a`, { driverPhone: "9876543210" })));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}b`), sosPayload(`${id}b`, { phone: "9876543210" })));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}c`), sosPayload(`${id}c`, { exactLat: 18.5204, exactLng: 73.8567 })));
  });
  it("REGRESSION: a create with a bad category or invalid approx coords is denied", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}a`), sosPayload(`${id}a`, { category: "boat" })));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}b`), sosPayload(`${id}b`, { approxLat: 999 })));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}c`), sosPayload(`${id}c`, { approxLng: "east" })));
  });
  it("details create is denied when the requestId field does not match the doc id", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id)));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_request_details/${id}`),
      { id, requestId: "other", driverId: "alice", driverPhone: "9876543210" }));
  });
  it("P0-2: details create is denied even for the driver's own existing request (only the callable writes it)", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id)));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_request_details/${id}`),
      { id, requestId: id, driverId: "alice", driverPhone: "9876543210" }));
  });
  it("details create is denied when the matching request is missing or someone else's", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_request_details/${id}`),
      { id, requestId: id, driverId: "alice", driverPhone: "9876543210" }));
    const id2 = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id2}`), sosPayload(id2, { driverId: "bob" })));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_request_details/${id2}`),
      { id: id2, requestId: id2, driverId: "alice", driverPhone: "9876543210" }));
  });
  it("driver CAN still cancel their own request (closure path kept)", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id)));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`),
      { status: "cancelled", updated_at: "2026-11-21T00:00:00.000Z" }));
  });
  it("registered mechanic CAN still accept a pending request", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id)));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "mechanics/mech1"), { name: "M", categories: ["car"], phoneVerified: true }));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("mech1").firestore(), `sos_requests/${id}`),
      { status: "accepted", mechanicId: "mech1", mechanicName: "M", mechanicPhone: "9876543210" }));
  });
  // Audit H-M2: a driver must not forge assignments or reputation.
  it("create with a chosen mechanicId is denied", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), sosPayload(id, { mechanicId: "mech1" })));
  });
  it("create with a rating or mechanic name/phone is denied", async () => {
    const id = fresh();
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}a`), sosPayload(`${id}a`, { rating: 5 })));
    await assertFails(setDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}b`), sosPayload(`${id}b`, { mechanicName: "M", mechanicPhone: "9876543210" })));
  });
  it("driver CANNOT complete a pending request (no legitimate job)", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id)));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), { status: "completed", rating: 5 }));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), { status: "completed" }));
  });
  it("driver CAN complete an active job with a bounded rating", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id, { status: "accepted", mechanicId: "mech1", mechanicName: "M", mechanicPhone: "9876543210" })));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), { status: "completed", rating: 5 }));
    const id2 = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id2}`), sosPayload(id2, { status: "onway", mechanicId: "mech1" })));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id2}`), { status: "completed", rating: null }));
  });
  it("driver CANNOT complete with an out-of-range or non-numeric rating", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id, { status: "arrived", mechanicId: "mech1" })));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), { status: "completed", rating: 6 }));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), { status: "completed", rating: 0 }));
    await assertFails(updateDoc(doc(env.authenticatedContext("alice").firestore(), `sos_requests/${id}`), { status: "completed", rating: "five" }));
  });
  // Audit H-M3: cancelled/completed are terminal; a mechanic cannot revive them.
  it("mechanic CAN move an active job forward", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id, { status: "accepted", mechanicId: "mech1", mechanicName: "M", mechanicPhone: "9876543210" })));
    await assertSucceeds(updateDoc(doc(env.authenticatedContext("mech1").firestore(), `sos_requests/${id}`), { status: "onway" }));
  });
  it("mechanic CANNOT revive a cancelled job", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id, { status: "cancelled", mechanicId: "mech1" })));
    await assertFails(updateDoc(doc(env.authenticatedContext("mech1").firestore(), `sos_requests/${id}`), { status: "onway" }));
    await assertFails(updateDoc(doc(env.authenticatedContext("mech1").firestore(), `sos_requests/${id}`), { status: "completed" }));
  });
  it("mechanic CANNOT revive a completed job", async () => {
    const id = fresh();
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `sos_requests/${id}`), sosPayload(id, { status: "completed", mechanicId: "mech1" })));
    await assertFails(updateDoc(doc(env.authenticatedContext("mech1").firestore(), `sos_requests/${id}`), { status: "onway" }));
    await assertFails(updateDoc(doc(env.authenticatedContext("mech1").firestore(), `sos_requests/${id}`), { status: "arrived" }));
  });
});

describe("push subscription destinations (audit H-M6)", () => {
  const sub = (endpoint: unknown, extra: Record<string, unknown> = {}) => ({
    user_id: "alice", endpoint, p256dh: "k", auth: "a", ...extra,
  });
  it("owner can register a supported web push endpoint", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice/push_subscriptions/s1"), sub("https://fcm.googleapis.com/fcm/send/abc")));
    await assertSucceeds(setDoc(doc(db, "users/alice/push_subscriptions/s2"), sub("https://updates.push.services.mozilla.com/wpush/v2/xyz")));
  });
  it("owner can register a native fcm:// token", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice/push_subscriptions/s3"), sub("fcm://tok123", { p256dh: "native", auth: "native" })));
  });
  it("an internal/private URL is rejected", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertFails(setDoc(doc(db, "users/alice/push_subscriptions/s4"), sub("https://169.254.169.254/latest/meta-data")));
    await assertFails(setDoc(doc(db, "users/alice/push_subscriptions/s5"), sub("http://localhost:8080/x")));
  });
  it("a lookalike or protocol-relative URL is rejected", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertFails(setDoc(doc(db, "users/alice/push_subscriptions/s6"), sub("https://fcm.googleapis.com.evil.com/x")));
    await assertFails(setDoc(doc(db, "users/alice/push_subscriptions/s7"), sub("//fcm.googleapis.com/x")));
  });
  it("missing keys or an oversized endpoint are rejected", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertFails(setDoc(doc(db, "users/alice/push_subscriptions/s8"), { user_id: "alice", endpoint: "https://fcm.googleapis.com/x" }));
    await assertFails(setDoc(doc(db, "users/alice/push_subscriptions/s9"), sub("https://fcm.googleapis.com/" + "a".repeat(1100))));
  });
});
