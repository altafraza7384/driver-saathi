// When a mechanic changes their phone number, the old verification must not
// carry over to the new number: the new number was never checked by the
// admin. Clear the flag so the admin verifies the new number (admin panel
// "Verify phone"). The client cannot do this itself: Firestore rules deny
// client writes to phoneVerified/phoneVerifiedAt/verifiedPhone, so the
// server enforces it. Eligibility itself no longer waits for this trigger
// (audit H-M4): rules and the SOS push filter count phoneVerified only when
// the current phone still equals verifiedPhone, so the acceptance window is
// closed at the source and this clear is for accurate admin display. The
// admin's own "Verify phone" write never touches `phone`, so it is
// unaffected. The clearing write re-fires this trigger once, but then
// before.phone === after.phone, so it exits immediately (no loop).
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { db, FieldValue } from "./shared";

const REGION = "asia-south1";

// Normalize to digits only (strip spaces, +, country code) so a reformatted
// same number does not clear a valid verification — same rule as leads.ts.
function normalizePhone(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

export const clearPhoneVerifiedOnChange = onDocumentUpdated(
  { document: "mechanics/{mechanicId}", region: REGION },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;
    if (normalizePhone(before.phone) === normalizePhone(after.phone)) return;
    if (!before.phoneVerified) return;
    await db.doc(`mechanics/${event.params.mechanicId}`).update({
      phoneVerified: false,
      phoneVerifiedAt: FieldValue.delete(),
      verifiedPhone: FieldValue.delete(),
    });
  },
);
