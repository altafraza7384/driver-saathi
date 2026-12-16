import { beforeEach, describe, expect, it } from "vitest";
import {
  beginRoutineSave,
  endRoutineSave,
  isRoutineSaveInFlight,
  resetRoutineSaveGate,
} from "./routineSaveGate";

describe("routineSaveGate", () => {
  beforeEach(() => resetRoutineSaveGate());

  it("is closed to start with", () => {
    expect(isRoutineSaveInFlight()).toBe(false);
  });

  it("stays closed until the last overlapping save finishes", () => {
    beginRoutineSave();
    beginRoutineSave();
    expect(isRoutineSaveInFlight()).toBe(true);

    endRoutineSave();
    expect(isRoutineSaveInFlight()).toBe(true);

    endRoutineSave();
    expect(isRoutineSaveInFlight()).toBe(false);
  });

  it("never goes negative from a stray end", () => {
    endRoutineSave();
    expect(isRoutineSaveInFlight()).toBe(false);

    beginRoutineSave();
    expect(isRoutineSaveInFlight()).toBe(true);
  });
});
