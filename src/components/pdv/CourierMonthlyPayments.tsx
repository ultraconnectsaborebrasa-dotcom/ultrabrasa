import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, CircleDollarSign, Clock3, History, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { brl } from '@/lib/pdv-store';
import { saoPauloDay, COURIER_SHIFTS, type CourierShiftCode } from '@/lib/courier-operations';
import { courierPayrollBalance, courierPayrollPeriod, courierMoneyInput, courierWeekStart, courierWeekEnd, courierTimeStatus, courierTimeIso, localCourierDateTime, type CourierPayrollMode, type MonthlyCourierEntry } from '@/lib/courier-month';
import type { Courier } from '@/lib/delivery';
const rpcCall = (name: string, args: Record<string, unknown>) => (supabase.rpc as unknown as (fn: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(name, args);

type Form = { id: string | null; updated: string | null; day: string; shift: CourierShiftCode; entry: string; exit: string; amount: string; paid: string; reason: string };
type Deduction = { id: string; entry_date: string; description: string; amount: number; created_at: string; created_by_name: string | null; cancelled_at: string | null; cancel_reason: string | null; settled_amount?: number; source?: 'manual' | 'sale'; order_id?: string | null };
const deductionPending = (item: Deduction) => Math.max(0, cents(item.amount) - cents(item.settled_amount ?? 0)) / 100;
type DeductionForm = { date: string; description: string; amount: string };
type Week = { start: string; shifts: number; total: number; paid: number; discounts: number };
const clock = (date: string | null) => date ? new Date(date).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : '—';
const money = courierMoneyInput;
const cents = (value: number) => Math.round(Number(value) * 100);
const weekStart = courierWeekStart;
const weekEnd = courierWeekEnd;
const dayLabel = (date: string) => date.split('-').reverse().join('/');
const weekLabel = (start: string) => `${dayLabel(start)} a ${dayLabel(weekEnd(start))}`;

export function CourierMonthlyPayments({ couriers }: { couriers: Courier[] }) {
  const client = useQueryClient();
  const [month, setMonth] = useState(() => saoPauloDay().slice(0, 7));
  const [periodMode, setPeriodMode] = useState<CourierPayrollMode>('week');
  const [weekDay, setWeekDay] = useState(() => saoPauloDay());
  const [courierId, setCourierId] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState('all');
  const [deduction, setDeduction] = useState<DeductionForm | null>(null);
  const [cancelling, setCancelling] = useState<Deduction | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const courier = couriers.find(item => item.id === courierId);
  const today = saoPauloDay();
  const periodOk = /^\d{4}-\d{2}$/.test(month) && /^\d{4}-\d{2}-\d{2}$/.test(weekDay);
  const period = courierPayrollPeriod(periodMode, weekDay || today, month || today.slice(0, 7));
  const periodName = periodMode === 'week' ? 'da semana' : periodMode === 'fortnight' ? 'da quinzena' : 'do mês';
  const query = useQuery({ queryKey: ['courier-month', courierId, period.start, period.end], enabled: Boolean(courierId && periodOk), staleTime: 30_000,
    queryFn: async () => {
      const results = await Promise.all(period.months.map(async value => {
        const { data, error } = await supabase.rpc('read_courier_month', { p_courier_id: courierId, p_month: `${value}-01` });
        if (error) throw new Error(error.message);
        return data as unknown as MonthlyCourierEntry[];
      }));
      return results.flat().filter(item => item.shift_date >= period.start && item.shift_date <= period.end);
    } });
  const deductionQuery = useQuery({ queryKey: ['courier-deductions', courierId, period.start, period.end], enabled: Boolean(courierId && periodOk), staleTime: 30_000,
    queryFn: async () => {
      const results = await Promise.all(period.months.map(async value => {
        const { data, error } = await rpcCall('read_courier_deductions', { p_courier_id: courierId, p_month: `${value}-01` });
        if (error) throw new Error(error.message);
        return data as unknown as Deduction[];
      }));
      return results.flat().filter(item => item.entry_date >= period.start && item.entry_date <= period.end);
    } });
  const entries = query.data ?? [];
  const rows = entries.filter(entry => status === 'all' || courierTimeStatus(entry) === status);
  const allDeductions = deductionQuery.data ?? [];
  const activeDeductions = allDeductions.filter(item => !item.cancelled_at && deductionPending(item) > 0);
  const summary = courierPayrollBalance(entries, allDeductions);
  const totalDiscounts = summary.discounts;
  const weeks = (() => {
    const map = new Map<string, Week>();
    const ensure = (date: string) => { const start = weekStart(date); let week = map.get(start); if (!week) { week = { start, shifts: 0, total: 0, paid: 0, discounts: 0 }; map.set(start, week); } return week; };
    for (const entry of entries) { const week = ensure(entry.shift_date); week.shifts += 1; if (entry.exit_at) { week.total += cents(entry.amount); week.paid += cents(entry.paid_amount ?? 0); } }
    for (const item of activeDeductions) { ensure(item.entry_date).discounts += cents(deductionPending(item)); }
    return [...map.values()].sort((a, b) => b.start.localeCompare(a.start));
  })();
  const deductionAmount = deduction ? money(deduction.amount) : 0;
  const deductionValid = Boolean(deduction && deduction.date >= period.start && deduction.date <= period.end && deduction.date <= today && deduction.description.trim().length >= 3 && Number.isFinite(deductionAmount) && deductionAmount > 0 && deductionAmount <= 100000 && deduction.description.trim().length <= 200);
  const save = useMutation({ mutationFn: async (value: Form) => {
    const amount = money(value.amount), paid = money(value.paid);
    if (!Number.isFinite(amount) || !Number.isFinite(paid) || amount < 0 || paid < 0 || paid > amount) throw new Error('Confira o valor do turno e o valor pago.');
    const original = entries.find(entry => entry.id === value.id);
    const entryAt = original && localCourierDateTime(original.entry_at) === value.entry ? original.entry_at : courierTimeIso(value.entry);
    const exitAt = original?.exit_at && localCourierDateTime(original.exit_at) === value.exit ? original.exit_at : value.exit ? courierTimeIso(value.exit) : null;
    const { error } = await supabase.rpc('manage_courier_time', { p_entry_id: value.id!, p_courier_id: courierId, p_day: value.day, p_shift: value.shift, p_entry_at: entryAt, p_exit_at: exitAt!, p_amount: amount, p_paid_amount: paid, p_reason: value.reason, p_expected_updated_at: value.updated! });
    if (error) throw new Error(error.message);
  }, onSuccess: async () => { toast.success('Ponto e pagamento salvos.'); setForm(null); await Promise.all(['courier-month', 'courier-operations', 'courier-settlement', 'team-settlement', 'delivery-board'].map(key => client.invalidateQueries({ queryKey: [key] }))); }, onError: (error: Error) => toast.error(error.message) });
  const addDeduction = useMutation({ mutationFn: async (value: DeductionForm) => {
    const amount = money(value.amount);
    if (!deductionValid) throw new Error('Confira a data, a descrição e o valor do desconto.');
    const { error } = await rpcCall('add_courier_deduction', { p_courier_id: courierId, p_date: value.date, p_description: value.description.trim(), p_amount: amount });
    if (error) throw new Error(error.message);
  }, onSuccess: async () => { toast.success('Desconto registrado.'); setDeduction(null); await Promise.all(['courier-deductions', 'courier-month'].map(key => client.invalidateQueries({ queryKey: [key] }))); }, onError: (error: Error) => toast.error(error.message) });
  const cancelDeduction = useMutation({ mutationFn: async (value: { id: string; reason: string }) => {
    const current = allDeductions.find(item => item.id === value.id);
    const { error } = current?.source === 'sale'
      ? await rpcCall('update_team_settlement_entry', { p_id: value.id, p_settled: current.settled_amount ?? 0, p_cancel: true, p_reason: value.reason.trim() })
      : await rpcCall('cancel_courier_deduction', { p_id: value.id, p_reason: value.reason.trim() });
    if (error) throw new Error(error.message);
  }, onSuccess: async () => { toast.success('Desconto removido.'); setCancelling(null); setCancelReason(''); await Promise.all(['courier-deductions', 'courier-month', 'team-settlement'].map(key => client.invalidateQueries({ queryKey: [key] }))); }, onError: (error: Error) => toast.error(error.message) });
  // Pagamento em um toque: mantém horários e valor do ponto e grava o motivo padrão no histórico.
  const quickPay = useMutation({ mutationFn: async ({ entry, paid }: { entry: MonthlyCourierEntry; paid: boolean }) => {
    if (!entry.exit_at) throw new Error('Turno aberto não pode ser pago.');
    const { error } = await supabase.rpc('manage_courier_time', { p_entry_id: entry.id, p_courier_id: courierId, p_day: entry.shift_date, p_shift: entry.shift_code, p_entry_at: entry.entry_at, p_exit_at: entry.exit_at, p_amount: Number(entry.amount), p_paid_amount: paid ? Number(entry.amount) : 0, p_reason: paid ? 'Marcado como pago' : 'Marcado como pendente', p_expected_updated_at: entry.updated_at });
    if (error) throw new Error(error.message);
    return paid;
  }, onSuccess: async paid => { toast.success(paid ? 'Turno marcado como pago.' : 'Turno marcado como pendente.'); await Promise.all(['courier-month', 'courier-operations', 'courier-settlement', 'team-settlement', 'delivery-board'].map(key => client.invalidateQueries({ queryKey: [key] }))); }, onError: (error: Error) => toast.error(error.message) });
  function edit(entry: MonthlyCourierEntry, payment?: 'paid' | 'pending') {
    setForm({ id: entry.id, updated: entry.updated_at, day: entry.shift_date, shift: entry.shift_code, entry: localCourierDateTime(entry.entry_at), exit: entry.exit_at ? localCourierDateTime(entry.exit_at) : '', amount: String(entry.amount), paid: String(payment === 'paid' ? entry.amount : payment === 'pending' ? 0 : entry.paid_amount ?? 0), reason: '' });
  }
  function add() {
    const day = today >= period.start && today <= period.end ? today : period.start;
    setForm({ id: null, updated: null, day, shift: 'morning', entry: `${day}T11:00`, exit: '', amount: '60', paid: '0', reason: '' });
  }
  function openDeduction() {
    setDeduction({ date: today >= period.start && today <= period.end ? today : period.start, description: '', amount: '' });
  }
  return <section className='space-y-5 rounded-2xl border bg-card p-4 sm:p-6'>
    <div className='grid gap-3 sm:flex sm:items-center sm:justify-between'><div><p className='text-xs font-bold uppercase tracking-wider text-primary'>Controle {periodMode === 'week' ? 'semanal' : periodMode === 'fortnight' ? 'quinzenal' : 'mensal'} · Administrador</p><h3 className='mt-1 flex items-center gap-2 text-xl font-bold'><CircleDollarSign className='text-primary' size={22} />Pagamentos dos entregadores</h3><p className='mt-1 text-sm text-muted-foreground'>Escolha o entregador e o período. Confira os pontos, registre descontos com descrição e veja quanto falta pagar.</p></div><div className='flex flex-wrap gap-2'><Button variant='outline' size='sm' disabled={!courierId || !periodOk || addDeduction.isPending} onClick={openDeduction}><Plus size={15} />Adicionar desconto</Button><Button variant='outline' size='sm' disabled={!courierId || !periodOk || query.isFetching || deductionQuery.isFetching} onClick={() => { void query.refetch(); void deductionQuery.refetch(); }}><RefreshCw size={15} />Atualizar planilha</Button></div></div>
    <div className='grid gap-3 rounded-xl bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-4'>
      <label className='text-sm font-medium'>Entregador<select aria-label='Entregador dos pagamentos' className='field mt-1' value={courierId} onChange={event => { setCourierId(event.target.value); setStatus('all'); setDeduction(null); }}><option value=''>Escolha um entregador</option>{[...couriers].sort((a,b) => a.name.localeCompare(b.name)).map(item => <option key={item.id} value={item.id}>{item.name}{!item.active || item.deleted_at ? ' · inativo' : ''}</option>)}</select></label>
      <label className='text-sm font-medium'>Visualização<select aria-label='Período dos pagamentos' className='field mt-1' value={periodMode} onChange={event => { setPeriodMode(event.target.value as CourierPayrollMode); setDeduction(null); }}><option value='week'>Semanal</option><option value='fortnight'>Quinzenal</option><option value='month'>Mensal</option></select></label>
      {periodMode !== 'month' ? <label className='text-sm font-medium'>{periodMode === 'week' ? 'Escolha um dia da semana' : 'Escolha um dia da quinzena'}<input aria-label={periodMode === 'week' ? 'Semana dos pagamentos' : 'Quinzena dos pagamentos'} className='field mt-1' type='date' value={weekDay} onChange={event => { setWeekDay(event.target.value); setDeduction(null); }} /></label> : <label className='text-sm font-medium'>Mês da planilha<input aria-label='Mês dos pagamentos' className='field mt-1' type='month' value={month} onChange={event => { setMonth(event.target.value); setDeduction(null); }} /></label>}
      <div className='flex items-end'><Button className='w-full' disabled={!courier || !courier.active || Boolean(courier.deleted_at) || !periodOk} onClick={add}><Plus size={16} />Registrar ponto manual</Button></div>
    </div>
    <p className='text-sm font-semibold'>{periodMode === 'week' ? 'Semana' : periodMode === 'fortnight' ? 'Quinzena' : 'Período'}: {dayLabel(period.start)} a {dayLabel(period.end)} <span className='font-normal text-muted-foreground'>{periodMode === 'week' ? '· Segunda a domingo' : periodMode === 'fortnight' ? '· Dias 1 a 15 e 16 ao fim do mês' : ''}</span></p>
    {!courierId ? <div className='rounded-xl border border-dashed py-12 text-center'><CalendarDays className='mx-auto mb-3 text-primary' size={30} /><h4 className='font-semibold'>Uma planilha para cada entregador</h4><p className='mt-1 text-sm text-muted-foreground'>Selecione um nome acima para ver os dias trabalhados, os descontos e os pagamentos.</p></div> : query.isPending || deductionQuery.isPending ? <p role='status'>Carregando pontos e descontos…</p> : query.isError || deductionQuery.isError ? <div role='alert' className='rounded-xl border p-4'><p>Não foi possível carregar a planilha. {query.error?.message ?? deductionQuery.error?.message}</p><Button variant='outline' onClick={() => { void query.refetch(); void deductionQuery.refetch(); }}>Tentar novamente</Button></div> : <>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-3'>{[['Dias trabalhados', `${summary.days}`, `${summary.shifts} turnos registrados`], ['Valor dos turnos', brl(summary.total), 'Somente turnos encerrados'], ['Pago', brl(summary.paid), 'Pagamento dos turnos'], ['Pendente', brl(summary.pending), summary.open ? `${summary.open} turnos ainda abertos, fora do total` : 'Saldo a pagar'], ['Descontos', brl(-totalDiscounts), `${activeDeductions.length} lançamento(s) ${periodName}`], ['Líquido a pagar', brl(summary.payable), summary.excess ? `${brl(summary.excess)} em descontos acima do saldo` : 'Pendente menos os descontos']].map(([title,value,hint]) => <div key={title} className='rounded-xl border bg-background p-4'><p className='text-xs text-muted-foreground'>{title}</p><p className='mt-2 text-2xl font-bold tabular-nums'>{value}</p><p className='mt-1 text-xs text-muted-foreground'>{hint}</p></div>)}</div>

      <div className='space-y-2'>
        <div><h4 className='font-bold'>Valores por semana</h4><p className='text-xs text-muted-foreground'>Semanas de segunda a domingo. Líquido = valor dos turnos encerrados menos os descontos da semana.</p></div>
        <div className='overflow-x-auto rounded-xl border'><table className='w-full min-w-[760px] text-left text-sm'><caption className='sr-only'>Valores por semana de {courier?.name}</caption><thead className='bg-muted'><tr>{['Semana','Pontos','Valor dos turnos','Descontos','Líquido','Pago','Falta pagar'].map(title => <th key={title} className='p-3 font-medium'>{title}</th>)}</tr></thead><tbody>{weeks.map(week => <tr key={week.start} className='border-t'><td className='whitespace-nowrap p-3 font-semibold'>{weekLabel(week.start)}</td><td className='p-3'>{week.shifts}</td><td className='p-3'>{brl(week.total / 100)}</td><td className='p-3'>{brl(-week.discounts / 100)}</td><td className='p-3 font-semibold'>{brl((week.total - week.discounts) / 100)}</td><td className='p-3'>{brl(week.paid / 100)}</td><td className='p-3 font-bold text-primary'>{brl(Math.max(0, week.total - week.discounts - week.paid) / 100)}</td></tr>)}</tbody></table>{!weeks.length && <p className='p-6 text-center text-sm text-muted-foreground'>Nenhum ponto ou desconto neste período.</p>}</div>
      </div>
      <div className='space-y-2'>
        <div><h4 className='font-bold'>Descontos {periodName}</h4><p className='text-xs text-muted-foreground'>Cada desconto mostra a data em que foi lançado.</p></div>
        {!allDeductions.length ? <p className='rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground'>Nenhum desconto lançado neste período.</p> : <ul className='divide-y rounded-xl border'>{allDeductions.map(item => <li key={item.id} className={`flex flex-wrap items-center gap-3 p-3 text-sm ${item.cancelled_at ? 'text-muted-foreground' : ''}`}><span className='whitespace-nowrap font-semibold'>{dayLabel(item.entry_date)}</span><span className={`min-w-0 flex-1 break-words ${item.cancelled_at ? 'line-through' : ''}`}>{item.description}</span><strong className='whitespace-nowrap'>{brl(-deductionPending(item))}</strong><span className='text-xs text-muted-foreground'>{item.cancelled_at ? `Removido · ${item.cancel_reason ?? ''}` : deductionPending(item) === 0 ? 'Quitado' : `${item.source === 'sale' ? 'Consumo da comanda · ' : ''}Lançado em ${new Date(item.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${item.created_by_name ? ` por ${item.created_by_name}` : ''}`}</span>{!item.cancelled_at && deductionPending(item) > 0 && <Button size='sm' variant='ghost' aria-label={`Remover desconto ${item.description}`} onClick={() => { setCancelling(item); setCancelReason(''); }}><Trash2 size={14} />Remover</Button>}</li>)}</ul>}
      </div>
      <div className='grid gap-3 sm:flex sm:items-center sm:justify-between'><div><h4 className='font-bold'>{courier?.name} · Pontos {periodName}</h4><p className='text-xs text-muted-foreground'>Horários de Brasília. Valores de turnos, separados dos recebimentos de clientes.</p></div><label className='text-sm'>Mostrar<select aria-label='Situação dos pagamentos' className='field mt-1 sm:w-44' value={status} onChange={event => setStatus(event.target.value)}>{['all','Pendente','Parcial','Pago','Em andamento'].map(item => <option key={item} value={item}>{item === 'all' ? 'Todos os pontos' : item}</option>)}</select></label></div>
      <div className='overflow-x-auto rounded-xl border'><table className='w-full min-w-[820px] text-left text-sm'><caption className='sr-only'>Planilha de pontos e pagamentos {periodName} de {courier?.name}</caption><thead className='bg-muted'><tr>{['Dia / turno','Entrada','Saída','Valor','Pago','Pendente','Situação','Ações'].map(title => <th key={title} className='p-3 font-medium'>{title}</th>)}</tr></thead><tbody>{rows.map(entry => { const state = courierTimeStatus(entry); return <tr key={entry.id} className='border-t align-top'><td className='p-3'><b>{dayLabel(entry.shift_date)}</b><p className='text-xs text-muted-foreground'>{COURIER_SHIFTS[entry.shift_code].label}</p>{entry.management_audit.length > 0 && <details className='mt-2 max-w-56'><summary className='cursor-pointer text-xs text-primary'><History size={12} className='mr-1 inline' />Histórico de ajustes</summary>{entry.management_audit.map((event,index) => <p key={index} className='mt-2 text-xs'><b>{event.actor_name || 'Administrador'}</b> · {new Date(event.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}<br />{event.reason}{event.after && <span className='block text-muted-foreground'>Valor: {brl(event.after.amount)} · Pago: {brl(event.after.paid_amount)}</span>}</p>)}</details>}</td><td className='p-3'>{clock(entry.entry_at)}</td><td className='p-3'>{clock(entry.exit_at)}</td><td className='p-3 font-semibold'>{brl(entry.amount)}</td><td className='p-3'>{brl(entry.paid_amount ?? 0)}</td><td className='p-3'>{entry.exit_at ? brl(Math.max(0,entry.amount-(entry.paid_amount ?? 0))) : 'Após saída'}</td><td className='p-3'><span className={`whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${state === 'Pago' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>{state}</span></td><td className='p-3'><div className='flex flex-col gap-2'><Button size='sm' variant='outline' onClick={() => edit(entry)}><Pencil size={13} />Editar ponto e valor</Button>{entry.exit_at && <Button size='sm' variant={state === 'Pago' ? 'ghost' : 'default'} disabled={quickPay.isPending} onClick={() => quickPay.mutate({ entry, paid: state !== 'Pago' })}><Check size={13} />{state === 'Pago' ? 'Marcar pendente' : 'Marcar pago'}</Button>}</div></td></tr>; })}</tbody></table>{!rows.length && <p className='p-8 text-center text-sm text-muted-foreground'>Nenhum ponto encontrado neste período e filtro.</p>}</div>
    </>}
    <Dialog open={Boolean(deduction)} onOpenChange={open => { if (!open && !addDeduction.isPending) setDeduction(null); }}><DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'><DialogHeader><DialogTitle>Adicionar desconto</DialogTitle><DialogDescription>{courier?.name} · {dayLabel(period.start)} a {dayLabel(period.end)}. Desconto separado dos recebimentos de clientes.</DialogDescription></DialogHeader>{deduction && <form className='grid gap-3 sm:grid-cols-2' onSubmit={event => { event.preventDefault(); addDeduction.mutate(deduction); }}>
        <label className='text-sm font-medium'>Data do desconto<input aria-label='Data do desconto' className='field mt-1' type='date' required min={period.start} max={period.end < today ? period.end : today} value={deduction.date} onChange={event => setDeduction({ ...deduction, date: event.target.value })} /></label>
        <label className='text-sm font-medium sm:col-span-2'>Descrição<input aria-label='Descrição do desconto' className='field mt-1' required minLength={3} maxLength={200} placeholder='Ex.: vale, hambúrguer, dinheiro para gasolina' value={deduction.description} onChange={event => setDeduction({ ...deduction, description: event.target.value })} /></label>
        <label className='text-sm font-medium'>Valor (R$)<input aria-label='Valor do desconto' className='field mt-1' inputMode='decimal' required placeholder='0,00' value={deduction.amount} onChange={event => setDeduction({ ...deduction, amount: event.target.value })} /></label>
        <div className='flex flex-wrap items-center justify-end gap-2 sm:col-span-2'><p className='mr-auto text-xs text-muted-foreground'>{deduction.date && (deduction.date < period.start || deduction.date > period.end || deduction.date > today) ? <span className='text-warning'>A data precisa ficar dentro do período selecionado.</span> : 'Informe a descrição e o valor. O saldo será atualizado após salvar.'}</p><Button type='button' variant='outline' disabled={addDeduction.isPending} onClick={() => setDeduction(null)}>Cancelar</Button><Button type='submit' disabled={addDeduction.isPending || !deductionValid}>{addDeduction.isPending ? 'Salvando…' : 'Registrar desconto'}</Button></div>
      </form>}</DialogContent></Dialog>
    <Dialog open={Boolean(cancelling)} onOpenChange={open => { if (!open && !cancelDeduction.isPending) setCancelling(null); }}><DialogContent className='sm:max-w-md'><DialogHeader><DialogTitle>Remover desconto</DialogTitle><DialogDescription>{cancelling ? `${dayLabel(cancelling.entry_date)} · ${cancelling.description} · ${brl(cancelling.amount)}` : ''}</DialogDescription></DialogHeader><form className='space-y-4' onSubmit={event => { event.preventDefault(); if (cancelling) cancelDeduction.mutate({ id: cancelling.id, reason: cancelReason }); }}><label className='block text-sm'>Motivo da remoção<textarea aria-label='Motivo da remoção do desconto' className='field mt-1' required minLength={3} maxLength={300} value={cancelReason} onChange={event => setCancelReason(event.target.value)} /></label><div className='flex justify-end gap-2'><Button type='button' variant='outline' disabled={cancelDeduction.isPending} onClick={() => setCancelling(null)}>Cancelar</Button><Button type='submit' disabled={cancelDeduction.isPending || cancelReason.trim().length < 3}>{cancelDeduction.isPending ? 'Removendo…' : 'Confirmar remoção'}</Button></div></form></DialogContent></Dialog>
    <Dialog open={Boolean(form)} onOpenChange={open => { if (!open && !save.isPending) setForm(null); }}><DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'><DialogHeader><DialogTitle className='flex items-center gap-2'><Clock3 size={20} />{form?.id ? 'Editar ponto e pagamento' : 'Registrar ponto manual'}</DialogTitle><DialogDescription>{courier?.name} · Informe os horários reais e o motivo. Turno aberto não pode ser pago; a saída mantém as regras de liberação das entregas.</DialogDescription></DialogHeader>{form && <form className='space-y-4' onSubmit={event => { event.preventDefault(); save.mutate(form); }}><div className='grid grid-cols-2 gap-3'><label className='text-sm'>Dia<input aria-label='Dia do ponto manual' className='field mt-1' type='date' max={today} required disabled={Boolean(form.id)} value={form.day} onChange={event => { const day = event.target.value; setForm({ ...form, day, entry: `${day}T${form.entry.slice(11)}`, exit: form.exit ? `${day}T${form.exit.slice(11)}` : '' }); }} /></label><label className='text-sm'>Turno<select aria-label='Turno do ponto manual' className='field mt-1' disabled={Boolean(form.id)} value={form.shift} onChange={event => setForm({ ...form, shift: event.target.value as CourierShiftCode })}><option value='morning'>Manhã · 11h–14h</option><option value='night'>Noite · 18h–22h</option></select></label></div><label className='block text-sm'>Entrada real<input aria-label='Entrada real' className='field mt-1' type='datetime-local' required value={form.entry} onChange={event => setForm({ ...form, entry: event.target.value })} /></label><label className='block text-sm'>Saída real (deixe vazia se ainda trabalhando)<input aria-label='Saída real' className='field mt-1' type='datetime-local' value={form.exit} onChange={event => setForm({ ...form, exit: event.target.value })} /></label><div className='grid grid-cols-2 gap-3'><label className='text-sm'>Valor do turno (R$)<input aria-label='Valor do turno' className='field mt-1' inputMode='decimal' required value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} /></label><label className='text-sm'>Valor já pago (R$)<input aria-label='Valor já pago' className='field mt-1' inputMode='decimal' required value={form.paid} onChange={event => setForm({ ...form, paid: event.target.value })} /></label></div><p className='rounded-lg bg-muted p-3 text-xs'>Para marcar pendente, informe R$ 0 no valor pago. Para pagamento parcial, informe apenas o que já pagou. O valor inicial é R$ 60 por turno.</p><label className='block text-sm'>Motivo do registro ou ajuste<textarea aria-label='Motivo do ponto e pagamento' className='field mt-1' required minLength={3} maxLength={500} value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })} placeholder='Ex.: esqueceu de registrar a saída; horário conferido pela loja.' /></label><div className='flex justify-end gap-2'><Button type='button' variant='outline' disabled={save.isPending} onClick={() => setForm(null)}>Cancelar</Button><Button type='submit' disabled={save.isPending || form.reason.trim().length < 3}>{save.isPending ? 'Salvando…' : 'Confirmar e salvar'}</Button></div></form>}</DialogContent></Dialog>
  </section>;
}
