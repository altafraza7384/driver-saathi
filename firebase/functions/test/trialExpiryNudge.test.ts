import { describe, it, expect, vi, beforeEach } from "vitest";

// In-memory Firestore for trialExpiryNudge (audit L-M14): the real handler
// runs end to end - flag check, milestone, claim, send, completion.
type Entry = { data: Record<string, any> };
const store = new Map<string, Record<string, any>>();

function snapOf(path: string) {
  const data = store.get(path);
  return { id: path.split("/").pop()!, exists: !!data, get: (k: string) => data?.[k], data: () => data, ref: refOf(path) };
}
function refOf(path: string): any {
  return {
    id: path.split("/").pop()!, path,
    get: async () => snapOf(path),
    set: async (d: any, opts?: { merge?: boolean }) => {
      store.set(path, opts?.merge ? { ...store.get(path), ...d } : { ...d });
    },
    delete: async () => { store.delete(path); },
  };
}
function collectionDocs(prefix: string) {
  return [...store.keys()].filter((p) => p.startsWith(prefix + "/") && p.split("/").length === prefix.split("/").length + 1).map(snapOf);
}
const fakeDb = {
  doc: (path: string) => refOf(path),
  collection: (path: string) => ({ get: async () => ({ docs: collectionDocs(path) }) }),
  runTransaction: async (fn: (tx: any) => Promise<void>) => {
    await fn({
      get: async (ref: any) => ref.get(),
      set: (ref: any, d: any) => { if (!store.has(ref.path)) store.set(ref.path, d); },
    });
  },
};

// Controllable FCM results, per token in order.
const fcmResults: Array<{ success: boolean; error?: { code: string } }> = [];
const sentTo: string[] = [];
vi.mock("../src/shared", () => ({ db: fakeDb, auth: {}, requireUser: vi.fn(), requireAdmin: vi.fn(), deleteUserData: vi.fn() }));
vi.mock("firebase-admin/messaging", () => ({ getMessaging: () => ({
  sendEach: async (msgs: any[]) => {
    sentTo.push(...msgs.map((m) => m.token));
    return { responses: msgs.map(() => fcmResults.shift() ?? { success: true }) };
  },
}) }));

const UID = "u1";
async function runAt(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso));
  const { trialExpiryNudge } = await import("../src/trialExpiryNudge");
  await (trialExpiryNudge as any).run({});
  vi.useRealTimers();
}

beforeEach(() => {
  store.clear(); fcmResults.length = 0; sentTo.length = 0;
  store.set("config/subscription_nudges", { enabled: true });
  // Trial ends 2026-11-02T00:00:00Z; on 2026-11-01T10:00Z daysLeft = 1.
  store.set(`users/${UID}`, { trial_ends_at: "2026-11-02T00:00:00.000Z" });
  store.set(`users/${UID}/push_subscriptions/p1`, { endpoint: "fcm://tok1" });
});

describe("trialExpiryNudge delivery tracking (audit L-M14)", () => {
  it("marks the milestone complete only when at least one send is delivered", async () => {
    await runAt("2026-11-01T10:00:00.000Z");
    expect(sentTo).toEqual(["tok1"]);
    const log = store.get(`trial_expiry_push_log/${UID}_1day`);
    expect(log?.sent_at).toBeTruthy();
    expect(log?.delivered).toBe(1);
  });
  it("a temporary failure on every token releases the claim so the next run retries", async () => {
    fcmResults.push({ success: false, error: { code: "messaging/internal-error" } });
    await runAt("2026-11-01T10:00:00.000Z");
    expect(sentTo).toEqual(["tok1"]);
    expect(store.has(`trial_expiry_push_log/${UID}_1day`)).toBe(false); // released, not complete
    // Retry next run: the push is attempted again and now completes.
    await runAt("2026-11-01T11:00:00.000Z");
    expect(sentTo).toEqual(["tok1", "tok1"]);
    expect(store.get(`trial_expiry_push_log/${UID}_1day`)?.sent_at).toBeTruthy();
  });
  it("a permanently-dead token is deleted; with no delivery the claim is still released", async () => {
    fcmResults.push({ success: false, error: { code: "messaging/registration-token-not-registered" } });
    await runAt("2026-11-01T10:00:00.000Z");
    expect(store.has(`users/${UID}/push_subscriptions/p1`)).toBe(false);
    expect(store.has(`trial_expiry_push_log/${UID}_1day`)).toBe(false);
    // Next run: user has no tokens, so nothing is claimed or sent.
    await runAt("2026-11-01T11:00:00.000Z");
    expect(sentTo).toEqual(["tok1"]);
  });
  it("an already-completed milestone is not sent again", async () => {
    await runAt("2026-11-01T10:00:00.000Z");
    await runAt("2026-11-01T11:00:00.000Z");
    expect(sentTo).toEqual(["tok1"]);
  });
});
