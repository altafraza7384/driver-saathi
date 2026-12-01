// Audit S-M1: account deletion removes the account's avatar objects and
// never lets a Storage failure block the deletion.
import { describe, it, expect, vi } from "vitest";
vi.mock("firebase-admin/app", () => ({ initializeApp: vi.fn(), getApps: () => [1] }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({}) }));
vi.mock("firebase-admin/firestore", () => ({ getFirestore: () => ({}), FieldValue: {} }));
import { deleteUserAvatars } from "../src/shared";

describe("deleteUserAvatars", () => {
  it("deletes only the account's own avatars/ prefix", async () => {
    const deleteFiles = vi.fn().mockResolvedValue(undefined);
    await deleteUserAvatars("u1", { deleteFiles });
    expect(deleteFiles).toHaveBeenCalledWith({ prefix: "avatars/u1/" });
  });
  it("a Storage failure is logged, not thrown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const deleteFiles = vi.fn().mockRejectedValue(new Error("storage down"));
    await expect(deleteUserAvatars("u1", { deleteFiles })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
