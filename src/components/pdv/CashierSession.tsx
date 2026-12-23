import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Banknote } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Brand } from './Brand';
import { cashAmountInput, cashierShiftLabel, defaultCashierShift, type CashierShift } from '@/lib/cashier-session';

type Status = 'loading' | 'open' | 'closed' | 'error';

// Conferência cega: o Caixa informa o dinheiro contado e nunca vê totais, esperado ou diferença.
export function CashierSessionGate({ signOut, children }: { signOut: () => Promise<void>; children: (requestExit: () => Promise<void>) => ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [closing, setClosing] = useState(false);
  const load = useCallback(async () => {
    setStatus('loading');
    const { data, error } = await supabase.rpc('cashier_session_status');
    if (error) { setStatus('error'); return; }
    setStatus((data as { open?: boolean } | null)?.open ? 'open' : 'closed');
  }, []);
  useEffect(() => { void load(); }, [load]);
  const requestExit = useCallback(async () => { setClosing(true); }, []);
  if (status === 'loading') return <Shell><p role='status' className='text-center text-sm text-muted-foreground'>Consultando o caixa…</p></Shell>;
  if (status === 'error') return <Shell><p role='alert' className='text-center text-sm text-muted-foreground'>Não foi possível consultar o caixa. Verifique a internet e tente novamente.</p><Button className='h-11' onClick={() => void load()}>Tentar novamente</Button><Button variant='ghost' onClick={() => void signOut()}>Sair</Button></Shell>;
  if (status === 'closed') return <CashOpening onOpened={() => setStatus('open')} signOut={signOut} />;
  return <>{children(requestExit)}<CashClosing open={closing} onCancel={() => setClosing(false)} signOut={signOut} /></>;
}

const Shell = ({ children }: { children: ReactNode }) => <main className='mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 py-8'><Brand large />{children}</main>;

function CashOpening({ onOpened, signOut }: { onOpened: () => void; signOut: () => Promise<void> }) {
  const [shift, setShift] = useState<CashierShift>(() => defaultCashierShift());
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const value = cashAmountInput(amount);
  async function open() {
    if (value === null) return;
    setBusy(true);
    const { error } = await supabase.rpc('open_cashier_session', { p_shift: shift, p_amount: value });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Caixa aberto. Bom trabalho!');
    onOpened();
  }
  return <Shell>
    <div className='text-center'><h1 className='flex items-center justify-center gap-2 text-2xl font-bold'><Banknote className='text-primary' />Abertura do caixa</h1><p className='mt-2 text-sm text-muted-foreground'>Conte o dinheiro que está na gaveta e informe o valor antes de começar.</p></div>
    <form className='space-y-4' onSubmit={event => { event.preventDefault(); void open(); }}>
      <div><p className='mb-2 text-sm font-medium'>Turno</p><div className='grid grid-cols-2 gap-2'>{(['morning', 'night'] as const).map(code => <Button key={code} type='button' variant={shift === code ? 'default' : 'outline'} aria-pressed={shift === code} onClick={() => setShift(code)}>{cashierShiftLabel(code)}</Button>)}</div></div>
      <label className='block text-sm font-medium'>Dinheiro no caixa (R$)<input aria-label='Dinheiro no caixa na abertura' className='field mt-1 text-center font-mono text-2xl' inputMode='decimal' autoFocus placeholder='0,00' value={amount} onChange={event => setAmount(event.target.value)} /></label>
      <Button type='submit' className='h-11 w-full' disabled={busy || value === null}>{busy ? 'Abrindo…' : 'Confirmar e abrir o caixa'}</Button>
    </form>
    <Button variant='ghost' disabled={busy} onClick={() => void signOut()}>Sair sem abrir</Button>
  </Shell>;
}

function CashClosing({ open, onCancel, signOut }: { open: boolean; onCancel: () => void; signOut: () => Promise<void> }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const value = cashAmountInput(amount);
  async function close() {
    if (value === null) return;
    setBusy(true);
    const { error } = await supabase.rpc('close_cashier_session', { p_amount: value });
    if (error && !error.message.includes('Nenhum caixa aberto')) { setBusy(false); toast.error(error.message); return; }
    if (!error) toast.success('Fechamento do caixa registrado.');
    await signOut();
  }
  return <Dialog open={open} onOpenChange={next => { if (!next && !busy) onCancel(); }}><DialogContent className='sm:max-w-md'>
    <DialogHeader><DialogTitle className='flex items-center gap-2'><Banknote className='text-primary' size={20} />Fechamento do caixa</DialogTitle><DialogDescription>Antes de sair, conte o dinheiro que está na gaveta e informe o valor.</DialogDescription></DialogHeader>
    <form className='space-y-4' onSubmit={event => { event.preventDefault(); void close(); }}>
      <label className='block text-sm font-medium'>Dinheiro no caixa (R$)<input aria-label='Dinheiro no caixa no fechamento' className='field mt-1 text-center font-mono text-2xl' inputMode='decimal' autoFocus placeholder='0,00' value={amount} onChange={event => setAmount(event.target.value)} /></label>
      <DialogFooter><Button type='button' variant='outline' disabled={busy} onClick={onCancel}>Continuar trabalhando</Button><Button type='submit' disabled={busy || value === null}>{busy ? 'Registrando…' : 'Registrar e sair'}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}
