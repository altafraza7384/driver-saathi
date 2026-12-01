// B-M1: AI tool arguments are validated against a strict schema BEFORE any
// Firestore write. Bad args must be rejected with nothing written; valid
// args must still save.
import { describe, it, expect, vi, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({ consumeQuota: vi.fn(async () => true), add: vi.fn(async () => ({})), claims: new Map<string, unknown>() }));
vi.mock("firebase-functions/v2/https", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, onCall: (_opts: any, handler: any) => handler };
});
const emptySnap = { docs: [] as any[] };
const collStub = { where: () => ({ get: async () => emptySnap }), get: async () => emptySnap, add: mocks.add };
vi.mock("../src/shared", () => ({
  db: {
    collection: () => ({ doc: () => ({ collection: () => collStub }) }),
    // B-M3 op claims (ai_op_claims): in-memory stand-in for the transaction.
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

import { chat, TxArgs, NoteArgs, ReminderArgs } from "../src/ai";

const authed = (messages: unknown) =>
  ({ auth: { uid: "test-uid", token: { email_verified: true } }, data: { messages } }) as any;
const toolReply = (name: string, args: string) => {
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: "", tool_calls: [{ function: { name, arguments: args } }] }, finish_reason: "stop" }] }),
  }));
};

afterEach(() => { vi.unstubAllGlobals(); mocks.add.mockClear(); mocks.claims.clear(); });

describe("B-M1 schema unit checks", () => {
  it("TxArgs rejects missing, non-finite, oversized and wrong-typed values", () => {
    expect(TxArgs.safeParse({ type: "income", category: "Ride Earnings" }).success).toBe(false); // no amount
    expect(TxArgs.safeParse({ type: "income", amount: Infinity, category: "x" }).success).toBe(false);
    expect(TxArgs.safeParse({ type: "income", amount: Math.pow(10, 999), category: "x" }).success).toBe(false);
    expect(TxArgs.safeParse({ type: "income", amount: 2_000_000, category: "x" }).success).toBe(false); // over bound
    expect(TxArgs.safeParse({ type: "income", amount: -5, category: "x" }).success).toBe(false);
    expect(TxArgs.safeParse({ type: "income", amount: "500", category: "x" }).success).toBe(false); // string amount
    expect(TxArgs.safeParse({ type: "other", amount: 500, category: "x" }).success).toBe(false);
    expect(TxArgs.safeParse({ type: "income", amount: 500, category: 5 }).success).toBe(false);
    expect(TxArgs.safeParse({ type: "income", amount: 500, category: "x", description: {} }).success).toBe(false);
    expect(TxArgs.safeParse({ type: "income", amount: 500, category: "Ride Earnings" }).success).toBe(true);
  });
  it("NoteArgs and ReminderArgs require the right types", () => {
    expect(NoteArgs.safeParse({ title: "t" }).success).toBe(false);
    expect(NoteArgs.safeParse({ title: "t", content: "c" }).success).toBe(true);
    expect(ReminderArgs.safeParse({ reminder_date: 5 }).success).toBe(false);
    expect(ReminderArgs.safeParse({ title: "Gaadi service", reminder_date: "2026-12-02" }).success).toBe(true);
  });
});

describe("B-M1 chat writes nothing for invalid tool args", () => {
  it("non-finite amount (1e999 parses to Infinity)", async () => {
    toolReply("add_transaction", '{"type":"income","amount":1e999,"category":"Ride Earnings"}');
    await chat(authed([{ role: "user", content: "save it" }]));
    expect(mocks.add).not.toHaveBeenCalled();
  });
  it("missing amount", async () => {
    toolReply("add_transaction", '{"type":"income","category":"Ride Earnings"}');
    await chat(authed([{ role: "user", content: "save it" }]));
    expect(mocks.add).not.toHaveBeenCalled();
  });
  it("wrong-typed field", async () => {
    toolReply("add_note", '{"title":"Service","content":{"x":1}}');
    await chat(authed([{ role: "user", content: "save it" }]));
    expect(mocks.add).not.toHaveBeenCalled();
  });
  it("valid args still save exactly once", async () => {
    toolReply("add_transaction", '{"type":"income","amount":500,"category":"Ride Earnings"}');
    await chat(authed([{ role: "user", content: "aaj 500 kamaye, save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    const doc = mocks.add.mock.calls[0][0];
    expect(doc.amount).toBe(500);
    expect(doc.type).toBe("income");
    expect(typeof doc.category).toBe("string");
  });
  it("a confirmed past transaction_date is kept (L-M8 survives B-M1 validation)", async () => {
    toolReply("add_transaction", '{"type":"income","amount":500,"category":"Ride Earnings","transaction_date":"2026-01-05"}');
    await chat(authed([{ role: "user", content: "5 jan ki kamai, save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.add.mock.calls[0][0].transaction_date).toBe("2026-01-05");
  });
  it("a future transaction_date falls back to today", async () => {
    toolReply("add_transaction", '{"type":"income","amount":500,"category":"Ride Earnings","transaction_date":"2999-01-05"}');
    await chat(authed([{ role: "user", content: "save karo" }]));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.add.mock.calls[0][0].transaction_date).not.toBe("2999-01-05");
  });
});
