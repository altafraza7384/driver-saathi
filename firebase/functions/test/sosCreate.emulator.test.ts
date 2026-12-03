// P0-2: REAL Firestore transactions (emulator). Proves that simultaneous
// requests cannot both pass the limits. Skipped when no emulator is running.
import { describe, it, expect } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { createSosRequestCore, parseSosInput, MAX_SOS_PER_DAY } from "../src/sosCreate";

const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const input = (id: string) => parseSosInput({ id, category: "car", driverPhone: "9876543210" });

describe.skipIf(!emulator)("createSosRequest atomicity (emulator)", () => {
  it("6 simultaneous requests from one driver: exactly one passes (one active at a time)", async () => {
    const fdb = getFirestore();
    const uid = `race-active-${Date.now()}`;
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => createSosRequestCore(fdb as any, uid, input(`race-a-${Date.now()}-${i}`), new Date())),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const live = await fdb.collection("sos_requests").where("driverId", "==", uid).get();
    expect(live.size).toBe(1);
  });

  it("the daily cap holds when each request is finished before the next", async () => {
    const fdb = getFirestore();
    const uid = `race-day-${Date.now()}`;
    const now = new Date();
    for (let i = 0; i < MAX_SOS_PER_DAY; i++) {
      const id = `day-${Date.now()}-${i}`;
      await createSosRequestCore(fdb as any, uid, input(id), now);
      await fdb.doc(`sos_requests/${id}`).update({ status: "cancelled" });
    }
    await expect(createSosRequestCore(fdb as any, uid, input(`day-${Date.now()}-x`), now)).rejects.toMatchObject({ code: "resource-exhausted" });
  });
});
