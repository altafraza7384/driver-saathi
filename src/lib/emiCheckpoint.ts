import { clampPercent, toAmount } from "@/lib/currency";

/**
 * EMI checkpoint (owner-approved 2026-12-09): weekly progress toward money
 * set aside for the driver's OWN existing debts and recurring bills.
 *
 * No double entry (owner requirement): the checkpoint only READS records
 * the user already added on the Debts page - active loans with an EMI and
 * active recurring bills. A set-aside entry references the existing record
 * by id, so renames and edits follow automatically, and the existing
 * mark-paid / loan-payment flows advance each monthly cycle on their own.
 *
 * Due-day rule (owner-approved assumption 2026-12-09): a debt's EMI day is
 * the day-of-month of its start_date (loan started on the 10th -> EMI on
 * the 10th). Bills carry their own due_day, and their next due date comes
 * from notify_at, which mark-paid already advances, so a paid bill rolls
 * into the next cycle without extra state.
 */

export type CheckpointSourceKind = "debt" | "bill";

export interface CheckpointSource {
  kind: CheckpointSourceKind;
  id: string;
  name: string;
  /** Monthly target: the debt's own EMI or the bill's amount. */
  amount: number;
  /** 1-31, clamped to the month's length when a date is built from it. */
  dueDay: number;
  /** Next unpaid due date, "YYYY-MM-DD". */
  dueDate: string;
}

/** Raw row shape of the per-user recurring_set_asides collection. */
export interface SetAsideEntry {
  id: string;
  source_type?: unknown;
  source_id?: unknown;
  amount?: unknown;
  cycle?: unknown;
}

export interface CheckpointProgress extends CheckpointSource {
  setAside: number;
  remaining: number;
  weeksLeft: number;
  weeklyTarget: number;
  percent: number;
}

type DebtLike = {
  id: string;
  name?: unknown;
  emi_amount?: unknown;
  is_active?: unknown;
  start_date?: unknown;
};

type BillLike = {
  id: string;
  name?: unknown;
  amount?: unknown;
  is_active?: unknown;
  due_day?: unknown;
  notify_at?: unknown;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Next occurrence of a monthly due day ON OR AFTER `today`, the day clamped
 * to the month's length (a 31st bill falls on 28 Feb, not 3 Mar - the same
 * rule as recurring.nextNotifyDate). Same-day counts: money can still be
 * set aside on the due date itself.
 */
export function nextDueDate(dueDay: number, today: Date = new Date()): string {
  const day = Math.min(Math.max(1, Math.trunc(dueDay) || 1), 31);
  let y = today.getFullYear();
  let m = today.getMonth();
  const todayMidnight = new Date(y, m, today.getDate());
  let candidate = new Date(y, m, Math.min(day, daysInMonth(y, m)));
  if (candidate.getTime() < todayMidnight.getTime()) {
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    candidate = new Date(y, m, Math.min(day, daysInMonth(y, m)));
  }
  return isoDate(candidate);
}

/** "YYYY-MM" of the due date a set-aside counts toward. */
export function cycleKeyOf(dueDate: string): string {
  return dueDate.slice(0, 7);
}

/** A debt's EMI day: the day-of-month of its start_date (owner-approved). */
export function debtDueDay(startDate: unknown): number {
  const s = typeof startDate === "string" ? startDate : "";
  const day = parseInt(s.slice(8, 10), 10);
  return Number.isFinite(day) && day >= 1 ? day : 1;
}

/**
 * Due date for a bill: its notify_at date (mark-paid already advances it to
 * the next period, and an early payment skips the paid period), else the
 * computed next occurrence of due_day.
 */
export function billDueDate(bill: { due_day?: unknown; notify_at?: unknown }, today: Date = new Date()): string {
  const n = typeof bill.notify_at === "string" ? bill.notify_at : "";
  const datePart = n.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
  return nextDueDate(toAmount(bill.due_day) || 1, today);
}

/** Checkpoint source for one debt, or null when it has no active EMI. */
export function debtCheckpointSource(debt: DebtLike, today: Date = new Date()): CheckpointSource | null {
  // Docs created before the flag existed have no is_active at all; only an
  // explicit false means inactive (same rule as the Debts page).
  if (debt.is_active === false) return null;
  const emi = toAmount(debt.emi_amount);
  if (emi <= 0) return null;
  const dueDay = debtDueDay(debt.start_date);
  return {
    kind: "debt",
    id: debt.id,
    name: typeof debt.name === "string" ? debt.name : "",
    amount: emi,
    dueDay,
    dueDate: nextDueDate(dueDay, today),
  };
}

