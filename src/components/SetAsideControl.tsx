import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/backend";
import { friendlyErrorMessage } from "@/lib/errors";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/hooks/use-toast";
import { formatINR } from "@/lib/currency";
import { cycleKeyOf, progressFor, type CheckpointSource, type SetAsideEntry } from "@/lib/emiCheckpoint";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PiggyBank } from "lucide-react";

/**
 * EMI checkpoint control (owner-approved 2026-12-09): shows how much the
 * driver has set aside toward the next payment of one EXISTING debt or
 * recurring bill, plus a small dialog to note a new set-aside amount. It
 * never creates a debt or bill - it only reads the record the user already
 * added and stores entries against that record's id, so nothing is entered
 * twice. The weekly checkpoint notification (separate change) reads the
 * same rows.
 */
export default function SetAsideControl({ source }: { source: CheckpointSource | null }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  const { data: entries = [] } = useQuery({
    queryKey: ["set_asides"],
    queryFn: async () => {
      const { data, error } = await db.from("recurring_set_asides").select("*");
      if (error) throw error;
      return (data ?? []) as SetAsideEntry[];
    },
    enabled: !!user,
  });

  const saveMutation = useMutation({
    mutationFn: async (amt: number) => {
      if (!source) throw new Error("No source");
      const { error } = await db.from("recurring_set_asides").insert({
        user_id: user!.id,
        source_type: source.kind,
        source_id: source.id,
        amount: Math.round(amt * 100) / 100,
        cycle: cycleKeyOf(source.dueDate),
      } as never);
      if (error) throw error;
    },
    onSuccess: (_data, amt) => {
      queryClient.invalidateQueries({ queryKey: ["set_asides"] });
      setOpen(false);
      setAmount("");
      setError("");
      toast({ title: t("emi.savedToast", { amount: formatINR(amt), name: source?.name ?? "" }) });
    },
    onError: (e: Error) => toast({ title: "Error", description: friendlyErrorMessage(e), variant: "destructive" }),
  });

  if (!source) return null;

  const progress = progressFor(source, entries);
  const dueLabel = new Date(`${source.dueDate}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  const inputId = `set-aside-${source.kind}-${source.id}`;

  const submit = () => {
    const amt = parseFloat(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(t("form.amountPositive"));
      return;
    }
    saveMutation.mutate(amt);
  };

  return (
    <div className="space-y-1.5 rounded-lg bg-muted/40 p-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{t("emi.progress", { saved: formatINR(progress.setAside), target: formatINR(source.amount) })}</span>
        <span>{t("emi.dueOn", { date: dueLabel })}</span>
      </div>
      <Progress value={progress.percent} className="h-1.5" />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {progress.remaining <= 0
            ? t("emi.complete", { target: formatINR(source.amount) })
            : `${t("emi.remaining", { amount: formatINR(progress.remaining) })} • ${t("emi.weeklyTarget", { amount: formatINR(progress.weeklyTarget) })}`}
        </p>
        <Dialog
          open={open}
          onOpenChange={(o) => {
            setOpen(o);
            if (!o) {
              setAmount("");
              setError("");
            }
          }}
        >
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 shrink-0 gap-1 px-2 text-[11px]">
              <PiggyBank className="h-3 w-3" /> {t("emi.addButton")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("emi.dialogTitle")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {source.name} • {t("emi.dueOn", { date: dueLabel })} • {t("emi.remaining", { amount: formatINR(progress.remaining) })}
              </p>
              <div className="space-y-1">
                <Label htmlFor={inputId}>{t("recurring.amount")}</Label>
                <Input
                  id={inputId}
                  type="number"
                  min="1"
                  placeholder="500"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setError("");
                  }}
                  aria-describedby={`${inputId}-error`}
                />
                <p id={`${inputId}-error`} className="min-h-5 text-sm text-destructive">{error}</p>
              </div>
              <Button className="w-full" disabled={saveMutation.isPending} onClick={submit}>
                {saveMutation.isPending ? t("common.saving") : t("common.save")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
