import { kitchenNumber, kitchenOrderDate, kitchenShiftLabel, type KitchenNumbered } from '@/lib/kitchen-number';

export function KitchenNumber({ order }: { order: KitchenNumbered }) {
  const number = kitchenNumber(order);
  if (!number || !order.kitchen) return null;
  return <div className="mb-3 border-b pb-3">
    <div className="text-xs font-semibold text-muted-foreground">COMANDA Nº</div>
    <div className="font-display text-4xl font-bold text-primary">{number}</div>
    <div className="text-xs font-semibold">TURNO: {kitchenShiftLabel(order.kitchen.shift)} <span className="font-normal text-muted-foreground">{kitchenOrderDate(order) && `· ${kitchenOrderDate(order)}`}</span></div>
  </div>;
}