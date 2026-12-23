import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, Clock3, History, MapPin, PackageCheck, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { addressText, type Delivery, type DeliveryRoute } from '@/lib/delivery';
import { saoPauloDay } from '@/lib/courier-operations';
import { courierDeliveryHistory, formatCourierDeliveryDateTime } from '@/lib/courier-delivery-history';
import { OrderAttentionBadges } from './OrderAttentionBadges';

export function CourierDeliveryHistory({ deliveries, routes }: { deliveries: Delivery[]; routes: DeliveryRoute[] }) {
  const [day, setDay] = useState(saoPauloDay);
  const [query, setQuery] = useState('');
  const allCompleted = useMemo(() => courierDeliveryHistory(deliveries), [deliveries]);
  const visible = useMemo(() => courierDeliveryHistory(deliveries, { ...(day ? { day } : {}), query }), [deliveries, day, query]);
  const routeNames = useMemo(() => new Map(routes.map(route => [route.id, route.name])), [routes]);

  return <section aria-label="Histórico das minhas entregas" className="space-y-4">
    <div className="flex items-start gap-3 rounded-lg border bg-card p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-success/10 text-success"><History size={20} /></span>
      <div className="min-w-0 flex-1"><h3 className="font-bold">Histórico de entregas</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">Consulte as entregas concluídas na sua conta, com horário e detalhes.</p></div>
      <span className="rounded-full bg-success/10 px-2.5 py-1 text-xs font-bold text-success">{allCompleted.length}</span>
    </div>

    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="relative block"><Search size={16} className="absolute left-3 top-3.5 text-muted-foreground" /><input aria-label="Buscar no histórico" className="field w-full pl-9" placeholder="Pedido, cliente ou endereço" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="flex gap-2"><input aria-label="Filtrar pelo dia da conclusão" className="field min-w-0 flex-1" type="date" value={day} onChange={event => setDay(event.target.value)} /><Button type="button" variant={day ? 'outline' : 'default'} className="shrink-0" onClick={() => setDay('')}>Todos</Button></div>
    </div>
    {day && <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>{visible.length} entrega(s) em {new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR')}</span><Button type="button" variant="link" size="sm" onClick={() => setDay(saoPauloDay())}>Voltar para hoje</Button></div>}

    {!visible.length ? <div className="grid min-h-56 place-items-center rounded-lg border border-dashed bg-card p-8 text-center"><div><CheckCircle2 size={34} className="mx-auto text-muted-foreground" /><h3 className="mt-3 font-bold">Nenhuma entrega concluída</h3><p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">{allCompleted.length ? 'Nenhum resultado neste dia ou busca. Escolha outra data ou toque em Todos.' : 'Quando você concluir uma entrega, ela ficará disponível aqui.'}</p></div></div> : <div className="space-y-3">{visible.map(delivery => <details key={delivery.id} className="group rounded-lg border bg-card p-4">
      <summary className="flex cursor-pointer list-none items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success/10 text-success"><CheckCircle2 size={20} /></span>
        <span className="min-w-0 flex-1"><span className="block break-words text-sm font-bold">#{delivery.number} · {delivery.customer || 'Cliente'}</span><span className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-success"><Clock3 size={14} className="mt-0.5 shrink-0" />{delivery.delivered_at ? `Finalizada em ${formatCourierDeliveryDateTime(delivery.delivered_at)}` : 'Entrega concluída · horário não registrado'}</span>{delivery.route_id && routeNames.get(delivery.route_id) && <span className="mt-1 block text-xs text-muted-foreground">{routeNames.get(delivery.route_id)}</span>}<OrderAttentionBadges note={delivery.note} items={delivery.items} className="mt-2"/></span>
        <ChevronDown size={18} className="mt-2 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-4 space-y-3 border-t pt-4 text-sm">
        {delivery.note && <p className="rounded bg-warning/10 p-2 font-semibold text-warning">Observação: {delivery.note}</p>}
        <div className="flex items-start gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-primary" /><div><b className="block text-xs text-muted-foreground">Endereço</b><p className="mt-1 break-words">{addressText(delivery.address)}</p>{delivery.address.reference && <p className="mt-1 text-xs text-muted-foreground">Referência: {delivery.address.reference}</p>}</div></div>
        <div className="flex items-start gap-2"><PackageCheck size={16} className="mt-0.5 shrink-0 text-primary" /><div className="min-w-0 flex-1"><b className="block text-xs text-muted-foreground">Itens entregues</b><ul className="mt-1 space-y-1">{delivery.items.map((item, index) => <li key={index}>{item.qty}× {item.name}{item.note && <span className="block text-xs text-muted-foreground">Obs.: {item.note}</span>}</li>)}</ul></div></div>
        <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-xs sm:grid-cols-3"><span>Saída: <b>{delivery.departed_at ? formatCourierDeliveryDateTime(delivery.departed_at) : 'Não registrada'}</b></span><span>Chegada: <b>{delivery.arrived_at ? formatCourierDeliveryDateTime(delivery.arrived_at) : 'Não registrada'}</b></span><span>Conclusão: <b>{formatCourierDeliveryDateTime(delivery.delivered_at)}</b></span></div>
      </div>
    </details>)}</div>}
  </section>;
}
