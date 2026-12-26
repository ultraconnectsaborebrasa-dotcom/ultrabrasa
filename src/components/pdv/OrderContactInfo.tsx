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
export function OrderContactInfo({ type, phone, address, claimedAt, onOpen, compact = false }: { type?: string | undefined; phone?: string | null | undefined; address?: Partial<DeliveryAddress> | null | undefined; claimedAt?: string | null | undefined; onOpen?: (() => void) | undefined; compact?: boolean }) {
  const line = address ? [[address.street, address.number].filter(Boolean).join(', '), address.complement, address.neighborhood].filter(Boolean).join(' · ') : '';
  const showAddress = type === 'Delivery' && Boolean(line);
  const label = phone ? customerPhoneLabel(phone) : '';
  return <div className="space-y-2 text-sm">
    {showAddress && <p className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-primary" /><span className="min-w-0 break-words"><span className="font-medium">{line}</span>{address?.reference && <span className="block text-xs text-muted-foreground">Referência: {address.reference}</span>}</span></p>}
    {claimedAt && <div role="status" className="space-y-2 rounded-lg border-l-4 border-warning bg-warning/10 p-3">
      <p className="font-semibold text-warning">Entregador avisou que o cliente falou que pagou</p>
      <p className="text-xs text-muted-foreground">Avisado às {new Date(claimedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · confira o comprovante antes de dar baixa.</p>
    </div>}
    {compact ? <Button size="sm" variant="outline" className="h-8 border-success/40 bg-success/10 px-2 text-xs text-success hover:bg-success/20 hover:text-success" disabled={!label || !phone} title={label || 'Telefone não cadastrado na comanda'} aria-label={label ? `Abrir WhatsApp ${label}` : 'WhatsApp não cadastrado'} onClick={() => { if (phone && openWhatsAppOrWarn(phone)) onOpen?.(); }}><MessageCircle size={15} />WhatsApp</Button> : label && phone ? <Button size="sm" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal border-success/40 bg-success/10 text-success hover:bg-success/20 hover:text-success" aria-label={`Abrir WhatsApp ${label}`} onClick={() => { if (openWhatsAppOrWarn(phone)) onOpen?.(); }}><MessageCircle size={18} className="shrink-0" /><span className="text-left"><span className="block font-semibold">WhatsApp do cliente</span><span className="block text-xs">{label}</span></span></Button> : <Button size="sm" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal" disabled><MessageCircle size={18} className="shrink-0" /><span className="text-left"><span className="block">WhatsApp do cliente</span><span className="block text-xs">Telefone não cadastrado na comanda</span></span></Button>}
  </div>;
}
