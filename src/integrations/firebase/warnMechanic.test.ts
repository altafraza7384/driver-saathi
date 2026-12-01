import { describe, it, expect, vi, beforeEach } from "vitest";

// In-memory Firestore for warnMechanicInTransaction (audit L-M16).
const store = new Map<string, Record<string, unknown>>();

vi.mock("@/integrations/firebase/client", () => ({
  firebaseAuth: {},
  firebaseDb: {},
  firebaseStorage: {},
  firebaseFunctions: {},
  isLogoutWriteGateClosed: () => false,
}));
vi.mock("firebase/firestore", () => ({
  doc: (...args: unknown[]) => ({ path: args.slice(1).join("/") }),
  runTransaction: async (_db: unknown, fn: (tx: never) => Promise<unknown>) => fn({
    get: async (ref: { path: string }) => ({
      exists: () => store.has(ref.path),
      data: () => store.get(ref.path),
    }),
    update: (ref: { path: string }, patch: Record<string, unknown>) => {
      store.set(ref.path, { ...store.get(ref.path), ...patch });
    },
  } as never),
  collection: vi.fn(), getDoc: vi.fn(), getDocs: vi.fn(), setDoc: vi.fn(),
  updateDoc: vi.fn(), addDoc: vi.fn(), deleteDoc: vi.fn(),
}));
vi.mock("firebase/auth", () => ({}));
vi.mock("firebase/storage", () => ({}));
vi.mock("firebase/functions", () => ({}));

import { warnMechanicInTransaction } from "@/integrations/firebase/adapter";

const MID = "m1";
beforeEach(() => {
  store.clear();
  store.set(`mechanics/${MID}`, { name: "Raju", warnings: 0, warning_history: [], status: "active" });
});

describe("warnMechanicInTransaction (audit L-M16)", () => {
  it("two warnings both land: count moves twice, both history entries kept", async () => {
    const a = await warnMechanicInTransaction({ mechanicId: MID, reason: "late", by: "admin1", strikeLimit: 3 });
    const b = await warnMechanicInTransaction({ mechanicId: MID, reason: "rude", by: "admin2", strikeLimit: 3 });
    expect(a).toMatchObject({ warnings: 1, held: false });
    expect(b).toMatchObject({ warnings: 2, held: false });
    const doc = store.get(`mechanics/${MID}`)!;
    expect(doc.warnings).toBe(2);
    const history = doc.warning_history as { reason: string; by: string }[];
    expect(history).toHaveLength(2);
    expect(history.map((h) => h.reason)).toEqual(["late", "rude"]);
    expect(doc.status).toBe("active");
  });
  it("reaching the strike limit holds the mechanic with the reason", async () => {
    const r1 = await warnMechanicInTransaction({ mechanicId: MID, reason: "one", by: "a", strikeLimit: 2 });
    const r2 = await warnMechanicInTransaction({ mechanicId: MID, reason: "two", by: "a", strikeLimit: 2 });
    expect(r1.held).toBe(false);
    expect(r2).toMatchObject({ warnings: 2, held: true });
    const doc = store.get(`mechanics/${MID}`)!;
    expect(doc.status).toBe("held");
    expect(doc.held_reason).toBe("two");
    expect(doc.held_at).toBeTruthy();
  });
  it("a missing mechanic rejects and writes nothing", async () => {
    await expect(
      warnMechanicInTransaction({ mechanicId: "nope", reason: "x", by: "a", strikeLimit: 3 }),
    ).rejects.toThrow("Mechanic not found");
    expect(store.has("mechanics/nope")).toBe(false);
  });
  it("a missing warnings count starts from zero", async () => {
    store.set(`mechanics/${MID}`, { name: "Raju" });
    const r = await warnMechanicInTransaction({ mechanicId: MID, reason: "first", by: "a", strikeLimit: 3 });
    expect(r.warnings).toBe(1);
    expect((store.get(`mechanics/${MID}`)!.warning_history as unknown[]).length).toBe(1);
  });
});
