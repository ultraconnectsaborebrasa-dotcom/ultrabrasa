import { useEffect, useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { kitchenShiftLabel } from '@/lib/kitchen-number';

type Shift = { id: string; code: 'morning' | 'night'; opened_at: string; last_number: number };
export function KitchenShiftControl() {
  const [active, setActive] = useState<Shift | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const hour = Number(new Intl.DateTimeFormat('en', { timeZone: 'America/Bahia', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  const [code, setCode] = useState<'morning' | 'night'>(hour < 16 ? 'morning' : 'night');
  async function load() {
    const { data, error } = await supabase.from('kitchen_shifts').select('id,code,opened_at,last_number').is('closed_at', null).limit(1).maybeSingle();
    if (error) { toast.error('Não foi possível consultar o turno da cozinha.'); return; }
    setActive(data as Shift | null); setLoaded(true);
  }
  useEffect(() => { void load(); }, []);
  async function open() {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('open_kitchen_shift', { p_code: code, ...(active ? { p_expected: active.id } : {}) });
      if (error) throw new Error(error.message);
      setActive(data as unknown as Shift); setDialog(false);
      toast.success('Novo turno da cozinha aberto. Próxima comanda: 01.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível abrir o turno.'); await load(); }
    finally { setBusy(false); }
  }
  return <>
    <div className="flex flex-wrap items-center gap-3 border-y py-3">
      <CalendarClock size={18} className="text-primary" />
      <div className="min-w-0 flex-1 text-sm">{active ? <><b>Turno da cozinha · {kitchenShiftLabel(active.code)}</b><p className="text-xs text-muted-foreground">Aberto em {new Date(active.opened_at).toLocaleString('pt-BR')} · última comanda {String(active.last_number).padStart(2, '0')}</p></> : <b>{loaded ? 'Primeiro turno inicia com o próximo pedido' : 'Consultando turno…'}</b>}</div>
      <Button size="sm" variant="outline" disabled={!loaded || busy} onClick={() => { void load(); setDialog(true); }}><Plus size={15} />Abrir novo turno</Button>
    </div>
    <Dialog open={dialog} onOpenChange={setDialog}><DialogContent><DialogHeader><DialogTitle>Abrir novo turno da cozinha</DialogTitle></DialogHeader>
      <div className="flex gap-2">{(['morning', 'night'] as const).map(value => <Button key={value} variant={code === value ? 'default' : 'outline'} onClick={() => setCode(value)}>{kitchenShiftLabel(value)}</Button>)}</div>
      <p className="text-sm text-muted-foreground">A próxima comanda começará em 01. As comandas existentes manterão seus números e turnos; o caixa e os pagamentos não serão alterados.</p>
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setDialog(false)}>Cancelar</Button><Button disabled={busy} onClick={() => void open()}>{busy ? 'Abrindo…' : 'Confirmar abertura'}</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}