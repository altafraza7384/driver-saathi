import { describe, expect, it, vi } from "vitest";
import {
  rearmRoutineReminders,
  routineReminderIds,
  type RearmDeps,
  type RearmStoredSettings,
} from "./routineReminders";
import { DEFAULT_SCHEDULE, SCHEDULE_KEYS, routineNotificationId, type DailyNotification } from "./routine";
import { emiNotificationId } from "./emiReminder";

const stored = (schedule = DEFAULT_SCHEDULE, milestones: RearmStoredSettings["milestones"] = []): RearmStoredSettings => ({
  schedule,
  milestones,
});

function makeDeps(over: Partial<RearmDeps> = {}) {
  const cancel = vi.fn(async (_ids: number[]) => {});
  const schedule = vi.fn(async (_n: DailyNotification[]) => {});
  const warn = vi.fn();
  const deps: RearmDeps = {
    isNative: () => true,
    hasPermission: async () => true,
    loadSettings: async () => stored(),
    isSaveInFlight: () => false,
    cancel,
    schedule,
    titleFor: (key: string) => `title-${key}`,
    warn,
    ...over,
  };
  return { deps, cancel, schedule, warn };
}

describe("rearmRoutineReminders", () => {
  it("re-arms every reminder from the stored settings", async () => {
    const { deps, cancel, schedule } = makeDeps();

    await expect(rearmRoutineReminders(deps)).resolves.toBe("rearmed");

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledTimes(1);
    const scheduled = schedule.mock.calls[0][0];
    expect(scheduled).toHaveLength(DEFAULT_SCHEDULE.length);
    // Each reminder keeps its own time, which is the whole point of #113.
    const wake = scheduled.find((n) => n.id === routineNotificationId("wake"));
    const dayEnd = scheduled.find((n) => n.id === routineNotificationId("day_end"));
    expect(wake?.schedule.on).toEqual({ hour: 7, minute: 0 });
    expect(dayEnd?.schedule.on).toEqual({ hour: 22, minute: 0 });
    // And none of them asks for a repeating 24h alarm.
    for (const n of scheduled) {
      expect(Object.keys(n.schedule).sort()).toEqual(["allowWhileIdle", "on"]);
    }
  });

  it("cancels exactly the seven routine ids and never the EMI or push ids", async () => {
    const { deps, cancel } = makeDeps();

    await rearmRoutineReminders(deps);

    const cancelled = cancel.mock.calls[0][0];
    expect(cancelled).toEqual(SCHEDULE_KEYS.map((key) => routineNotificationId(key)));
    expect(cancelled).toHaveLength(7);
    expect(cancelled).not.toContain(emiNotificationId());
  });

  it("uses the stored times, not the built-in defaults", async () => {
    const custom = DEFAULT_SCHEDULE.map((item) => (item.key === "cp1" ? { ...item, time: "05:45" } : item));
    const { deps, schedule } = makeDeps({ loadSettings: async () => stored(custom) });

    await rearmRoutineReminders(deps);

    const cp1 = schedule.mock.calls[0][0].find((n) => n.id === routineNotificationId("cp1"));
    expect(cp1?.schedule.on).toEqual({ hour: 5, minute: 45 });
  });

  it("clears stale alarms even when every reminder is disabled", async () => {
    const allOff = DEFAULT_SCHEDULE.map((item) => ({ ...item, enabled: false }));
    const { deps, cancel, schedule } = makeDeps({ loadSettings: async () => stored(allOff) });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("rearmed");

    expect(cancel).toHaveBeenCalledWith(SCHEDULE_KEYS.map((key) => routineNotificationId(key)));
    expect(schedule).not.toHaveBeenCalled();
  });

  it("never opts a driver in: with no stored schedule row it only clears", async () => {
    // A driver who never saved Roz ka Routine has no schedule row. The
    // defaults are page defaults, not an opt-in, so nothing may be armed.
    const { deps, cancel, schedule } = makeDeps({ loadSettings: async () => ({ schedule: null, milestones: [] }) });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("cleared");

    expect(cancel).toHaveBeenCalledWith(SCHEDULE_KEYS.map((key) => routineNotificationId(key)));
    expect(schedule).not.toHaveBeenCalled();
  });

  it("does nothing on the web", async () => {
    const loadSettings = vi.fn(async () => stored());
    const { deps, cancel, schedule } = makeDeps({ isNative: () => false, loadSettings });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("skipped-web");

    expect(cancel).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
    expect(loadSettings).not.toHaveBeenCalled();
  });

  it("skips when the notification permission is not granted", async () => {
    const { deps, cancel, schedule } = makeDeps({ hasPermission: async () => false });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("skipped-permission");

    expect(cancel).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("skips when the settings read fails, leaving the armed alarms alone", async () => {
    const { deps, cancel, schedule } = makeDeps({ loadSettings: async () => null });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("skipped-settings");

    expect(cancel).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("skips while a save is in flight", async () => {
    const { deps, cancel, schedule } = makeDeps({ isSaveInFlight: () => true });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("skipped-saving");

    expect(cancel).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("skips when a save starts while the settings are still loading", async () => {
    let inFlight = false;
    const { deps, cancel } = makeDeps({
      isSaveInFlight: () => inFlight,
      loadSettings: async () => {
        inFlight = true; // the driver taps Save mid-read
        return stored();
      },
    });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("skipped-saving");

    expect(cancel).not.toHaveBeenCalled();
  });

  it("reports a scheduling failure without throwing", async () => {
    const { deps, warn } = makeDeps({
      schedule: async () => {
        throw new Error("plugin missing");
      },
    });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("failed");

    expect(warn).toHaveBeenCalledWith("Routine reminder re-arm failed", expect.any(Error));
  });

  it("reports a permission check failure as a failure, not a crash", async () => {
    const { deps, warn } = makeDeps({
      hasPermission: async () => {
        throw new Error("bridge not ready");
      },
    });

    await expect(rearmRoutineReminders(deps)).resolves.toBe("failed");
    expect(warn).toHaveBeenCalled();
  });
});
