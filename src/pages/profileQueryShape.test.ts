// Audit P0-5: every query cached under ["profile"] must read the FULL profile
// row. Home used to cache only full_name under that key, so Settings could
// open with partial data and save empty phone/vehicle/licence values.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob(["./*.tsx", "../components/*.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("shared ['profile'] query key", () => {
  it("every useQuery under ['profile'] selects the whole row", () => {
    let checked = 0;
    for (const [file, src] of Object.entries(sources)) {
      const re = /queryKey:\s*\["profile"\][\s\S]{0,400}?from\("profiles"\)\.select\(([^)]*)\)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        checked++;
        expect(m[1].trim(), file).toBe('"*"');
      }
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });
});
