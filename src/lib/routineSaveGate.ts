/**
 * Tracks whether a Routine save is in progress.
 *
 * The app-open re-arm (src/lib/routineReminders.ts) cancels and reschedules
 * the daily reminders. If it ran while a save was writing rows and
 * scheduling from the values it just wrote, the two would interleave their
 * cancel/schedule calls and the loser would leave alarms that do not match
 * the stored settings. The save paths bracket their work with begin/end and
 * the re-arm skips while anything is in flight.
 *
 * A counter rather than a boolean, so two overlapping saves cannot clear
 * each other's flag early.
 */
let inFlight = 0;

export function beginRoutineSave(): void {
  inFlight += 1;
}

export function endRoutineSave(): void {
  inFlight = Math.max(0, inFlight - 1);
}

export function isRoutineSaveInFlight(): boolean {
  return inFlight > 0;
}

/** Test helper: drop any count left over from another test. */
export function resetRoutineSaveGate(): void {
  inFlight = 0;
}
