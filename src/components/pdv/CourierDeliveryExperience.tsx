import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  ListOrdered,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  Route as RouteIcon,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { addressText, canFinishDelivery, courierMarmitaStock, googleMapsLink, partitionDeliveryRoutes, type Courier, type Delivery, type DeliveryRoute, type MarmitaProduct } from '@/lib/delivery';
import { showCourierMarmitaStock } from '@/lib/courier-operations';
import { brl } from '@/lib/pdv-store';
import { whatsappLink } from '@/lib/pdv-customers';
import { courierRouteProgress, courierRouteStatus } from '@/lib/courier-route';
import { CourierOperationsPanel } from './CourierOperationsPanel';
import { CourierDeliveryHistory } from './CourierDeliveryHistory';
import { CourierDirectSaleDialog } from './CourierDirectSaleDialog';
import { DeliveryPaymentDialog } from './DeliveryPaymentDialog';
import { softDrinkItems } from '@/lib/order-beverages';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { OrderTime } from './OrderTime';
import { CourierQrScanner } from './CourierQrScanner';

type SortMode = 'route' | 'oldest' | 'newest' | 'manual';
type RoutePreference = { mode: SortMode; ids: string[] };
const defaultPreference: RoutePreference = { mode: 'route', ids: [] };

function openMaps(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}

function statusClass(status: string) {
  if (status === 'Entregue' || status === 'Concluída') return 'bg-success/10 text-success';
  if (status === 'Em rota') return 'bg-primary/10 text-primary';
  return 'bg-warning/10 text-warning';
}

