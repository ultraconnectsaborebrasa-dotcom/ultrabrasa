import { useEffect, useState } from 'react';
import { Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { brl } from '@/lib/pdv-store';
import { parsePromotionPrice } from '@/lib/catalog-promotion';

export function CatalogPromotionEditor({ name, price, regularPrice, busy, onSave }: {
  name: string; price: number; regularPrice: number | null; busy: boolean;
  onSave: (price: number | null) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  useEffect(() => { setValue(regularPrice !== null ? price.toFixed(2).replace('.', ',') : ''); }, [price, regularPrice]);
  const original = regularPrice ?? price;
  const parsed = parsePromotionPrice(value, original);
  async function save(next: number | null) {
    if (await onSave(next)) setOpen(false);
  }
  return <div className="rounded-md border bg-background/50 p-2">
    <button type="button" aria-expanded={open} aria-label={`Promoção de ${name}`} onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-1.5 text-left text-xs font-semibold">
      <Tag size={14} className={regularPrice !== null ? 'text-red-500' : 'text-muted-foreground'}/>
      {regularPrice !== null ? <><span className="text-red-500">Promoção ativa</span><s className="text-muted-foreground">{brl(regularPrice)}</s><b>{brl(price)}</b></> : 'Colocar em promoção'}
      <span className="ml-auto">{open ? '▴' : '▾'}</span>
    </button>
    {open && <div className="mt-2 space-y-2">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div><span className="text-muted-foreground">Preço original</span><p className="mt-1 font-semibold">{brl(original)}</p></div>
        <label>Preço promocional (R$)<Input aria-label={`Preço promocional de ${name}`} inputMode="decimal" placeholder="0,00" value={value} onChange={e => setValue(e.target.value)} disabled={busy} className="mt-1 h-8"/></label>
      </div>
      <p className="text-[11px] text-muted-foreground">Vale no cardápio, PDV e WhatsApp. Encerrar restaura o preço original.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={busy || parsed === null || parsed === price} onClick={() => { if (parsed !== null) void save(parsed); }}>Salvar promoção</Button>
        {regularPrice !== null && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void save(null)}>Encerrar promoção</Button>}
      </div>
    </div>}
  </div>;
}
