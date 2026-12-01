// A-M10: an empty AI response after a failed save attempt must NOT say
// "Done!". Success wording is reserved for confirmed work.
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

import { chat } from "../src/ai";

const authed = (messages: unknown) =>
  ({ auth: { uid: "test-uid", token: { email_verified: true } }, data: { messages } }) as any;
const reply = (content: string, calls: Array<{ name: string; args: string }> = []) => {
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content, tool_calls: calls.map((c) => ({ function: { name: c.name, arguments: c.args } })) }, finish_reason: "stop" }] }),
  }));
};

afterEach(() => { vi.unstubAllGlobals(); mocks.add.mockClear(); mocks.claims.clear(); });

describe("A-M10: no false Done", () => {
  it("unparseable tool args + empty reply -> honest not-saved, never Done", async () => {
    reply("", [{ name: "add_transaction", args: "{not json" }]);
    const res = await chat(authed([{ role: "user", content: "please save it now" }])) as any;
    expect(mocks.add).not.toHaveBeenCalled();
    expect(res.content).toBeTruthy();
    expect(res.content).not.toContain("Done");
    expect(res.content).not.toMatch(/ho gaya|zali|holo|ulisalaagide/i);
  });
  it("invalid amount + empty reply -> honest not-saved", async () => {
    reply("", [{ name: "add_transaction", args: '{"type":"income","category":"Ride Earnings"}' }]);
    const res = await chat(authed([{ role: "user", content: "please save it now" }])) as any;
    expect(mocks.add).not.toHaveBeenCalled();
    expect(res.content).not.toContain("Done");
  });
  it("a real save with an empty reply shows the saved text", async () => {
    reply("", [{ name: "add_transaction", args: '{"type":"income","amount":500,"category":"Ride Earnings"}' }]);
    const res = await chat(authed([{ role: "user", content: "please save it now" }])) as any;
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(res.content).toContain("saved");
  });
  it("a normal model reply passes through unchanged", async () => {
    reply("theek hai, noted");
    const res = await chat(authed([{ role: "user", content: "hello there" }])) as any;
    expect(res.content).toBe("theek hai, noted");
  });
});
