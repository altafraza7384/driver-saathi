import { describe, it, expect, vi, beforeEach } from "vitest";

const init = vi.fn();
const provider = vi.fn();
vi.mock("firebase/app-check", () => ({
  initializeAppCheck: (...a: unknown[]) => init(...a),
  ReCaptchaEnterpriseProvider: function (key: string) {
    provider(key);
    return { key };
  },
}));

import { initAppCheck, APP_CHECK_SITE_KEY } from "./appCheck";

const app = {} as never;

describe("initAppCheck", () => {
  beforeEach(() => {
    init.mockReset();
    provider.mockReset();
  });

  it("initializes with reCAPTCHA Enterprise on the live domain", () => {
    expect(initAppCheck(app, "driver-saathi-app.web.app")).toBe(true);
    expect(provider).toHaveBeenCalledWith(APP_CHECK_SITE_KEY);
    expect(init).toHaveBeenCalledWith(app, {
      provider: { key: APP_CHECK_SITE_KEY },
      isTokenAutoRefreshEnabled: true,
    });
  });

  it("also initializes on the firebaseapp.com domain", () => {
    expect(initAppCheck(app, "driver-saathi-app.firebaseapp.com")).toBe(true);
  });

  it("skips localhost and unknown hosts", () => {
    expect(initAppCheck(app, "localhost")).toBe(false);
    expect(initAppCheck(app, "example.com")).toBe(false);
    expect(initAppCheck(app, undefined)).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it("never throws when init fails", () => {
    init.mockImplementation(() => {
      throw new Error("boom");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(initAppCheck(app, "driver-saathi-app.web.app")).toBe(false);
    warn.mockRestore();
  });
});