export function CourierDeliveryExperience({
  deliveries,
  routes,
  couriers,
  marmitaProducts = [],
  busy,
  loading,
  refreshing,
  error,
  onRefresh,
  onStart,
  onArrived,
  onReceivePayment,
  onDeliver,
  onProblem,
}: {
  deliveries: Delivery[];
  routes: DeliveryRoute[];
  couriers: Courier[];
  marmitaProducts?: MarmitaProduct[];
  busy: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
  onStart: (routeId: string) => void;
  onArrived?: (deliveryId: string) => void;
  onReceivePayment?: (orderId: string, method: string) => void;
  onDeliver: (deliveryId: string, receiptAnswer: string) => Promise<boolean> | void;
  onProblem: (deliveryId: string, problem: string) => Promise<boolean>;
}) {
  const [showMarmitas, setShowMarmitas] = useState(true);
  useEffect(() => { const update = () => setShowMarmitas(showCourierMarmitaStock()); update(); const interval = window.setInterval(update, 30000); return () => window.clearInterval(interval); }, []);
  const [mode, setMode] = useState<'current' | 'history'>('current');
  const [routeId, setRouteId] = useState<string | null>(null);
  const [stopId, setStopId] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<Record<string, RoutePreference>>({});
  const [problem, setProblem] = useState<{ delivery: Delivery; text: string } | null>(null);
  const [problemBusy, setProblemBusy] = useState(false);
  const [operationsOpen, setOperationsOpen] = useState(false);
  const [finishing, setFinishing] = useState<Delivery | null>(null);
  const [receiptAnswer, setReceiptAnswer] = useState('');
  const [finishingBusy, setFinishingBusy] = useState(false);
  const finishingLock = useRef(false);
  const [selling, setSelling] = useState(false);
  const partitioned = useMemo(() => partitionDeliveryRoutes(routes, deliveries), [routes, deliveries]);
  const route = partitioned.active.find(item => item.id === routeId) ?? partitioned.active[0] ?? null;
  const stops = useMemo(() => deliveries.filter(delivery => delivery.route_id === route?.id), [deliveries, route?.id]);
  const progress = courierRouteProgress(stops);
  const activeArrival = progress.ordered.find(stop => stop.arrived_at && canFinishDelivery(stop.status)) ?? null;
  const preference = (route && preferences[route.id]) || defaultPreference;
  const activeStops = progress.ordered.filter(stop => canFinishDelivery(stop.status));
  const closedStops = progress.ordered.filter(stop => !canFinishDelivery(stop.status));
  const rank = new Map(preference.ids.map((id, index) => [id, index]));
  if (preference.mode === 'manual') activeStops.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
  if (preference.mode === 'oldest' || preference.mode === 'newest') {
    activeStops.sort((a, b) => {
      const aTime = Date.parse(a.created_at), bTime = Date.parse(b.created_at);
      if (!Number.isFinite(aTime)) return Number.isFinite(bTime) ? 1 : 0;
      if (!Number.isFinite(bTime)) return -1;
      return preference.mode === 'oldest' ? aTime - bTime : bTime - aTime;
    });
  }
  const displayedStops = [...activeStops, ...closedStops];
  const selectedStop = activeArrival ?? activeStops.find(stop => stop.id === stopId) ?? activeStops[0] ?? displayedStops[0] ?? null;
  const organizingLocked = busy || Boolean(activeArrival || finishing || finishingBusy);

  function changeSort(next: SortMode) {
    if (!route || organizingLocked) return;
    setPreferences(previous => ({ ...previous, [route.id]: { mode: next, ids: next === 'manual' ? activeStops.map(stop => stop.id) : [] } }));
    setStopId(null);
  }

  function moveStop(id: string, direction: -1 | 1) {
    if (!route || organizingLocked || preference.mode !== 'manual') return;
    const ids = activeStops.map(stop => stop.id);
    const index = ids.indexOf(id), target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setPreferences(previous => ({ ...previous, [route.id]: { mode: 'manual', ids } }));
    setStopId(null);
  }
  const detailRef = useRef<HTMLElement>(null);
  const ownStock = courierMarmitaStock(couriers[0], deliveries);
  const completedCount = deliveries.filter(delivery => delivery.status === 'Entregue').length;
  const pendingCount = deliveries.filter(delivery => canFinishDelivery(delivery.status)).length;

  function confirmDelivery(delivery: Delivery) {
    if (finishingLock.current || busy) return;
    setReceiptAnswer('');setFinishing(delivery);
    if ((delivery.due ?? 0) <= 0) void finishDelivery('payment_recorded', delivery);
  }
  async function finishDelivery(answer: string, delivery = finishing) {
    if (!delivery || !['payment_recorded', 'customer_paid'].includes(answer) || finishingLock.current || busy) return;
    finishingLock.current = true;
    setReceiptAnswer(answer);
    setFinishingBusy(true);
    try { if (await onDeliver(delivery.id, answer) !== false) { setFinishing(null); setReceiptAnswer(''); } }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível finalizar. Confira o recebimento.'); }
    finally { finishingLock.current = false; setFinishingBusy(false); }
  }

  async function receivePayment(delivery: Delivery) {
    if (!onReceivePayment) return;
    onReceivePayment(delivery.order_id, delivery.payment_method ?? '');
  }

  async function saveProblem() {
    if (!problem?.text.trim()) return;
    setProblemBusy(true);
    try {
      const saved = await onProblem(problem.delivery.id, problem.text.trim());
      if (saved) setProblem(null);
    } finally { setProblemBusy(false); }
  }

  return <section aria-label="Minhas corridas de entrega" className="space-y-3">
    <header className="flex items-center gap-3">
      <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm"><Truck size={22} /></div>
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-black ">Minhas entregas</h2>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={`size-2 rounded-full ${error ? 'bg-destructive' : refreshing ? 'bg-warning' : 'bg-success'}`} /> {error ? 'Falha na atualização' : refreshing ? 'Atualizando entregas…' : 'Atualização automática'}</p>
      </div>
      <Button variant="outline" size="icon" aria-label="Atualizar minhas entregas" disabled={refreshing} onClick={onRefresh}><RefreshCw className={refreshing ? 'animate-spin' : ''} size={18} /></Button>
    </header>

    <CourierQrScanner onAssigned={onRefresh} />
    {showMarmitas && couriers[0] && <div className="rounded-lg border bg-card p-4"><div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Minhas marmitas</h3><p className="text-xs text-muted-foreground">{couriers[0].product_name ?? 'Carga ainda não registrada'}</p></div><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${couriers[0].operational_status === 'returning' ? 'bg-warning/10 text-warning' : (couriers[0].operational_status ?? 'available') === 'available' ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>{couriers[0].operational_status === 'returning' ? 'Voltando à base' : (couriers[0].operational_status ?? 'available') === 'available' ? 'Disponível' : 'Indisponível'}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-center"><div className="rounded-lg bg-muted/50 p-2"><b className="block text-xl">{ownStock.remaining ?? '—'}</b><span className="text-[10px] text-muted-foreground">Comigo</span></div><div className="rounded-lg bg-muted/50 p-2"><b className="block text-xl">{ownStock.reserved}</b><span className="text-[10px] text-muted-foreground">Reservadas</span></div><div className="rounded-lg bg-primary/10 p-2"><b className="block text-xl text-primary">{ownStock.available ?? '—'}</b><span className="text-[10px] text-muted-foreground">Livres</span></div></div><Button className="mt-3 h-12 w-full" disabled={busy || (ownStock.available ?? 0) < 1} onClick={() => setSelling(true)}><ShoppingBag size={18} />Vender marmita</Button>{(ownStock.available ?? 0) < 1 && <p className="mt-2 text-center text-xs text-muted-foreground">Sem marmitas livres para vender agora.</p>}</div>}
    {selling && <CourierDirectSaleDialog free={Math.max(0, ownStock.available ?? 0)} onClose={() => setSelling(false)} onSold={onRefresh} />}
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {loading ? <div role="status" className="grid min-h-56 place-items-center rounded-lg border bg-card p-6 text-center"><div><RefreshCw className="mx-auto mb-3 animate-spin text-primary" /><p className="text-sm text-muted-foreground">Buscando seus pedidos designados…</p></div></div> : <>
      <nav aria-label="Visualização das entregas" className="grid grid-cols-2 rounded-lg bg-muted p-1.5">
        <Button variant={mode === 'current' ? 'default' : 'ghost'} className="rounded-lg" onClick={() => setMode('current')}>Em andamento · {pendingCount}</Button>
        <Button variant={mode === 'history' ? 'default' : 'ghost'} className="rounded-lg" onClick={() => setMode('history')}>Concluídas · {completedCount}</Button>
      </nav>

      {mode === 'history' ? <CourierDeliveryHistory deliveries={deliveries} routes={routes} /> : !route ? <EmptyState title="Nenhum pedido designado" description="Quando a loja designar uma entrega, ela aparecerá aqui com o endereço e as paradas." /> : <>
        {partitioned.active.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">{partitioned.active.map((item, index) => <Button key={item.id} size="sm" variant={item.id === route.id ? 'default' : 'outline'} className="shrink-0" onClick={() => { setRouteId(item.id); setStopId(null); }}><RouteIcon size={14} />Rota {index + 1} · {item.name}</Button>)}</div>}

        <section aria-label="Escolher próxima entrega" className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ListOrdered size={21} /></span>
            <div className="min-w-0 flex-1"><h3 className="font-bold">Paradas da rota</h3><p className="mt-1 text-sm text-muted-foreground">{activeArrival ? 'Chegada confirmada: finalize ou informe um problema antes de trocar.' : 'Qual entrega fazer primeiro? Toque no destino para escolher.'}</p></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label htmlFor="courier-list-sort" className="text-xs font-semibold text-muted-foreground">Organizar lista</label>
            <select id="courier-list-sort" aria-label="Organizar lista" className="field min-h-11 min-w-0 flex-1" value={preference.mode} disabled={organizingLocked} onChange={event => changeSort(event.target.value as SortMode)}>
              <option value="route">Ordem da loja</option><option value="oldest">Mais antigos primeiro</option><option value="newest">Mais recentes primeiro</option><option value="manual">Minha ordem</option>
            </select>
          </div>
          {preference.mode !== 'route' && <p className="mt-2 text-xs text-muted-foreground">Ordem pessoal nesta sessão, sem alterar a rota da loja.</p>}
          <ol className="mt-3 grid gap-2">{displayedStops.map((stop, index) => {
            const selected = stop.id === selectedStop?.id;
            const done = stop.status === 'Entregue';
            return <li key={stop.id} className="min-w-0">
              <div className="flex items-stretch gap-1.5">
              <button type="button" aria-pressed={selected} disabled={!canFinishDelivery(stop.status) || Boolean(activeArrival && activeArrival.id !== stop.id)} title={activeArrival && activeArrival.id !== stop.id ? 'Conclua ou registre uma ocorrência na entrega já iniciada' : 'Escolher esta parada'} onClick={() => { setStopId(stop.id); detailRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }} className={`flex min-w-0 flex-1 items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-50 ${selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-background hover:border-primary/50'}`}>
                <span className={`grid size-9 shrink-0 place-items-center rounded-xl text-sm font-bold ${done ? 'bg-success/10 text-success' : selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{done ? <Check size={18} /> : index + 1}</span>
                <span className="min-w-0 flex-1">
                  <b className="block break-words text-base">#{stop.number} · {stop.customer || 'Cliente'}</b>
                  <span className="mt-1 block break-words text-sm font-medium">{addressText(stop.address) || 'Endereço não informado'}</span>
                  {stop.address.reference && <span className="mt-1 block break-words text-xs text-muted-foreground">Referência: {stop.address.reference}</span>}
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{stop.status}</span>{stop.total !== null && stop.due != null && <span className={`rounded-full px-2 py-0.5 font-semibold ${stop.due > 0 ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'}`}>{stop.due > 0 ? `A receber ${brl(stop.due)}` : stop.payment_status === 'Pago' ? 'Pago' : 'Sem saldo a receber'}</span>}</span>
                  <span className="mt-2 block"><OrderTime createdAt={stop.created_at ?? null} /></span>
                  <OrderAttentionBadges note={stop.note} items={stop.items} className="mt-2" />
                </span>
                {selected && <Check size={16} className="shrink-0 text-primary" />}
              </button>
              {preference.mode === 'manual' && canFinishDelivery(stop.status) && <div className="flex shrink-0 flex-col justify-center gap-1"><Button variant="outline" size="icon" className="size-11" aria-label={`Subir pedido #${stop.number}`} disabled={organizingLocked || index === 0} onClick={() => moveStop(stop.id, -1)}><ArrowUp size={18} /></Button><Button variant="outline" size="icon" className="size-11" aria-label={`Descer pedido #${stop.number}`} disabled={organizingLocked || index >= activeStops.length - 1} onClick={() => moveStop(stop.id, 1)}><ArrowDown size={18} /></Button></div>}
              </div>
            </li>;
          })}</ol>
          <p className="mt-3 text-xs text-muted-foreground">Escolher um destino não confirma chegada, entrega ou pagamento.</p>
        </section>

        <article ref={detailRef} className="scroll-mt-24 overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="border-b bg-primary/5 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-[11px] font-bold uppercase  text-primary">Sua rota</p><h3 className="mt-1 font-bold">{route.name}</h3></div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusClass(courierRouteStatus(stops))}`}>{courierRouteStatus(stops)}</span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-background/80 p-2.5"><b className="block text-xl">{stops.length}</b><span className="text-[10px] text-muted-foreground">paradas</span></div>
              <div className="rounded-lg bg-background/80 p-2.5"><b className="block text-xl">{progress.delivered}</b><span className="text-[10px] text-muted-foreground">entregues</span></div>
              <div className="rounded-lg bg-background/80 p-2.5"><b className="block text-xl">{stops.filter(stop => canFinishDelivery(stop.status)).length}</b><span className="text-[10px] text-muted-foreground">restantes</span></div>
            </div>
            <div role="progressbar" aria-label="Progresso da rota" aria-valuemin={0} aria-valuemax={stops.length} aria-valuenow={progress.delivered} className="mt-3 h-1.5 overflow-hidden rounded-full bg-primary/10"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${stops.length ? progress.delivered / stops.length * 100 : 0}%` }} /></div>
          </div>

          {selectedStop && <div className="p-4 sm:p-5">
            {canFinishDelivery(selectedStop.status) && <ol aria-label="Etapas da entrega" className="mb-5 grid grid-cols-3 gap-2 text-center text-[11px] font-semibold"><li className="rounded-lg bg-primary/10 px-1 py-2 text-primary">1 · Navegar</li><li className={`rounded-lg px-1 py-2 ${selectedStop.arrived_at ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>2 · Cheguei</li><li className="rounded-lg bg-muted px-1 py-2 text-muted-foreground">3 · Receber e finalizar</li></ol>}
            <div className="flex items-center gap-2 text-xs font-bold text-primary"><Navigation size={15} /><span>{canFinishDelivery(selectedStop.status) ? 'PRÓXIMA PARADA' : 'PARADA CONCLUÍDA'}</span><span className="ml-auto text-muted-foreground">{displayedStops.indexOf(selectedStop) + 1} de {stops.length}</span></div>
            <div className="mt-3 flex items-start justify-between gap-3">
              <div><h3 className="text-2xl font-black ">{selectedStop.customer || 'Cliente'}</h3><p className="mt-0.5 text-sm text-muted-foreground">Pedido #{selectedStop.number}</p></div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusClass(selectedStop.status)}`}>{selectedStop.status === 'Em rota' ? 'Em rota' : selectedStop.status}</span>
            </div>

            <button type="button" className="mt-4 flex w-full items-start gap-3 rounded-lg border bg-background p-4 text-left transition-colors hover:border-primary" onClick={() => openMaps(googleMapsLink(selectedStop.address))}>
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><MapPin size={20} /></span>
              <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{addressText(selectedStop.address)}</span>{selectedStop.address.reference && <span className="mt-1.5 block break-words text-xs text-muted-foreground">Referência: {selectedStop.address.reference}</span>}<span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">Abrir no mapa <ArrowRight size={13} /></span></span>
            </button>

            <OrderAttentionBadges createdAt={selectedStop.created_at ?? null} note={selectedStop.note} items={selectedStop.items} className="mt-4" />

            {softDrinkItems(selectedStop.items).length > 0 && <div role="status" className="mt-4 border-l-4 border-warning bg-warning/10 p-3 text-warning"><b className="block">Tem refrigerante · não esqueça de levar</b><ul className="mt-1 text-sm">{softDrinkItems(selectedStop.items).map((item, index) => <li key={index}>{item.qty}× {item.name}</li>)}</ul></div>}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-lg bg-muted/60 p-3"><p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><PackageCheck size={14} /> Itens do pedido</p><ul className="mt-2 space-y-1 text-sm">{selectedStop.items.map((item, index) => <li key={index}><b>{item.qty}×</b> {item.name}</li>)}</ul></div>
              {selectedStop.total !== null && <div className="rounded-lg bg-muted/60 p-3"><p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><CircleDollarSign size={14} /> Pagamento</p><p className="mt-2 text-sm font-semibold">{selectedStop.payment_method} · {selectedStop.payment_status === 'Pendente' ? 'receber na entrega' : selectedStop.payment_status ?? 'informado'}</p><p className={`mt-2 text-xs font-bold ${selectedStop.due != null && selectedStop.due > 0 ? 'text-warning' : selectedStop.payment_status === 'Pago' ? 'text-success' : 'text-muted-foreground'}`}>Valor a receber</p><p className="mt-1 text-2xl font-black">{selectedStop.due == null ? '—' : brl(selectedStop.due)} <span className="text-xs font-normal text-muted-foreground">de {brl(selectedStop.total)}</span></p>{(selectedStop.change ?? 0) > 0 && <p className="mt-1 text-sm font-bold text-warning">Troco: {brl(selectedStop.change ?? 0)}</p>}</div>}
            </div>

            {selectedStop.phone && <div className="mt-3 grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => { window.location.href = `tel:+${selectedStop.phone.replace(/\D/g, '')}`; }}><Phone size={16} /> Ligar</Button><Button variant="outline" onClick={() => openMaps(whatsappLink(selectedStop.phone, ''))}><MessageCircle size={16} /> WhatsApp</Button></div>}

            <div className="mt-5 space-y-2">
              {progress.ready && route.courier_id && <Button size="lg" className="h-14 w-full rounded-lg text-base font-bold" disabled={busy} onClick={() => onStart(route.id)}><Navigation size={20} /> Iniciar rota</Button>}
              {!progress.ready && canFinishDelivery(selectedStop.status) && <>
                <Button size="lg" variant={selectedStop.arrived_at ? 'outline' : 'default'} className="h-14 w-full rounded-xl text-base font-bold" onClick={() => openMaps(googleMapsLink(selectedStop.address))}><Navigation size={18} /> Navegar até o cliente</Button>
                {onArrived && !selectedStop.arrived_at && <Button size="lg" variant="outline" className="h-14 w-full rounded-xl text-base font-bold" disabled={busy} onClick={() => onArrived(selectedStop.id)}><MapPin size={18} /> Confirmar chegada</Button>}
                {selectedStop.arrived_at && <p role="status" className="rounded-lg bg-success/10 p-3 text-center text-sm font-semibold text-success">Chegada registrada às {new Date(selectedStop.arrived_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
                <Button size="lg" className={`h-14 w-full rounded-xl text-base font-bold ${selectedStop.arrived_at ? 'bg-success text-white hover:bg-success/90' : ''}`} disabled={busy || finishingBusy || Boolean(finishing) || progress.waiting} onClick={() => confirmDelivery(selectedStop)}><Check size={20} /> Confirmar entrega</Button>
              </>}
              {onReceivePayment && (selectedStop.due ?? 0) > 0 && canFinishDelivery(selectedStop.status) && <Button size="lg" variant="outline" className="h-12 w-full rounded-lg" disabled={busy} onClick={() => void receivePayment(selectedStop)}><CircleDollarSign size={18} /> Registrar recebimento · {brl(selectedStop.due ?? 0)}</Button>}
              {progress.waiting && <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-xs text-warning"><Clock3 className="mt-0.5 shrink-0" size={15} /> A loja ainda está preparando um ou mais pedidos desta rota.</p>}
              {canFinishDelivery(selectedStop.status) && <Button variant="ghost" className="w-full text-muted-foreground" disabled={busy} onClick={() => setProblem({ delivery: selectedStop, text: selectedStop.problem ?? '' })}><AlertTriangle size={15} /> Não consegui entregar</Button>}
            </div>
          </div>}
        </article>

        <details open={operationsOpen} onToggle={event => setOperationsOpen(event.currentTarget.open)} className="group rounded-lg border bg-card p-4">
          <summary className="flex cursor-pointer list-none items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><MapIcon size={18} /></span><span className="min-w-0 flex-1"><b className="block text-sm">{showMarmitas ? 'Mapa e carga' : 'Mapa das entregas'}</b><span className="text-xs text-muted-foreground">Abra somente quando precisar usar.</span></span><ChevronDown size={17} className="transition-transform group-open:rotate-180" /></summary>
          {operationsOpen && <div className="mt-4 border-t pt-4"><CourierOperationsPanel courier deliveries={deliveries} routes={routes} couriers={couriers} marmitaProducts={marmitaProducts} onAssign={() => {}} /></div>}
        </details>
      </>}
    </>}

    {finishing && !receiptAnswer && (finishing.due ?? 0) > 0 && <DeliveryPaymentDialog courier orderId={finishing.order_id} onClose={() => setFinishing(null)} onResolved={answer => finishDelivery(answer)} />}
    {finishing && receiptAnswer && <div role="status" className="space-y-2 rounded-lg border bg-card p-4">
      <p className="text-sm">{finishingBusy ? 'Finalizando entrega…' : `A entrega #${finishing.number} ainda não foi concluída. Tente novamente sem repetir o recebimento.`}</p>
      {!finishingBusy && <Button disabled={busy} onClick={() => void finishDelivery(receiptAnswer)}>Tentar concluir entrega novamente</Button>}
    </div>}
    {problem && <div role="dialog" aria-modal="true" aria-label="Informar problema na entrega" className="fixed inset-0 z-50 grid place-items-end bg-background/80 p-0 backdrop-blur-sm sm:place-items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl border bg-card p-5 shadow-2xl sm:rounded-lg">
        <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-warning/10 text-warning"><AlertTriangle size={20} /></span><div className="min-w-0 flex-1"><h3 className="text-lg font-bold">O que aconteceu?</h3><p className="text-sm text-muted-foreground">Pedido #{problem.delivery.number} · {problem.delivery.customer}</p></div><Button size="icon" variant="ghost" aria-label="Fechar problema" onClick={() => setProblem(null)}><X size={18} /></Button></div>
        <div className="mt-4 flex flex-wrap gap-2">{['Cliente não localizado', 'Endereço incorreto', 'Cliente não respondeu', 'Problema com pagamento', 'Problema com veículo'].map(reason => <Button key={reason} size="sm" variant="outline" disabled={problemBusy} onClick={() => setProblem({ ...problem, text: reason })}>{reason}</Button>)}</div>
        <textarea aria-label="Descrever problema" className="field mt-4 min-h-28 w-full" placeholder="Ex.: cliente não atendeu, endereço não localizado…" value={problem.text} onChange={event => setProblem({ ...problem, text: event.target.value })} />
        <p className="mt-2 text-xs text-muted-foreground">A equipe verá o motivo. O pedido não será marcado como entregue.</p>
        <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" disabled={problemBusy} onClick={() => setProblem(null)}>Cancelar</Button><Button disabled={problemBusy || !problem.text.trim()} onClick={() => void saveProblem().catch(error => toast.error(error instanceof Error ? error.message : 'Não foi possível registrar o problema.'))}>{problemBusy ? 'Salvando…' : 'Enviar para a loja'}</Button></div>
      </div>
    </div>}
  </section>;
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="grid min-h-64 place-items-center rounded-lg border border-dashed bg-card p-8 text-center"><div><span className="mx-auto grid size-16 place-items-center rounded-full bg-primary/10 text-primary"><Navigation size={30} /></span><h3 className="mt-4 text-lg font-bold">{title}</h3><p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted-foreground">{description}</p></div></div>;
}
