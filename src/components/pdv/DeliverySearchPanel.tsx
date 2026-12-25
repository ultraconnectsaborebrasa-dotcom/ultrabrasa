import { getRouteApi } from '@tanstack/react-router';
import { Search, Truck } from 'lucide-react';
import { useState } from 'react';
import { addressText, type Courier, type Delivery } from '@/lib/delivery';
import { matchesDeliverySearch } from '@/lib/delivery-search';
import { Button } from '@/components/ui/button';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { OrderContactInfo } from './OrderContactInfo';

const route = getRouteApi('/');
export function DeliverySearchPanel({ deliveries, couriers }: { deliveries: Delivery[]; couriers: Courier[] }) {
  const { deliverySearch = '' } = route.useSearch();
  const navigate = route.useNavigate();
  const [limit, setLimit] = useState(20);
  const results = deliveries.filter(delivery => matchesDeliverySearch(delivery, deliverySearch, couriers.find(courier => courier.id === delivery.courier_id)?.name));
  return <section aria-label="Consulta de entregas" className="space-y-3 rounded-xl border-2 border-primary/40 bg-card p-4">
    <h3 className="flex items-center gap-2 text-lg font-bold"><Search size={20} className="text-primary" />Buscar uma entrega</h3>
    <p className="text-sm text-muted-foreground">Pesquise pelo nome, endereço, telefone ou número do pedido. Inclui entregas em andamento e concluídas, de qualquer dia disponível.</p>
    <input aria-label="Pesquisar entrega" className="field" placeholder="Nome, endereço, WhatsApp ou número do pedido" value={deliverySearch} onChange={event => { setLimit(20); const value = event.target.value; void navigate({ search: previous => { const next = { ...previous }; if (value) next.deliverySearch = value; else delete next.deliverySearch; return next; }, replace: true, resetScroll: false }); }} />
    {deliverySearch.trim() && <>
      <p role="status" className="text-sm font-semibold">{results.length} {results.length === 1 ? 'entrega encontrada' : 'entregas encontradas'}</p>
      <div className="grid gap-3 md:grid-cols-2">{results.slice(0, limit).map(delivery => {
        const courier = couriers.find(person => person.id === delivery.courier_id);
        return <article aria-label={`Resultado da entrega ${delivery.number}`} key={delivery.id} className="space-y-2 rounded-lg border bg-background p-4">
          <h4 className="font-bold">#{delivery.number} · {delivery.customer || 'Cliente'}</h4>
          <p className={`font-bold ${delivery.status === 'Entregue' ? 'text-success' : 'text-warning'}`}>{delivery.status === 'Em rota' ? 'Saiu para entrega' : delivery.status}</p>
          <p className="flex items-center gap-2 text-sm"><Truck size={16} />Motoboy: <b>{courier?.name ?? (delivery.courier_id ? 'Cadastro não disponível' : 'Sem motoboy designado')}</b></p>
          <p className="break-words text-sm">{addressText(delivery.address)}</p>
          {delivery.address.reference && <p className="text-sm">Referência: {delivery.address.reference}</p>}
          <OrderContactInfo phone={delivery.phone} />
          <p className="text-xs text-muted-foreground">Pedido: {new Date(delivery.created_at).toLocaleString('pt-BR')}</p>
          {delivery.departed_at && <p className="text-xs">Saída: {new Date(delivery.departed_at).toLocaleString('pt-BR')}</p>}
          {delivery.delivered_at && <p className="text-xs text-success">Entregue em: {new Date(delivery.delivered_at).toLocaleString('pt-BR')}</p>}
          <ul className="text-sm">{delivery.items.map((item, index) => <li key={index}>{item.qty}× {item.name}</li>)}</ul>
          <OrderAttentionBadges createdAt={delivery.created_at ?? null} note={delivery.note} items={delivery.items} />
          {delivery.problem && <p className="text-sm text-destructive">Ocorrência: {delivery.problem}</p>}
        </article>;
      })}</div>
      {results.length > limit && <Button variant="outline" onClick={() => setLimit(value => value + 20)}>Mostrar mais entregas</Button>}
    </>}
  </section>;
}