export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const DRIVE_BACKUP_FOLDER = "Driver Saathi Backups";

export const BACKUP_TABLES = [
  "profiles",
  "transactions",
  "debts",
  "debt_payments",
  "recurring_expenses",
  "budgets",
  "goals",
  "health_logs",
  "habits",
  "habit_logs",
  "car_checks",
  "car_documents",
  "reminders",
  "routine_settings",
  "notes",
  "emergency_contacts",
  "platform_affiliations",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];
export type BackupRow = Record<string, unknown>;
export type FetchBackupTable = (table: string) => Promise<BackupRow[]>;
export type BackupUser = { name: string | null; email: string | null };

export type BackupJson = {
  app: "Driver Saathi";
  version: 1;
  exportedAt: string;
  user: BackupUser;
  tables: Record<string, BackupRow[]>;
};

export async function buildBackupJson(
  fetchTable: FetchBackupTable,
  user: BackupUser,
  now?: Date,
): Promise<BackupJson> {
  const tables: Record<string, BackupRow[]> = {};
  for (const table of BACKUP_TABLES) {
    tables[table] = await fetchTable(table);
  }
  return {
    app: "Driver Saathi",
    version: 1,
    exportedAt: (now ?? new Date()).toISOString(),
    user,
    tables,
  };
}

/**
 * Google access token with the drive.file scope only: the app can touch
 * files it created itself, nothing else in the user's Drive.
 * Native goes through the Capacitor Firebase Authentication plugin,
 * web re-authenticates the signed-in Firebase user with a popup.
 * Dynamic imports only, so neither plugin lands in the main bundle.
 */
export async function getDriveAccessToken(): Promise<string> {
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) {
    const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication");
    const result = await FirebaseAuthentication.signInWithGoogle({ scopes: [DRIVE_FILE_SCOPE] });
    const accessToken = result.credential?.accessToken;
    if (!accessToken) throw new Error("Google Drive access token nahi mila");
    return accessToken;
  }
  const [{ GoogleAuthProvider, reauthenticateWithPopup }, { firebaseAuth }] = await Promise.all([
    import("firebase/auth"),
    import("@/integrations/firebase/client"),
  ]);
  const currentUser = firebaseAuth.currentUser;
  if (!currentUser) throw new Error("Pehle sign in karo, phir Drive backup hoga");
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_FILE_SCOPE);
  const result = await reauthenticateWithPopup(currentUser, provider);
  const accessToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!accessToken) throw new Error("Google Drive access token nahi mila");
  return accessToken;
}

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";

async function driveJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`Google Drive error (${response.status})`);
  return (await response.json()) as T;
}

/** Reuse the "Driver Saathi Backups" folder if it exists, else create it. */
export async function ensureBackupFolder(token: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const query = `name = '${DRIVE_BACKUP_FOLDER}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({ q: query, fields: "files(id,name)" });
  const listResponse = await fetchFn(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const list = await driveJson<{ files?: { id: string }[] }>(listResponse);
  const existingId = list.files?.[0]?.id;
  if (existingId) return existingId;

  const createResponse = await fetchFn("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: DRIVE_BACKUP_FOLDER, mimeType: DRIVE_FOLDER_MIME }),
  });
  const created = await driveJson<{ id?: string }>(createResponse);
  if (!created.id) throw new Error("Google Drive folder nahi ban paya");
  return created.id;
}

/** Multipart upload of one file into the backup folder. Returns the file id. */
export async function uploadToDrive(
  token: string,
  folderId: string,
  name: string,
  mimeType: string,
  blob: Blob,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const boundary = `driver-saathi-${Date.now().toString(36)}`;
  const metadata = JSON.stringify({ name, parents: [folderId] });
  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      blob,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` },
  );
  const response = await fetchFn("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  const uploaded = await driveJson<{ id?: string }>(response);
  if (!uploaded.id) throw new Error("Google Drive upload nahi ho paya");
  return uploaded.id;
}

// ---------------------------------------------------------------------------
// Backup reminder schedule (local notification; the backup itself is manual,
// the reminder just nudges the user to tap the Drive backup button).
// ---------------------------------------------------------------------------

export type BackupSchedule = {
  enabled: boolean;
  /** -1 = every day, 0 = Sunday .. 6 = Saturday */
  weekday: number;
  /** "HH:MM" 24-hour */
  time: string;
};

export const DEFAULT_BACKUP_SCHEDULE: BackupSchedule = { enabled: false, weekday: 0, time: "21:00" };
export const BACKUP_SCHEDULE_STORAGE_KEY = "driver-saathi-backup-schedule";
export const BACKUP_REMINDER_NOTIFICATION_ID = 987654321;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseBackupSchedule(raw: unknown): BackupSchedule {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ...DEFAULT_BACKUP_SCHEDULE };
    }
  }
  if (!value || typeof value !== "object") return { ...DEFAULT_BACKUP_SCHEDULE };
  const record = value as Record<string, unknown>;
  return {
    enabled: typeof record.enabled === "boolean" ? record.enabled : DEFAULT_BACKUP_SCHEDULE.enabled,
    weekday:
      typeof record.weekday === "number" && Number.isInteger(record.weekday) && record.weekday >= -1 && record.weekday <= 6
        ? record.weekday
        : DEFAULT_BACKUP_SCHEDULE.weekday,
    time: typeof record.time === "string" && TIME_PATTERN.test(record.time) ? record.time : DEFAULT_BACKUP_SCHEDULE.time,
  };
}

export function loadBackupSchedule(): BackupSchedule {
  try {
    return parseBackupSchedule(localStorage.getItem(BACKUP_SCHEDULE_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_BACKUP_SCHEDULE };
  }
}

export function saveBackupSchedule(schedule: BackupSchedule): void {
  try {
    localStorage.setItem(BACKUP_SCHEDULE_STORAGE_KEY, JSON.stringify(parseBackupSchedule(schedule)));
  } catch {
    // Storage full/blocked: the in-memory state still applies for this session.
  }
}

export function buildBackupReminderNotification(schedule: BackupSchedule, title: string, body: string) {
  const [hour, minute] = schedule.time.split(":").map(Number);
  return {
    id: BACKUP_REMINDER_NOTIFICATION_ID,
    title,
    body,
    extra: { url: "/data-backup" },
    schedule: {
      // Capacitor weekday is 1 = Sunday .. 7 = Saturday; omit it for daily.
      on: schedule.weekday >= 0 ? { weekday: schedule.weekday + 1, hour, minute } : { hour, minute },
      allowWhileIdle: true as const,
    },
  };
}

export type ApplyBackupScheduleResult = "scheduled" | "cleared" | "web" | "denied" | "failed";

/** Cancel any old reminder, then schedule the new one. Never throws. */
export async function applyBackupSchedule(
  schedule: BackupSchedule,
  title: string,
  body: string,
): Promise<ApplyBackupScheduleResult> {
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (!Capacitor.isNativePlatform()) return "web";
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: BACKUP_REMINDER_NOTIFICATION_ID }] });
    if (!schedule.enabled) return "cleared";
    const permission = await LocalNotifications.requestPermissions();
    if (permission.display !== "granted") return "denied";
    await LocalNotifications.schedule({
      notifications: [buildBackupReminderNotification(schedule, title, body)],
    });
    return "scheduled";
  } catch {
    return "failed";
  }
}
