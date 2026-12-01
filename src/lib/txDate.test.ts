import { describe, it, expect } from "vitest";
import { isValidTxDate, txDateLabel } from "./txDate";

describe("isValidTxDate", () => {
  it("accepts real yyyy-MM-dd days", () => {
    expect(isValidTxDate("2026-11-30")).toBe(true);
    expect(isValidTxDate("2026-02-28")).toBe(true);
  });
  it("rejects empty, malformed and impossible dates", () => {
    expect(isValidTxDate("")).toBe(false);
    expect(isValidTxDate("2026-02-30")).toBe(false);
    expect(isValidTxDate("30-11-2026")).toBe(false);
    expect(isValidTxDate("yesterday")).toBe(false);
    expect(isValidTxDate("2026-13-01")).toBe(false);
  });
});

describe("txDateLabel: never crashes on malformed records", () => {
  it("formats valid dates", () => {
    expect(txDateLabel("2026-11-30")).toBe("30 Nov 2026");
  });
  it("tolerates malformed stored values", () => {
    expect(txDateLabel("")).toBe("");
    expect(txDateLabel("not-a-date")).toBe("not-a-date");
  });
});
