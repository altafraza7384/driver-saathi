// A-M10: the Finance AI page must never show "Done!" for an empty/failed
// AI response. Source-level check; the server side is covered by
// firebase/functions/test/aiDone.test.ts.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const page = readFileSync(resolve(__dirname, "FinanceAIPage.tsx"), "utf8");
const i18n = readFileSync(resolve(__dirname, "../lib/i18n.tsx"), "utf8");

describe("finance AI empty-reply fallback", () => {
  it("has no Done! fallback left", () => {
    expect(page).not.toContain('|| "Done!"');
  });
  it("falls back to the existing ai.failedResponse string in both paths", () => {
    const uses = page.split("\n").filter((l) => l.includes('t("ai.failedResponse")'));
    expect(uses.length).toBeGreaterThanOrEqual(2); // firebase path + legacy path (the error toast uses a ternary)
  });
  it("ai.failedResponse exists in all 5 languages", () => {
    const rows = i18n.split("\n").filter((l) => l.includes('"ai.failedResponse":'));
    expect(rows).toHaveLength(5);
  });
});
