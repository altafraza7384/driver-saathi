import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/backend";
import { useAuth } from "@/hooks/useAuth";
import {
  checkpointSources,
  dueCheckpointNotices,
  type CheckpointProgress,
  type SetAsideEntry,
} from "@/lib/emiCheckpoint";

/**
 * EMI checkpoints that are due soon and still need money, for the
 * notification bell and the notifications list.
 *
 * Same three collections and the same query keys as EmiCheckpointCard, so
 * react-query hands back the rows Home already read: opening the bell adds
 * no extra Firestore reads. A failed read yields no rows, which matches how
 * the rest of the bell treats a list it could not load instead of claiming
 * nothing is due.
 */
export function useEmiCheckpointNotices(): CheckpointProgress[] {
  const { user } = useAuth();

  const { data: debts = [] } = useQuery({
    queryKey: ["debts_active"],
    queryFn: async () => {
      const { data } = await db.from("debts").select("*");
      return (data ?? []).filter((d: { is_active?: unknown }) => d.is_active !== false);
    },
    enabled: !!user,
  });

  const { data: bills = [] } = useQuery({
    queryKey: ["recurring_expenses_home"],
    queryFn: async () => {
      const { data } = await db.from("recurring_expenses").select("*");
      return data ?? [];
    },
    enabled: !!user,
  });

  const { data: entries = [] } = useQuery({
    queryKey: ["set_asides"],
    queryFn: async () => {
      const { data } = await db.from("recurring_set_asides").select("*");
      return (data ?? []) as SetAsideEntry[];
    },
    enabled: !!user,
  });

  return dueCheckpointNotices(checkpointSources(debts as never[], bills as never[]), entries);
}
