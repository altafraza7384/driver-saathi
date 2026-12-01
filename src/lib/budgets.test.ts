import { describe, expect, it } from "vitest";
import { budgetDocId } from "./budgets";

describe("budgetDocId (audit L-M4)", () => {
  it("is deterministic per month+category, slugified", () => {
    expect(budgetDocId("2026-12", "Fuel")).toBe("budget_2026-12_fuel");
    expect(budgetDocId("2026-12", "Fuel")).toBe(budgetDocId("2026-12", "Fuel"));
  });
  it("normalizes case, spaces and punctuation", () => {
    expect(budgetDocId("2026-12", "FUEL")).toBe("budget_2026-12_fuel");
    expect(budgetDocId("2026-12", "Food & Dining")).toBe("budget_2026-12_food-dining");
  });
  it("differs across months and categories", () => {
    expect(budgetDocId("2026-12", "Fuel")).not.toBe(budgetDocId("2027-01", "Fuel"));
    expect(budgetDocId("2026-12", "Fuel")).not.toBe(budgetDocId("2026-12", "Food"));
  });
});
