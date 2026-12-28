import { useMemo, useState } from 'react';
import { brl, type Order } from '@/lib/pdv-store';
import { cashierShiftLabel } from '@/lib/cashier-session';
import { useCashierBusinessClock } from '@/lib/cashier-business-clock';
import { dailySalesTotals, type SalesShiftFilter } from '@/lib/sales-history';

export function CashierCurrentShift() {
  const { shift } = useCashierBusinessClock();
  return <span className="shrink-0 rounded-md border px-2 py-1 text-xs font-semibold" role="status">Turno atual: {cashierShiftLabel(shift)}</span>;
}

// Keep the financial component unmounted for every non-admin role.
export function CashierDailySummary({ admin, orders }: { admin: boolean; orders: Order[] }) {
  return admin ? <AdminDailySummary orders={orders} /> : null;
}

function AdminDailySummary({ orders }: { orders: Order[] }) {
  const { day } = useCashierBusinessClock();
  const [filter, setFilter] = useState<SalesShiftFilter>('total');
  const totals = useMemo(() => dailySalesTotals(orders, day), [orders, day]);
  const { revenue, count } = totals[filter];
  return <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-2 py-1">
    <div className="text-right leading-tight">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Vendas hoje</div>
      <div className="whitespace-nowrap font-mono font-bold" aria-live="polite">{brl(revenue)}</div>
    </div>
    <select aria-label="Turno das vendas de hoje" className="min-w-0 rounded-md border bg-background px-2 py-1 text-xs font-medium"
      value={filter} onChange={event => setFilter(event.target.value as SalesShiftFilter)}>
      <option value="total">Total</option><option value="morning">Manhã</option><option value="night">Noite</option>
    </select>
    <div className="text-right leading-tight">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Pedidos</div>
      <div className="font-mono font-bold" aria-live="polite">{count}</div>
    </div>
  </div>;
}
