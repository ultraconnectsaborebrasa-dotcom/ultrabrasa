import { MapPin, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DeliveryAddress } from '@/lib/delivery';
import { customerPhoneLabel, openCustomerWhatsApp } from '@/lib/whatsapp-open';
import { toast } from 'sonner';

export function openWhatsAppOrWarn(phone: string) {
  const opened = openCustomerWhatsApp(phone);
  if (!opened) toast.error('O WhatsApp deste cliente não é um número válido.');
  return opened;
}

/** Address, WhatsApp shortcut and the courier's "customer says it is paid" notice for one comanda. */
export function OrderContactInfo({ type, phone, address, claimedAt, onOpen }: { type?: string | undefined; phone?: string | null | undefined; address?: Partial<DeliveryAddress> | null | undefined; claimedAt?: string | null | undefined; onOpen?: (() => void) | undefined }) {
  const line = address ? [[address.street, address.number].filter(Boolean).join(', '), address.complement, address.neighborhood].filter(Boolean).join(' · ') : '';
  const showAddress = type === 'Delivery' && Boolean(line);
  const label = phone ? customerPhoneLabel(phone) : '';
  if (!showAddress && !label && !claimedAt) return null;
  return <div className="space-y-2 text-sm">
    {showAddress && <p className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-primary" /><span className="min-w-0 break-words"><span className="font-medium">{line}</span>{address?.reference && <span className="block text-xs text-muted-foreground">Referência: {address.reference}</span>}</span></p>}
    {claimedAt && <div role="status" className="space-y-2 rounded-lg border-l-4 border-warning bg-warning/10 p-3">
      <p className="font-semibold text-warning">Entregador avisou que o cliente falou que pagou</p>
      <p className="text-xs text-muted-foreground">Avisado às {new Date(claimedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · confira o comprovante antes de dar baixa.</p>
    </div>}
    {label && phone && <Button size="sm" variant="outline" className="h-auto min-h-9 w-full justify-start whitespace-normal border-success/40 text-success hover:text-success" aria-label={`Abrir WhatsApp ${label}`} onClick={() => { if (openWhatsAppOrWarn(phone)) onOpen?.(); }}><MessageCircle size={15} className="shrink-0" />WhatsApp · {label}</Button>}
  </div>;
}
