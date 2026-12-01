// Audit P1-4: server-side lead checks in the dedupeInsuranceLead trigger:
// phone format, server-stamped created_at, 5-per-24h limit, duplicates.
// In-memory Firestore; nothing touches real data.
import { describe, it, expect, vi, beforeEach } from "vitest";

type Data = Record<string, any>;
const store = new Map<string, Data>();
const refOf = (path: string): any => ({
  path, id: path.split("/").pop()!,
  delete: async () => { store.delete(path); },
  update: async (d: Data) => { store.set(path, { ...(store.get(path) ?? {}), ...d }); },
});
const fakeDb = {
  collection: (col: string) => ({
    where: (field: string, _op: string, value: any) => ({
      get: async () => ({
        docs: [...store.entries()]
          .filter(([k, v]) => k.startsWith(col + "/") && v[field] === value)
          .map(([k, v]) => ({ id: k.split("/").pop()!, data: () => v })),
      }),
    }),
  }),
};
vi.mock("../src/shared", () => ({ db: fakeDb }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentCreated: (_o: any, h: any) => h }));

const NOW = Date.now();
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const HOUR = 3600_000;
async function create(id: string, lead: Data) {
  const path = `insurance_leads/${id}`;
  store.set(path, { user_id: "u1", status: "new", consent: true, ...lead });
  const { dedupeInsuranceLead } = await import("../src/leads");
  const ref = refOf(path);
  const snap = { id, ref, data: () => store.get(path), createTime: { toDate: () => new Date(NOW) } };
  await (dedupeInsuranceLead as any)({ data: snap });
  return store.get(path);
}
beforeEach(() => store.clear());

describe("dedupeInsuranceLead server checks (audit P1-4)", () => {
  it("valid lead is kept, phone normalised, created_at replaced with the server time", async () => {
    const l = await create("a", { phone: "+91 98765 43210", created_at: "2001-01-01T00:00:00.000Z" });
    expect(l?.phone).toBe("9876543210");
    expect(l?.created_at).toBe(new Date(NOW).toISOString());
  });
  it("invalid phone formats are removed", async () => {
    expect(await create("b1", { phone: "12345" })).toBeUndefined();
    expect(await create("b2", { phone: "5876543210" })).toBeUndefined(); // must start 6-9
    expect(await create("b3", { phone: "abcdefghij" })).toBeUndefined();
  });
  it("a missing phone no longer bypasses checks: the lead is removed", async () => {
    expect(await create("c", {})).toBeUndefined();
  });
  it("the 6th lead within 24 hours is removed; the first 5 stay", async () => {
    for (let i = 1; i <= 5; i++) {
      store.set(`insurance_leads/old${i}`, { user_id: "u1", status: "new", phone: `98765432${10 + i}`, vehicle_number: `V${i}`, created_at: iso(i * HOUR) });
    }
    expect(await create("six", { phone: "9123456789", vehicle_number: "V9" })).toBeUndefined();
    expect([...store.keys()].filter((k) => k.startsWith("insurance_leads/old")).length).toBe(5);
  });
  it("leads older than 24 hours do not count toward the limit", async () => {
    for (let i = 1; i <= 5; i++) {
      store.set(`insurance_leads/old${i}`, { user_id: "u1", status: "new", phone: `98765432${10 + i}`, vehicle_number: `V${i}`, created_at: iso(30 * HOUR) });
    }
    expect(await create("fresh", { phone: "9123456789", vehicle_number: "V9" })).toBeDefined();
  });
  it("the limit is per user", async () => {
    for (let i = 1; i <= 5; i++) {
      store.set(`insurance_leads/o${i}`, { user_id: "other", status: "new", phone: `98765432${10 + i}`, created_at: iso(HOUR) });
    }
    expect(await create("mine", { phone: "9123456789" })).toBeDefined();
  });
  it("a 30-day duplicate (same phone and vehicle) is still removed", async () => {
    store.set("insurance_leads/first", { user_id: "u1", status: "new", phone: "9876543210", vehicle_number: "MH12AB1234", created_at: iso(2 * 24 * HOUR) });
    expect(await create("dup", { phone: "+919876543210", vehicle_number: "mh12ab1234" })).toBeUndefined();
  });
});

describe("dedupeInsuranceLead concurrent duplicates (audit B-M7)", () => {
  const twin = { user_id: "u1", status: "new", phone: "9876543210", vehicle_number: "MH12AB1234", created_at: iso(0) };
  async function runTrigger(id: string) {
    const { dedupeInsuranceLead } = await import("../src/leads");
    const path = `insurance_leads/${id}`;
    const snap = { id, ref: refOf(path), data: () => store.get(path), createTime: { toDate: () => new Date(NOW) } };
    await (dedupeInsuranceLead as any)({ data: snap });
  }
  it("two identical leads decided at the same time: exactly one survives", async () => {
    store.set("insurance_leads/twinA", { ...twin });
    store.set("insurance_leads/twinB", { ...twin });
    await runTrigger("twinA");
    await runTrigger("twinB");
    const survivors = [...store.keys()].filter((k) => k.startsWith("insurance_leads/twin"));
    expect(survivors).toEqual(["insurance_leads/twinA"]); // smaller id wins, deterministically
  });
  it("a clearly older duplicate removes the new lead even when the new one has the smaller id", async () => {
    store.set("insurance_leads/zz_old", { user_id: "u1", status: "new", phone: "9876543210", vehicle_number: "MH12AB1234", created_at: iso(2 * HOUR) });
    expect(await create("aa_new", { phone: "9876543210", vehicle_number: "MH12AB1234", created_at: iso(0) })).toBeUndefined();
    expect(store.has("insurance_leads/zz_old")).toBe(true);
  });
});
