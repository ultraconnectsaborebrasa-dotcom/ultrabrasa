import { deliveryZone } from '@/lib/eunapolis-delivery';
import { useDistrictCatalog } from '@/lib/delivery-district-cloud';
import { OrderContactInfo } from './OrderContactInfo';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, Check, Crosshair, Layers3, LoaderCircle, MapPin, Navigation, Package, Pencil, Search, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { addressText, canFinishDelivery, canReceiveCourierAssignments, deliveryCoordinates, deliveryMarmitaQuantity, type Courier, type Delivery } from '@/lib/delivery';
import { formatCourierDistance, isCourierLocationStale, rankCourierLocations, type CourierLiveLocation } from '@/lib/courier-operations';
import { groupDeliveriesByDistrict, rankDispatchCouriers, type CourierLocationQuality } from '@/lib/delivery-dispatch';
import { estimateCourierDelivery, locateDeliveryOnMap } from '@/lib/delivery-route.functions';
import { OrderAttentionBadges } from './OrderAttentionBadges';

export function AvailableDeliveryPanel({ deliveries, couriers, locations, showMarmitas = true, paidClaims, baseAddress, selectedDeliveryId, selectedDeliveryIds, busy = false, onFocusDelivery, onSelectDeliveries, onLocated, onEditLocation, onEditAddress, onAssign, onDeliverUnassigned }: {
  deliveries: Delivery[];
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
  const client = useQueryClient();
  const locate = useServerFn(locateDeliveryOnMap);
  const estimate = useServerFn(estimateCourierDelivery);
  const [estimateResults, setEstimateResults] = useState<{ deliveryId: string; values: Record<string, { distanceMeters?: number; durationSeconds?: number; error?: string }> } | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(6);
  const [locatingId, setLocatingId] = useState<string | null>(null);
  const filtered = deliveries.filter(delivery => `${delivery.number} ${delivery.customer} ${addressText(delivery.address)}`.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR')));
  const districts = useMemo(() => groupDeliveriesByDistrict(deliveries), [deliveries,config]);
  const selectedIds = selectedDeliveryIds ?? (selectedDeliveryId ? [selectedDeliveryId] : []);
  const selectedDeliveries = selectedIds.map(id => deliveries.find(delivery => delivery.id === id)).filter((delivery): delivery is Delivery => Boolean(delivery && delivery.status === 'Pronto para entrega' && !delivery.route_id));
  const selected = deliveries.find(delivery => delivery.id === selectedDeliveryId) ?? selectedDeliveries[0] ?? null;
  const selectionReady = selectedDeliveries.length > 0;
  const hasAvailableDeliveries = deliveries.some(delivery => delivery.status === 'Pronto para entrega');
  const point = selectedDeliveries.length === 1 ? deliveryCoordinates(selectedDeliveries[0]!) : null;
  const ranked = point ? rankCourierLocations(point, locations) : [];
  const distanceByCourier = new Map(ranked.map(location => [location.courier_id, location.distanceMeters]));
  const estimates = estimateResults && selectedDeliveries.length === 1 && estimateResults.deliveryId === selectedDeliveries[0]?.id ? estimateResults.values : {};
  Object.entries(estimates).forEach(([courierId, value]) => { if (value.distanceMeters) distanceByCourier.set(courierId, value.distanceMeters); });
  const locationQuality = new Map<string, CourierLocationQuality>(couriers.map(courier => {
    const location = locations.find(item => item.courier_id === courier.id);
    return [courier.id, !location ? 'missing' : isCourierLocationStale(location.located_at) ? 'stale' : 'live'];
  }));
  const candidates = selectionReady ? rankDispatchCouriers(couriers, deliveries, selectedDeliveries, distanceByCourier, locationQuality) : [];
  const candidateByCourier = new Map(candidates.map(candidate => [candidate.courier.id, candidate]));
  const sortedCouriers = candidates.map(candidate => candidate.courier);
  const nearestId = selectedDeliveries.length === 1 ? candidates.find(candidate => locationQuality.get(candidate.courier.id) === 'live')?.courier.id ?? null : null;
  const recommendedId = selectedDeliveries.length > 1 ? candidates[0]?.courier.id ?? null : nearestId;
  const excludedCount = selectionReady ? couriers.filter(canReceiveCourierAssignments).length - candidates.length : 0;

  async function calculateEstimates() {
    if (selectedDeliveries.length !== 1) return;
    const selectedDelivery = selectedDeliveries[0]!;
    const courierIds = candidates.filter(candidate => locationQuality.get(candidate.courier.id) === 'live').slice(0, 5).map(candidate => candidate.courier.id);
    if (!courierIds.length) { toast.info('Nenhum motoboy recomendado está com GPS ao vivo.'); return; }
    setEstimating(true);
    try {
      const values = await estimate({ data: { deliveryId: selectedDelivery.id, courierIds } });
      setEstimateResults({ deliveryId: selectedDelivery.id, values: Object.fromEntries(values.map(value => [value.courierId, value])) });
      if (values.every(value => value.error)) toast.error('O Google não conseguiu calcular os trajetos.');
      else toast.success('Distâncias e tempos reais atualizados para a recomendação.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível calcular os tempos reais.'); }
    finally { setEstimating(false); }
  }

  async function chooseDelivery(delivery: Delivery) {
    onSelectDeliveries?.([]);
    if (deliveryCoordinates(delivery)) { onFocusDelivery(delivery); return; }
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
      setLocatingId(null);
    }
  }

  function chooseGroup(group: { deliveries: Delivery[] }) {
    const alreadySelected = group.deliveries.length === selectedDeliveries.length && group.deliveries.every(delivery => selectedIds.includes(delivery.id));
    if (alreadySelected) { onSelectDeliveries?.([]); return; }
    if (onSelectDeliveries) onSelectDeliveries(group.deliveries);
    else if (group.deliveries[0]) onFocusDelivery(group.deliveries[0]);
  }

  function assign(courierId: string) {
    onAssign(courierId, baseAddress, selectedDeliveries.map(delivery => delivery.id));
  }

  return <section className="space-y-2 rounded-xl border bg-card p-2.5" aria-label="Saídas atuais e designação por proximidade">
    <h3 className="flex items-center gap-2 text-sm font-bold"><Package size={16} className="text-primary"/>Pedidos prontos <span className="ml-auto rounded-md bg-primary/10 px-2 py-0.5 text-sm tabular-nums text-primary">{deliveries.length}</span></h3>
    <details className="rounded-lg border p-2"><summary className="cursor-pointer text-xs font-semibold">Agrupar por distrito e bairro</summary>
    {hasAvailableDeliveries && (!selected || selectionReady) ? <div className="grid gap-2">
      <Step number={1} title="Escolha saída, bairro ou distrito" active={!selectionReady} done={selectionReady} />
      <Step number={2} title="Compare os motoboys" active={selectionReady} done={Boolean(recommendedId)} />
      <Step number={3} title="Revise e designe" active={selectionReady} />
    </div> : <p className="rounded-lg bg-primary/10 p-3 text-sm text-primary"><b>{selected && !selectionReady ? 'Entrega já na rua.' : 'Saídas em andamento.'}</b> Toque em um endereço para localizar no mapa; entregas na rua não serão designadas novamente.</p>}

    {districts.length > 0 && <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="flex items-center gap-2 font-semibold"><Layers3 size={17} className="text-primary" />Distritos e bairros próximos</h3><p className="text-xs text-muted-foreground">Selecione o distrito inteiro ou somente um bairro para designar em conjunto.</p></div>{selectedDeliveries.length > 1 && <Button size="sm" variant="ghost" onClick={() => onSelectDeliveries?.([])}><X size={14} />Limpar seleção</Button>}</div>
      <div className="grid gap-2">{districts.map(district => {
        const districtActive = district.deliveries.length === selectedDeliveries.length && district.deliveries.every(delivery => selectedIds.includes(delivery.id));
        return <section key={district.id} aria-label={district.name} className={`rounded-xl border p-3 transition-colors ${districtActive ? 'border-primary bg-primary/10' : 'bg-card'}`}>
          <button type="button" aria-pressed={districtActive} aria-label={`${district.name} · Selecionar distrito`} onClick={() => chooseGroup(district)} className="flex w-full items-center justify-between gap-3 text-left">
            <span><b className="block">{district.name}</b><span className="mt-0.5 block text-xs text-muted-foreground">{district.neighborhoods.length} {district.neighborhoods.length === 1 ? 'bairro' : 'bairros'} com entregas · {districtActive ? 'Distrito selecionado' : 'Selecionar distrito'}</span></span>
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{district.deliveries.length}</span>
          </button>
          <div className="mt-3 flex flex-wrap gap-2">{district.neighborhoods.map(group => {
            const active = group.deliveries.length === selectedDeliveries.length && group.deliveries.every(delivery => selectedIds.includes(delivery.id));
            return <button type="button" key={group.id} aria-pressed={active} aria-label={`${group.name} · Selecionar grupo`} onClick={() => chooseGroup(group)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:border-primary'}`}>{group.name} · {group.deliveries.length}</button>;
          })}</div>
        </section>;
      })}</div>
    </div>}

    </details>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <span className="text-xs font-medium text-muted-foreground">Entregas para designar</span>
      <label className="relative block w-full"><Search size={15} className="absolute left-3 top-3 text-muted-foreground" /><input aria-label="Buscar saída atual" className="field pl-9" placeholder="Número, cliente ou endereço" value={query} onChange={event => { setQuery(event.target.value); setLimit(6); }} /></label>
    </div>

    {!deliveries.length ? <p className="rounded-lg border border-dashed bg-background/50 p-4 text-center text-sm text-muted-foreground">Nenhuma entrega aguardando designação.</p> : <div role="region" aria-label="Lista de pedidos prontos" tabIndex={0} className="grid max-h-[min(42dvh,360px)] content-start gap-2 overflow-y-auto pr-1 [scrollbar-gutter:stable] [scrollbar-width:thin] [scrollbar-color:var(--primary)_var(--muted)]">
      {filtered.slice(0, limit).map(delivery => {
        const selectedCard = selectedIds.includes(delivery.id);
        const hasPoint = Boolean(deliveryCoordinates(delivery));
        const loading = locatingId === delivery.id;
        return <article key={delivery.id} className={`rounded-xl border bg-card transition-all duration-200 hover:border-primary ${selectedCard ? 'border-primary shadow-glow ring-1 ring-primary' : ''}`}>
          <button type="button" aria-pressed={selectedCard} disabled={Boolean(locatingId)} onClick={() => void chooseDelivery(delivery)} className="group flex w-full items-start gap-2 rounded-t-xl p-2.5 text-left">
            <span className={`grid size-7 shrink-0 place-items-center rounded-md ${selectedCard ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary'}`}>{loading ? <LoaderCircle size={18} className="animate-spin" /> : <MapPin size={18} />}</span>
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><b className="break-words text-sm leading-tight">#{delivery.number} · {delivery.customer}</b><span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px]">{showMarmitas && deliveryMarmitaQuantity(delivery) > 0 ? `${deliveryMarmitaQuantity(delivery)} marmita(s) · ` : ''}{delivery.status === 'Em rota' ? 'Na rua' : 'Pronta'}</span></span><OrderAttentionBadges createdAt={delivery.created_at ?? null} note={delivery.note} items={delivery.items} className="mt-1.5 gap-1 [&>span]:gap-1.5 [&>span]:px-2 [&>span]:py-1 [&>span]:text-xs [&_svg]:size-3.5 [&_span.font-semibold]:mt-0.5 [&_span.font-semibold]:leading-snug [&_span.uppercase]:text-[10px]"/><span className="mt-1.5 block break-words text-xs leading-snug text-foreground">{addressText(delivery.address)}</span><span className="mt-1 inline-flex rounded-md border border-primary/25 bg-primary/5 px-1.5 py-0.5 text-[11px] font-semibold text-primary">{deliveryZone(delivery.address)?.name??"Distrito a confirmar"}</span><span className={`ml-2 mt-1 inline-flex items-center gap-1 text-[10px] font-medium ${hasPoint ? 'text-success' : 'text-primary'}`}>{loading ? 'Localizando endereço…' : hasPoint ? <><Check size={13} />No mapa · toque para destacar</> : <><Crosshair size={13} />Toque para localizar</>}</span></span>
          </button>
          <div className="flex flex-wrap items-start gap-1.5 border-t bg-background/30 px-2.5 py-2">
            <OrderContactInfo compact phone={delivery.phone} claimedAt={paidClaims?.get(delivery.order_id)}/>
            {!selectedCard&&!delivery.route_id&&delivery.status==='Pronto para entrega'&&<Button className="ml-auto h-8 px-2.5 text-xs" size="sm" disabled={busy||Boolean(locatingId)} onClick={()=>{onFocusDelivery(delivery);}}>Designar<ArrowRight size={13}/></Button>}
            {!delivery.route_id&&delivery.status==='Pronto para entrega'&&<div className="flex flex-wrap gap-1.5">{onEditAddress&&<Button className="h-8 px-2 text-[11px]" size="sm" variant="outline" onClick={()=>onEditAddress(delivery)}><Pencil size={12}/>Editar endereço</Button>}{onEditLocation&&<Button className="h-8 px-2 text-[11px]" size="sm" variant="outline" onClick={()=>onEditLocation(delivery)}><Crosshair size={12}/>Marcar no mapa</Button>}</div>}
          </div>
          {onDeliverUnassigned && !delivery.route_id && !delivery.courier_id && canFinishDelivery(delivery.status) && <div className="flex justify-end border-t px-2 py-1"><Button size="sm" variant="outline" className="h-7 gap-1 rounded-full px-2.5 text-[11px] font-semibold" disabled={busy} aria-label={`Marcar entrega #${delivery.number} como entregue`} onClick={() => onDeliverUnassigned(delivery.id)}><Check size={12} />Entregue sem motoboy</Button></div>}
        </article>;
      })}
    </div>}
    {filtered.length > limit && <Button variant="ghost" size="sm" onClick={() => setLimit(current => current + 6)}>Mostrar mais saídas · restam {filtered.length - limit}</Button>}
    {!filtered.length && deliveries.length > 0 && <p className="text-sm text-muted-foreground">Nenhuma entrega encontrada nesta busca.</p>}

    {selectionReady && selected && <div className="space-y-4 rounded-xl border border-primary/40 bg-card p-4 pdv-item-enter">
      <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">#{selected.number}</span><div className="min-w-0 flex-1"><h3 className="font-bold">{selectedDeliveries.length > 1 ? `${selectedDeliveries.length} entregas selecionadas` : selected.customer}</h3><p className="text-sm text-muted-foreground">{selectedDeliveries.length > 1 ? selectedDeliveries.map(delivery => `#${delivery.number}`).join(' · ') : addressText(selected.address)}</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{selectedDeliveries.length > 1 ? 'Grupo' : 'Selecionada'}</span></div>
      {selectedDeliveries.length === 1 && onEditLocation && <Button size="sm" variant="outline" onClick={() => onEditLocation(selectedDeliveries[0]!)}><Pencil size={14} />Corrigir ponto no mapa</Button>}
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h4 className="flex items-center gap-2 font-semibold"><Navigation size={17} className="text-primary" />Motoboys recomendados</h4><p className="mt-1 text-xs text-muted-foreground">{showMarmitas ? (selectedDeliveries.length > 1 ? 'Considera estoque para o grupo, disponibilidade e encaixe na rota.' : 'Combina GPS, estoque compatível e entregas pendentes.') : 'Entregadores em turno e entregas pendentes'}</p></div>{selectedDeliveries.length === 1 && <Button size="sm" variant="outline" disabled={estimating || !candidates.some(candidate => locationQuality.get(candidate.courier.id) === 'live')} onClick={() => void calculateEstimates()}>{estimating ? <LoaderCircle size={14} className="animate-spin" /> : <Navigation size={14} />}{estimating ? 'Calculando…' : 'Calcular tempo real'}</Button>}</div>
      {selectedDeliveries.length > 1 && sortedCouriers[0] && <Button className="w-full" disabled={!baseAddress} onClick={() => assign(sortedCouriers[0]!.id)}><Navigation size={16} />Designar {selectedDeliveries.length} entregas para {sortedCouriers[0]!.name}<ArrowRight size={15} /></Button>}
      <div className="grid gap-2">{sortedCouriers.map(driver => {
        const location = locations.find(item => item.courier_id === driver.id);
        const stale = location ? isCourierLocationStale(location.located_at) : false;
        const distance = distanceByCourier.get(driver.id);
        const recommended = driver.id === recommendedId;
        const candidate = candidateByCourier.get(driver.id);
        const realEstimate = estimates[driver.id];
        return <article key={driver.id} className={`rounded-xl border p-3 transition-all duration-300 ${recommended ? 'border-success bg-success/5 shadow-glow' : 'bg-background'}`}>
          <div className="flex items-center gap-2"><UserRound size={17} className={recommended ? 'text-success' : 'text-primary'} /><b>{driver.name}</b>{recommended && <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">{selectedDeliveries.length > 1 ? 'Melhor encaixe' : 'Recomendado'}</span>}</div>
          <p className="my-2 text-sm">{location ? <><b>{distance === undefined ? '—' : formatCourierDistance(distance)}{realEstimate?.durationSeconds ? ` · ${Math.ceil(realEstimate.durationSeconds / 60)} min` : ''}</b><span className={`ml-2 text-xs ${stale ? 'text-warning' : 'text-success'}`}>{realEstimate?.durationSeconds ? 'por vias' : stale ? 'GPS desatualizado' : selectedDeliveries.length > 1 ? 'GPS ao vivo' : 'linha reta · GPS ao vivo'}</span>{realEstimate?.error && <span className="block text-xs text-warning">{realEstimate.error}</span>}</> : <span className="text-xs text-muted-foreground">Sem GPS: distância não calculada</span>}</p>
          <p className="mb-2 text-xs text-muted-foreground">{showMarmitas ? `${driver.available_quantity ?? 0} marmita(s) livres · ` : ''}{candidate?.pending ?? 0} pendente(s){candidate?.fitsExistingRoute ? ' · encaixa na rota atual' : ''}</p>
          <Button size="sm" variant={selectedDeliveries.length > 1 && recommended ? 'outline' : 'default'} className="w-full" disabled={!baseAddress} onClick={() => assign(driver.id)}>{selectedDeliveries.length > 1 ? `Designar grupo para ${driver.name}` : `Designar ${driver.name}`}<ArrowRight size={14} /></Button>
        </article>;
      })}</div>
      {!sortedCouriers.length && <p role="status" className="rounded-lg bg-warning/10 p-3 text-sm text-warning">Nenhum motoboy com ponto aberto disponível para {selectedDeliveries.length > 1 ? 'esta seleção' : 'esta entrega'}.</p>}
      {excludedCount > 0 && sortedCouriers.length > 0 && <p className="text-xs text-muted-foreground">{excludedCount} entregador(es) não recomendado(s) para esta seleção.</p>}
    </div>}
    <p className="text-xs text-muted-foreground">A localização automática é consultada somente ao tocar em uma saída. Selecionar bairro e corrigir o ponto manualmente não faz consultas pagas ao Google.</p>
  </section>;
}

function Step({ number, title, active, done = false }: { number: number; title: string; active: boolean; done?: boolean }) {
  return <div className={`flex items-center gap-2 rounded-lg border p-2 text-xs transition-colors ${active ? 'border-primary bg-primary/10' : 'bg-muted/50'}`}><span className={`grid size-6 shrink-0 place-items-center rounded-full font-bold ${done ? 'bg-success text-primary-foreground' : active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{done ? <Check size={13} /> : number}</span><b>{title}</b></div>;
}
