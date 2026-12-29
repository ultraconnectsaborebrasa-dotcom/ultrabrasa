import { DELIVERY_LATE_MINUTES, isUrgentDelivery, prioritizeDeliveryAttention } from '@/lib/delivery-priority';
import { DeliveryUrgencyBadge, DeliveryUrgencyButton, type ToggleDeliveryUrgency } from './DeliveryUrgency';
import { deliveryZone } from '@/lib/eunapolis-delivery';
import { useDistrictCatalog } from '@/lib/delivery-district-cloud';
import { OrderContactInfo } from './OrderContactInfo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, Crosshair, LoaderCircle, MapPin, MoreHorizontal, Navigation, Package, Pencil, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { addressText, canFinishDelivery, canReceiveCourierAssignments, courierMarmitaStock, deliveryCoordinates, type Courier, type Delivery } from '@/lib/delivery';
import { formatCourierDistance, isCourierLocationStale, rankCourierLocations, type CourierLiveLocation } from '@/lib/courier-operations';
import { groupDeliveriesByDistrict, rankDispatchCouriers, type CourierLocationQuality } from '@/lib/delivery-dispatch';
import { estimateCourierDelivery, locateDeliveryOnMap } from '@/lib/delivery-route.functions';
import { courierMapColor, courierColorText } from '@/lib/courier-map-color';
import { OrderAttentionBadges } from './OrderAttentionBadges';

