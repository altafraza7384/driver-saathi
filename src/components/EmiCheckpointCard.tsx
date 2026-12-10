import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ChevronRight, PiggyBank } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { db } from "@/lib/backend";
import { formatINR } from "@/lib/currency";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/hooks/useAuth";
import { checkpointProgress, checkpointSources, type SetAsideEntry } from "@/lib/emiCheckpoint";

/** "12 Jan" for a yyyy-MM-dd due date. */
function dueLabel(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

/**
 * Home widget: weekly EMI checkpoints for the driver's OWN existing debts
 * and bills - how much is set aside, how much is left, which payment comes
 * next. Reads the same records the Debts page already holds (nothing is
 * entered twice) and the set-asides written by SetAsideControl.
 *
 * Renders nothing until there is at least one debt with an EMI or one
 * active bill, so a driver with neither never sees an empty card. Like the
 * other Home widgets it stays silent on a failed read instead of claiming
 * "nothing due".
 */
export default function EmiCheckpointCard() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();

  // Same key and query as HomePage's debt widget, so both share one fetch.
  const { data: debts = [] } = useQuery({
    queryKey: ["debts_active"],
    queryFn: async () => {
      const { data, error } = await db.from("debts").select("*");
      if (error) throw error;
      return (data ?? []).filter((d: { is_active?: unknown }) => d.is_active !== false);
    },
    enabled: !!user,
  });

  const { data: bills = [] } = useQuery({
    queryKey: ["recurring_expenses_home"],
    queryFn: async () => {
      const { data, error } = await db.from("recurring_expenses").select("*");
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });

  // Shared with SetAsideControl, so a new set-aside refreshes this card.
  const { data: entries = [] } = useQuery({
    queryKey: ["set_asides"],
    queryFn: async () => {
      const { data, error } = await db.from("recurring_set_asides").select("*");
      if (error) throw error;
      return (data ?? []) as SetAsideEntry[];
    },
    enabled: !!user,
  });

  const sources = checkpointSources(debts as never[], bills as never[]);
  if (sources.length === 0) return null;

  const items = checkpointProgress(sources, entries).slice(0, 2);

  return (
    <section className="animate-in fade-in duration-300">
      <Card className="border-0 shadow-sm">
        <CardContent className="space-y-3 p-3">
          <button className="flex w-full items-center justify-between gap-2 text-left" onClick={() => navigate("/debts")}>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <PiggyBank className="h-4 w-4" />
              </div>
              <p className="text-sm font-semibold">{t("emi.homeTitle")}</p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
          {items.map((item) => (
            <div key={`${item.kind}-${item.id}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium">{item.name}</span>
                <span className="shrink-0 text-muted-foreground">{t("emi.dueOn", { date: dueLabel(item.dueDate) })}</span>
              </div>
              <Progress value={item.percent} className="h-1.5" />
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>{t("emi.progress", { saved: formatINR(item.setAside), target: formatINR(item.amount) })}</span>
                <span className="shrink-0">
                  {item.remaining <= 0
                    ? t("emi.complete", { target: formatINR(item.amount) })
                    : t("emi.remaining", { amount: formatINR(item.remaining) })}
                </span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </section>
  );
}
