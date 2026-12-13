import type { FirebaseApp } from "firebase/app";
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from "firebase/app-check";
import { Capacitor } from "@capacitor/core";

/**
 * Firebase App Check, monitor mode only.
 *
 * INIT ONLY. The console side is in monitor mode (nothing is enforced), so
 * this only starts attaching App Check tokens to Firebase requests. It does
 * not change what any backend accepts. A failure here must never break the
 * app, so everything is wrapped and fail-soft.
 *
 * Two providers, chosen once at startup:
 *
 * 1. Web, and any Capacitor build whose APK predates the App Check plugin:
 *    reCAPTCHA Enterprise, exactly as before. The site key is a public
 *    identifier (it ships in every page that uses reCAPTCHA), not a secret.
 *    It is registered for the two domains below. Init is skipped anywhere
 *    else (localhost, tests, previews) because the key would only produce
 *    failed token requests there.
 *
 * 2. Capacitor build that has the @capacitor-firebase/app-check plugin
 *    installed: a CustomProvider that asks the native plugin for a Play
 *    Integrity token. The Android app is distributed outside Google Play, so
 *    a WebView reCAPTCHA token is not what the backend should receive; the
 *    native plugin mints the real token and the web SDK only attaches it.
 *
 * The plugin check is what keeps older APKs working. The Android app loads
 * this same bundle from the live site (capacitor.config.ts server.url), so an
 * APK built before this change runs this code with no native plugin behind
 * it; it falls back to the reCAPTCHA path it already had. Nothing here turns
 * enforcement on.
 *
 * A failed native token is reported to the SDK as a rejection, which the SDK
 * keeps as the error on the placeholder token it substitutes: requests still
 * go out, the real reason is logged, and monitor mode records them as
 * unverified.
 */

export const APP_CHECK_SITE_KEY = "6LfGoT8uAAAAALolwKotcvVrh6XIdXI6_uHu38Yw";

export const APP_CHECK_DOMAINS = [
  "driver-saathi-app.web.app",
  "driver-saathi-app.firebaseapp.com",
];

/** Capacitor plugin name of @capacitor-firebase/app-check. */
export const APP_CHECK_NATIVE_PLUGIN = "FirebaseAppCheck";

/**
 * Android returns expireTimeMillis with every token. The web SDK needs a
 * number, so if it ever arrives missing, refresh early rather than claim the
 * full 30 minute lifetime.
 */
const NATIVE_TOKEN_TTL_FALLBACK_MS = 25 * 60 * 1000;

type NativeTokenResult = { token: string; expireTimeMillis?: number };

type NativeAppCheckPlugin = {
  initialize(options?: { isTokenAutoRefreshEnabled?: boolean }): Promise<void>;
  getToken(options?: { forceRefresh?: boolean }): Promise<NativeTokenResult>;
};

/**
 * True only when we are inside a Capacitor build that actually has the
 * native plugin. On the web the plugin has a web implementation, so the
 * platform check has to come first; on an old APK the native side is missing
 * and isPluginAvailable() is what notices.
 */
export function hasNativeAppCheck(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(APP_CHECK_NATIVE_PLUGIN);
  } catch {
    return false;
  }
}

let nativePlugin: Promise<NativeAppCheckPlugin> | null = null;

/**
 * Load and initialize the native plugin once. Loaded lazily so the web build
 * never pulls it in, and reset on failure so a later token request can retry
 * instead of caching a rejection forever.
 */
function loadNativeAppCheck(): Promise<NativeAppCheckPlugin> {
  if (!nativePlugin) {
    nativePlugin = import("@capacitor-firebase/app-check")
      .then(async (mod) => {
        const plugin = mod.FirebaseAppCheck as unknown as NativeAppCheckPlugin;
        await plugin.initialize({ isTokenAutoRefreshEnabled: true });
        return plugin;
      })
      .catch((e) => {
        nativePlugin = null;
        throw e;
      });
  }
  return nativePlugin;
}

/**
 * Token source for the web SDK's CustomProvider.
 *
 * On failure it rejects with the real reason instead of resolving to null.
 * That is the contract the SDK is built for: getToken$2() wraps the provider
 * call in try/catch, so a rejection is kept as the error on the placeholder
 * token it substitutes (makeDummyTokenResult), and Firestore/Storage log the
 * actual message and carry on. Resolving null would instead be read as a
 * token of "null" and produce a TypeError with the real cause lost.
 *
 * So a failure here never blocks the app and never throws synchronously; in
 * monitor mode the request is recorded as unverified, exactly like today.
 */
export async function getNativeAppCheckToken(): Promise<{
  token: string;
  expireTimeMillis: number;
}> {
  try {
    const plugin = await loadNativeAppCheck();
    const result = await plugin.getToken();
    if (!result || !result.token) {
      throw new Error("native plugin returned no token");
    }
    return {
      token: result.token,
      expireTimeMillis: result.expireTimeMillis ?? Date.now() + NATIVE_TOKEN_TTL_FALLBACK_MS,
    };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.warn("Native App Check token unavailable; continuing without one", e);
    throw new Error(`Native App Check token unavailable: ${reason}`);
  }
}

export function initAppCheck(
  app: FirebaseApp,
  hostname: string | undefined = typeof location !== "undefined" ? location.hostname : undefined,
): boolean {
  if (!hostname || !APP_CHECK_DOMAINS.includes(hostname)) return false;
  try {
    initializeAppCheck(app, {
      provider: hasNativeAppCheck()
        ? new CustomProvider({ getToken: getNativeAppCheckToken })
        : new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
    return true;
  } catch (e) {
    console.warn("App Check init failed; continuing without it", e);
    return false;
  }
}
