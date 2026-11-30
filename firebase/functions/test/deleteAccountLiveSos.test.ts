// P0-1: account deletion must refuse while the user is the assigned mechanic
// on a live SOS request, and must not touch any data in that case.
import { describe, it, expect, vi, beforeEach } from "vitest";

const store = new Map<string, any>();
const deleted: string[] = [];
vi.mock("firebase-admin/app", () => ({ initializeApp: vi.fn(), getApps: () => [1] }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("firebase-admin/firestore", () => {
  const snapOf = (id: string, data: any) => ({ id, ref: { path: id, update: async () => {}, delete: async () => { deleted.push(id); } }, get: (f: string) => data[f], data: () => data });
  const query = (coll: string, field?: string, val?: unknown) => ({
    get: async () => ({
      docs: [...store.entries()]
        .filter(([k, v]) => k.startsWith(coll + "/") && (!field || v[field] === val))
        .map(([k, v]) => snapOf(k, v)),
    }),
  });
  const fakeDb = {
    collection: (c: string) => ({ where: (f: string, _op: string, v: unknown) => query(c, f, v) }),
    doc: (p: string) => ({ delete: async () => { deleted.push(p); }, get: async () => ({ exists: store.has(p), data: () => store.get(p) }) }),
    recursiveDelete: async (r: any) => { deleted.push(r.path ?? "rec"); },
    bulkWriter: () => ({ delete: (r: any) => deleted.push(r.path), close: async () => {} }),
  };
  return { getFirestore: () => fakeDb, FieldValue: {} };
});

import { assertNoLiveMechanicAssignment, deleteUserData } from "../src/shared";

beforeEach(() => { store.clear(); deleted.length = 0; });

describe("P0-1 account deletion vs live SOS assignment", () => {
  it("refuses while the user is the mechanic on a live request, deleting nothing", async () => {
    for (const status of ["pending", "accepted", "onway", "arrived"]) {
      store.clear(); deleted.length = 0;
      store.set("sos_requests/r1", { driverId: "driver1", mechanicId: "mech1", status });
      await expect(assertNoLiveMechanicAssignment("mech1")).rejects.toThrowError(/live SOS/);
      await expect(deleteUserData("mech1")).rejects.toThrowError(/live SOS/);
      expect(deleted).toEqual([]);
    }
  });

  it("allows deletion when the mechanic's requests are finished or cancelled", async () => {
    store.set("sos_requests/r1", { driverId: "d1", mechanicId: "mech1", status: "completed" });
    store.set("sos_requests/r2", { driverId: "d2", mechanicId: "mech1", status: "cancelled" });
    await expect(assertNoLiveMechanicAssignment("mech1")).resolves.toBeUndefined();
    await expect(deleteUserData("mech1")).resolves.toBeUndefined();
  });

  it("does not block a user who only has live requests of their own as driver", async () => {
    store.set("sos_requests/r1", { driverId: "me", mechanicId: "other", status: "accepted" });
    await expect(assertNoLiveMechanicAssignment("me")).resolves.toBeUndefined();
  });
});
