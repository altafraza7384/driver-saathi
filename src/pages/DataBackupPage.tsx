import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Download, Loader2, AlertCircle, CloudUpload, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TimePicker } from "@/components/ui/date-time-picker";
import { db } from "@/lib/backend";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { buildBackupPdf } from "@/lib/backupPdf";
import { localToday } from "@/lib/budgets";
import { weekdayLabel } from "@/lib/emiReminder";
import {
  applyBackupSchedule,
  loadBackupSchedule,
  saveBackupSchedule,
  type BackupSchedule,
} from "@/lib/driveBackup";

export default function DataBackupPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, language } = useI18n();
  const { toast } = useToast();
  const [exporting, setExporting] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [schedule, setSchedule] = useState<BackupSchedule>(() => loadBackupSchedule());

  // One cached fetch per table, shared by the PDF and JSON builders so a
  // Drive backup (which needs both) never queries a table twice.
  const makeFetchTable = () => {
    const cache = new Map<string, Promise<Record<string, unknown>[]>>();
    return (table: string): Promise<Record<string, unknown>[]> => {
      let cached = cache.get(table);
      if (!cached) {
        cached = (async () => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data, error } = await db.from(table as any).select("*");
          if (error) throw error;
          return (data ?? []) as unknown as Record<string, unknown>[];
        })();
        cache.set(table, cached);
      }
      return cached;
    };
  };

  const backupUser = () => ({
    name: user?.user_metadata?.full_name ?? null,
    email: user?.email ?? null,
  });

  const exportData = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const doc = await buildBackupPdf(makeFetchTable(), backupUser());
      doc.save(`DriverSaathi-backup-${localToday()}.pdf`);
      toast({ title: t("backup.exportDone") });
    } catch (err: unknown) {
      toast({ title: t("auth.error"), description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    }
    finally { setExporting(false); }
  };

  const backupToDrive = async () => {
    if (!user) return;
    setUploadingDrive(true);
    try {
      const { buildBackupJson, ensureBackupFolder, getDriveAccessToken, uploadToDrive } =
        await import("@/lib/driveBackup");
      // Token first: the Google sign-in popup must stay close to the tap.
      const token = await getDriveAccessToken();
      const folderId = await ensureBackupFolder(token);
      const fetchTable = makeFetchTable();
      const today = localToday();
      const backup = await buildBackupJson(fetchTable, backupUser());
      await uploadToDrive(
        token,
        folderId,
        `DriverSaathi-backup-${today}.json`,
        "application/json",
        new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
      );
      const doc = await buildBackupPdf(fetchTable, backupUser());
      await uploadToDrive(
        token,
        folderId,
        `DriverSaathi-backup-${today}.pdf`,
        "application/pdf",
        doc.output("blob"),
      );
      toast({ title: t("backup.driveDone") });
    } catch (err: unknown) {
      toast({ title: t("auth.error"), description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    }
    finally { setUploadingDrive(false); }
  };

  const updateSchedule = async (next: BackupSchedule) => {
    setSchedule(next);
    saveBackupSchedule(next);
    const result = await applyBackupSchedule(next, t("backup.scheduleTitle"), t("backup.scheduleDesc"));
    toast({ title: result === "web" ? t("backup.scheduleWeb") : t("backup.scheduleSaved") });
  };

  return (
    <div className="space-y-6 p-4 pt-6">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate("/more")} className="rounded-lg p-1 hover:bg-muted"><ArrowLeft className="h-5 w-5" /></button>
        <h1 className="text-2xl font-bold">{t("backup.title")}</h1>
      </div>
      <p className="text-sm text-muted-foreground">{t("backup.desc")}</p>
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10"><Download className="h-5 w-5 text-primary" /></div>
          <div><h2 className="font-semibold">{t("backup.exportAll")}</h2><p className="text-xs text-muted-foreground">{t("backup.exportDesc")}</p></div>
        </div>
        <Button onClick={exportData} disabled={exporting} className="w-full">
          {exporting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t("backup.generating")}</> : t("backup.exportPdf")}
        </Button>
      </div>
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10"><CloudUpload className="h-5 w-5 text-primary" /></div>
          <div><h2 className="font-semibold">{t("backup.driveTitle")}</h2><p className="text-xs text-muted-foreground">{t("backup.driveDesc")}</p></div>
        </div>
        <Button onClick={backupToDrive} disabled={uploadingDrive} className="w-full">
          {uploadingDrive ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t("backup.driveUploading")}</> : t("backup.driveButton")}
        </Button>
      </div>
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10"><BellRing className="h-5 w-5 text-primary" /></div>
          <div><h2 className="font-semibold">{t("backup.scheduleTitle")}</h2><p className="text-xs text-muted-foreground">{t("backup.scheduleDesc")}</p></div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{t("backup.scheduleEnable")}</span>
          <Switch
            checked={schedule.enabled}
            onCheckedChange={(enabled) => void updateSchedule({ ...schedule, enabled })}
          />
        </div>
        <div className="flex items-center gap-3">
          <Select
            value={String(schedule.weekday)}
            onValueChange={(value) => void updateSchedule({ ...schedule, weekday: Number(value) })}
            disabled={!schedule.enabled}
          >
            <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="-1">{t("backup.scheduleEveryDay")}</SelectItem>
              {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                <SelectItem key={day} value={String(day)}>{weekdayLabel(language, day)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <TimePicker
            id="backup-schedule-time"
            label={t("backup.scheduleTitle")}
            value={schedule.time}
            onChange={(time) => void updateSchedule({ ...schedule, time })}
          />
        </div>
      </div>
      <div className="rounded-lg bg-muted/50 p-4 space-y-2">
        <div className="flex items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 text-muted-foreground shrink-0" /><p className="text-xs text-muted-foreground leading-relaxed">{t("backup.info")}</p></div>
      </div>
    </div>
  );
}