export function AvailableDeliveryPanel({ deliveries, rankingDeliveries = deliveries, couriers, locations, showMarmitas = true, paidClaims, baseAddress, selectedDeliveryId, selectedDeliveryIds, groupSelection = false, busy = false, onFocusDelivery, onSelectDeliveries, onLocated, onEditLocation, onEditAddress, onAssign, onDeliverUnassigned, onUrgency, readyFocus=0, lateMinutes=DELIVERY_LATE_MINUTES }: {
  readyFocus?: number;
  lateMinutes?: number | undefined;
  onUrgency?: ToggleDeliveryUrgency | undefined;
  deliveries: Delivery[];
  rankingDeliveries?: Delivery[];
  groupSelection?: boolean;
  couriers: Courier[];
  locations: CourierLiveLocation[];
  showMarmitas?: boolean;
  paidClaims?: ReadonlyMap<string, string>;
  baseAddress: string;
  selectedDeliveryId: string | null;
  selectedDeliveryIds?: string[];
  busy?: boolean;
  onFocusDelivery: (delivery: Delivery) => void;
  onSelectDeliveries?: (deliveries: Delivery[]) => void;
  onLocated: (delivery: Delivery, position: { latitude: number; longitude: number }) => void;
  onEditLocation?: (delivery: Delivery) => void;
  onEditAddress?: ((delivery:Delivery)=>void) | undefined;
  onAssign: (courierId: string, baseAddress: string, deliveryIds?: string[]) => void;
  onDeliverUnassigned?: ((deliveryId: string) => void) | undefined;
}) {
  const config=useDistrictCatalog();
  const panelRef=useRef<HTMLElement>(null);
  const listRef=useRef<HTMLDivElement>(null);
  const assignmentRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(readyFocus){panelRef.current?.focus({preventScroll:true});panelRef.current?.scrollIntoView?.({block:'start',behavior:'smooth'});}},[readyFocus]);
  const client = useQueryClient();
  const locate = useServerFn(locateDeliveryOnMap);
  const estimate = useServerFn(estimateCourierDelivery);
  const [estimateResults, setEstimateResults] = useState<{ deliveryId: string; values: Record<string, { distanceMeters?: number; durationSeconds?: number; error?: string }> } | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(6);
  const locating = useRef(false);
  const estimatingRef = useRef(false);
  const [locatingId, setLocatingId] = useState<string | null>(null);
  const filtered = prioritizeDeliveryAttention(deliveries).filter(delivery => `${delivery.number} ${delivery.customer} ${addressText(delivery.address)}`.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  const districts = useMemo(() => groupDeliveriesByDistrict(deliveries), [deliveries,config]);
  const selectedIds = selectedDeliveryIds ?? (selectedDeliveryId ? [selectedDeliveryId] : []);
  const selectedDeliveries = selectedIds.map(id => deliveries.find(delivery => delivery.id === id)).filter((delivery): delivery is Delivery => Boolean(delivery && delivery.status === 'Pronto para entrega' && !delivery.route_id && !delivery.courier_id));
  const selected = deliveries.find(delivery => delivery.id === selectedDeliveryId) ?? selectedDeliveries[0] ?? null;
  const selectionReady = selectedDeliveries.length > 0;
  const isGroup = groupSelection || selectedDeliveries.length > 1;
  // Reveal the assignment choices inside the independently scrolling list, not the entire page.
  useEffect(()=>{
    const list=listRef.current, choices=assignmentRef.current;
    if(!selectionReady||isGroup||!list||!choices)return;
    const listRect=list.getBoundingClientRect(), choiceRect=choices.getBoundingClientRect();
    if(choiceRect.bottom>listRect.bottom)list.scrollTop+=Math.min(choiceRect.bottom-listRect.bottom,choiceRect.top-listRect.top);
  },[selectedDeliveryId,selectionReady,isGroup]);
  const point = selectedDeliveries.length === 1 ? deliveryCoordinates(selectedDeliveries[0]!) : null;
  const ranked = point ? rankCourierLocations(point, locations) : [];
  const distanceByCourier = new Map(ranked.map(location => [location.courier_id, location.distanceMeters]));
  const estimates = estimateResults && selectedDeliveries.length === 1 && estimateResults.deliveryId === selectedDeliveries[0]?.id ? estimateResults.values : {};
  Object.entries(estimates).forEach(([courierId, value]) => { if (value.distanceMeters) distanceByCourier.set(courierId, value.distanceMeters); });
  const locationQuality = new Map<string, CourierLocationQuality>(couriers.map(courier => {
    const location = locations.find(item => item.courier_id === courier.id);
    return [courier.id, !location ? 'missing' : isCourierLocationStale(location.located_at) ? 'stale' : 'live'];
  }));
  const candidates = selectionReady ? rankDispatchCouriers(couriers, rankingDeliveries, selectedDeliveries, distanceByCourier, locationQuality) : [];
  const candidateByCourier = new Map(candidates.map(candidate => [candidate.courier.id, candidate]));
  const sortedCouriers = candidates.map(candidate => candidate.courier);
  const nearestId = selectedDeliveries.length === 1 ? candidates.find(candidate => locationQuality.get(candidate.courier.id) === 'live')?.courier.id ?? null : null;
  const recommendedId = isGroup ? candidates[0]?.courier.id ?? null : nearestId;
  const excludedCount = selectionReady ? couriers.filter(canReceiveCourierAssignments).length - candidates.length : 0;

  async function calculateEstimates() {
    if (selectedDeliveries.length !== 1 || estimatingRef.current) return;
    const selectedDelivery = selectedDeliveries[0]!;
    const courierIds = candidates.filter(candidate => locationQuality.get(candidate.courier.id) === 'live').slice(0, 5).map(candidate => candidate.courier.id);
    if (!courierIds.length) { toast.info('Nenhum motoboy recomendado está com GPS ao vivo.'); return; }
    estimatingRef.current = true;
    setEstimating(true);
    try {
      const values = await estimate({ data: { deliveryId: selectedDelivery.id, courierIds } });
      setEstimateResults({ deliveryId: selectedDelivery.id, values: Object.fromEntries(values.map(value => [value.courierId, value])) });
      if (values.every(value => value.error)) toast.error('O Google não conseguiu calcular os trajetos.');
      else toast.success('Distâncias e tempos reais atualizados para a recomendação.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível calcular os tempos reais.'); }
    finally { estimatingRef.current = false; setEstimating(false); }
  }

  async function chooseDelivery(delivery: Delivery) {
    if (busy || locating.current) return;
    if (selectedIds.includes(delivery.id) && onSelectDeliveries) { onSelectDeliveries(selectedDeliveries.filter(d=>d.id!==delivery.id)); return; }
    if (onSelectDeliveries && selectedDeliveries.length > 0 && delivery.status==='Pronto para entrega' && !delivery.route_id && !delivery.courier_id) { onSelectDeliveries([...selectedDeliveries,delivery]); return; }
    if (deliveryCoordinates(delivery)) { onFocusDelivery(delivery); return; }
    locating.current = true;
    setLocatingId(delivery.id);
    try {
      const position = await locate({ data: { deliveryId: delivery.id } });
      onLocated(delivery, position);
      onFocusDelivery({ ...delivery, address: { ...delivery.address, latitude: String(position.latitude), longitude: String(position.longitude) } });
      await client.invalidateQueries({ queryKey: ['delivery-board'] });
      toast.success(`Endereço do pedido #${delivery.number} localizado e salvo.`);
    } catch (error) {
      onFocusDelivery(delivery);
      toast.error(error instanceof Error ? error.message : 'Não foi possível localizar este endereço. Você ainda pode designar a entrega sem o mapa.');
    } finally {
      locating.current = false;
      setLocatingId(null);
    }
  }

  function chooseGroup(group: { deliveries: Delivery[] }) {
    if (busy || locating.current) return;
    const alreadySelected = group.deliveries.every(delivery => selectedIds.includes(delivery.id));
    if (onSelectDeliveries) onSelectDeliveries(alreadySelected ? selectedDeliveries.filter(d=>!group.deliveries.some(item=>item.id===d.id)) : [...selectedDeliveries, ...group.deliveries.filter(d=>!selectedIds.includes(d.id))]);
    else if (group.deliveries[0]) onFocusDelivery(group.deliveries[0]);
  }

  function assign(courierId: string) {
    if (!busy && baseAddress && selectedDeliveries.length) onAssign(courierId, baseAddress, selectedDeliveries.map(delivery => delivery.id));
  }


  const actionClass = 'h-7 gap-1 px-1.5 text-[11px] [&_svg]:size-3';
  const visible = filtered.slice(0, limit);
  // A selection originating in the map must remain accessible even beyond the current page/search.
  if (!isGroup && selectionReady && selected && !visible.some(delivery => delivery.id === selected.id)) visible.push(selected);

  function assignmentChoices() {
    return <div ref={isGroup?undefined:assignmentRef} className="space-y-1.5 border-t border-primary/25 bg-primary/5 p-1.5" aria-label={isGroup ? 'Designar grupo' : 'Designar pedido selecionado'}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="flex items-center gap-1 text-xs font-semibold"><Navigation size={13} className="text-primary"/>{isGroup ? `${selectedDeliveries.length} entregas selecionadas` : 'Motoboys recomendados'}</h4>
        {isGroup ? <Button size="sm" variant="ghost" className={actionClass} disabled={busy} onClick={() => onSelectDeliveries?.([])}><X/>Limpar</Button> : <Button size="sm" variant="outline" className={actionClass} disabled={busy || estimating || !candidates.some(candidate => locationQuality.get(candidate.courier.id) === 'live')} onClick={() => void calculateEstimates()}>{estimating ? <LoaderCircle className="animate-spin"/> : <Navigation/>}{estimating ? 'Calculando…' : 'Calcular tempo real'}</Button>}
      </div>
      {isGroup && <p className="break-words text-[11px] text-muted-foreground">{selectedDeliveries.map(delivery => `#${delivery.number}`).join(' · ')}</p>}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,130px),1fr))] gap-1">
        {sortedCouriers.map(driver => {
          const quality = locationQuality.get(driver.id);
          const distance = distanceByCourier.get(driver.id);
          const recommended = driver.id === recommendedId;
          const candidate = candidateByCourier.get(driver.id);
          const realEstimate = estimates[driver.id];
          const color = courierMapColor(driver.id,driver.map_color);
          const label = isGroup ? recommended ? `Designar ${selectedDeliveries.length} entregas para ${driver.name}` : `Designar grupo para ${driver.name}` : `Designar ${driver.name}`;
          return <article key={driver.id} className="min-w-0">
            <button type="button" aria-label={label} disabled={busy || !baseAddress} onClick={() => assign(driver.id)} className={`flex h-full w-full flex-col gap-0.5 rounded-md border bg-card p-1.5 text-left text-xs focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${recommended ? 'ring-1 ring-success' : 'hover:bg-accent'}`} style={{borderLeftColor:color,borderLeftWidth:3}}>
              <span className="flex min-w-0 items-center gap-1"><span className="grid size-5 shrink-0 place-items-center rounded text-[11px] font-bold text-[#101316]" style={{backgroundColor:color,color:courierColorText(color)}}>{driver.name.trim().charAt(0).toUpperCase()}</span><b className="min-w-0 [overflow-wrap:anywhere]">{driver.name}</b></span>
              {recommended && <span className="text-[10px] font-semibold text-success">{isGroup ? 'Melhor encaixe' : 'Recomendado'}</span>}
              <span className="break-words text-[11px] text-muted-foreground">{candidate?.pending ?? 0} pendente(s){showMarmitas ? ` · ${courierMarmitaStock(driver, rankingDeliveries).available ?? 0} livres` : ''}{candidate?.fitsExistingRoute ? ' · encaixa na rota' : ''}</span>
              <span className={`break-words text-[10px] ${quality === 'live' ? 'text-success' : 'text-muted-foreground'}`}>{distance !== undefined && `${formatCourierDistance(distance)} · `}{realEstimate?.durationSeconds ? `${Math.ceil(realEstimate.durationSeconds / 60)} min por vias` : quality === 'live' ? distance === undefined ? 'GPS ao vivo' : 'linha reta · GPS ao vivo' : quality === 'stale' ? 'GPS desatualizado' : 'Sem GPS: distância não calculada'}</span>
              {realEstimate?.error && <span className="break-words text-[10px] text-warning">{realEstimate.error}</span>}
            </button>
          </article>;
        })}
      </div>
      {!sortedCouriers.length && <p role="status" className="text-xs text-warning">Nenhum motoboy com ponto aberto disponível para esta seleção.</p>}
      {excludedCount > 0 && sortedCouriers.length > 0 && <p className="text-[11px] text-muted-foreground">{excludedCount} entregador(es) não recomendado(s) para esta seleção.</p>}
      {!baseAddress && <p className="text-xs text-warning">Configure a base para designar.</p>}
    </div>;
  }

  return <section ref={panelRef} tabIndex={-1} className="scroll-mt-3 min-w-0 space-y-1.5 rounded-xl border bg-card p-2" aria-label="Saídas atuais e designação por proximidade">
    <h3 className="flex items-center gap-1.5 text-sm font-bold"><Package size={15} className="text-primary"/>Pedidos prontos <span className="ml-auto rounded bg-primary/10 px-1.5 text-xs tabular-nums text-primary">{deliveries.length}</span></h3>
    {districts.length>0 && <div className="min-w-0">
      <p className="mb-1 text-[11px] font-semibold text-muted-foreground">Agrupar por distrito e bairro</p>
      <div role="region" aria-label="Selecionar distritos e bairros" tabIndex={0} className="flex min-w-0 gap-1 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {districts.map(district => <div key={district.id} className="flex shrink-0 items-center gap-1 rounded-md border p-1">
          <button type="button" aria-pressed={district.deliveries.every(d=>selectedIds.includes(d.id))} aria-label={`${district.name} · Selecionar distrito`} onClick={()=>chooseGroup(district)} disabled={busy||Boolean(locatingId)} className={`min-h-8 rounded px-2 text-xs font-semibold whitespace-nowrap ${district.deliveries.every(d=>selectedIds.includes(d.id))?'bg-primary text-primary-foreground':'bg-muted'}`}>{district.name} · {district.deliveries.length}</button>
          {district.neighborhoods.map(group=><button type="button" key={group.id} aria-pressed={group.deliveries.every(d=>selectedIds.includes(d.id))} aria-label={`${group.name} · Selecionar grupo`} disabled={busy||Boolean(locatingId)} onClick={()=>chooseGroup(group)} className={`min-h-8 rounded border px-2 text-xs whitespace-nowrap ${group.deliveries.every(d=>selectedIds.includes(d.id))?'border-primary bg-primary text-primary-foreground':'bg-background hover:border-primary'}`}>{group.name} · {group.deliveries.length}</button>)}
        </div>)}
      </div>
    </div>}
    {isGroup && selectionReady && <div className="rounded-md border border-primary/30">{assignmentChoices()}</div>}
    {selected && !selectionReady && <p className="text-xs text-primary">Entrega já na rua. Não será designada novamente.</p>}
    <label className="relative block"><Search size={13} className="absolute left-2 top-2 text-muted-foreground"/><input aria-label="Buscar saída atual" className="field h-7 min-h-0 py-1 pl-7 text-xs" placeholder="Número, cliente ou endereço" value={query} onChange={event => {setQuery(event.target.value);setLimit(6);}}/></label>
    {!deliveries.length ? <p className="rounded-md border border-dashed p-2 text-center text-xs text-muted-foreground">Nenhuma entrega aguardando designação.</p> : <div ref={listRef} role="region" aria-label="Lista de pedidos prontos" tabIndex={0} className="grid max-h-[min(42dvh,360px)] content-start gap-1.5 overflow-y-auto pr-1 [scrollbar-gutter:stable] [scrollbar-width:thin] [scrollbar-color:var(--primary)_var(--muted)]">
      {visible.map(delivery => {
        const selectedCard = selectedIds.includes(delivery.id);
        const hasPoint = Boolean(deliveryCoordinates(delivery));
        const loading = locatingId === delivery.id;
        const ready = !delivery.route_id && !delivery.courier_id && delivery.status === 'Pronto para entrega';
        return <article key={delivery.id} className={`min-w-0 rounded-md border bg-card ${isUrgentDelivery(delivery) ? (selectedCard?'border-red-500 ring-2 ring-primary':'border-red-500 ring-1 ring-red-500/40') : selectedCard ? 'border-primary' : 'hover:border-primary/50'}`}>
          <button type="button" aria-pressed={selectedCard} disabled={busy || Boolean(locatingId)} onClick={() => void chooseDelivery(delivery)} className="flex w-full items-start gap-1.5 p-1.5 text-left">
            <span className={`grid size-6 shrink-0 place-items-center rounded ${selectedCard ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary'}`}>{loading ? <LoaderCircle size={14} className="animate-spin"/> : selectedCard ? <Check size={14}/> : <MapPin size={14}/>}</span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5"><b className="break-words text-xs leading-tight">#{delivery.number} · {delivery.customer}</b><DeliveryUrgencyBadge delivery={delivery}/></span>
              <span className="block break-words text-xs leading-snug">{[delivery.address.street,delivery.address.number,delivery.address.neighborhood].filter(Boolean).join(' · ')}</span>
              <span className="flex flex-wrap gap-x-2 text-[10px]"><span className="font-semibold text-primary">{deliveryZone(delivery.address)?.name ?? 'Distrito a confirmar'}</span><span className={hasPoint ? 'text-success' : 'text-muted-foreground'}>{loading ? 'Localizando…' : hasPoint ? 'No mapa' : 'Sem ponto no mapa'}</span></span>
              <OrderAttentionBadges compact showMarmitaCount={showMarmitas} createdAt={delivery.created_at ?? null} note={delivery.note} items={delivery.items} lateMinutes={lateMinutes} className="mt-0.5 gap-1 [&>span]:px-1 [&>span]:py-0.5 [&>span]:text-[11px] [&_svg]:size-3"/>
            </span>
          </button>
          <div className="flex flex-wrap items-center gap-1 px-1.5 pb-1">
            <details className="min-w-0 flex-1"><summary className="flex cursor-pointer list-none items-center justify-end gap-1 text-xs text-muted-foreground"><MoreHorizontal size={16}/>Detalhes · #{delivery.number}</summary>
            <div className="mt-1 flex flex-wrap items-start gap-1 border-t pt-1">
            <DeliveryUrgencyButton delivery={delivery} busy={busy} onToggle={onUrgency}/>
            <OrderContactInfo compact phone={delivery.phone} claimedAt={paidClaims?.get(delivery.order_id)}/>
            {ready && onEditAddress && <Button size="sm" variant="outline" className={actionClass} disabled={busy || Boolean(locatingId)} onClick={() => onEditAddress(delivery)}><Pencil/>Editar endereço</Button>}
            {ready && onEditLocation && <Button size="sm" variant="outline" className={actionClass} disabled={busy || Boolean(locatingId)} aria-label={selectedCard ? 'Corrigir ponto no mapa' : 'Marcar no mapa'} onClick={() => onEditLocation(delivery)}><Crosshair/>Marcar no mapa</Button>}
            {onDeliverUnassigned && !delivery.route_id && !delivery.courier_id && canFinishDelivery(delivery.status) && <Button size="sm" variant="outline" className={actionClass} disabled={busy} aria-label={`Marcar entrega #${delivery.number} como entregue`} onClick={() => onDeliverUnassigned(delivery.id)}><Check/>Entregue sem motoboy</Button>}
            </div><p className="break-words text-xs">{addressText(delivery.address)}</p>{delivery.address.reference && <p className="break-words text-xs">Referência: {delivery.address.reference}</p>}<OrderAttentionBadges note={delivery.note} items={delivery.items}/></details>
          </div>
          {selectedCard && !isGroup && selectionReady && assignmentChoices()}
        </article>;
      })}
    </div>}
    {filtered.length > limit && <Button variant="ghost" size="sm" className={actionClass} onClick={() => setLimit(current => current + 6)}>Mostrar mais saídas · restam {filtered.length-limit}</Button>}
    {!filtered.length && deliveries.length > 0 && <p className="text-xs text-muted-foreground">Nenhuma entrega encontrada nesta busca.</p>}
    <p className="text-[10px] text-muted-foreground">Google: consulta ao selecionar endereço sem ponto ou calcular tempo real. Grupos e marcação manual não consultam.</p>
  </section>;
}
