// Audit P1-11: the export wording must not promise "all" data. The PDF holds
// the sections in backupPdf.ts only; chat, SOS history and insurance leads
// are not exported, and the description must say so in every language.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "i18n.tsx"), "utf8");
const lines = (key: string) =>
  src.split("\n").filter((l) => l.includes(`"${key}":`));

describe("Data export wording", () => {
  it("has one title and one description per language", () => {
    expect(lines("backup.exportAll")).toHaveLength(5);
    expect(lines("backup.desc")).toHaveLength(5);
  });
  it("no longer promises all data in the English title or description", () => {
    expect(lines("backup.exportAll")[0]).not.toMatch(/all data/i);
    expect(lines("backup.desc")[0]).not.toMatch(/all your data/i);
  });
  it("the subtext no longer says everything", () => {
    expect(lines("backup.exportDesc")).toHaveLength(5);
    expect(lines("backup.exportDesc")[0]).not.toMatch(/everything/i);
    expect(lines("backup.exportDesc")[0]).toMatch(/records/i);
  });
  it("tells the user what is not included (chat, SOS, insurance)", () => {
    const en = lines("backup.desc")[0];
    expect(en).toMatch(/Chat/);
    expect(en).toMatch(/SOS/);
    expect(en).toMatch(/insurance/i);
    // every language mentions SOS in the exclusion note
    for (const l of lines("backup.desc")) expect(l).toMatch(/SOS/);
  });
});
