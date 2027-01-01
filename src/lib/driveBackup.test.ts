import { describe, expect, it, vi } from "vitest";
import {
  BACKUP_REMINDER_NOTIFICATION_ID,
  BACKUP_TABLES,
  buildBackupJson,
  buildBackupReminderNotification,
  DEFAULT_BACKUP_SCHEDULE,
  ensureBackupFolder,
  parseBackupSchedule,
  uploadToDrive,
} from "./driveBackup";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("buildBackupJson", () => {
  it("wraps every backup table with app, version, time and user", async () => {
    const fetchTable = vi.fn(async (table: string) => [{ table }]);
    const backup = await buildBackupJson(
      fetchTable,
      { name: "Test Driver", email: "driver@example.com" },
      new Date("2027-01-01T10:00:00.000Z"),
    );

    expect(backup.app).toBe("Driver Saathi");
    expect(backup.version).toBe(1);
    expect(backup.exportedAt).toBe("2027-01-01T10:00:00.000Z");
    expect(backup.user).toEqual({ name: "Test Driver", email: "driver@example.com" });
    expect(Object.keys(backup.tables)).toEqual([...BACKUP_TABLES]);
    expect(backup.tables.transactions).toEqual([{ table: "transactions" }]);
    expect(fetchTable).toHaveBeenCalledTimes(BACKUP_TABLES.length);
  });
});

describe("ensureBackupFolder", () => {
  it("reuses the existing backup folder", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { files: [{ id: "folder-1", name: "Driver Saathi Backups" }] }));

    await expect(ensureBackupFolder("token-1", fetchFn as typeof fetch)).resolves.toBe("folder-1");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("https://www.googleapis.com/drive/v3/files?q=");
    expect(decodeURIComponent(url.replace(/\+/g, " "))).toContain("Driver Saathi Backups");
    expect(init.headers).toEqual({ Authorization: "Bearer token-1" });
  });

  it("creates the folder when none exists", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { files: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "folder-new" }));

    await expect(ensureBackupFolder("token-1", fetchFn as unknown as typeof fetch)).resolves.toBe("folder-new");
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const [url, init] = fetchFn.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toContain("https://www.googleapis.com/drive/v3/files");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      name: "Driver Saathi Backups",
      mimeType: "application/vnd.google-apps.folder",
    });
  });
});

describe("uploadToDrive", () => {
  it("uploads multipart into the folder and returns the file id", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, { id: "file-1" }));
    const blob = new Blob(['{"app":"Driver Saathi"}'], { type: "application/json" });

    await expect(
      uploadToDrive("token-1", "folder-1", "backup.json", "application/json", blob, fetchFn as typeof fetch),
    ).resolves.toBe("file-1");

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-1");
    expect(headers["Content-Type"]).toContain("multipart/related; boundary=");
    const bodyText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(init.body as Blob);
    });
    expect(bodyText).toContain('"name":"backup.json"');
    expect(bodyText).toContain('"parents":["folder-1"]');
    expect(bodyText).toContain('{"app":"Driver Saathi"}');
  });

  it("throws a Drive error with the status on 403", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(403, { error: { message: "Forbidden" } }));
    const blob = new Blob(["x"], { type: "application/pdf" });

    await expect(
      uploadToDrive("token-1", "folder-1", "backup.pdf", "application/pdf", blob, fetchFn as typeof fetch),
    ).rejects.toThrow("Google Drive error (403)");
  });
});

describe("parseBackupSchedule", () => {
  it("keeps a valid schedule", () => {
    expect(parseBackupSchedule('{"enabled":true,"weekday":-1,"time":"08:30"}')).toEqual({
      enabled: true,
      weekday: -1,
      time: "08:30",
    });
    expect(parseBackupSchedule({ enabled: true, weekday: 6, time: "23:59" })).toEqual({
      enabled: true,
      weekday: 6,
      time: "23:59",
    });
  });

  it("falls back to the default for missing or broken values", () => {
    expect(parseBackupSchedule(null)).toEqual(DEFAULT_BACKUP_SCHEDULE);
    expect(parseBackupSchedule("not json")).toEqual(DEFAULT_BACKUP_SCHEDULE);
    expect(parseBackupSchedule({ enabled: "yes", weekday: 7, time: "25:00" })).toEqual(DEFAULT_BACKUP_SCHEDULE);
    expect(parseBackupSchedule({ enabled: true, weekday: 2.5, time: "9:00" })).toEqual({
      enabled: true,
      weekday: DEFAULT_BACKUP_SCHEDULE.weekday,
      time: DEFAULT_BACKUP_SCHEDULE.time,
    });
  });
});

describe("buildBackupReminderNotification", () => {
  it("builds a weekly reminder (Sunday = weekday 1 for Capacitor)", () => {
    const notification = buildBackupReminderNotification(
      { enabled: true, weekday: 0, time: "21:00" },
      "Backup reminder",
      "Drive backup kar lo",
    );
    expect(notification.id).toBe(BACKUP_REMINDER_NOTIFICATION_ID);
    expect(notification.title).toBe("Backup reminder");
    expect(notification.body).toBe("Drive backup kar lo");
    expect(notification.extra).toEqual({ url: "/data-backup" });
    expect(notification.schedule).toEqual({ on: { weekday: 1, hour: 21, minute: 0 }, allowWhileIdle: true });
  });

  it("builds a daily reminder without a weekday", () => {
    const notification = buildBackupReminderNotification(
      { enabled: true, weekday: -1, time: "08:30" },
      "Backup reminder",
      "Drive backup kar lo",
    );
    expect(notification.schedule).toEqual({ on: { hour: 8, minute: 30 }, allowWhileIdle: true });
  });
});
