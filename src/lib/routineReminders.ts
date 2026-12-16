import {
  SCHEDULE_KEYS,
  buildDailyNotifications,
  routineNotificationId,
  type DailyNotification,
  type Milestone,
  type ScheduleItem,
} from "@/lib/routine";

/**
 * Heals the daily reminders on app open.
 *
 * Background: until #113 (2026-12-12) the routine sent
 * `{ on: { hour, minute }, every: "day" }`, and the Android plugin's `every`
 * branch arms `setRepeating(now + 24h, 24h)` — one shared start instant for
 * every reminder, so a whole day's reminders fired together, one day after
 * that schedule call, and again at the same minute every day after.
 *
 * A save with the fixed build cancels those alarms (the ids are stable per
 * key), but only if the driver saves while running the fixed build. A phone
 * that still carries alarms armed by the old build — or a stored
 * notification entry the plugin re-arms on boot — can keep the old
 * behaviour indefinitely, which is exactly what happened on 2026-12-16.
 * Nothing in the app revisited that state on its own.
 *
 * So on app open we now cancel the seven routine ids and reschedule them
 * from the STORED settings. It is idempotent: each reminder is re-armed for
 * the next occurrence of its own time, so re-running it changes nothing
 * while the stored settings are unchanged.
 *
 * A driver who has never stored a schedule row has NOT opted in: the routine
 * defaults are page defaults, not a decision, and arming seven daily
 * reminders for someone who only granted the permission for SOS or push
 * would be a new opt-in dressed up as a heal. So when there is no stored
 * schedule row at all, this only cancels the seven ids (clearing anything
 * stale) and arms nothing.
 *
 * Deliberately narrow: native only, notification permission already granted
 * (never prompts), the settings read must succeed, and never while a save is
 * in flight. The EMI reminder and the foreground push id are NOT touched —
 * no cancelAll(), which would take those with it.
 */

export type RearmOutcome =
  | "rearmed"
  | "cleared"
  | "skipped-web"
  | "skipped-permission"
  | "skipped-settings"
  | "skipped-saving"
  | "failed";

export interface RearmStoredSettings {
  /**
   * The stored schedule, or null when the driver has no stored schedule row
   * at all. Null is NOT the same as the defaults: it means no opt-in.
   */
  schedule: ScheduleItem[] | null;
  milestones: Milestone[];
}

export interface RearmDeps {
  isNative: () => boolean;
  hasPermission: () => Promise<boolean>;
  /** Resolves null when the settings read failed: leave the alarms alone. */
  loadSettings: () => Promise<RearmStoredSettings | null>;
  isSaveInFlight: () => boolean;
  cancel: (ids: number[]) => Promise<void>;
  schedule: (notifications: DailyNotification[]) => Promise<void>;
  titleFor: (key: string) => string;
  warn: (message: string, error?: unknown) => void;
}

/** The seven daily-reminder ids. Never the EMI reminder or the push id. */
export function routineReminderIds(): number[] {
  return SCHEDULE_KEYS.map((key) => routineNotificationId(key));
}

export async function rearmRoutineReminders(deps: RearmDeps): Promise<RearmOutcome> {
  if (!deps.isNative()) return "skipped-web";
  if (deps.isSaveInFlight()) return "skipped-saving";
  try {
    if (!(await deps.hasPermission())) return "skipped-permission";
    const stored = await deps.loadSettings();
    if (!stored) return "skipped-settings";
    // Checked again after the await: a save can start while the settings
    // are loading, and it must win over this re-arm.
    if (deps.isSaveInFlight()) return "skipped-saving";
    // No stored row at all: the driver never opted in. Clear anything
    // stale, arm nothing.
    const notifications =
      stored.schedule === null
        ? []
        : buildDailyNotifications(stored.schedule, deps.titleFor, stored.milestones);
    await deps.cancel(routineReminderIds());
    // Nothing enabled is a valid outcome too: the stale alarms are still
    // cancelled, and no new ones are armed.
    if (notifications.length > 0) await deps.schedule(notifications);
    return stored.schedule === null ? "cleared" : "rearmed";
  } catch (e) {
    deps.warn("Routine reminder re-arm failed", e);
    return "failed";
  }
}
