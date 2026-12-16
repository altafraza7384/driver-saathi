import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { db } from "@/lib/backend";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/lib/i18n";
import { hasLocalNotificationPermission } from "@/lib/native-push";
import { isRoutineSaveInFlight } from "@/lib/routineSaveGate";
import { rearmRoutineReminders } from "@/lib/routineReminders";
import { mergeMilestones, mergeSchedule, milestoneRows } from "@/lib/routine";

/**
 * Runs the reminder re-arm once per app session, after sign-in.
 *
 * Why it exists and what it must not do is in src/lib/routineReminders.ts.
 * This hook only wires it to the real plugin, the real settings read and the
 * save gate. It runs once per user per session (a ref, so re-renders and
 * route changes do not repeat it), and it never prompts for permission, so
 * it cannot interrupt launch with a dialog.
 *
 * Silent, by design. A failed heal is logged with console.warn and nothing
 * else: the driver cannot act on a background re-arm failing, it would greet
 * him on every launch while the cause persists, and the place that reports a
 * scheduling failure to him is the Save path, which is where he actually
 * asked for reminders.
 */
export function useRoutineReminderRearm(): void {
  const { user } = useAuth();
  const { t } = useI18n();
  const startedFor = useRef<string | null>(null);

  useEffect(() => {
    const userId = user?.id;
    if (!userId || startedFor.current === userId) return;
    startedFor.current = userId;

    void rearmRoutineReminders({
      isNative: () => Capacitor.isNativePlatform(),
      hasPermission: hasLocalNotificationPermission,
      loadSettings: async () => {
        const { data, error } = await db.from("routine_settings").select("*");
        if (error) return null;
        const rows = (data ?? []) as { kind?: string }[];
        const scheduleRows = rows.filter((r) => r.kind === "schedule");
        const milestoneRowsOnly = rows.filter((r) => r.kind === "milestone");
        return {
          // No rows means no opt-in. mergeSchedule() would hand back the
          // enabled-by-default preset, which would arm seven reminders for a
          // driver who never saved this page.
          schedule: scheduleRows.length > 0 ? mergeSchedule(scheduleRows as never) : null,
          milestones: mergeMilestones(milestoneRows(milestoneRowsOnly as never)),
        };
      },
      isSaveInFlight: isRoutineSaveInFlight,
      cancel: async (ids) => {
        await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) });
      },
      schedule: async (notifications) => {
        await LocalNotifications.schedule({ notifications });
      },
      titleFor: (key) => t(`routine.item.${key}`),
      warn: (message, error) => console.warn(message, error),
    });
  }, [user?.id, t]);
}
