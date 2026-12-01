// A-M2: a transaction date must be a real yyyy-MM-dd day when saved, and a
// malformed stored value must never crash the list when rendered.
import { format, isValid, parseISO } from "date-fns";

/** Strict yyyy-MM-dd that is also a real calendar day (2026-02-30 fails). */
export const isValidTxDate = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s));

/**
 * Label for a stored transaction_date. Valid dates format normally; a
 * malformed legacy value is shown as-is instead of throwing (date-fns
 * format() throws on Invalid Date, which used to crash the list).
 */
export const txDateLabel = (s: string): string => {
  if (!s) return "";
  const d = parseISO(s);
  return isValid(d) ? format(d, "dd MMM yyyy") : s;
};
