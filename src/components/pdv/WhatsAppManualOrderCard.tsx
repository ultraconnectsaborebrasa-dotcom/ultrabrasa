import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { WhatsAppManualOrder } from '@/lib/whatsapp-manual-order';
import { customerNameWithProfile } from '@/lib/whatsapp-business';

/** Pedido manual: preenche só nome do perfil e telefone, para revisão da equipe. */
export function blankManualOrder(phone: string, whatsappName?: string | null): WhatsAppManualOrder {
  return { phone, customer: customerNameWithProfile('', whatsappName), type: null, delivery: undefined, paymentLabel: '' };
}

export function WhatsAppManualOrderCard({ phone, whatsappName, onBuildOrder }: { phone: string; whatsappName?: string | null | undefined; onBuildOrder: (order: WhatsAppManualOrder) => void }) {
  return <section aria-label="Montar pedido manual" className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
    <div className="min-w-0 flex-1">
      <h3 className="text-sm font-bold">Pedido manual</h3>
      <p className="text-[11px] text-muted-foreground">Nome e telefone do WhatsApp preenchidos. Revise os demais dados com a conversa ao lado.</p>
    </div>
    <Button size="sm" className="shrink-0" onClick={() => onBuildOrder(blankManualOrder(phone, whatsappName))}><ShoppingBag /> Montar pedido</Button>
  </section>;
}
