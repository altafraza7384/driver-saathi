import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { db, BACKEND } from "@/lib/backend";
import { friendlyErrorMessage } from "@/lib/errors";
import { useAuth } from "@/hooks/useAuth";
import { useI18n, LANGUAGES } from "@/lib/i18n";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import { Globe, User, Car, LogOut, Save, ArrowLeft, Pencil, Trash2, Sun, Moon } from "lucide-react";
import { toast } from "sonner";
import { isValidPhone } from "@/lib/carSos";
import { beginRoutineSave, endRoutineSave } from "@/lib/routineSaveGate";
import { useNavigate } from "react-router-dom";
import { useTheme } from "next-themes";
import { LocalNotifications } from "@capacitor/local-notifications";
import {
  ShiftMode,
  RoutineSettingPayload,
  mergeSchedule,
  mergeMilestones,
  milestoneRows,
  buildDailyNotifications,
  findSettingRow,
  retimeForMode,
  routineNotificationId,
  routineSettingId,
  SCHEDULE_KEYS,
} from "@/lib/routine";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const { t, language, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const isDark = theme === "dark";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ full_name: "", phone: "", vehicle_type: "", vehicle_number: "", license_number: "" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  // Form-sheet pattern (Phase 6, presentation only, PROFILE form only):
  // the existing invalid-phone message is shown beneath the phone field
  // in a reserved slot in addition to the toast, and form values are
  // retained on a failed save (only success closes the form).
  const [phoneSubmitError, setPhoneSubmitError] = useState("");
  const [shiftSaving, setShiftSaving] = useState(false);

  const { data: routineRows = [] } = useQuery({
    queryKey: ["routine_settings"],
    queryFn: async () => {
      const { data, error } = await db.from("routine_settings").select("*");
      if (error) throw error;
      return (data ?? []) as any[];
    },
    enabled: !!user,
  });
  const nightShiftOn = routineRows.some((r) => r.kind === "shift" && r.key === "mode" && r.message === "night");

  /** Night shift ON/OFF (owner decision 2026-11-21): reminder TIMINGS only.
   *  Only times still on the old preset's defaults are remapped; custom
   *  times survive toggling back and forth. Accounting, dates, habits and
   *  history never change. Reminders are cancelled and rescheduled from the
   *  same stable ids, so day+night duplicates cannot pile up; if the OS
   *  notification permission is not already granted we do not ask for it
   *  here — the setting still saves.
   *
   *  Save and scheduling are reported SEPARATELY: the writes run first,
   *  and only then does scheduling run in its own try/catch. A scheduling
   *  failure (no plugin, web, OS error) must never surface as a save
   *  error — the setting saved, only the reminders could not be set.
   *  Row writes are idempotent upserts (stable kind/key doc id), so a
   *  toggle that cannot see the rows it just wrote cannot duplicate
   *  them, and a legacy random-id row is updated in place. */
  const toggleNightShift = async (checked: boolean) => {
    if (!user || shiftSaving) return;
    setShiftSaving(true);
    // Same gate as the Routine save: the app-open re-arm must not cancel or
    // reschedule while this toggle is writing rows and re-arming (routineSaveGate.ts).
    beginRoutineSave();
    try {
      const mode: ShiftMode = checked ? "night" : "day";
      const upsertRow = async (kind: "schedule" | "milestone" | "shift", key: string, payload: RoutineSettingPayload) => {
        const existing = findSettingRow(routineRows, kind, key);
        if (existing) {
          const { error } = await db.from("routine_settings").update(payload).eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await db.from("routine_settings").insert({ ...payload, id: routineSettingId(kind, key), user_id: user.id });
          if (error) throw error;
        }
      };
      const modePayload = { kind: "shift", key: "mode", message: mode };
      await upsertRow("shift", "mode", modePayload);
      const current = mergeSchedule(routineRows.filter((r) => r.kind === "schedule"));
      const next = retimeForMode(current, checked ? "day" : "night", mode);
      for (const item of next) {
        const cur = current.find((c) => c.key === item.key);
        if (cur && cur.time === item.time) continue; // unchanged (custom or same)
        const payload = { kind: "schedule", key: item.key, time: item.time, enabled: item.enabled, message: item.message };
        await upsertRow("schedule", item.key, payload);
      }
      // Scheduling is its own step: failure here is a warning on top of
      // the saved setting, never a save error.
      let scheduleFailed = false;
      try {
        const milestones = mergeMilestones(
          milestoneRows(routineRows.filter((r) => r.kind === "milestone")),
        );
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display === "granted") {
          await LocalNotifications.cancel({ notifications: SCHEDULE_KEYS.map((key) => ({ id: routineNotificationId(key) })) });
          const notifications = buildDailyNotifications(next, (key) => t(`routine.item.${key}`), milestones);
          if (notifications.length > 0) await LocalNotifications.schedule({ notifications });
        }
      } catch (e) {
        console.warn("Night shift schedule failed", e);
        scheduleFailed = true;
      }
      queryClient.invalidateQueries({ queryKey: ["routine_settings"] });
      toast.success(t("settings.nightShiftSaved"));
      if (scheduleFailed) toast.warning(t("routine.savedButNotScheduled"));
    } catch (e) {
      toast.error(friendlyErrorMessage(e));
    } finally {
      endRoutineSave();
      setShiftSaving(false);
    }
  };

  const { data: profile, isLoading, isError: profileError, refetch: refetchProfile } = useQuery({
    queryKey: ["profile"],
    queryFn: async () => { const { data, error } = await db.from("profiles").select("*").eq("user_id", user!.id).single(); if (error) throw error; return data; },
    enabled: !!user,
  });

  useEffect(() => {
    if (profile) setForm({ full_name: profile.full_name || "", phone: profile.phone || "", vehicle_type: profile.vehicle_type || "", vehicle_number: profile.vehicle_number || "", license_number: profile.license_number || "" });
  }, [profile]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      // Same 10-digit Indian mobile rule as emergency contacts / insurance
      // (QA 2026-11-01: "12345" was accepted). Empty stays allowed.
      if (form.phone.trim() && !isValidPhone(form.phone)) throw new Error(t("settings.invalidPhone"));
      const { error } = await db.from("profiles").update({ full_name: form.full_name, phone: form.phone.trim(), vehicle_type: form.vehicle_type, vehicle_number: form.vehicle_number, license_number: form.license_number, preferred_language: language }).eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["profile"] }); setEditing(false); setPhoneSubmitError(""); toast.success(t("settings.profileSaved")); },
    onError: (e: Error) => { setPhoneSubmitError(friendlyErrorMessage(e)); toast.error(friendlyErrorMessage(e)); },
  });

  // Profile photo upload REMOVED 2026-10-22 (user decision): nobody uploads
  // their own photo, and every 2MB avatar would grow Storage usage for no
  // benefit. The avatar circle below now shows initials only as its
  // fallback; any previously stored avatar_url / Google photoURL still
  // displays if present, but no new file can be uploaded from the app.
  // (Firebase Storage itself is still Blaze-gated, so this upload path
  // was not even live on the Firebase backend.)
  const handleDeleteAccount = async () => {
    if (deleteConfirm !== "DELETE") return;
    setDeleting(true);
    try {
      let response;
      if (BACKEND === "firebase") {
        response = await db.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
      } else {
        const { data: { session } } = await db.auth.getSession();
        if (!session) throw new Error("Not authenticated");

        response = await db.functions.invoke("delete-account", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
      }

      if (response.error) throw new Error(response.error.message || "Failed to delete account");
      
      toast.success(t("settings.accountDeleted"));
      await signOut();
      navigate("/auth");
    } catch (err: any) {
      const needsLogin = /recent login required/i.test(String(err?.message ?? ""));
      toast.error(needsLogin
        ? "For safety, log out and log in again, then delete your account."
        : friendlyErrorMessage(err, "Failed to delete account"));
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
      setDeleteConfirm("");
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigate("/auth");
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Could not log out. Check your connection and try again."));
    }
  };

  const initials = (profile?.full_name || user?.email || "U").split(" ").map((w: string) => w[0]).join("").toUpperCase().slice(0, 2);
  const hasProfile = profile?.full_name || profile?.phone || profile?.vehicle_type;

  if (isLoading) return <div className="flex justify-center py-20"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>;

  if (profileError) return (
    <div className="space-y-5 p-4 pt-6">
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
        <p className="font-medium">{t("home.loadError")}</p>
        <button
          className="mt-1 font-medium text-primary underline"
          onClick={() => refetchProfile()}
        >
          {t("common.retry")}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5 p-4 pt-6">
      <button onClick={() => navigate("/more")} className="flex items-center gap-1 text-muted-foreground mb-2"><ArrowLeft className="h-4 w-4" /> {t("common.back")}</button>
      <h1 className="text-2xl font-bold">{t("settings.title")}</h1>

      <Card>
        <CardContent className="p-5">
          <div className="flex items-center gap-4">
            <Avatar className="h-20 w-20 border-2 border-border"><AvatarImage src={profile?.avatar_url || undefined} alt="Profile" /><AvatarFallback className="text-lg font-semibold bg-muted">{initials}</AvatarFallback></Avatar>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-lg truncate">{profile?.full_name || t("settings.setName")}</p>
              <p className="text-muted-foreground truncate">{user?.email}</p>
              {profile?.phone && <p className="text-muted-foreground truncate">{profile.phone}</p>}
            </div>
          </div>
        </CardContent>
      </Card>

      {!editing && hasProfile ? (
        <>
          <Card><CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between mb-1"><div className="flex items-center gap-2"><User className="h-4 w-4 text-muted-foreground" /><span className="font-semibold">{t("settings.profileDetails")}</span></div>
              <Button variant="ghost" size="sm" className="gap-1" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> {t("common.edit")}</Button></div>
            <div className="grid gap-2"><ProfileRow label={t("settings.fullName")} value={profile?.full_name} /><ProfileRow label={t("settings.phone")} value={profile?.phone} /><ProfileRow label={t("settings.email")} value={user?.email} /></div>
          </CardContent></Card>
          <Card><CardContent className="p-4 space-y-3">
            <div className="flex items-center gap-2 mb-1"><Car className="h-4 w-4 text-muted-foreground" /><span className="font-semibold">{t("settings.vehicleDetails")}</span></div>
            <div className="grid gap-2"><ProfileRow label={t("settings.type")} value={profile?.vehicle_type} /><ProfileRow label={t("settings.number")} value={profile?.vehicle_number} /><ProfileRow label={t("settings.license")} value={profile?.license_number} /></div>
          </CardContent></Card>
        </>
      ) : (
        <>
          <Card><CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2 mb-1"><User className="h-4 w-4 text-muted-foreground" /><span className="font-semibold">{t("settings.profile")}</span></div>
            <div><Label htmlFor="profile-full-name">{t("settings.fullName")}</Label><Input id="profile-full-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div><Label htmlFor="profile-phone">{t("settings.phone")}</Label><Input id="profile-phone" type="tel" inputMode="tel" maxLength={16} value={form.phone} onChange={(e) => { setForm({ ...form, phone: e.target.value }); setPhoneSubmitError(""); }} placeholder="+91 9876543210" aria-invalid={!!form.phone.trim() && !isValidPhone(form.phone)} /><p className="min-h-5 text-sm text-destructive">{form.phone.trim() && !isValidPhone(form.phone) ? t("settings.invalidPhone") : phoneSubmitError}</p></div>
            <p className="text-muted-foreground">{t("settings.email")}: {user?.email}</p>
          </CardContent></Card>
          <Card><CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2 mb-1"><Car className="h-4 w-4 text-muted-foreground" /><span className="font-semibold">{t("settings.vehicleDetails")}</span></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label htmlFor="profile-vehicle-type">{t("settings.type")}</Label><Input id="profile-vehicle-type" value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })} placeholder="Sedan, SUV..." /></div>
              <div><Label htmlFor="profile-vehicle-number">{t("settings.number")}</Label><Input id="profile-vehicle-number" value={form.vehicle_number} onChange={(e) => setForm({ ...form, vehicle_number: e.target.value })} placeholder="MH 12 AB 1234" /></div>
            </div>
            <div><Label htmlFor="profile-license">{t("settings.license")}</Label><Input id="profile-license" value={form.license_number} onChange={(e) => setForm({ ...form, license_number: e.target.value })} /></div>
          </CardContent></Card>
          <div className="flex gap-2 pt-1">
            {hasProfile && <Button variant="outline" className="flex-1" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>}
            <Button className="flex-1 gap-2" onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}><Save className="h-4 w-4" /> {updateMutation.isPending ? t("common.saving") : t("settings.saveChanges")}</Button>
          </div>
        </>
      )}

      <Card><CardContent className="p-4">
        <div className="mb-3 flex items-center gap-2"><Globe className="h-4 w-4 text-muted-foreground" /><span className="font-semibold">{t("settings.language")}</span></div>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((lang) => (
            <button key={lang.code} onClick={() => setLanguage(lang.code)}
              className={`rounded-full px-3 py-1.5 font-medium transition-colors ${language === lang.code ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}>
              {lang.nativeLabel}
            </button>
          ))}
        </div>
      </CardContent></Card>
<Card>
<CardContent className="p-4 space-y-3">
  <div className="text-sm font-medium">{t("settings.appearance")}</div>
  <div className="flex items-center justify-between"><div className="flex items-center gap-3">{isDark ? <Moon className="h-5 w-5 text-muted-foreground" /> : <Sun className="h-5 w-5 text-muted-foreground" />}<span className="text-sm font-medium">{t("more.darkMode")}</span></div>
  <Switch checked={isDark} onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")} /></div></CardContent></Card>
      <Card><CardContent className="p-4"><div className="flex items-center justify-between gap-3"><div><p className="font-medium">{t("settings.earningsNudge")}</p><p className="text-sm text-muted-foreground">{t("settings.earningsNudgeDesc")}</p></div><Switch checked={profile?.earnings_nudge_enabled ?? false} disabled={!user} onCheckedChange={(checked) => { if (!user) return; void db.from("profiles").update({ earnings_nudge_enabled: checked }).eq("user_id", user.id).then(({ error }) => { if (!error) queryClient.invalidateQueries({ queryKey: ["profile"] }); }); }} /></div></CardContent></Card><Card><CardContent className="p-4"><div className="flex items-center justify-between gap-3"><div><p className="font-medium">{t("settings.nightShift")}</p><p className="text-sm text-muted-foreground">{t("settings.nightShiftDesc")}</p></div><Switch checked={nightShiftOn} disabled={!user || shiftSaving} onCheckedChange={(checked) => { void toggleNightShift(checked); }} /></div></CardContent></Card>
<Button variant="destructive" className="w-full gap-2" onClick={handleLogout}><LogOut className="h-4 w-4" /> {t("auth.logout")}</Button>

      {/* Delete Account Section */}
      <Card className="border-destructive/30">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-2">
            <Trash2 className="h-4 w-4 text-destructive" />
            <span className="font-semibold text-destructive">{t("settings.deleteAccount")}</span>
          </div>
          <p className="text-muted-foreground text-sm mb-3">
            {t("settings.deleteDesc")}
          </p>
          <Button variant="outline" className="w-full border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4 mr-2" /> {t("settings.deleteMyAccount")}
          </Button>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteOpen} onOpenChange={(open) => { setDeleteOpen(open); if (!open) setDeleteConfirm(""); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("settings.deleteSure")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("settings.deleteWarning")}
            </AlertDialogDescription>
            
          </AlertDialogHeader>
          <div className="py-2">
            <Label className="text-sm">{t("settings.typeDelete")} <strong>DELETE</strong></Label>
            <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder="DELETE" className="mt-1" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteConfirm !== "DELETE" || deleting}
              onClick={(e) => { e.preventDefault(); handleDeleteAccount(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? t("settings.deleting") : t("settings.deleteForever")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ProfileRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between items-center py-1.5 border-b border-border last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-right truncate max-w-[60%]">{value || "—"}</span>
    </div>
  );
}
