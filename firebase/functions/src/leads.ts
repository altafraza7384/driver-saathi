import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { db } from "./shared";

const REGION = "asia-south1";

/** Max new leads one user may keep per rolling 24 hours (approved by Altaf, audit P1-4). */
export const MAX_LEADS_PER_DAY = 5;
/** A valid Indian mobile after normalisation: 10 digits starting 6-9 (same rule as the form). */
export const isValidLeadPhone = (normalized: string): boolean => /^[6-9]\d{9}$/.test(normalized);

// Mirrors the form's phone normalisation (InsuranceLeadPage.tsx) so a
// bypassed write with "+91 ..." or "0..." still matches the stored lead.
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

// Server-side duplicate guard for insurance_leads (added post-Blaze).
// The 30-day duplicate check in the app is client-side only, so a direct
// API write can bypass it and spam the admin queue. This trigger deletes
// such a bypassed duplicate within seconds of creation. Honest users
// never hit it: the form itself blocks resubmission and shows the
// duplicate message. Rejected leads never block, so a corrected
// resubmission (e.g. mistyped vehicle number) stays possible — same
// rule as the client check.
export const dedupeInsuranceLead = onDocumentCreated(
  { document: "insurance_leads/{leadId}", region: REGION },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const lead = snap.data() as Record<string, unknown>;
    if (lead.status !== "new") return;
    const userId = typeof lead.user_id === "string" ? lead.user_id : "";
    const phone = normalizePhone(typeof lead.phone === "string" ? lead.phone : "");
    // Server-side format check (audit P1-4): a direct API write can skip the
    // form's validation. A missing or malformed phone is removed, which also
    // closes the old gap where a missing phone skipped the duplicate check.
    if (!userId || !isValidLeadPhone(phone)) {
      console.warn("insurance lead removed: invalid phone", { leadId: snap.id });
      await snap.ref.delete();
      return;
    }
    const vehicle =
      typeof lead.vehicle_number === "string" ? lead.vehicle_number.trim().toUpperCase() : "";
    const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
    // One equality filter only (no composite index needed): a user's
    // lead list is tiny, so the 30-day + phone + vehicle match is done
    // in code, mirroring the client check exactly.
    const prior = await db
      .collection("insurance_leads")
      .where("user_id", "==", userId)
      .get();
    // Submission limit (audit P1-4): at most MAX_LEADS_PER_DAY leads per user in
    // the last 24 hours, judged on server-stamped times. Extras are removed.
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const recent = prior.docs.filter((d) => {
      if (d.id === snap.id) return false;
      const at = new Date(String((d.data() as Record<string, unknown>).created_at ?? "")).getTime();
      return Number.isFinite(at) && at >= dayAgo;
    });
    if (recent.length >= MAX_LEADS_PER_DAY) {
      console.warn("insurance lead removed: daily limit", { leadId: snap.id, userId });
      await snap.ref.delete();
      return;
    }
    // Audit B-M7 (deterministic winner): two identical leads submitted at
    // the same time used to EACH see the other as a duplicate and BOTH
    // delete themselves. A matching lead that is clearly older (created
    // more than TWIN_MS before me) makes me the copy, exactly as before.
    // For a same-age twin - the concurrent case, both triggers deciding
    // at once - the SMALLER document id wins. Both triggers run the same
    // comparison over the same documents and agree, so exactly one of a
    // concurrent pair survives. A lead with no readable created_at keeps
    // the old conservative behaviour: any matching duplicate removes it.
    const TWIN_MS = 60_000;
    const myCreatedAt = new Date(String(lead.created_at ?? "")).getTime();
    const dup = prior.docs.some((d) => {
      if (d.id === snap.id) return false;
      const o = d.data() as Record<string, unknown>;
      if (o.status === "rejected") return false;
      if (normalizePhone(typeof o.phone === "string" ? o.phone : "") !== phone) return false;
      if (!o.created_at || new Date(String(o.created_at)).getTime() < cutoff) return false;
      const oldVehicle =
        typeof o.vehicle_number === "string" ? o.vehicle_number.trim().toUpperCase() : "";
      if (!(!oldVehicle && !vehicle) && oldVehicle !== vehicle) return false;
      if (!Number.isFinite(myCreatedAt)) return true;
      const otherAt = new Date(String(o.created_at)).getTime();
      if (otherAt < myCreatedAt - TWIN_MS) return true;
      if (Math.abs(otherAt - myCreatedAt) <= TWIN_MS) return d.id < snap.id;
      return false;
    });
    if (dup) { await snap.ref.delete(); return; }
    // Trusted creation time: overwrite any client-supplied created_at with the
    // server's time, and store the normalised phone (audit P1-4).
    const serverTime = (snap as { createTime?: { toDate(): Date } }).createTime?.toDate() ?? new Date();
    await snap.ref.update({ created_at: serverTime.toISOString(), phone });
  },
);
