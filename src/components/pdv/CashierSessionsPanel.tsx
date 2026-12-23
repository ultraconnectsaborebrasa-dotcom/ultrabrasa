import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { brl, useStore } from '@/lib/pdv-store';
import { cashierSessionSummary, cashierShiftLabel, type CashierSession } from '@/lib/cashier-session';

const stamp = (value: string) => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Bahia', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Somente administrador: valores informados pelo Caixa comparados com as baixas em dinheiro dele.
export function CashierSessionsPanel() {
  const orders = useStore(s => s.orders);
  const [days, setDays] = useState(0);
  const from = useMemo(() => { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - days); return date.toISOString(); }, [days]);
  const query = useQuery({ queryKey: ['cashier-sessions', from], staleTime: 30_000, queryFn: async () => {
    const { data, error } = await supabase.from('cashier_sessions').select('*').gte('opened_at', from).order('opened_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return data as unknown as CashierSession[];
  } });
  const rows = (query.data ?? []).map(session => ({ session, ...cashierSessionSummary(session, orders) }));
  return <section className='mt-8 space-y-4 rounded-2xl border bg-card p-4 sm:p-6'>
    <div className='grid gap-3 sm:flex sm:items-center sm:justify-between'>
      <div><h3 className='flex items-center gap-2 text-xl font-bold'><ClipboardCheck className='text-primary' size={22} />Conferência dos caixas</h3><p className='mt-1 text-sm text-muted-foreground'>Valor que cada usuário Caixa informou ao abrir e ao sair. O Caixa não vê estes valores.</p></div>
      <div className='flex flex-wrap gap-2'>{([[0, 'Hoje'], [6, '7 dias'], [29, '30 dias']] as const).map(([value, label]) => <Button key={value} size='sm' variant={days === value ? 'default' : 'outline'} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</Button>)}<Button size='sm' variant='outline' disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw size={15} />Atualizar</Button></div>
    </div>
    {query.isPending ? <p role='status'>Carregando conferências…</p> : query.isError ? <p role='alert' className='text-sm text-destructive'>Não foi possível carregar as conferências. {query.error.message}</p> : <div className='overflow-x-auto rounded-xl border'><table className='w-full min-w-[820px] text-left text-sm'><caption className='sr-only'>Aberturas e fechamentos de caixa</caption><thead className='bg-muted'><tr>{['Caixa / turno', 'Abertura', 'Dinheiro recebido', 'Esperado', 'Fechamento', 'Diferença'].map(title => <th key={title} className='p-3 font-medium'>{title}</th>)}</tr></thead><tbody>{rows.map(({ session, cashReceived, expected, difference }) => <tr key={session.id} className='border-t align-top'>
      <td className='p-3'><b>{session.user_name}</b><p className='text-xs text-muted-foreground'>{cashierShiftLabel(session.shift_code)}</p></td>
      <td className='p-3'><span className='font-mono font-semibold'>{brl(Number(session.opening_amount))}</span><p className='text-xs text-muted-foreground'>{stamp(session.opened_at)}</p></td>
      <td className='p-3 font-mono'>{brl(cashReceived)}</td>
      <td className='p-3 font-mono'>{brl(expected)}</td>
      <td className='p-3'>{session.closed_at && session.closing_amount !== null ? <><span className='font-mono font-semibold'>{brl(Number(session.closing_amount))}</span><p className='text-xs text-muted-foreground'>{stamp(session.closed_at)}</p></> : <span className='text-warning'>{session.abandoned ? 'Saiu sem informar' : 'Caixa ainda aberto'}</span>}</td>
      <td className='p-3 font-semibold'>{difference === null ? '—' : Math.abs(difference) < 0.005 ? <span className='text-success'>Conferido</span> : difference > 0 ? <span className='text-warning'>Sobra {brl(difference)}</span> : <span className='text-destructive'>Falta {brl(-difference)}</span>}</td>
    </tr>)}</tbody></table>{!rows.length && <p className='p-6 text-center text-sm text-muted-foreground'>Nenhuma abertura de caixa neste período.</p>}</div>}
    <p className='text-xs text-muted-foreground'>Dinheiro recebido = baixas em Dinheiro feitas por esse usuário entre a abertura e o fechamento. Esperado = abertura + dinheiro recebido. Retiradas, troco entregue a motoboys e dinheiro repassado por eles não entram nesta conta.</p>
  </section>;
}
