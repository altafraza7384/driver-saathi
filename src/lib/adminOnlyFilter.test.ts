import { describe, expect, it } from "vitest";
import { ADMIN_ONLY_EMAIL, visibleAdminUsers } from "./admin-only";

describe("visibleAdminUsers (audit H-M1)", () => {
  it("excludes only the signed-in admin's own uid, by trusted Auth identity", () => {
    const users = [
      { id: "admin-uid", email: ADMIN_ONLY_EMAIL },
      { id: "u1", email: "driver1@example.com" },
    ];
    expect(visibleAdminUsers(users, "admin-uid").map((u) => u.id)).toEqual(["u1"]);
  });

  it("a user who forged the admin email into their profile still appears", () => {
    const users = [
      { id: "admin-uid", email: ADMIN_ONLY_EMAIL },
      { id: "forger", email: ADMIN_ONLY_EMAIL },
    ];
    const visible = visibleAdminUsers(users, "admin-uid");
    expect(visible.map((u) => u.id)).toEqual(["forger"]);
  });

  it("a missing viewer uid hides nobody (fail-open for the list, the route gate restricts access)", () => {
    const users = [{ id: "u1" }, { id: "u2" }];
    expect(visibleAdminUsers(users, undefined)).toHaveLength(2);
  });
});
