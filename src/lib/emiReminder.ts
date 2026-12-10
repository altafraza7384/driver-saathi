import { parseTime, routineNotificationId, type RoutineSettingPayload } from "@/lib/routine";

/**
 * EMI checkpoint reminder (owner-approved 2026-12-09): ONE weekly reminder,
 * on a weekday and time the driver picks, that says it is time to look at
 * how much is set aside for the EMIs and bills already in the app.
 *
 * Same philosophy as the routine checkpoints in routine.ts: a REMINDER
 * notification, never an exact alarm, and its text is static from settings.
 * It never carries an amount - a number baked into a repeating notification
 * goes stale the moment the driver sets aside more - so the real numbers
 * stay on the Debts page, which a tap opens (extra.url).
 *
 * Stored as one routine_settings row: kind "emi", key "reminder", the time
 * in `time`, the on/off flag in `enabled`, and the weekday in `message`
 * (the same shape the shift-mode row uses for its value).
 */

export const EMI_REMINDER_KIND = "emi";
export const EMI_REMINDER_KEY = "reminder";
export const EMI_NOTIFICATION_KEY = "emi_reminder";
/** Where a tap lands: the Debts page carries the set-aside controls. */
export const EMI_REMINDER_URL = "/debts";

export interface EmiReminderSettings {
  /** 0 = Sunday ... 6 = Saturday (Date.getDay()). */
  weekday: number;
  /** "HH:MM" 24h local. */
  time: string;
  enabled: boolean;
}

/** Monday morning: the week is planned before the first EMI date, and the
 *  driver can move it in Routine settings. */
export const DEFAULT_EMI_REMINDER: EmiReminderSettings = { weekday: 1, time: "09:00", enabled: true };

/** 0-6 weekday, or the default when the stored value is missing or bad. */
export function clampWeekday(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : DEFAULT_EMI_REMINDER.weekday;
}

export interface EmiReminderRowLike {
  id?: string;
  kind?: string;
  key?: string;
  time?: string;
  enabled?: boolean;
  message?: string;
}

/**
 * The stored reminder, or the defaults when the driver never saved one.
 * A row whose time cannot be parsed falls back to the default time instead
 * of scheduling something the driver never chose.
 */
export function emiReminderFromRows(rows: EmiReminderRowLike[]): EmiReminderSettings {
  const row = rows.find((r) => r.kind === EMI_REMINDER_KIND && r.key === EMI_REMINDER_KEY);
  if (!row) return { ...DEFAULT_EMI_REMINDER };
  const time = typeof row.time === "string" && parseTime(row.time) ? row.time : DEFAULT_EMI_REMINDER.time;
  return {
    weekday: clampWeekday(row.message),
    time,
    enabled: row.enabled !== false,
  };
}

/** Payload for the single routine_settings row that holds the reminder. */
export function emiReminderPayload(settings: EmiReminderSettings): RoutineSettingPayload {
  return {
    kind: EMI_REMINDER_KIND,
    key: EMI_REMINDER_KEY,
    time: settings.time,
    enabled: settings.enabled,
    message: String(clampWeekday(settings.weekday)),
  };
}

/** Stable notification id, so a resave replaces the reminder instead of
 *  leaving a second copy behind (same reason as routineNotificationId). */
export function emiNotificationId(): number {
  return routineNotificationId(EMI_NOTIFICATION_KEY);
}

export interface EmiWeeklyNotification {
  id: number;
  title: string;
  body: string;
  /** Capacitor repeats a weekly notification when `on.weekday` is set. */
  schedule: { on: { weekday: number; hour: number; minute: number }; allowWhileIdle: true };
  extra: { url: string };
}

/**
 * The weekly notification, or null when the reminder is off or its time is
 * unreadable. Capacitor's `on.weekday` runs 1-7 with Sunday = 1, so the
 * stored 0-6 index shifts by one here.
 */
export function buildEmiReminderNotification(
  settings: EmiReminderSettings,
  title: string,
  body: string,
): EmiWeeklyNotification | null {
  if (!settings.enabled) return null;
  const time = parseTime(settings.time);
  if (!time) return null;
  return {
    id: emiNotificationId(),
    title,
    body,
    schedule: {
      on: { weekday: clampWeekday(settings.weekday) + 1, hour: time.hour, minute: time.minute },
      allowWhileIdle: true,
    },
    extra: { url: EMI_REMINDER_URL },
  };
}

/** App language -> BCP 47 locale, for weekday names the driver reads in
 *  their own script without 35 hand-written strings. */
const WEEKDAY_LOCALE: Record<string, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
  bn: "bn-IN",
  kn: "kn-IN",
};

const ENGLISH_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Long weekday name in the app language (English when Intl cannot help). */
export function weekdayLabel(language: string, weekday: number): string {
  const day = clampWeekday(weekday);
  const locale = WEEKDAY_LOCALE[language] ?? "en-IN";
  try {
    // 2024-01-07 was a Sunday, so day index 0 lands on Sunday.
    return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(new Date(2024, 0, 7 + day));
  } catch {
    return ENGLISH_WEEKDAYS[day];
  }
}
