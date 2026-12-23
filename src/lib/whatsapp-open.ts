import { normalizePhone } from './pdv-customers';

type Opener = (phone: string) => void;
let opener: Opener | null = null;

/** Brazilian mobile numbers reach WhatsApp with or without the ninth digit. */
export function customerPhoneAliases(raw: string): string[] {
  const phone = normalizePhone(raw);
  if (!phone) return [];
  if (/^55\d{2}9\d{8}$/.test(phone)) return [phone, phone.slice(0, 4) + phone.slice(5)];
  if (/^55\d{10}$/.test(phone)) return [phone, `${phone.slice(0, 4)}9${phone.slice(4)}`];
  return [phone];
}

export function customerPhoneLabel(raw: string): string {
  const phone = normalizePhone(raw);
  const local = phone.startsWith('55') && phone.length >= 12 ? phone.slice(2) : phone;
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return phone ? `+${phone}` : '';
}

/** The screen that owns the WhatsApp tab registers itself; others fall back to the WhatsApp link. */
export function registerWhatsAppOpener(next: Opener) {
  opener = next;
  return () => { if (opener === next) opener = null; };
}

export function openCustomerWhatsApp(raw: string): boolean {
  const phone = normalizePhone(raw);
  if (!/^[1-9]\d{9,14}$/.test(phone)) return false;
  if (opener) { opener(phone); return true; }
  window.open(`https://wa.me/${phone}`, '_blank', 'noopener,noreferrer');
  return true;
}
