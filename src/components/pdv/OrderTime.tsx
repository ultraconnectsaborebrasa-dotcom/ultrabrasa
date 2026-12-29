import { useEffect, useState } from 'react';
import { Clock3, Timer } from 'lucide-react';
import { deliveryOrderTime } from '@/lib/delivery-order-time';

export function OrderTime({ createdAt, compact = false, lateMinutes }: { createdAt?: string | number | null | undefined; compact?: boolean; lateMinutes?: number | undefined }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => { if (!document.hidden) setNow(Date.now()); };
    update();
    const timer = window.setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, []);
  const date = typeof createdAt === 'number' && Number.isFinite(createdAt) ? new Date(createdAt).toISOString() : typeof createdAt === 'string' ? createdAt : '';
  const late = now !== null && lateMinutes !== undefined && now - new Date(date).getTime() > lateMinutes*60000;
  const time = now === null ? null : deliveryOrderTime(date, now);
  return <span aria-label="Horário e tempo do pedido" className={compact ? "flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-order-time" : "flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-order-time/30 bg-order-time/10 px-3 py-2 text-xs text-order-time"}>
    <span className="inline-flex items-center gap-1.5"><Clock3 size={15} className="shrink-0" aria-hidden="true" />{time ? <time dateTime={date}>Pedido às <b className={compact ? "font-mono" : "font-mono text-sm"}>{time.clock}</b></time> : 'Horário não informado'}</span>
    {time && <span className="inline-flex items-center gap-1.5 font-semibold"><Timer size={15} className="shrink-0" aria-hidden="true" /><span className={late?'font-bold text-red-500':undefined}>Há {time.elapsed}{late?' · Atrasado':''}</span></span>}
  </span>;
}