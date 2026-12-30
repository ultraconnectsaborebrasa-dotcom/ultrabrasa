/** A successful designation QR scan confirms that preparation has been handed
 * off. It does not mean the courier departed or received payment. */
export type KitchenQueueOrder = { type: string; status: string; kitchenQrReleased?: boolean | null | undefined };
export function isQrReleasedFromKitchen(order: KitchenQueueOrder): boolean {
  return order.type === 'Delivery' && order.kitchenQrReleased === true && (order.status === 'pronto' || order.status === 'entrega');
}
export function isKitchenQueueOrder(order: KitchenQueueOrder): boolean {
  return ['aberta', 'cozinha', 'pronto'].includes(order.status) && !isQrReleasedFromKitchen(order);
}
