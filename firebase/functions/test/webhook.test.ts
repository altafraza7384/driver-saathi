// Audit P1-5: out-of-order Razorpay webhook events must not restore
// cancelled access or remove valid access. In-memory Firestore, signed
// requests built in the test; nothing touches a real subscription.
import { describe, it, expect, vi, beforeEach } from "vitest";

type Data = Record<string, any>;
const store = new Map<string, Data>();
const TS = { serverTimestamp: () => ({ __ts: true }) };
function apply(path: string, data: Data, merge: boolean) {
  const cur = merge ? { ...(store.get(path) ?? {}) } : {};
  for (const [k, v] of Object.entries(data)) cur[k] = v && (v as any).__ts ? "ts" : v;
  store.set(path, cur);
}
const snapOf = (path: string) => { const d = store.get(path); return { exists: !!d, get: (k: string) => d?.[k], data: () => d }; };
const refOf = (path: string): any => ({ id: path.split("/").pop()!, path });
const fakeDb = {
  doc: (path: string) => refOf(path),
  collection: (path: string) => ({
    where: (field: string, _op: string, value: any) => ({
      limit: () => ({ __q: { path, field, value } }),
    }),
  }),
  runTransaction: async (fn: (tx: any) => any) => {
    const tx = {
      get: async (x: any) => {
        if (x.__q) {
          const { path, field, value } = x.__q;
          const docs = [...store.entries()]
            .filter(([k, v]) => k.startsWith(path + "/") && k.split("/").length === 2 && v[field] === value)
            .map(([k, v]) => ({ id: k.split("/").pop()!, ref: refOf(k), get: (f: string) => v[f] }));
          return { empty: docs.length === 0, docs };
        }
        return snapOf(x.path);
      },
      set: (ref: any, data: Data, opts?: any) => apply(ref.path, data, !!opts?.merge),
      update: (ref: any, data: Data) => apply(ref.path, data, true),
      create: (ref: any, data: Data) => { if (store.has(ref.path)) throw new Error("exists"); apply(ref.path, data, false); },
    };
    return fn(tx);
  },
};
vi.mock("../src/shared", () => ({ db: fakeDb, FieldValue: TS }));
vi.mock("firebase-functions/v2/https", () => ({ onRequest: (_o: any, h: any) => h }));
process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_test";

import { createHmac } from "node:crypto";

const UID = "u1";
let n = 0;
async function send(event: string, createdAt: number | undefined, entityStatus: string) {
  const body = { event, ...(createdAt !== undefined ? { created_at: createdAt } : {}), payload: { subscription: { entity: { id: "sub_1", status: entityStatus } } } };
  const raw = JSON.stringify(body);
  const sig = createHmac("sha256", "whsec_test").update(raw).digest("hex");
  const out = { code: 0, text: "" };
  const res: any = { status: (c: number) => { out.code = c; return res; }, send: (t: string) => { out.text = t; } };
  const req: any = { method: "POST", rawBody: Buffer.from(raw), body, header: (h: string) => (h === "x-razorpay-signature" ? sig : h === "x-razorpay-event-id" ? `evt-${++n}` : undefined) };
  const { razorpayWebhook } = await import("../src/webhook");
  await (razorpayWebhook as any)(req, res);
  return out;
}
const sub = () => store.get("subscriptions/u1")!;
const access = () => store.get(`users/${UID}`)!.subscription_plan_id;

beforeEach(() => {
  store.clear();
  store.set("subscriptions/u1", { razorpaySubscriptionId: "sub_1", adminPlanId: "planA", status: "created" });
  store.set(`users/${UID}`, { subscription_plan_id: null });
  store.set("subscription_plans/planA", { is_active: true });
});

describe("razorpayWebhook ordering (audit P1-5)", () => {
  it("in-order activated then cancelled: access granted then removed", async () => {
    await send("subscription.activated", 100, "active");
    expect(access()).toBe("planA");
    await send("subscription.cancelled", 200, "cancelled");
    expect(sub().status).toBe("cancelled");
    expect(access()).toBeNull();
  });
  it("stale 'activated' after 'cancelled' leaves access cancelled", async () => {
    await send("subscription.cancelled", 200, "cancelled");
    const r = await send("subscription.activated", 100, "active");
    expect(r.code).toBe(200);
    expect(sub().status).toBe("cancelled");
    expect(access()).toBeNull();
  });
  it("stale 'cancelled' after a live 'activated' keeps valid access", async () => {
    await send("subscription.activated", 200, "active");
    expect(access()).toBe("planA");
    const r = await send("subscription.cancelled", 100, "cancelled");
    expect(r.code).toBe(200);
    expect(sub().status).toBe("active");
    expect(access()).toBe("planA");
    expect(sub().lastWebhookEventAt).toBe(200);
  });
  it("an event without created_at still applies (old behaviour kept)", async () => {
    await send("subscription.activated", 200, "active");
    await send("subscription.cancelled", undefined, "cancelled");
    expect(sub().status).toBe("cancelled");
  });
  it("a stale event is still recorded so its retry is a duplicate no-op", async () => {
    await send("subscription.activated", 200, "active");
    await send("subscription.cancelled", 100, "cancelled");
    const ignored = [...store.entries()].filter(([k, v]) => k.startsWith("webhook_events/") && v.ignoredStale);
    expect(ignored.length).toBe(1);
  });
});

describe("razorpayWebhook subscription.authorized (audit BI-M3)", () => {
  it("records mandate approval immediately without granting or clearing access", async () => {
    const r = await send("subscription.authorized", 100, "authenticated");
    expect(r.code).toBe(200);
    expect(sub().status).toBe("authenticated");
    expect(access()).toBeNull(); // access still waits for activation/first charge
  });
  it("authorized does not clear an existing plan (plan change in flight)", async () => {
    store.set(`users/${UID}`, { subscription_plan_id: "planA" });
    const r = await send("subscription.authorized", 100, "authenticated");
    expect(r.code).toBe(200);
    expect(sub().status).toBe("authenticated");
    expect(access()).toBe("planA");
  });
  it("a later activation after authorization grants access", async () => {
    await send("subscription.authorized", 100, "authenticated");
    await send("subscription.activated", 200, "active");
    expect(sub().status).toBe("active");
    expect(access()).toBe("planA");
  });
});
