import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// H-L1 regression test: the service worker's notificationclick handler must
// open only same-origin URLs. The old prefix check accepted protocol-relative
// URLs ("//evil.com") and lookalike origins ("https://<origin>.evil.com").
// This loads the real public/sw.js with a mocked SW global and dispatches
// crafted notificationclick events.

const ORIGIN = "https://driver-saathi-app.web.app";

function loadSw() {
  const listeners: Record<string, (event: unknown) => void> = {};
  const opened: string[] = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, cb: (event: unknown) => void) => { listeners[type] = cb; },
    skipWaiting: () => {},
    clients: { claim: () => {} },
  };
  const clients = {
    matchAll: async () => [] as unknown[],
    openWindow: async (url: string) => { opened.push(url); },
  };
  const caches = { open: async () => ({ addAll: async () => {} }), keys: async () => [], delete: async () => true };
  const source = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");
  // sw.js is a classic (non-module) script: run it with the mocked globals.
  new Function("self", "clients", "caches", source)(self, clients, caches);
  return { listeners, opened };
}

async function clickWith(rawUrl: unknown): Promise<string> {
  const { listeners, opened } = loadSw();
  const waits: Promise<unknown>[] = [];
  listeners["notificationclick"]({
    notification: { close: () => {}, data: { url: rawUrl } },
    waitUntil: (p: Promise<unknown>) => { waits.push(p); },
  });
  await Promise.all(waits);
  expect(opened.length).toBe(1);
  return opened[0];
}

describe("sw.js notificationclick URL gate (audit H-L1)", () => {
  it("opens an ordinary same-origin path as-is", async () => {
    expect(await clickWith("/sos?tab=active#top")).toBe("/sos?tab=active#top");
  });
  it("opens a full same-origin URL as a plain path", async () => {
    expect(await clickWith(`${ORIGIN}/debts?x=1`)).toBe("/debts?x=1");
  });
  it("rejects a protocol-relative URL", async () => {
    expect(await clickWith("//evil.com/phish")).toBe("/");
  });
  it("rejects a lookalike origin", async () => {
    expect(await clickWith(`${ORIGIN}.evil.com/x`)).toBe("/");
  });
  it("rejects a fully external URL", async () => {
    expect(await clickWith("https://evil.com/")).toBe("/");
  });
  it("rejects non-http(s) schemes", async () => {
    expect(await clickWith("javascript:alert(1)")).toBe("/");
  });
  it("garbage that parses as a same-origin path stays same-origin (harmless)", async () => {
    // "::::" is a relative path, so the gate keeps it as a same-origin
    // path — it can never leave this origin.
    expect(await clickWith("::::")).toBe("/::::");
  });
  it("falls back to / for a missing payload URL", async () => {
    expect(await clickWith(undefined)).toBe("/");
  });
});
