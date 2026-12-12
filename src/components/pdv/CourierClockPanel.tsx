import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/lib/confirm-action";
import { brl } from "@/lib/pdv-store";
import { clockOutSummary, settlementForShift, type CourierSettlementRow } from "@/lib/courier-settlement";
import {
  COURIER_SHIFTS,
  currentCourierShift,
  saoPauloDay,
  type CourierOperations,
  type CourierShiftCode,
} from "@/lib/courier-operations";

const time = (value: string) =>
  new Date(value).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });

export function CourierClockPanel() {
  const client = useQueryClient();
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState<Date | null>(null);
  const day = saoPauloDay(now ?? new Date());
  const query = useQuery({
    queryKey: ["courier-operations", day],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_courier_operations", {
        p_from: day,
        p_to: day,
      });
      if (error) throw new Error(error.message);
      return data as unknown as CourierOperations;
    },
  });

  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const interval = window.setInterval(update, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const entries = query.data?.time_entries ?? [];
  const openEntry = entries.find((entry) => entry.exit_at === null);
  const shiftCode = openEntry?.shift_code ?? (now ? currentCourierShift(now) : "morning");
  const shift = COURIER_SHIFTS[shiftCode];
  const entry = openEntry ?? entries.find((item) => item.shift_code === shiftCode);
  const isOpen = entry?.exit_at === null;
  const isClosed = Boolean(entry?.exit_at);

  async function clock(action: "entry" | "exit", shiftCode: CourierShiftCode) {
    let summary = "";
    if (action === "exit") {
      const { data, error } = await supabase.rpc("read_courier_settlement", { p_day: saoPauloDay() });
      if (error) { toast.error('Não foi possível conferir o acerto. Tente novamente.'); return; }
      if (!openEntry) return;
      summary = `Acerto deste turno:\n${clockOutSummary(settlementForShift((data as unknown as CourierSettlementRow[]) ?? [], openEntry.id))}\n\n`;
    }
    if (
      action === "exit" &&
      !(await confirmAction(
        `${summary}Registrar a saída do ${COURIER_SHIFTS[shiftCode].label.toLowerCase()}? As entregas não concluídas voltarão para a loja designar novamente. Pagamentos não serão baixados automaticamente. A localização deixará de ser compartilhada.`,
      ))
    ) return;
    setBusy(`${action}:${shiftCode}`);
    try {
      const { error } = await supabase.rpc("clock_courier_shift", {
        p_action: action,
        p_shift: shiftCode,
      });
      if (error) throw new Error(error.message);
      toast.success(
        action === "entry"
          ? "Entrada registrada. Mantenha a localização ativada durante todo o turno."
          : "Turno encerrado. Entregas pendentes liberadas para a loja e localização desativada.",
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: ["courier-operations"] }),
        client.invalidateQueries({ queryKey: ["courier-location-sharing"] }),
        client.invalidateQueries({ queryKey: ["delivery-board"] }),
        client.invalidateQueries({ queryKey: ["courier-settlement"] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar o ponto.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section aria-label="Ponto do entregador" className="overflow-hidden rounded-3xl border bg-card shadow-sm">
      <div className="flex items-center gap-3 border-b px-5 py-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground"><Clock3 size={21} /></div>
        <div className="min-w-0 flex-1"><p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Seu expediente</p><h2 className="text-lg font-black">Meu ponto</h2></div>
        <span className="rounded-full bg-muted px-3 py-1.5 text-xs font-bold">{brl(60)} <span className="font-normal text-muted-foreground">/ turno</span></span>
      </div>

      <div className="p-4 sm:p-5">
        {query.error && <p role="alert" className="mb-3 text-sm text-destructive">{query.error.message}</p>}
        {!now || query.isPending ? (
          <div className="rounded-2xl bg-background p-5" role="status"><p className="text-sm text-muted-foreground">Carregando seu ponto…</p></div>
        ) : entry ? (
          <article>
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-xs text-muted-foreground">Turno atual</p><h3 className="mt-0.5 text-xl font-black">{shift.label}</h3></div>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${isClosed ? "bg-success/10 text-success" : "bg-primary/10 text-primary"}`}>
                <span className={`size-2 rounded-full ${isClosed ? "bg-success" : "bg-primary"}`} />{isClosed ? "Concluído" : "Em andamento"}
              </span>
            </div>
            <dl className={`mt-4 grid gap-3 ${isClosed ? "grid-cols-2" : ""}`}>
              <div className="rounded-2xl bg-background p-4"><dt className="text-[11px] font-medium text-muted-foreground">Entrada</dt><dd className="mt-1 text-3xl font-black tracking-tight">{time(entry.entry_at)}</dd></div>
              {isClosed && <div className="rounded-2xl bg-success/10 p-4"><dt className="text-[11px] font-medium text-muted-foreground">Saída</dt><dd className="mt-1 text-3xl font-black tracking-tight text-success">{time(entry.exit_at ?? "")}</dd></div>}
            </dl>
            {isOpen && <div className="mt-4"><Button className="h-12 w-full rounded-2xl" variant="outline" disabled={Boolean(busy)} onClick={() => void clock("exit", shiftCode)}><LogOut size={18} />{busy === `exit:${shiftCode}` ? "Salvando…" : "Registrar saída"}</Button><p className="mt-2.5 text-center text-xs text-muted-foreground">A saída encerra o turno e libera a desativação do GPS.</p></div>}
            {isClosed && <p role="status" className="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-success/10 p-3 text-sm font-semibold text-success"><CheckCircle2 size={17} />Turno concluído e horários salvos.</p>}
          </article>
        ) : (
          <article className="text-center">
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">Não iniciado</span>
            <h3 className="mt-3 text-2xl font-black">{shift.label}</h3>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Bata o ponto para começar. A localização precisa ficar ativada até a saída.</p>
            <Button className="mt-5 h-14 w-full rounded-2xl text-base font-bold" disabled={Boolean(busy)} onClick={() => void clock("entry", shiftCode)}><LogIn size={20} />{busy === `entry:${shiftCode}` ? "Salvando…" : "Bater ponto"}</Button>
          </article>
        )}
      </div>
    </section>
  );
}
