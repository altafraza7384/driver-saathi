// Audit P1-12: a free plan (price <= 0) must never enter paid Razorpay
// checkout. The plan dialog shows an informational note instead of the
// trial/mandate/countdown block and the Start button, and startTrial itself
// refuses a non-positive price. Source-level check, like the label test.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const card = readFileSync(resolve(__dirname, "SubscriptionPlansCard.tsx"), "utf8");
const i18n = readFileSync(resolve(__dirname, "../lib/i18n.tsx"), "utf8");

describe("free plan flow", () => {
  it("startTrial returns early for a non-positive price", () => {
    expect(card).toMatch(/async function startTrial\(plan: Plan\) \{[^}]*!\(Number\(plan\.price_inr\) > 0\)\) return;/s);
  });
  it("the dialog treats price <= 0 as free and shows the info note, not the Start button", () => {
    expect(card).toMatch(/const isFree = !\(price > 0\);/);
    const free = card.indexOf("{isFree ? (");
    const start = card.indexOf("startTrial(selected)");
    expect(free).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(free); // the Start button sits in the non-free branch
    expect(card).toMatch(/\{!isFree && \(\s*<>/);
  });
  it("has the free-plan note in all 5 languages", () => {
    expect(i18n.split("\n").filter((l) => l.includes('"plans.freeInfo":'))).toHaveLength(5);
  });
});
