// P0-2: the message-array length guard in ai.ts must reject oversized or
// non-array input BEFORE Zod schema validation (and before quota / network).
import { describe, it, expect, vi, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({ consumeQuota: vi.fn(async () => true) }));
const consumeQuota = mocks.consumeQuota;
vi.mock("firebase-functions/v2/https", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, onCall: (_opts: any, handler: any) => handler };
});

const emptySnap = { docs: [] as any[] };
const collStub = { where: () => ({ get: async () => emptySnap }), get: async () => emptySnap };
vi.mock("../src/shared", () => ({
  db: { collection: () => ({ doc: () => ({ collection: () => collStub }) }) },
  requireVerifiedDriver: () => "test-uid",
  consumeQuota: mocks.consumeQuota,
  getAiLimits: async () => ({ chat: 100, financeAi: 100 }),
}));

process.env.GROQ_API_KEY = "test-key";

import { financeAi, chat } from "../src/ai";

const authed = (messages: unknown) =>
  ({ auth: { uid: "test-uid", token: { email_verified: true } }, data: { messages } }) as any;
const msg = (role: "user" | "assistant", content: string) => ({ role, content });

afterEach(() => {
  vi.unstubAllGlobals();
  consumeQuota.mockClear();
});

describe("P0-2 message-array guard (before schema validation)", () => {
  it("rejects non-array messages in both endpoints, without quota or network", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    for (const bad of [undefined, null, "x", 5, {}]) {
      await expect(financeAi(authed(bad))).rejects.toThrowError(/Invalid messages/);
      await expect(chat(authed(bad))).rejects.toThrowError(/Invalid messages/);
    }
    expect(consumeQuota).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects an empty array", async () => {
    await expect(financeAi(authed([]))).rejects.toThrowError(/Invalid messages/);
    await expect(chat(authed([]))).rejects.toThrowError(/Invalid messages/);
    expect(consumeQuota).not.toHaveBeenCalled();
  });

  it("rejects 21 messages without parsing them", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const tooMany = Array.from({ length: 21 }, () => msg("user", "hi"));
    await expect(financeAi(authed(tooMany))).rejects.toThrowError(/Invalid messages/);
    await expect(chat(authed(tooMany))).rejects.toThrowError(/Invalid messages/);
    expect(consumeQuota).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("still rejects schema-invalid content inside a 1-20 array (schema still active)", async () => {
    const badRole = [{ role: "system", content: "hi" }];
    await expect(financeAi(authed(badRole))).rejects.toThrowError(/Invalid messages/);
    expect(consumeQuota).not.toHaveBeenCalled();
  });

  it("accepts a valid 1-20 message payload and passes it through to schema validation", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "theek hai" }, finish_reason: "stop" }] }),
    }));
    const res = await financeAi(authed([msg("user", "aaj 500 kamaye")]));
    expect(res).toHaveProperty("content", "theek hai");
    expect(consumeQuota).toHaveBeenCalledTimes(1);
  });
});
