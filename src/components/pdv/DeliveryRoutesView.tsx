import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { useEffect } from 'react';
import { DeliveryUrgencyBadge, DeliveryUrgencyButton, type ToggleDeliveryUrgency } from './DeliveryUrgency';
import { OrderContactInfo } from './OrderContactInfo';
import { useCustomerPaidClaims } from '@/lib/delivery-payment';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { useMemo, useState } from 'react';
import { Check, CheckCircle2, ChevronDown, ChevronUp, CircleDollarSign, Clock3, Map, MapPin, Navigation, Phone, Printer, Route as RouteIcon, Search, Truck, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { addressText, canFinishDelivery, googleMapsLink, routeMapsLink, routeTotals, type Courier, type Delivery, type DeliveryRoute, type MarmitaProduct } from '@/lib/delivery';
import { currentKitchenDeliveries, currentKitchenRoutes } from '@/lib/delivery-operation';
import { brl } from '@/lib/pdv-store';
import { printDeliveryTicket, printRouteSheet } from '@/services/thermalPrinter';
import { CourierOperationsPanel } from './CourierOperationsPanel';
import { TransferDeliveryControl } from './TransferDeliveryControl';
import { ReleaseDeliveryControl } from './ReleaseDeliveryControl';
import { CourierMonthlyPayments } from './CourierMonthlyPayments';

import { RouteOrderHandle, type ReorderRoute } from './RouteOrderHandle';
import { courierDeliveryQueue, courierRouteProgress } from '@/lib/courier-route';

type EditorRoute = { id: string; name: string; courier: string; origin: string; stops: string[] };

export function DeliveryRoutesView({ admin, manager = false, courier, deliveries, routes, couriers, marmitaProducts = [], busy, onAssign, onEdit, onFinish, onStart, onDeliver, onDeliverUnassigned, onProblem, onPrepare, onTransfer, onExchange, onRelease, onReorder, showRouteTools=false, showShiftTools=false, onCloseShiftTools, onEditAddress, readyFocus=0, otherActionsOpen=false, onCloseOtherActions, onUrgency, lateMinutes }: {
  readyFocus?: number;
  otherActionsOpen?: boolean;
  onCloseOtherActions?: ()=>void;
  onUrgency?: ToggleDeliveryUrgency | undefined;
  lateMinutes?: number | undefined;
  admin: boolean;
  manager?: boolean;
  courier: boolean;
  deliveries: Delivery[];
  routes: DeliveryRoute[];
  couriers: Courier[];
  marmitaProducts?: MarmitaProduct[];
  busy: boolean;
  onAssign: (courierId: string, baseAddress: string, deliveryIds?: string[]) => void;
  onReorder?: ReorderRoute;
  showRouteTools?: boolean;
  showShiftTools?: boolean;
  onCloseShiftTools?: (()=>void) | undefined;
  onEditAddress?: ((delivery:Delivery)=>void) | undefined;
  onEdit: (route: EditorRoute) => void;
  onFinish: (id: string, name: string, status: 'Entregue' | 'Cancelado') => void;
  onStart: (id: string) => void;
  onDeliver: (id: string) => void;
  onDeliverUnassigned?: (id: string) => void;
  onProblem: (id: string, problem: string) => void;
  onPrepare: () => void;
  onTransfer?: (deliveryId: string, courierId: string) => Promise<boolean>;
  onRelease?: ((delivery: Delivery) => Promise<boolean>) | undefined;
  onExchange?: ((first: Delivery, second: Delivery) => Promise<boolean>) | undefined;
}) {
  const paidClaims = useCustomerPaidClaims((admin || manager) && !courier);
  const [section, setSection] = useState<'routes' | 'payments'>('routes');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null | undefined>(undefined);
  const [limit, setLimit] = useState(20);
  const [mapOpen, setMapOpen] = useState(!courier);
  useEffect(()=>{if(readyFocus)setMapOpen(true);},[readyFocus]);
  const currentRoutes = useMemo(() => {
    const current = currentKitchenRoutes(routes, deliveries);
    const openAssigned = new Set(deliveries.filter(d => d.route_id && d.courier_id && canFinishDelivery(d.status)).map(d => d.route_id));
    return [...current, ...routes.filter(route => openAssigned.has(route.id) && !current.some(r => r.id === route.id))].sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [routes, deliveries]);
  const currentDeliveries = useMemo(() => {
    const visibleIds = new Set(currentRoutes.map(route => route.id));
    const today = new Set(currentKitchenDeliveries(deliveries).map(d => d.id));
    return deliveries.filter(d => today.has(d.id) || (!d.route_id && d.status==='Pronto para entrega') || (d.route_id && visibleIds.has(d.route_id) && canFinishDelivery(d.status)));
  }, [deliveries, currentRoutes]);
  const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR');
  // One card per courier: every pending delivery in a single shared queue, whatever batch (route_id) it came from.
  // A batch without courier keeps its own card and internal order.
  const groups = useMemo(() => {
    const found: { key: string; courierId: string | null; routes: DeliveryRoute[] }[] = [];
    for (const route of currentRoutes) {
      const key = route.courier_id ?? route.id;
      const group = found.find(item => item.key === key);
      if (group) group.routes.push(route);
      else found.push({ key, courierId: route.courier_id, routes: [route] });
    }
    return found.map(group => ({ ...group, stops: group.courierId
      ? courierDeliveryQueue(deliveries, routes, group.courierId)
      : courierRouteProgress(deliveries.filter(delivery => delivery.route_id === group.key && canFinishDelivery(delivery.status))).ordered }));
  }, [currentRoutes, deliveries, routes]);
  const visibleGroups = groups.filter(group => {
    if (!normalizedQuery) return true;
    const courierName = couriers.find(driver => driver.id === group.courierId)?.name ?? '';
    return `${group.routes.map(route => route.name).join(' ')} ${courierName} ${group.stops.map(stop => `${stop.number} ${stop.customer} ${addressText(stop.address)}`).join(' ')}`.toLocaleLowerCase('pt-BR').includes(normalizedQuery);
  });
  const displayedGroups = visibleGroups.slice(0, limit);
  const activeExpanded = expanded ?? null;

  function openMaps(url: string | null) {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    else toast.warning('Divida a rota em grupos de até 10 entregas para abrir o trajeto completo.');
  }

  function printRoute(name: string, courierId: string | null, stops: Delivery[]) {
    toast.info(`Imprimindo ${name}…`);
    void printRouteSheet({ name, courier: couriers.find(driver => driver.id === courierId)?.name ?? null }, stops)
      .then(() => toast.success(`${name} impressa.`))
      .catch(error => toast.error(error instanceof Error ? error.message : 'Falha ao imprimir a rota.'));
  }

  return <div className="space-y-3">
    {admin && <div className="hidden flex gap-2 rounded-xl border bg-card p-2" aria-label="Áreas de Rotas"><Button variant={section === 'routes' ? 'default' : 'ghost'} onClick={() => setSection('routes')}><RouteIcon size={16} />Entregas e mapa</Button><Button variant={section === 'payments' ? 'default' : 'ghost'} onClick={() => setSection('payments')}><CircleDollarSign size={16} />Pagamentos e pontos</Button></div>}
    {admin && section === 'payments' ? <CourierMonthlyPayments couriers={couriers} /> : <>

    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2">
      <div><h3 className="flex items-center gap-2 font-bold"><Map size={20} className="text-primary" />Mapa e designação</h3> </div>
      <Button variant="outline" size="sm" onClick={() => setMapOpen(open => !open)}>{mapOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}{mapOpen ? 'Recolher mapa' : 'Abrir mapa e equipe'}</Button>
    </div>
    {(mapOpen||showRouteTools||showShiftTools) && <CourierOperationsPanel readyFocus={readyFocus} onUrgency={onUrgency} lateMinutes={lateMinutes} admin={admin} manager={manager} courier={courier} deliveries={currentDeliveries} routes={currentRoutes} couriers={couriers} marmitaProducts={marmitaProducts} busy={busy} onAssign={onAssign} onDeliverUnassigned={onDeliverUnassigned} onTransfer={onTransfer} onExchange={onExchange} onRelease={onRelease} onReorder={onReorder} showRouteTools={showRouteTools} showShiftTools={showShiftTools} onCloseShiftTools={onCloseShiftTools} onEditAddress={onEditAddress} />}

    <Dialog open={otherActionsOpen} onOpenChange={open=>{if(!open)onCloseOtherActions?.();}}><DialogContent className="max-h-[90dvh] min-w-0 overflow-y-auto sm:max-w-5xl"><DialogHeader><DialogTitle>Outras ações de entregas</DialogTitle><DialogDescription>Gerencie as entregas já organizadas por motoboy.</DialogDescription></DialogHeader>
    <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><h3 className="font-semibold">Entregas das saídas atuais <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{groups.length}</span></h3><p className="mt-1 text-xs text-muted-foreground">Uma lista única por entregador, na mesma ordem do aplicativo dele. As concluídas ficam no Histórico.</p></div>
      <label className="relative block sm:w-80"><Search size={16} className="absolute left-3 top-3 text-muted-foreground" /><input aria-label="Buscar rotas" className="field pl-9" placeholder="Pedido, cliente ou entregador" value={query} onChange={event => { setQuery(event.target.value); setLimit(20); }} /></label>
    </div>

    {!visibleGroups.length && <div className="rounded-xl border border-dashed bg-card px-5 py-10 text-center">
      <CheckCircle2 size={32} className="mx-auto mb-3 text-success" />
      <h3 className="font-semibold">{normalizedQuery ? 'Nenhuma rota encontrada nesta busca' : 'Nenhuma rota montada com as saídas atuais'}</h3>
      <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">As saídas de hoje continuam visíveis no mapa. Para organizar uma nova rota, escolha uma entrega pronta e um motoboy.</p>
      {!courier && <Button className="mt-4" variant="outline" onClick={onPrepare}><RouteIcon size={16} />Ver pedidos e montar rota</Button>}
    </div>}

    <div className="space-y-4">{displayedGroups.map(group => {
      const first = group.routes[0];
      if (!first) return null;
      const stops = group.stops;
      const orderIds = stops.map(stop => stop.id);
      const orderLocked = busy || stops.some(stop => Boolean(stop.arrived_at));
      const open = stops.length > 0;
      const ready = open && stops.every(stop => stop.status === 'Pronto para entrega');
      const moving = stops.some(stop => stop.status === 'Em rota');
      const waiting = stops.some(stop => stop.status === 'Aguardando preparo');
      const isExpanded = activeExpanded === group.key;
      const courierName = couriers.find(driver => driver.id === group.courierId)?.name ?? 'Sem entregador';
      const title = group.courierId ? `Entregas · ${courierName}` : first.name;
      const totals = routeTotals(stops);
      const firstPending = stops[0];
      const status = !open ? 'Concluída' : moving ? 'Saiu para entrega' : ready ? 'Pronta para sair' : waiting ? 'Aguardando preparo' : 'Em organização';
      // Batch actions always use the real route_id of each internal batch.
      const batches = group.routes.map(route => ({ route, stops: stops.filter(stop => stop.route_id === route.id) })).filter(batch => batch.stops.length);
      return <article key={group.key} className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="rounded-lg bg-primary/10 p-2 text-primary"><Truck size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{title}</h3><span className={`rounded-full px-2 py-0.5 text-xs ${open ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'}`}>{status}</span></div>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><UserRound size={13} />{courierName}</span><span>{stops.length} {stops.length === 1 ? 'entrega' : 'entregas'}</span><span className="inline-flex items-center gap-1"><Clock3 size={13} />{new Date(first.created_at).toLocaleString('pt-BR')}</span></p>
          </div>
          <Button size="icon" variant="ghost" aria-label={`${isExpanded ? 'Recolher' : 'Ver'} entregas de ${title}`} onClick={() => setExpanded(isExpanded ? null : group.key)}>{isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</Button>
        </div>

        {firstPending && <div className="mx-4 mb-4 flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">1</span><div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-wide text-primary">Primeira pendente na sequência</p><p className="mt-1 break-words text-sm font-semibold">#{firstPending.number} · {firstPending.customer || 'Cliente'}</p><p className="mt-1 break-words text-xs text-muted-foreground">{firstPending.address.neighborhood} · {firstPending.address.street}, {firstPending.address.number}</p></div></div>}
        <div className="flex flex-wrap gap-2 border-t px-4 py-3">
          {batches.map(({ route, stops: batchStops }, batchIndex) => {
            const batchReady = batchStops.every(stop => stop.status === 'Pronto para entrega');
            const several = batches.length > 1;
            const label = several ? ` do lote ${batchIndex + 1}` : '';
            return <div key={route.id} className={`flex flex-wrap items-center gap-2 ${several ? 'w-full' : ''}`}>
              {several && <span className="text-xs font-semibold text-muted-foreground">Lote {batchIndex + 1} · {batchStops.map(stop => `#${stop.number}`).join(', ')}</span>}
              {batchReady && route.courier_id && <Button disabled={busy} aria-label={`Iniciar rota${label}`} onClick={() => onStart(route.id)}><Navigation size={16} />Iniciar rota</Button>}
              <Button disabled={busy} variant={batchReady && route.courier_id ? 'outline' : 'default'} aria-label={`Concluir entregas${label}`} onClick={() => onFinish(route.id, route.name, 'Entregue')}><Check size={16} />Concluir entregas</Button>
              {!route.courier_id && !courier && <Button variant="outline" onClick={() => {onCloseOtherActions?.();onEdit({ id: route.id, name: route.name, courier: '', origin: route.origin, stops: batchStops.map(stop => stop.id) });}}><UserRound size={16} />Atribuir entregador</Button>}
              {!onReorder && !courier && batchStops.every(stop => ['Aguardando preparo', 'Pronto para entrega'].includes(stop.status)) && <Button variant="ghost" size="sm" onClick={() => {onCloseOtherActions?.();onEdit({ id: route.id, name: route.name, courier: route.courier_id ?? '', origin: route.origin, stops: batchStops.map(stop => stop.id) });}}><RouteIcon size={15} />Organizar ordem</Button>}
              {!courier && <Button variant="ghost" size="sm" className="text-destructive" aria-label={`Cancelar rota e entregas${label}`} onClick={() => onFinish(route.id, route.name, 'Cancelado')}><X size={15} />Cancelar rota e entregas</Button>}
            </div>;
          })}
          <Button variant="outline" size="sm" onClick={() => openMaps(routeMapsLink(stops, first.origin))}><MapPin size={15} />Navegar</Button>
          <Button variant="outline" size="sm" onClick={() => printRoute(title, group.courierId, stops)}><Printer size={15} />Imprimir</Button>
          {stops.some(stop => stop.total !== null) && <span className="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground"><CircleDollarSign size={15} />A receber: <b className="text-foreground">{brl(totals.cash + totals.card + totals.pix + totals.other)}</b></span>}
        </div>

        {isExpanded && <p className="border-t bg-muted/30 px-4 pt-4 text-xs text-muted-foreground">{orderLocked ? 'Finalize a parada com chegada confirmada antes de reorganizar.' : 'Segure e arraste pelo puxador. A sequência é a mesma no aplicativo do entregador.'}</p>}
        {isExpanded && <ol className="space-y-3 bg-muted/30 p-3 sm:p-4">{stops.map((stop, index) => <li key={stop.id} data-route-stop={stop.id} data-order-scope={group.key} className="relative rounded-lg border bg-background p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{index + 1}</span>
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h4 className="font-semibold">#{stop.number} · {stop.customer || 'Cliente'}</h4><span className="text-xs text-muted-foreground">{stop.status === 'Em rota' ? 'Saiu para entrega' : stop.status}</span></div><button className="mt-2 flex items-start gap-2 text-left text-sm hover:text-primary" onClick={() => openMaps(googleMapsLink(stop.address))}><MapPin size={16} className="mt-0.5 shrink-0 text-primary" /><span>{addressText(stop.address)}{stop.address.reference && <small className="mt-1 block text-muted-foreground">Referência: {stop.address.reference}</small>}</span></button></div>
            {onReorder && <RouteOrderHandle id={stop.id} number={stop.number} scope={group.key} ids={orderIds} disabled={orderLocked} onReorder={onReorder} />}
          </div>
          <DeliveryUrgencyBadge delivery={stop}/><DeliveryUrgencyButton delivery={stop} busy={busy} onToggle={onUrgency}/><OrderAttentionBadges createdAt={stop.created_at ?? null} note={stop.note} items={stop.items} className="mt-3"/><OrderContactInfo phone={stop.phone} claimedAt={paidClaims.get(stop.order_id)}/>
          <div className="mt-3 grid gap-3 border-t pt-3 text-sm sm:grid-cols-2">
            <ul>{stop.items.map((item, itemIndex) => <li key={itemIndex}>{item.qty}× {item.name}</li>)}</ul>
            {stop.total !== null && <div className="sm:text-right"><p>{stop.payment_method} · {stop.payment_status === 'Pendente' ? 'a receber' : stop.payment_status ?? 'informado'}</p><p className="font-semibold">{brl(stop.due ?? 0)} <span className="font-normal text-muted-foreground">de {brl(stop.total)}</span></p>{(stop.change ?? 0) > 0 && <p className="text-xs text-muted-foreground">Troco: {brl(stop.change ?? 0)}</p>}</div>}
          </div>

          {stop.problem && <p className="mt-3 text-sm text-destructive">Problema: {stop.problem}</p>}
          {stop.arrived_at && canFinishDelivery(stop.status) && <p className="mt-2 text-xs text-primary">Chegada confirmada em {new Date(stop.arrived_at).toLocaleString('pt-BR')}</p>}
          {stop.delivered_at && <p className="mt-2 text-xs text-success">Entregue em {new Date(stop.delivered_at).toLocaleString('pt-BR')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => openMaps(googleMapsLink(stop.address))}><Navigation size={14} />Navegar</Button>
            {stop.phone && <><Button size="icon" variant="outline" aria-label={`Ligar para ${stop.customer}`} onClick={() => { window.location.href = `tel:+${stop.phone.replace(/\D/g, '')}`; }}><Phone size={15} /></Button></>}
            <Button size="icon" variant="outline" aria-label={`Imprimir entrega ${stop.number}`} onClick={() => void printDeliveryTicket(stop).then(destination => toast.info(destination==='central'?`Entrega #${stop.number} encaminhada à central`:`Impressão da entrega #${stop.number} encerrada; confira o cupom`)).catch(error => toast.error(error instanceof Error ? error.message : 'Falha ao imprimir.'))}><Printer size={15} /></Button>
            {!courier&&onEditAddress&&canFinishDelivery(stop.status)&&<Button size="sm" variant="outline" onClick={()=>{onCloseOtherActions?.();onEditAddress(stop);}}>Editar endereço</Button>}{!courier && onRelease && <ReleaseDeliveryControl delivery={stop} busy={busy} onRelease={onRelease} />}
            {!courier && onTransfer && canFinishDelivery(stop.status) && <TransferDeliveryControl delivery={stop} deliveries={currentDeliveries} couriers={couriers} busy={busy} onTransfer={onTransfer} onExchange={onExchange} />}
            {canFinishDelivery(stop.status) && <><Button size="sm" variant="ghost" onClick={() => {onCloseOtherActions?.();onProblem(stop.id, stop.problem ?? '');}}>Problema</Button><Button size="sm" className="ml-auto" disabled={busy} onClick={() => onDeliver(stop.id)}><Check size={15} />Marcar entregue</Button></>}
          </div>
        </li>)}</ol>}
      </article>;
    })}</div>
    {visibleGroups.length > displayedGroups.length && <div className="text-center"><Button variant="outline" onClick={() => setLimit(current => current + 20)}>Mostrar mais · restam {visibleGroups.length - displayedGroups.length}</Button></div>}
    </DialogContent></Dialog>
    </>}
  </div>;
}
