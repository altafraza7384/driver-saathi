import { categoryLabel } from "@/lib/categories";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "@/lib/backend";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/lib/i18n";
import { formatINR, toAmount } from "@/lib/currency";
import { friendlyErrorMessage } from "@/lib/errors";
import { isValidTxDate, txDateLabel } from "@/lib/txDate";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Minus, Trash2, Pencil, TrendingUp, TrendingDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { format, startOfWeek, endOfWeek, eachDayOfInterval, isSameDay, parseISO } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Transaction = {
  id: string; type: string; amount: number; category: string;
  platform: string | null; description: string | null; transaction_date: string; created_at: string;
};

const INCOME_CATEGORIES = ["Ride Earnings", "Tips", "Incentives", "Bonus", "Other"];
const EXPENSE_CATEGORIES = ["Fuel", "Maintenance", "Food", "Tolls", "Insurance", "EMI", "Rent", "Bills", "Phone", "Subscription", "Other"];

export default function TransactionsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Home's today-summary reads transactions through react-query; keep it
  // in sync with edits/deletes made here.
  const invalidateHomeTransactions = () => {
    queryClient.invalidateQueries({ queryKey: ["transactions_today"] });
    queryClient.invalidateQueries({ queryKey: ["budgets_month_tx"] });
    queryClient.invalidateQueries({ queryKey: ["budgets_month"] });
  };
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  // All-time totals (no cap): the old totals summed only the 50-row
  // list, so users with 60+ transactions saw wrong totals and could
  // never see their oldest rows (audit 2026-10-24).
  const [allTotals, setAllTotals] = useState({ income: 0, expense: 0 });
  const [limit, setLimit] = useState(50);
  const [loading, setLoading] = useState(true);
  // Totals and the weekly chart load separately from the list; until each
  // lands, show a skeleton instead of ₹0 (QA 2026-11-01).
  const [totalsLoading, setTotalsLoading] = useState(true);
  const [weeklyLoading, setWeeklyLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDate, setEditDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [weeklyTx, setWeeklyTx] = useState<Transaction[]>([]);

  useEffect(() => { if (user) { fetchTransactions(); fetchWeeklyData(); fetchTotals(); } }, [user, filter, limit]);

  const fetchTotals = async () => {
    let query = db.from("transactions").select("*");
    if (filter !== "all") query = query.eq("type", filter);
    const { data, error } = await query;
    if (error) { setLoadError(true); setTotalsLoading(false); return; }
    const list = (data as Transaction[]) || [];
    setAllTotals({
      income: list.filter((t) => t.type === "income").reduce((s, t) => s + toAmount(t.amount), 0),
      expense: list.filter((t) => t.type !== "income").reduce((s, t) => s + toAmount(t.amount), 0),
      
  });
    setTotalsLoading(false);
  };

  const fetchWeeklyData = async () => {
    const weekStart = format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd");
    const weekEnd = format(endOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd");
    const { data, error } = await db.from("transactions").select("*").gte("transaction_date", weekStart).lte("transaction_date", weekEnd);
    if (error) { setLoadError(true); setWeeklyLoading(false); return; }
    setWeeklyTx((data as Transaction[]) || []);
    setWeeklyLoading(false);
  };

  const fetchTransactions = async () => {
    let query = db.from("transactions").select("*").order("transaction_date", { ascending: false }).limit(limit);
    if (filter !== "all") query = query.eq("type", filter);
    const { data, error } = await query;
    if (error) { setLoadError(true); setLoading(false); return; }
    setTransactions((data as Transaction[]) || []);
    setLoading(false);
  };
  
  const retryLoad = () => {
    setLoadError(false);
    setLoading(true); setTotalsLoading(true); setWeeklyLoading(true);
    fetchTransactions(); fetchWeeklyData(); fetchTotals();
  };

  const handleDelete = async (id: string) => {
    const { error } = await db.from("transactions").delete().eq("id", id);
    if (error) { toast({ title: t("auth.error"), description: friendlyErrorMessage(error), variant: "destructive" }); return; }
    toast({ title: t("confirm.deleted") });
    invalidateHomeTransactions();
    fetchTransactions(); fetchWeeklyData(); fetchTotals();
  };

  const openEdit = (tx: Transaction) => {
    setEditTx(tx); setEditAmount(String(tx.amount)); setEditCategory(tx.category);
    setEditDescription(tx.description || ""); setEditDate(tx.transaction_date);
  };

  const handleUpdate = async () => {
    if (!editTx) return;
    // Validate: an empty edit used to toast success while storing
    // nothing (adapter drops NaN), and a negative edit stored negative
    // money, corrupting totals (audit 2026-10-24).
    const parsedAmount = parseFloat(editAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast({ title: t("auth.error"), description: t("tx.missingFields"), variant: "destructive" });
      return;
    }
    // A-M2: a cleared or malformed date must not be saved.
    if (!isValidTxDate(editDate)) {
      toast({ title: t("auth.error"), description: t("tx.missingFields"), variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await db.from("transactions").update({
      amount: parsedAmount, category: editCategory,
      description: editDescription || null, transaction_date: editDate,
    }).eq("id", editTx.id);
    if (error) { toast({ title: t("auth.error"), description: friendlyErrorMessage(error), variant: "destructive" }); }
    else { toast({ title: t("tx.updateTransaction") }); setEditTx(null); invalidateHomeTransactions(); fetchTransactions(); fetchWeeklyData(); fetchTotals(); }
    setSaving(false);
  };

  const totals = allTotals;

  const categoryOptions = editTx?.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-md px-4 pt-6 pb-3 border-b border-border/50">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-xl font-bold sm:text-2xl">{t("nav.transactions")}</h1>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => navigate("/transactions/add?type=income")} className="flex-1 gap-1 bg-success text-success-foreground hover:bg-success/90 sm:flex-none">
              <Plus className="h-4 w-4" /> {t("tx.income")}
            </Button>
            <Button size="sm" onClick={() => navigate("/transactions/add?type=expense")} variant="destructive" className="flex-1 gap-1 sm:flex-none">
              <Minus className="h-4 w-4" /> {t("tx.expense")}
            </Button>
          </div>
        </div>
      </div>

      <div className="px-4 space-y-4">

      <div className="grid grid-cols-2 gap-3">
        <Card className="border-success/20 bg-success/5">
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">{t("tx.totalIncome")}</p>
            {totalsLoading ? <Skeleton className="mt-1 h-7 w-24" /> : <p className="text-lg font-bold text-success">{formatINR(totals.income)}</p>}
          </CardContent>
        </Card>
        <Card className="border-destructive/20 bg-destructive/5">
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">{t("tx.totalExpenses")}</p>
            {totalsLoading ? <Skeleton className="mt-1 h-7 w-24" /> : <p className="text-lg font-bold text-destructive">{formatINR(totals.expense)}</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <h2 className="text-sm font-semibold">{t("tx.thisWeek")}</h2>
          {weeklyLoading ? (
            <div className="space-y-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-16 w-full" /></div>
          ) : (() => {
            const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
            const weekEnd = endOfWeek(new Date(), { weekStartsOn: 1 });
            const days = eachDayOfInterval({ start: weekStart, end: weekEnd });
            const weekIncome = weeklyTx.filter(t => t.type === "income").reduce((s, t) => s + toAmount(t.amount), 0);
            const weekExpense = weeklyTx.filter(t => t.type === "expense").reduce((s, t) => s + toAmount(t.amount), 0);
            const maxDayAmount = Math.max(...days.map(day => {
              const dayTx = weeklyTx.filter(t => isSameDay(parseISO(t.transaction_date), day));
              return dayTx.reduce((s, t) => s + toAmount(t.amount), 0);
            }), 1);
            return (
              <>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div><p className="text-xs text-muted-foreground">{t("tx.income")}</p><p className="text-sm font-bold text-success flex items-center justify-center gap-1"><TrendingUp className="h-3 w-3" />{formatINR(weekIncome)}</p></div>
                  <div><p className="text-xs text-muted-foreground">{t("tx.expense")}</p><p className="text-sm font-bold text-destructive flex items-center justify-center gap-1"><TrendingDown className="h-3 w-3" />{formatINR(weekExpense)}</p></div>
                  <div><p className="text-xs text-muted-foreground">{t("tx.net")}</p><p className={`text-sm font-bold ${weekIncome - weekExpense >= 0 ? "text-success" : "text-destructive"}`}>{formatINR(weekIncome - weekExpense)}</p></div>
                </div>
                <div className="flex items-end gap-1 h-16">
                  {days.map(day => {
                    const dayIncome = weeklyTx.filter(t => t.type === "income" && isSameDay(parseISO(t.transaction_date), day)).reduce((s, t) => s + toAmount(t.amount), 0);
                    const dayExpense = weeklyTx.filter(t => t.type === "expense" && isSameDay(parseISO(t.transaction_date), day)).reduce((s, t) => s + toAmount(t.amount), 0);
                    const incomeH = maxDayAmount > 0 ? (dayIncome / maxDayAmount) * 100 : 0;
                    const expenseH = maxDayAmount > 0 ? (dayExpense / maxDayAmount) * 100 : 0;
                    const isToday = isSameDay(day, new Date());
                    return (
                      <div key={day.toISOString()} className="flex-1 flex flex-col items-center gap-0.5">
                        <div className="flex gap-0.5 items-end w-full justify-center h-12">
                          <div className="w-2 rounded-t bg-success/70" style={{ height: `${Math.max(incomeH, 4)}%` }} />
                          <div className="w-2 rounded-t bg-destructive/70" style={{ height: `${Math.max(expenseH, 4)}%` }} />
                        </div>
                        <span className={`text-[9px] ${isToday ? "font-bold text-primary" : "text-muted-foreground"}`}>{format(day, "EEE").charAt(0)}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </CardContent>
      </Card>

      <div className="flex gap-2">
        {(["all", "income", "expense"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${filter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
            {f === "all" ? t("common.all") : f === "income" ? t("tx.income") : t("tx.expenses")}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {loading ? (
          <div className="flex justify-center py-8"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>
        ) : loadError ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
                        <p className="font-medium">{t("home.loadError")}</p>
              <button
                className="mt-1 font-medium text-primary underline"
                onClick={retryLoad}
                >
                {t("common.retry")}
              </button>
            </div>      
        ) : transactions.length === 0 ? (
          <Card><CardContent className="p-6 text-center text-muted-foreground">{t("home.noTransactions")}</CardContent></Card>
        ) : (
          transactions.map((tx, i) => (
            <motion.div key={tx.id} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Card className="border-0 shadow-sm">
                <CardContent className="flex items-center justify-between p-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tx.type === "income" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
                      {tx.type === "income" ? <Plus className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{categoryLabel(t, tx.category)}{tx.platform ? ` • ${tx.platform}` : ""}</p>
                      <p className="text-xs text-muted-foreground truncate">{txDateLabel(tx.transaction_date)}{tx.description ? ` • ${tx.description}` : ""}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className={`mr-1 text-sm font-bold ${tx.type === "income" ? "text-success" : "text-destructive"}`}>{tx.type === "income" ? "+" : "-"}{formatINR(toAmount(tx.amount))}</span>
                    <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={t("common.edit")} onClick={() => openEdit(tx)}><Pencil className="h-4 w-4 text-muted-foreground" /></Button>
                    <ConfirmDelete onConfirm={() => handleDelete(tx.id)} itemName={`${categoryLabel(t, tx.category)} ${formatINR(toAmount(tx.amount))}`}>
                      <Button variant="ghost" size="icon" className="ml-2 h-9 w-9" aria-label={t("common.delete")}><Trash2 className="h-4 w-4 text-destructive/80" /></Button>
                    </ConfirmDelete>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))
        )}
      </div>

      {transactions.length >= limit && (
        <Button variant="outline" className="w-full" onClick={() => setLimit((l) => l + 50)}>
          {t("tx.loadMore")}
        </Button>
      )}

      <Dialog open={!!editTx} onOpenChange={(open) => !open && setEditTx(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("tx.editTransaction")}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="tx-edit-amount">{t("common.amount")} (₹)</Label><Input id="tx-edit-amount" type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} min="1" /></div>
            <div className="space-y-2"><Label htmlFor="tx-edit-category">{t("common.category")}</Label><Select value={editCategory} onValueChange={setEditCategory}><SelectTrigger id="tx-edit-category"><SelectValue /></SelectTrigger><SelectContent>{categoryOptions.map((c) => (<SelectItem key={c} value={c}>{categoryLabel(t, c)}</SelectItem>))}</SelectContent></Select></div>
            <div className="space-y-2"><Label htmlFor="tx-edit-description">{t("common.description")}</Label><Input id="tx-edit-description" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} placeholder={t("common.optional")} /></div>
            <div className="space-y-2"><Label htmlFor="tx-edit-date">{t("common.date")}</Label><DatePicker id="tx-edit-date" label={t("common.date")} value={editDate} onChange={setEditDate} required /></div>
            <Button className="w-full" onClick={handleUpdate} disabled={saving}>{saving ? t("common.saving") : t("tx.updateTransaction")}</Button>
          </div>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}

export { INCOME_CATEGORIES, EXPENSE_CATEGORIES };
