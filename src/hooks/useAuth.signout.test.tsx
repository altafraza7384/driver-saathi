// Audit P1-3: a failed sign-out must reject (so callers do not navigate away
// as if logged out), and a failed full sign-out must still fall back to the
// local sign-out.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const mockSignOut = vi.fn();
vi.mock("@/lib/backend", () => ({
  BACKEND: "supabase",
  db: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: async () => ({ data: { session: null }, error: null }),
      signOut: (...a: unknown[]) => mockSignOut(...a),
    },
  },
}));

import { AuthProvider, useAuth } from "./useAuth";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <AuthProvider>{children}</AuthProvider>
  </QueryClientProvider>
);

async function run() {
  const { result } = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

beforeEach(() => {
  mockSignOut.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useAuth.signOut result handling", () => {
  it("rejects when both full and local sign-out return an error", async () => {
    mockSignOut.mockResolvedValue({ error: new Error("network down") });
    const r = await run();
    let failed = false;
    await act(async () => {
      await r.current.signOut().catch(() => { failed = true; });
    });
    expect(failed).toBe(true);
    expect(mockSignOut).toHaveBeenCalledTimes(2);
  });

  it("resolves when the full sign-out fails but the local fallback works", async () => {
    mockSignOut
      .mockResolvedValueOnce({ error: new Error("remote revoke failed") })
      .mockResolvedValueOnce({ error: null });
    const r = await run();
    await act(async () => { await r.current.signOut(); });
    expect(mockSignOut).toHaveBeenLastCalledWith({ scope: "local" });
  });

  it("resolves on a clean sign-out", async () => {
    mockSignOut.mockResolvedValue({ error: null });
    const r = await run();
    await act(async () => { await r.current.signOut(); });
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});
