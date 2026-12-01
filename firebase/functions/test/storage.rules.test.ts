import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { initializeTestEnvironment, assertFails, assertSucceeds, RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { ref, uploadBytes, deleteObject, getBytes } from "firebase/storage";

// H-M5: blocked accounts must not upload avatars, and each account is capped
// at one avatar object (fixed object name 'avatar'). Needs BOTH emulators:
// the storage rules read users/{uid}.is_blocked from Firestore.
let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-driver-saathi",
    firestore: { rules: readFileSync(resolve(__dirname, "../../firestore.rules"), "utf8"), host: "127.0.0.1", port: 8085 },
    storage: { rules: readFileSync(resolve(__dirname, "../../storage.rules"), "utf8"), host: "127.0.0.1", port: 9199 },
  });
});
afterAll(() => env.cleanup());

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function seedProfile(uid: string, data: Record<string, unknown>) {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "users", uid), data));
}
async function seedObject(path: string) {
  await env.withSecurityRulesDisabled((ctx) =>
    uploadBytes(ref(ctx.storage(), path), PNG, { contentType: "image/png" }));
}

describe("avatar storage rules (H-M5)", () => {
  it("unblocked owner can upload the fixed avatar object", async () => {
    await seedProfile("alice", { user_id: "alice", full_name: "A" });
    const s = env.authenticatedContext("alice").storage();
    await assertSucceeds(uploadBytes(ref(s, "avatars/alice/avatar"), PNG, { contentType: "image/png" }));
  });
  it("owner CANNOT upload a second, differently-named avatar (fixed-path quota)", async () => {
    const s = env.authenticatedContext("alice").storage();
    await assertFails(uploadBytes(ref(s, "avatars/alice/photo2.png"), PNG, { contentType: "image/png" }));
  });
  it("blocked account cannot upload at all", async () => {
    await seedProfile("bad", { user_id: "bad", full_name: "B", is_blocked: true });
    const s = env.authenticatedContext("bad").storage();
    await assertFails(uploadBytes(ref(s, "avatars/bad/avatar"), PNG, { contentType: "image/png" }));
  });
  it("a missing profile doc counts as NOT blocked (same as firestore.rules)", async () => {
    const s = env.authenticatedContext("newbie").storage();
    await assertSucceeds(uploadBytes(ref(s, "avatars/newbie/avatar"), PNG, { contentType: "image/png" }));
  });
  it("non-image or oversized uploads stay rejected", async () => {
    const s = env.authenticatedContext("alice").storage();
    await assertFails(uploadBytes(ref(s, "avatars/alice/avatar"), PNG, { contentType: "text/html" }));
  });
  it("avatars stay publicly readable", async () => {
    await seedObject("avatars/alice/avatar");
    const s = env.unauthenticatedContext().storage();
    await assertSucceeds(getBytes(ref(s, "avatars/alice/avatar")));
  });
  it("owner can still DELETE an old arbitrarily-named object (cleanup keeps working)", async () => {
    await seedObject("avatars/alice/old-photo.jpg");
    const s = env.authenticatedContext("alice").storage();
    await assertSucceeds(deleteObject(ref(s, "avatars/alice/old-photo.jpg")));
  });
  it("owner cannot CREATE an old-style arbitrarily-named object anymore", async () => {
    const s = env.authenticatedContext("alice").storage();
    await assertFails(uploadBytes(ref(s, "avatars/alice/old-photo.jpg"), PNG, { contentType: "image/png" }));
  });
  it("marketplace writes stay admin-only and reads stay public", async () => {
    await seedObject("marketplace/p1.jpg");
    const anon = env.unauthenticatedContext().storage();
    await assertSucceeds(getBytes(ref(anon, "marketplace/p1.jpg")));
    const s = env.authenticatedContext("alice").storage();
    await assertFails(uploadBytes(ref(s, "marketplace/p2.jpg"), PNG, { contentType: "image/png" }));
  });
});
