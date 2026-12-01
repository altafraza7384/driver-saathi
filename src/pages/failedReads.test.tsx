import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n";
import NotificationsPage from "./NotificationsPage";
import RecurringExpenses from "@/components/RecurringExpenses";

afterEach(cleanup);

// Every read returns the adapter's { data: null, error } shape, like a
// permission-denied or offline Firestore read. A failed read must show
// the error state, never the genuine-empty state (audit F-M2).
vi.mock("@/lib/backend", () => {
  const failing = () => {
    const p: any = Promise.resolve({ data: null, error: new Error("permission denied") });
    p.eq = () => p;
    p.order = () => p;
    p.limit = () => p;
    return p;
  };
  return { db: { from: () => ({ select: failing }) } };
});

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u1" }, session: null, loading: false, signOut: async () => {} }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("failed reads show an error state, not an empty list", () => {
  it("NotificationsPage shows the load error and retry, not 'no notifications'", async () => {
    wrap(<NotificationsPage />);
    await waitFor(() => expect(screen.getByText(/could not be loaded/i)).toBeTruthy());
    expect(screen.getByText("Retry")).toBeTruthy();
    expect(screen.queryByText(/No upcoming notifications/i)).toBeNull();
  });

  it("RecurringExpenses shows the load error and retry, not 'No monthly bills yet'", async () => {
    wrap(<RecurringExpenses />);
    await waitFor(() => expect(screen.getByText(/could not be loaded/i)).toBeTruthy());
    expect(screen.getByText("Retry")).toBeTruthy();
    expect(screen.queryByText(/No monthly bills yet/i)).toBeNull();
  });
});
