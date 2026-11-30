// Audit P1-10: every visible <Label> in SOSPage and TransactionsPage must be
// tied to its control (htmlFor + matching id) so screen readers announce it.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob(["./SOSPage.tsx", "./TransactionsPage.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("label association", () => {
  for (const [file, src] of Object.entries(sources)) {
    it(`${file}: every <Label> has htmlFor pointing at an existing id`, () => {
      const labels = [...src.matchAll(/<Label(\s[^>]*)?>/g)];
      expect(labels.length).toBeGreaterThan(0);
      for (const m of labels) {
        const attrs = m[1] ?? "";
        const f = /htmlFor="([^"]+)"/.exec(attrs);
        expect(f, `${file}: <Label${attrs}> has no htmlFor`).not.toBeNull();
        expect(src.includes(`id="${f![1]}"`), `${file}: no id="${f![1]}"`).toBe(true);
      }
    });
  }
});
