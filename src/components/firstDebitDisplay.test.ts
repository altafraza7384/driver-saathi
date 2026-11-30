// Audit P1-6: the plans dialog must show the real first-debit date the
// server returns (not a fixed "7 days"), and the i18n string must exist in
// all 5 languages. Source-level check; the server side is covered by
// firebase/functions/test/razorpay.test.ts.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const card = readFileSync(resolve(__dirname, "SubscriptionPlansCard.tsx"), "utf8");
const i18n = readFileSync(resolve(__dirname, "../lib/i18n.tsx"), "utf8");

describe("first debit date display", () => {
  it("reads firstDebitAt from the createRazorpaySubscription response and renders it", () => {
    expect(card).toMatch(/firstDebitAt\?: number \| null/);
    expect(card).toMatch(/setFirstDebit\(/);
    expect(card).toMatch(/t\("plans\.firstChargeOn", \{ date: firstDebit \}\)/);
  });
  it("has the string in all 5 languages with a {date} placeholder", () => {
    const rows = i18n.split("\n").filter((l) => l.includes('"plans.firstChargeOn":'));
    expect(rows).toHaveLength(5);
    for (const r of rows) expect(r).toContain("{date}");
  });
});
