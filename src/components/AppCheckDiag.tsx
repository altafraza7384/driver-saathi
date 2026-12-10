import { useEffect, useState } from "react";
import { getToken } from "firebase/app-check";
import { getAppCheckInstance } from "@/integrations/firebase/appCheck";

/**
 * Owner-only App Check probe (2026-12-10).
 *
 * Renders nothing unless the address carries "appcheckdiag" - the test APK's
 * Capacitor server.url sets ?appcheckdiag=1. With no flag there is no UI, no
 * token request and no change for anyone.
 *
 * With the flag it asks App Check for one token and shows a single plain line
 * at the top of the screen: token received, or no token plus the error code.
 * Nothing is enforced anywhere; this only proves whether the Android WebView
 * can produce a token at all, which is what decides whether enforcement would
 * break login on the phone.
 *
 * The strip is fixed, semi-transparent and pointer-events-none, so it never
 * blocks a tap, a button or a field on the screens underneath it.
 */

type Diag =
  | { kind: "checking" }
  | { kind: "ok" }
  | { kind: "no-token"; code: string }
  | { kind: "not-started" };

function appCheckDiagRequested(href: string): boolean {
  return href.indexOf("appcheckdiag") >= 0;
}

function appCheckDiagText(d: Diag): string {
  if (d.kind === "checking") return "App Check test: checking...";
  if (d.kind === "ok") return "App Check test: token received - this phone CAN send App Check";
  if (d.kind === "not-started") return "App Check test: NO token - App Check is not running on this address";
  return "App Check test: NO token - this phone CANNOT send App Check (" + d.code + ")";
}

export default function AppCheckDiag() {
  const [diag, setDiag] = useState<Diag>({ kind: "checking" });
  const [shown] = useState(
    () => typeof location !== "undefined" && appCheckDiagRequested(location.href),
  );

  useEffect(() => {
    if (!shown) return;
    let cancelled = false;
    const run = async () => {
      const instance = getAppCheckInstance();
      if (!instance) {
        if (!cancelled) setDiag({ kind: "not-started" });
        return;
      }
      try {
        const result = await getToken(instance, true);
        if (cancelled) return;
        if (result.token) setDiag({ kind: "ok" });
        else setDiag({ kind: "no-token", code: "empty token" });
      } catch (e) {
        if (cancelled) return;
        const code = (e as { code?: string }).code || (e as Error).message || "unknown";
        setDiag({ kind: "no-token", code: String(code) });
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [shown]);

  if (!shown) return null;
  const tone =
    diag.kind === "ok"
      ? "bg-emerald-700/95"
      : diag.kind === "checking"
        ? "bg-slate-800/95"
        : "bg-red-700/95";
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        "pointer-events-none fixed inset-x-0 top-0 z-[100] px-3 py-1.5 text-center text-[12px] font-semibold leading-snug text-white " +
        tone
      }
    >
      {appCheckDiagText(diag)}
    </div>
  );
}
