import { confirmAction } from './confirm-action';
import { canFinishDelivery, type Delivery } from './delivery';

// Keep the persisted delivery ID captured across the confirmation dialog.
export async function confirmIndividualDelivery(
  delivery: Pick<Delivery, 'id' | 'number' | 'customer' | 'status'>,
  complete: (id: string) => Promise<unknown>,
): Promise<boolean> {
  if (!canFinishDelivery(delivery.status)) return false;
  const confirmed = await confirmAction(`Confirmar que o pedido #${delivery.number} · ${delivery.customer || 'Cliente'} foi entregue? Somente esta entrega será concluída; o pagamento não será alterado.`, 'Confirmar entrega');
  if (!confirmed) return false;
  await complete(delivery.id);
  return true;
}