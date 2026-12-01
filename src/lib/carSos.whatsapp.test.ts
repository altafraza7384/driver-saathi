import { describe, it, expect } from "vitest";
import { toWhatsAppNumber } from "./carSos";

describe("toWhatsAppNumber (A-M6)", () => {
  it("normalizes a 10-digit Indian mobile to country code 91", () => {
    expect(toWhatsAppNumber("9876543210")).toBe("919876543210");
    expect(toWhatsAppNumber("98765 43210")).toBe("919876543210");
  });
  it("keeps an already-prefixed number", () => {
    expect(toWhatsAppNumber("+91 98765 43210")).toBe("919876543210");
    expect(toWhatsAppNumber("919876543210")).toBe("919876543210");
  });
  it("strips a leading 0", () => {
    expect(toWhatsAppNumber("09876543210")).toBe("919876543210");
  });
  it("returns null for numbers it cannot recognize", () => {
    expect(toWhatsAppNumber("12345")).toBeNull();
    expect(toWhatsAppNumber("1234567890")).toBeNull(); // does not start 6-9
    expect(toWhatsAppNumber("")).toBeNull();
  });
});
