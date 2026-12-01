// Recurring monthly bills: shared next-notify-date logic (audit L-M7).
// Moved out of RecurringExpenses.tsx so the create/edit form and the
// mark-paid flow use the same rule, and so it is testable. 09:00 local
// time, day clamped to the month's length: a 31st bill notifies on
// 28 Feb, not 3 Mar (audit 2026-10-24).

/** Next occurrence of a monthly bill strictly after `after` (default: now). */
export function nextNotifyDate(dueDay: number, after: Date = new Date()): string {
  const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  const day = Math.min(dueDay, daysInMonth(after.getFullYear(), after.getMonth()));
  const target = new Date(after.getFullYear(), after.getMonth(), day, 9, 0, 0);
  if (target.getTime() <= after.getTime()) {
    const ny = after.getMonth() === 11 ? after.getFullYear() + 1 : after.getFullYear();
    const nm = (after.getMonth() + 1) % 12;
    target.setFullYear(ny, nm, Math.min(dueDay, daysInMonth(ny, nm)));
    target.setHours(9, 0, 0, 0);
  }
  return target.toISOString();
}
