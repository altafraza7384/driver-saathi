import { describe, it, expect, vi, beforeEach } from "vitest";

const init = vi.fn();
const provider = vi.fn();
const nativeInitialize = vi.fn();
const nativeGetToken = vi.fn();
const isNativePlatform = vi.fn();
const isPluginAvailable = vi.fn();

vi.mock("firebase/app-check", () => ({
  initializeAppCheck: (...a: unknown[]) => init(...a),
  ReCaptchaEnterpriseProvider: function (key: string) {
    provider(key);
    return { key };
  },
  CustomProvider: class {
    constructor(public options: { getToken: () => Promise<unknown> }) {}
    getToken() {
      return this.options.getToken();
    }
  },
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => isNativePlatform(),
    isPluginAvailable: (name: string) => isPluginAvailable(name),
  },
}));

vi.mock("@capacitor-firebase/app-check", () => ({
  FirebaseAppCheck: {
    initialize: (...a: unknown[]) => nativeInitialize(...a),
    getToken: (...a: unknown[]) => nativeGetToken(...a),
  },
}));

import { initAppCheck, APP_CHECK_SITE_KEY, APP_CHECK_DOMAINS } from "./appCheck";

const app = {} as never;

/** Provider config the web SDK was initialized with. */
function initConfig() {
  return init.mock.calls[0][1] as {
    provider: { getToken?: () => Promise<unknown>; key?: string };
    isTokenAutoRefreshEnabled: boolean;
  };
}

beforeEach(() => {
  init.mockReset();
  provider.mockReset();
  nativeInitialize.mockReset();
  nativeGetToken.mockReset();
  isNativePlatform.mockReset();
  isPluginAvailable.mockReset();
  // Every test starts as the web build; the native tests opt in.
  isNativePlatform.mockReturnValue(false);
  isPluginAvailable.mockReturnValue(false);
  nativeInitialize.mockResolvedValue(undefined);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("initAppCheck", () => {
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

/**
 * Native provider. Each test loads a fresh copy of the module, because the
 * native plugin promise is cached module-side.
 */
describe("initAppCheck on a Capacitor build", () => {
  async function loadModule() {
    vi.resetModules();
    return import("./appCheck");
  }

  it("uses the native provider when the plugin is installed", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    nativeGetToken.mockResolvedValue({ token: "native-token", expireTimeMillis: 1893456000000 });
    const mod = await loadModule();
    const { CustomProvider } = await import("firebase/app-check");

    expect(mod.initAppCheck(app, APP_CHECK_DOMAINS[0])).toBe(true);
    expect(isPluginAvailable).toHaveBeenCalledWith("FirebaseAppCheck");
    const config = initConfig();
    expect(config.provider).toBeInstanceOf(CustomProvider);

    await expect(config.provider.getToken?.()).resolves.toEqual({
      token: "native-token",
      expireTimeMillis: 1893456000000,
    });
    expect(nativeInitialize).toHaveBeenCalledTimes(1);
    expect(nativeInitialize).toHaveBeenCalledWith({ isTokenAutoRefreshEnabled: true });
  });

  it("falls back to today's reCAPTCHA path on an old APK without the plugin", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(false);
    const mod = await loadModule();

    expect(mod.initAppCheck(app, APP_CHECK_DOMAINS[0])).toBe(true);
    expect(provider).toHaveBeenCalledWith(APP_CHECK_SITE_KEY);
    expect(nativeInitialize).not.toHaveBeenCalled();
    expect(nativeGetToken).not.toHaveBeenCalled();
  });

  it("supplies a refresh-safe expiry when the native token omits one", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    nativeGetToken.mockResolvedValue({ token: "native-token" });
    const mod = await loadModule();
    mod.initAppCheck(app, APP_CHECK_DOMAINS[0]);

    const result = (await initConfig().provider.getToken?.()) as {
      token: string;
      expireTimeMillis: number;
    };
    expect(result.token).toBe("native-token");
    expect(result.expireTimeMillis).toBeGreaterThan(Date.now());
  });

  it("rejects with the real failure instead of resolving a null token", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    nativeGetToken.mockRejectedValue(new Error("no Play Integrity verdict"));
    const mod = await loadModule();
    mod.initAppCheck(app, APP_CHECK_DOMAINS[0]);

    // A rejection is the contract the SDK expects: it keeps this message on the
    // placeholder token it substitutes, so the real reason is logged.
    await expect(initConfig().provider.getToken?.()).rejects.toThrow(
      /Native App Check token unavailable: no Play Integrity verdict/,
    );
    expect(console.warn).toHaveBeenCalled();
  });

  it("rejects when the plugin returns no token at all", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    nativeGetToken.mockResolvedValue({ token: "" });
    const mod = await loadModule();
    mod.initAppCheck(app, APP_CHECK_DOMAINS[0]);

    await expect(initConfig().provider.getToken?.()).rejects.toThrow(
      /native plugin returned no token/,
    );
  });

  it("retries the native initialize after a failure instead of caching it", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    nativeInitialize.mockRejectedValueOnce(new Error("bridge not ready"));
    nativeGetToken.mockResolvedValue({ token: "native-token", expireTimeMillis: 1 });
    const mod = await loadModule();
    mod.initAppCheck(app, APP_CHECK_DOMAINS[0]);
    const native = initConfig().provider;

    await expect(native.getToken?.()).rejects.toThrow(/bridge not ready/);
    await expect(native.getToken?.()).resolves.toEqual({
      token: "native-token",
      expireTimeMillis: 1,
    });
    expect(nativeInitialize).toHaveBeenCalledTimes(2);
  });

  it("initializes the native plugin only once across token requests", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    nativeGetToken.mockResolvedValue({ token: "native-token", expireTimeMillis: 1 });
    const mod = await loadModule();
    mod.initAppCheck(app, APP_CHECK_DOMAINS[0]);
    const native = initConfig().provider;

    await native.getToken?.();
    await native.getToken?.();

    expect(nativeInitialize).toHaveBeenCalledTimes(1);
    expect(nativeGetToken).toHaveBeenCalledTimes(2);
  });

  it("skips init on a hostname the site key is not registered for", async () => {
    isNativePlatform.mockReturnValue(true);
    isPluginAvailable.mockReturnValue(true);
    const mod = await loadModule();

    expect(mod.initAppCheck(app, "localhost")).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });
});
