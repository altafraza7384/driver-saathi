import type { FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";

/**
 * Firebase App Check (web), reCAPTCHA Enterprise provider.
 *
 * INIT ONLY. The console side is in monitor mode (nothing is enforced), so
 * this only starts attaching App Check tokens to Firebase requests. It does
 * not change what any backend accepts. A failure here must never break the
 * app, so everything is wrapped and fail-soft.
 *
 * The site key is a public identifier (it ships in every page that uses
 * reCAPTCHA), not a secret. It is registered for the two domains below.
 * Init is skipped anywhere else (localhost, tests, previews) because the key
 * would only produce failed token requests there.
 */
export const APP_CHECK_SITE_KEY = "6LfGoT8uAAAAALolwKotcvVrh6XIdXI6_uHu38Yw";

export const APP_CHECK_DOMAINS = [
  "driver-saathi-app.web.app",
  "driver-saathi-app.firebaseapp.com",
];

/**
 * The instance initializeAppCheck created, kept so the diagnostic strip can
 * ask for a token. Null when init was skipped or failed (any address other
 * than the two registered domains).
 */
let appCheckInstance: AppCheck | null = null;

export function getAppCheckInstance(): AppCheck | null {
  return appCheckInstance;
}

export function initAppCheck(
  app: FirebaseApp,
  hostname: string | undefined = typeof location !== "undefined" ? location.hostname : undefined,
): boolean {
  if (!hostname || !APP_CHECK_DOMAINS.includes(hostname)) return false;
  try {
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
    return true;
  } catch (e) {
    console.warn("App Check init failed; continuing without it", e);
    return false;
  }
}
