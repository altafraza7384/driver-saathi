// P0-2: server-enforced Car SOS limits (1 active + 5/day, 2 h stale pending).
import { describe, it, expect, vi, beforeEach } from "vitest";

const store = new Map<string, any>();
vi.mock("firebase-functions/v2/https", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, onCall: (_o: any, h: any) => h };
});
vi.mock("../src/shared", () => ({ db: {}, requireVerifiedDriver: () => "alice" }));

import { createSosRequestCore, parseSosInput, isActiveSos, istDay, STALE_PENDING_MS } from "../src/sosCreate";

const snap = (path: string) => ({ exists: store.has(path), get: (f: string) => store.get(path)?.[f] });
// Minimal Firestore stand-in: doc refs, one query shape (driverId == and status in), and a transaction.
const fakeDb: any = {
  doc: (path: string) => ({ path }),
  collection: (c: string) => ({
    where: (f1: string, _o1: string, v1: unknown) => ({
      where: (f2: string, _o2: string, v2: string[]) => ({
        __q: () => [...store.entries()]
          .filter(([k, v]) => k.startsWith(c + "/") && v[f1] === v1 && v2.includes(v[f2]))
          .map(([k, v]) => ({ id: k, get: (f: string) => v[f] })),
      }),
    }),
  }),
  runTransaction: async (fn: any) => {
    const writes: Array<[string, any]> = [];
    const out = await fn({
      get: async (ref: any) => (ref.__q ? { docs: ref.__q() } : snap(ref.path)),
      set: (ref: any, data: any, opts?: any) => writes.push([ref.path, opts?.merge ? { ...store.get(ref.path), ...data } : data]),
    });
    for (const [p, d] of writes) store.set(p, d);
    return out;
  },
};

const input = (id: string) => parseSosInput({ id, category: "car", description: null, approxLat: 18.5, approxLng: 73.8,
  geohash: "tejvx", areaText: "Pune", driverPhone: "+91 98765 43210", driverName: "A", exactLat: 18.52, exactLng: 73.85 });
const NOW = new Date("2026-12-03T10:00:00.000Z");

beforeEach(() => store.clear());

