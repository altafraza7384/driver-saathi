// Audit S-M2: permanent account deletion needs a recent real sign-in.
import { describe, it, expect, vi } from "vitest";
vi.mock("firebase-admin/app", () => ({ initializeApp: vi.fn(), getApps: () => [1] }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({}), FieldValue: {} }));
import { requireRecentLogin } from "../src/shared";

const NOW = 1_800_000_000_000;
const req = (authTime?: unknown) => ({ auth: { uid: "u", token: { auth_time: authTime } } }) as any;

describe("requireRecentLogin", () => {
  it("accepts a login from 1 minute ago", () => {
    expect(() => requireRecentLogin(req(NOW / 1000 - 60), NOW)).not.toThrow();
  });
  it("refuses a login older than 5 minutes", () => {
    expect(() => requireRecentLogin(req(NOW / 1000 - 600), NOW)).toThrowError(/Recent login required/);
  });
  it("refuses when auth_time is missing or not a number", () => {
    expect(() => requireRecentLogin(req(undefined), NOW)).toThrowError(/Recent login required/);
    expect(() => requireRecentLogin(req("123"), NOW)).toThrowError(/Recent login required/);
  });
});
