// B-M3 + B-M4: identical tool calls in one response (or racing requests)
// insert only once, via an atomic op claim; all calls are validated before
// any write; a failed write reports per-action results and releases its
// claim so a retry is not blocked.
import { describe, it, expect, vi, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({
  consumeQuota: vi.fn(async () => true),
  add: vi.fn(async () => ({})),
  claims: new Map<string, unknown>(),
}));
vi.mock("firebase-functions/v2/https", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, onCall: (_opts: any, handler: any) => handler };
});
const emptySnap = { docs: [] as any[] };
const collFor = (name: string) => ({
  where: () => ({ get: async () => emptySnap }),
  get: async () => emptySnap,
  add: name === "notes" ? mocks.notesAdd ?? mocks.add : mocks.add,
});
vi.mock("../src/shared", () => ({
  db: {
    collection: () => ({ doc: () => ({ collection: (n: string) => collFor(n) }) }),
    doc: (path: string) => ({ path, delete: async () => { mocks.claims.delete(path); } }),
    runTransaction: async (fn: any) => fn({
      get: async (ref: any) => ({ exists: mocks.claims.has(ref.path) }),
      set: (ref: any, data: any) => { mocks.claims.set(ref.path, data); },
    }),
  },
  requireVerifiedDriver: () => "test-uid",
  consumeQuota: mocks.consumeQuota,
  getAiLimits: async () => ({ chat: 100, financeAi: 100 }),
}));
process.env.GROQ_API_KEY = "test-key";

import { chat } from "../src/ai";

const authed = (messages: unknown) =>
  ({ auth: { uid: "test-uid", token: { email_verified: true } }, data: { messages } }) as any;
const TX = '{"type":"income","amount":500,"category":"Ride Earnings"}';
const toolReply = (calls: Array<{ name: string; args: string }>) => {
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: "", tool_calls: calls.map((c) => ({ function: { name: c.name, arguments: c.args } })) }, finish_reason: "stop" }] }),
  }));
};

afterEach(() => { vi.unstubAllGlobals(); mocks.add.mockClear(); mocks.claims.clear(); });

describe("B-M3: one response, same tool twice", () => {
  it("only one record is created", async () => {
    toolReply([{ name: "add_transaction", args: TX }, { name: "add_transaction", args: TX }]);
    await chat(authed([{ role: "user", content: "save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(1);
  });
  it("a racing identical request is blocked by the atomic claim", async () => {
    toolReply([{ name: "add_transaction", args: TX }]);
    await chat(authed([{ role: "user", content: "save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.claims.size).toBe(1);
    mocks.add.mockClear();
    // Same args again right away: the recent-cache query finds nothing
    // (empty stub), so only the claim transaction stops the duplicate.
    toolReply([{ name: "add_transaction", args: TX }]);
    await chat(authed([{ role: "user", content: "save karo" }]));
    expect(mocks.add).not.toHaveBeenCalled();
  });
  it("force=true skips the claim: explicit separate entries both save", async () => {
    toolReply([
      { name: "add_transaction", args: TX },
      { name: "add_transaction", args: '{"type":"income","amount":500,"category":"Ride Earnings","force":true}' },
    ]);
    await chat(authed([{ role: "user", content: "dono alag hain, save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(2);
  });
});

describe("B-M4: per-action results", () => {
  it("a failed write reports honestly and releases its claim", async () => {
    const realAdd = mocks.add;
    (mocks as any).notesAdd = vi.fn(async () => { throw new Error("firestore down"); });
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "note nahi hua, transaction save ho gaya", tool_calls: [
        { function: { name: "add_note", arguments: '{"title":"Service","content":"Oil change"}' } },
        { function: { name: "add_transaction", arguments: TX } },
      ] }, finish_reason: "stop" }] }),
    }));
    vi.stubGlobal("fetch", fetchSpy);
    const res = await chat(authed([{ role: "user", content: "save karo" }])) as any;
    // transaction saved, note failed: per-action results, no throw
    expect(realAdd).toHaveBeenCalledTimes(1);
    expect(res.actions).toHaveLength(1);
    expect(res.content).toContain("note nahi hua");
    // the follow-up model call was made to phrase the honest reply
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    // failed note's claim was released; only the transaction's claim stays
    expect(mocks.claims.size).toBe(1);
    delete (mocks as any).notesAdd;
  });
  it("validation happens before any write: one bad call does not half-save", async () => {
    toolReply([
      { name: "add_transaction", args: '{"type":"income","category":"x"}' }, // invalid (no amount): skipped in phase 1
      // (non-finite amounts like 1e999 are rejected by #80's schemas, not here)
      { name: "add_transaction", args: TX },
    ]);
    await chat(authed([{ role: "user", content: "save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(1); // only the valid one
    const doc = mocks.add.mock.calls[0][0];
    expect(doc.amount).toBe(500);
  });
});