describe("createSosRequest limits", () => {
  it("creates the request and its private details together, with a counted quota", async () => {
    const r = await createSosRequestCore(fakeDb, "alice", input("req-0001"), NOW);
    expect(r).toEqual({ id: "req-0001", duplicate: false });
    expect(store.get("sos_requests/req-0001")).toMatchObject({ driverId: "alice", status: "pending", mechanicId: null, rating: null });
    expect(store.get("sos_requests/req-0001")).not.toHaveProperty("driverPhone");
    expect(store.get("sos_requests/req-0001")).not.toHaveProperty("exactLat");
    expect(store.get("sos_request_details/req-0001")).toMatchObject({ driverId: "alice", requestId: "req-0001", driverPhone: "919876543210", exactLat: 18.52 });
    expect(store.get(`users/alice/sos_quota/${istDay(NOW)}`)).toMatchObject({ count: 1 });
  });

  it("rejects a second request while one is active (pending, accepted, onway, arrived)", async () => {
    for (const status of ["pending", "accepted", "onway", "arrived"]) {
      store.clear();
      store.set("sos_requests/old-0001", { driverId: "alice", status, created_at: NOW.toISOString() });
      await expect(createSosRequestCore(fakeDb, "alice", input("req-0002"), NOW)).rejects.toMatchObject({ code: "failed-precondition", details: { reason: "SOS_ACTIVE" } });
      expect(store.has("sos_requests/req-0002")).toBe(false);
      expect(store.has("sos_request_details/req-0002")).toBe(false);
    }
  });

  it("another driver's active request does not block me", async () => {
    store.set("sos_requests/old-0001", { driverId: "bob", status: "pending", created_at: NOW.toISOString() });
    await expect(createSosRequestCore(fakeDb, "alice", input("req-0003"), NOW)).resolves.toMatchObject({ duplicate: false });
  });

  it("completed or cancelled requests do not block a new one", async () => {
    store.set("sos_requests/a-0000001", { driverId: "alice", status: "completed", created_at: NOW.toISOString() });
    store.set("sos_requests/b-0000001", { driverId: "alice", status: "cancelled", created_at: NOW.toISOString() });
    await expect(createSosRequestCore(fakeDb, "alice", input("req-0004"), NOW)).resolves.toMatchObject({ duplicate: false });
  });

  it("a pending request older than 2 hours is stale and does not block; a 1h59m one still does", async () => {
    const at = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
    store.set("sos_requests/old-0001", { driverId: "alice", status: "pending", created_at: at(STALE_PENDING_MS + 1000) });
    await expect(createSosRequestCore(fakeDb, "alice", input("req-0005"), NOW)).resolves.toMatchObject({ duplicate: false });
    store.clear();
    store.set("sos_requests/old-0001", { driverId: "alice", status: "pending", created_at: at(STALE_PENDING_MS - 60_000) });
    await expect(createSosRequestCore(fakeDb, "alice", input("req-0006"), NOW)).rejects.toMatchObject({ details: { reason: "SOS_ACTIVE" } });
  });

  it("an accepted request never goes stale (a mechanic is on the way)", () => {
    expect(isActiveSos("accepted", new Date(0).toISOString(), NOW)).toBe(true);
    expect(isActiveSos("pending", "not a date", NOW)).toBe(true);
    expect(isActiveSos("completed", NOW.toISOString(), NOW)).toBe(false);
  });

  it("allows 5 per day and rejects the 6th, even when each was cancelled", async () => {
    for (let i = 1; i <= 5; i++) {
      await createSosRequestCore(fakeDb, "alice", input(`req-day-${i}`), NOW);
      store.set(`sos_requests/req-day-${i}`, { ...store.get(`sos_requests/req-day-${i}`), status: "cancelled" });
    }
    await expect(createSosRequestCore(fakeDb, "alice", input("req-day-6"), NOW)).rejects.toMatchObject({ code: "resource-exhausted", details: { reason: "SOS_DAILY_LIMIT" } });
    expect(store.has("sos_requests/req-day-6")).toBe(false);
  });

  it("the daily count resets on the next IST day", async () => {
    store.set(`users/alice/sos_quota/${istDay(NOW)}`, { count: 5 });
    const next = new Date(NOW.getTime() + 24 * 3600 * 1000);
    await expect(createSosRequestCore(fakeDb, "alice", input("req-next-1"), next)).resolves.toMatchObject({ duplicate: false });
  });

  it("IST day boundary: 18:29Z and 18:31Z are different IST days", () => {
    expect(istDay(new Date("2026-12-03T18:29:00Z"))).toBe("2026-12-03");
    expect(istDay(new Date("2026-12-03T18:31:00Z"))).toBe("2026-12-04");
  });

  it("a retry of the same request id succeeds without using the quota twice", async () => {
    await createSosRequestCore(fakeDb, "alice", input("req-retry-1"), NOW);
    const again = await createSosRequestCore(fakeDb, "alice", input("req-retry-1"), NOW);
    expect(again).toEqual({ id: "req-retry-1", duplicate: true });
    expect(store.get(`users/alice/sos_quota/${istDay(NOW)}`)).toMatchObject({ count: 1 });
  });

  it("an id that belongs to someone else's request is refused", async () => {
    store.set("sos_requests/req-taken-1", { driverId: "bob", status: "pending", created_at: NOW.toISOString() });
    await expect(createSosRequestCore(fakeDb, "alice", input("req-taken-1"), NOW)).rejects.toMatchObject({ code: "already-exists" });
  });
});

describe("createSosRequest input validation", () => {
  const ok = { id: "req-valid-1", category: "car", driverPhone: "9876543210" };
  it("accepts the minimal valid payload", () => {
    expect(parseSosInput(ok)).toMatchObject({ category: "car", driverPhone: "9876543210", approxLat: null, exactLat: null });
  });
  it.each([
    ["bad category", { category: "boat" }],
    ["short id", { id: "abc" }],
    ["id with a slash", { id: "a/b/cdefgh" }],
    ["bad phone", { driverPhone: "12345" }],
    ["latitude out of range", { approxLat: 999 }],
    ["longitude not a number", { approxLng: "east" }],
    ["description too long", { description: "x".repeat(1001) }],
    ["exact coordinate out of range", { exactLng: 500 }],
  ])("rejects %s", (_n, over) => {
    expect(() => parseSosInput({ ...ok, ...over })).toThrowError(/Invalid SOS request/);
  });
  it("rejects a missing body", () => {
    expect(() => parseSosInput(undefined)).toThrowError(/Invalid SOS request/);
  });
});