/** Checkpoint source for one recurring bill, or null when inactive/empty. */
export function billCheckpointSource(bill: BillLike, today: Date = new Date()): CheckpointSource | null {
  if (bill.is_active === false) return null;
  const amount = toAmount(bill.amount);
  if (amount <= 0) return null;
  return {
    kind: "bill",
    id: bill.id,
    name: typeof bill.name === "string" ? bill.name : "",
    amount,
    dueDay: toAmount(bill.due_day) || 1,
    dueDate: billDueDate(bill, today),
  };
}

/** Every checkpoint source from the user's existing debts and bills. */
export function checkpointSources(debts: DebtLike[], bills: BillLike[], today: Date = new Date()): CheckpointSource[] {
  const out: CheckpointSource[] = [];
  for (const d of debts) {
    const s = debtCheckpointSource(d, today);
    if (s) out.push(s);
  }
  for (const b of bills) {
    const s = billCheckpointSource(b, today);
    if (s) out.push(s);
  }
  return out;
}

/**
 * Sum of set-asides for one source in one cycle. Rows for another kind, id
 * or cycle never count, so last month's entries stop showing the moment the
 * due date rolls forward.
 */
export function sumSetAsides(entries: SetAsideEntry[], kind: CheckpointSourceKind, sourceId: string, cycle: string): number {
  let sum = 0;
  for (const e of entries) {
    if (e.source_type !== kind || e.source_id !== sourceId || e.cycle !== cycle) continue;
    sum += toAmount(e.amount);
  }
  return Math.round(sum * 100) / 100;
}

/** 1..n weeks left until the due date; "due this week" is 1. */
export function weeksLeft(today: Date, dueDate: string): number {
  const due = new Date(`${dueDate}T00:00:00`);
  if (!Number.isFinite(due.getTime())) return 1;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.max(0, Math.round((due.getTime() - start.getTime()) / DAY_MS));
  return Math.max(1, Math.ceil(days / 7));
}

/** Progress for one source against the set-aside entries of its cycle. */
export function progressFor(source: CheckpointSource, entries: SetAsideEntry[], today: Date = new Date()): CheckpointProgress {
  const cycle = cycleKeyOf(source.dueDate);
  const setAside = sumSetAsides(entries, source.kind, source.id, cycle);
  const remaining = Math.max(0, Math.round((source.amount - setAside) * 100) / 100);
  const weeks = weeksLeft(today, source.dueDate);
  const weeklyTarget = remaining <= 0 ? 0 : Math.ceil(remaining / weeks);
  const percent = source.amount > 0 ? clampPercent((setAside / source.amount) * 100) : 0;
  return { ...source, setAside, remaining, weeksLeft: weeks, weeklyTarget, percent };
}

/** Progress for every source, soonest due first. */
export function checkpointProgress(sources: CheckpointSource[], entries: SetAsideEntry[], today: Date = new Date()): CheckpointProgress[] {
  return sources
    .map((s) => progressFor(s, entries, today))
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.name.localeCompare(b.name)));
}

/** How many days before a due date the bell starts counting a checkpoint. */
export const CHECKPOINT_NOTICE_WINDOW_DAYS = 3;

/**
 * Checkpoints that still need money and fall due inside the window, soonest
 * first. This is what raises the bell badge: a checkpoint that is already
 * fully set aside, or one due later in the month, stays quiet.
 */
export function dueCheckpointNotices(
  sources: CheckpointSource[],
  entries: SetAsideEntry[],
  today: Date = new Date(),
  windowDays: number = CHECKPOINT_NOTICE_WINDOW_DAYS,
): CheckpointProgress[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const window = Math.max(0, Math.trunc(windowDays) || 0);
  return checkpointProgress(sources, entries, today).filter((item) => {
    if (item.remaining <= 0) return false;
    const due = new Date(`${item.dueDate}T00:00:00`);
    if (!Number.isFinite(due.getTime())) return false;
    const days = Math.round((due.getTime() - start.getTime()) / DAY_MS);
    return days <= window;
  });
}
