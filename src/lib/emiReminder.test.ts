import { describe, expect, it } from "vitest";
import { routineNotificationId } from "@/lib/routine";
import {
  DEFAULT_EMI_REMINDER,
  EMI_REMINDER_URL,
  buildEmiReminderNotification,
  clampWeekday,
  emiNotificationId,
  emiReminderFromRows,
  emiReminderPayload,
  weekdayLabel,
} from "@/lib/emiReminder";

describe("emiReminderFromRows", () => {
  it("returns the defaults when the driver never saved a reminder", () => {
    expect(emiReminderFromRows([])).toEqual(DEFAULT_EMI_REMINDER);
  });

  it("ignores rows of other kinds", () => {
    const rows = [
      { id: "schedule_cp1", kind: "schedule", key: "cp1", time: "10:30", enabled: true, message: "x" },
      { id: "milestone_cp1", kind: "milestone", key: "cp1", min: 500, max: 700 },
    ];
    expect(emiReminderFromRows(rows as never)).toEqual(DEFAULT_EMI_REMINDER);
  });

  it("reads weekday, time and the on/off flag from the stored row", () => {
    const rows = [{ id: "emi_reminder", kind: "emi", key: "reminder", time: "18:45", enabled: true, message: "5" }];
    expect(emiReminderFromRows(rows)).toEqual({ weekday: 5, time: "18:45", enabled: true });
  });

  it("keeps a reminder that was switched off", () => {
    const rows = [{ id: "emi_reminder", kind: "emi", key: "reminder", time: "08:15", enabled: false, message: "0" }];
    expect(emiReminderFromRows(rows)).toEqual({ weekday: 0, time: "08:15", enabled: false });
  });

  it("falls back per field when the stored values are unusable", () => {
    const rows = [{ id: "emi_reminder", kind: "emi", key: "reminder", time: "25:99", enabled: true, message: "9" }];
    expect(emiReminderFromRows(rows)).toEqual({
      weekday: DEFAULT_EMI_REMINDER.weekday,
      time: DEFAULT_EMI_REMINDER.time,
      enabled: true,
    });
  });
});

describe("clampWeekday", () => {
  it("accepts 0-6 and rejects everything else", () => {
    expect(clampWeekday(0)).toBe(0);
    expect(clampWeekday(6)).toBe(6);
    expect(clampWeekday("3")).toBe(3);
    expect(clampWeekday(7)).toBe(DEFAULT_EMI_REMINDER.weekday);
    expect(clampWeekday(-1)).toBe(DEFAULT_EMI_REMINDER.weekday);
    expect(clampWeekday(2.5)).toBe(DEFAULT_EMI_REMINDER.weekday);
    expect(clampWeekday(undefined)).toBe(DEFAULT_EMI_REMINDER.weekday);
    expect(clampWeekday("monday")).toBe(DEFAULT_EMI_REMINDER.weekday);
  });
});

describe("emiReminderPayload", () => {
  it("round-trips through the row shape it writes", () => {
    const settings = { weekday: 3, time: "20:05", enabled: false };
    const payload = emiReminderPayload(settings);
    expect(payload).toEqual({ kind: "emi", key: "reminder", time: "20:05", enabled: false, message: "3" });
    expect(emiReminderFromRows([{ id: "emi_reminder", ...payload }])).toEqual(settings);
  });

  it("clamps a bad weekday before it is stored", () => {
    expect(emiReminderPayload({ weekday: 11, time: "09:00", enabled: true }).message).toBe(String(DEFAULT_EMI_REMINDER.weekday));
  });
});

describe("buildEmiReminderNotification", () => {
  it("builds a weekly notification on the chosen day and time", () => {
    const note = buildEmiReminderNotification({ weekday: 1, time: "09:00", enabled: true }, "EMI checkpoint", "Hisaab dekho");
    expect(note).not.toBeNull();
    expect(note!.title).toBe("EMI checkpoint");
    expect(note!.body).toBe("Hisaab dekho");
    expect(note!.schedule.on).toEqual({ weekday: 2, hour: 9, minute: 0 });
    expect(note!.schedule.allowWhileIdle).toBe(true);
    expect(note!.extra).toEqual({ url: EMI_REMINDER_URL });
    expect(note!.id).toBe(emiNotificationId());
  });

  it("maps Sunday 0 to Capacitor's 1 and Saturday 6 to 7", () => {
    expect(buildEmiReminderNotification({ weekday: 0, time: "07:00", enabled: true }, "t", "b")!.schedule.on.weekday).toBe(1);
    expect(buildEmiReminderNotification({ weekday: 6, time: "07:00", enabled: true }, "t", "b")!.schedule.on.weekday).toBe(7);
  });

  it("schedules nothing when the reminder is off", () => {
    expect(buildEmiReminderNotification({ weekday: 1, time: "09:00", enabled: false }, "t", "b")).toBeNull();
  });

  it("schedules nothing when the time cannot be parsed", () => {
    expect(buildEmiReminderNotification({ weekday: 1, time: "9pm", enabled: true }, "t", "b")).toBeNull();
  });
});

describe("emiNotificationId", () => {
  it("is a stable, positive Android int", () => {
    const id = emiNotificationId();
    expect(id).toBe(emiNotificationId());
    expect(Number.isInteger(id)).toBe(true);
    expect(id).toBeGreaterThan(0);
    expect(id).toBeLessThan(2_000_000_001);
  });

  it("never collides with a routine checkpoint id", () => {
    for (const key of ["wake", "depart", "cp1", "cp2", "cp3", "cp4", "day_end"]) {
      expect(emiNotificationId()).not.toBe(routineNotificationId(key));
    }
  });
});

describe("weekdayLabel", () => {
  it("names the weekday in the app language", () => {
    expect(weekdayLabel("en", 1)).toBe("Monday");
    expect(weekdayLabel("hi", 1)).toMatch(/[\u0900-\u097F]/);
    expect(weekdayLabel("kn", 0)).toMatch(/[\u0C80-\u0CFF]/);
  });

  it("falls back to English for an unknown language", () => {
    expect(weekdayLabel("xx", 6)).toBe("Saturday");
  });
});
