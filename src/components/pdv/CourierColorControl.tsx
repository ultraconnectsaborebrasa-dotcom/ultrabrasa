import { useState } from 'react';
import { Palette } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { courierMapColor, courierColorText } from '@/lib/courier-map-color';
import type { Courier } from '@/lib/delivery';

const COLORS = ['#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#8b5cf6','#ec4899','#ffffff','#111827'];
export function CourierColorControl({ courier }: { courier: Courier }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState(courier.map_color ?? '#3b82f6');
  const [busy, setBusy] = useState(false);
  async function save(value: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('set_delivery_courier_color', { p_courier_id: courier.id, p_color: value as string });
      if (error) { toast.error(error.message); return; }
      await client.invalidateQueries({ queryKey: ['delivery-board'] });
      setOpen(false);
      toast.success('Cor do entregador atualizada');
    } catch { toast.error('Não foi possível atualizar a cor'); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" title="Alterar cor" aria-label={`Alterar cor de ${courier.name}`} className="grid size-8 shrink-0 place-items-center rounded border text-muted-foreground hover:text-foreground" onClick={() => { setColor(courier.map_color ?? '#3b82f6'); setOpen(true); }}><Palette size={15}/></button>
    <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Cor de {courier.name}</DialogTitle><DialogDescription>A mesma cor identifica o entregador na designação, no mapa e nas rotas.</DialogDescription></DialogHeader>
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-md font-bold" style={{backgroundColor: courierMapColor(courier.id,color),color:courierColorText(color)}}>{courier.name.trim().charAt(0).toUpperCase()}</span><label className="text-sm">Cor personalizada<input disabled={busy} type="color" aria-label={`Cor personalizada de ${courier.name}`} value={color} onChange={e=>setColor(e.target.value)} className="ml-2 h-9 w-14 align-middle"/></label></div>
        <div className="grid grid-cols-5 gap-2">{COLORS.map(value => <button key={value} type="button" aria-label={`Escolher cor ${value}`} aria-pressed={color === value} disabled={busy} onClick={()=>setColor(value)} className={`h-9 rounded border ${color===value?'ring-2 ring-primary ring-offset-2':''}`} style={{backgroundColor:value}}/>)}</div>
        <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>void save(null)}>Cor automática</Button><Button disabled={busy} onClick={()=>void save(color)}>Salvar cor</Button></div>
      </DialogContent>
    </Dialog>
  </>;
}
