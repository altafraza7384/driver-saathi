import { onCall, HttpsError } from "firebase-functions/v2/https";
import { db, requireVerifiedDriver } from "./shared";

// P0-2: server-enforced Car SOS limits. Drivers no longer write
// sos_requests / sos_request_details directly (firestore.rules deny the
// client create). This callable checks the limits and writes both docs in
// ONE transaction, so two simultaneous requests cannot both pass.
//
// Owner policy (Altaf, 3 Dec 2026): 1 active SOS at a time, max 5 SOS
// requests per day (IST calendar day), and a pending request older than
// 2 hours no longer counts as active.

export const MAX_ACTIVE_SOS = 1;
export const MAX_SOS_PER_DAY = 5;
export const STALE_PENDING_MS = 2 * 60 * 60 * 1000;
export const SOS_ACTIVE_REASON = "SOS_ACTIVE";
export const SOS_DAILY_REASON = "SOS_DAILY_LIMIT";

const LIVE_STATUSES = ["pending", "accepted", "onway", "arrived"];
const CATEGORIES = ["car", "battery", "towing", "other", "custom"];
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** IST calendar day (YYYY-MM-DD) of an instant. */
export function istDay(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function parseTime(v: unknown): number {
  if (typeof v === "string") return Date.parse(v);
  const maybe = v as { toDate?: () => Date } | null;
  if (maybe && typeof maybe.toDate === "function") return maybe.toDate().getTime();
  return NaN;
}

/** Is this existing request still "active" for the one-at-a-time limit? */
export function isActiveSos(status: unknown, createdAt: unknown, now: Date): boolean {
  if (typeof status !== "string" || !LIVE_STATUSES.includes(status)) return false;
  if (status !== "pending") return true;
  const t = parseTime(createdAt);
  // A pending request with no readable time is treated as active (safe
  // side: never silently allow a second one on bad data).
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t < STALE_PENDING_MS;
}

function num(v: unknown, min: number, max: number): number | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) return undefined;
  return v;
}

function str(v: unknown, max: number): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" || v.length > max) return undefined;
  return v;
}

function validPhone(raw: string): boolean {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits);
}

export interface SosInput {
  id: string;
  category: string;
  description: string | null;
  approxLat: number | null;
  approxLng: number | null;
  geohash: string | null;
  areaText: string | null;
  driverPhone: string;
  driverName: string | null;
  exactLat: number | null;
  exactLng: number | null;
}

/** Validate the client payload. Throws invalid-argument on anything off. */
export function parseSosInput(data: unknown): SosInput {
  const d = (data ?? {}) as Record<string, unknown>;
  const bad = () => new HttpsError("invalid-argument", "Invalid SOS request");
  if (typeof d.id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(d.id)) throw bad();
  if (typeof d.category !== "string" || !CATEGORIES.includes(d.category)) throw bad();
  if (typeof d.driverPhone !== "string" || !validPhone(d.driverPhone)) throw bad();
  const description = str(d.description, 1000);
  const areaText = str(d.areaText, 300);
  const geohash = str(d.geohash, 16);
  const driverName = str(d.driverName, 120);
  const approxLat = num(d.approxLat, -90, 90);
  const approxLng = num(d.approxLng, -180, 180);
  const exactLat = num(d.exactLat, -90, 90);
  const exactLng = num(d.exactLng, -180, 180);
  if ([description, areaText, geohash, driverName, approxLat, approxLng, exactLat, exactLng].some((v) => v === undefined)) throw bad();
  return {
    id: d.id,
    category: d.category,
    description: description as string | null,
    approxLat: approxLat as number | null,
    approxLng: approxLng as number | null,
    geohash: geohash as string | null,
    areaText: areaText as string | null,
    driverPhone: d.driverPhone.replace(/\D/g, ""),
    driverName: driverName as string | null,
    exactLat: exactLat as number | null,
    exactLng: exactLng as number | null,
  };
}

/**
 * The whole create, against a Firestore-like db so tests can drive it.
 * Returns { id, duplicate } — a retry of the same request id is a no-op
 * success and does not use up the daily quota twice.
 */
export async function createSosRequestCore(
  fdb: typeof db,
  uid: string,
  input: SosInput,
  now: Date,
): Promise<{ id: string; duplicate: boolean }> {
  const reqRef = fdb.doc(`sos_requests/${input.id}`);
  const detRef = fdb.doc(`sos_request_details/${input.id}`);
  const quotaRef = fdb.doc(`users/${uid}/sos_quota/${istDay(now)}`);
  const iso = now.toISOString();
  return fdb.runTransaction(async (tx) => {
    const existing = await tx.get(reqRef);
    if (existing.exists) {
      if (existing.get("driverId") !== uid) throw new HttpsError("already-exists", "Invalid SOS request");
      return { id: input.id, duplicate: true };
    }
    const quota = await tx.get(quotaRef);
    const live = await tx.get(
      fdb.collection("sos_requests").where("driverId", "==", uid).where("status", "in", LIVE_STATUSES),
    );
    const active = live.docs.filter((x) => isActiveSos(x.get("status"), x.get("created_at"), now)).length;
    if (active >= MAX_ACTIVE_SOS) {
      throw new HttpsError("failed-precondition", "You already have an active SOS request.", { reason: SOS_ACTIVE_REASON });
    }
    const used = (quota.get("count") as number | undefined) ?? 0;
    if (used >= MAX_SOS_PER_DAY) {
      throw new HttpsError("resource-exhausted", "Daily SOS request limit reached.", { reason: SOS_DAILY_REASON });
    }
    tx.set(quotaRef, { count: used + 1, updated_at: iso }, { merge: true });
    tx.set(reqRef, {
      driverId: uid,
      category: input.category,
      description: input.description,
      approxLat: input.approxLat,
      approxLng: input.approxLng,
      geohash: input.geohash,
      areaText: input.areaText,
      status: "pending",
      mechanicId: null,
      mechanicName: null,
      mechanicPhone: null,
      chargesAgreed: null,
      rating: null,
      created_at: iso,
      updated_at: iso,
    });
    tx.set(detRef, {
      requestId: input.id,
      driverId: uid,
      driverPhone: input.driverPhone,
      driverName: input.driverName,
      exactLat: input.exactLat,
      exactLng: input.exactLng,
      mechanicId: null,
      created_at: iso,
      updated_at: iso,
    });
    return { id: input.id, duplicate: false };
  });
}

export const createSosRequest = onCall({ region: "asia-south1" }, async (req) => {
  const uid = requireVerifiedDriver(req);
  const input = parseSosInput(req.data);
  const profile = await db.doc(`users/${uid}`).get();
  if (profile.get("is_blocked") === true) throw new HttpsError("permission-denied", "This account is blocked.");
  return createSosRequestCore(db, uid, input, new Date());
});
