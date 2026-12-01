import { describe, it, expect } from "vitest";
import { mandateOutcome } from "./subscriptionCheckout";

describe("mandateOutcome (audit A-M9)", () => {
  it("confirmed work is a success", () => {
    expect(mandateOutcome(true)).toBe("success");
  });
  it("an unconfirmed mandate is verification-pending, never a payment failure", () => {
    expect(mandateOutcome(false)).toBe("pending");
  });
});
