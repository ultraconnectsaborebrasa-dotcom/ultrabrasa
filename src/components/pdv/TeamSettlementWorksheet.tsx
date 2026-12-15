import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ClipboardList, History, Plus, RefreshCw, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { brl } from '@/lib/pdv-store';
import { saoPauloDay } from '@/lib/courier-operations';
import { settlementAmount, teamEntrySignedAmount, teamEntryStatus, TEAM_ENTRY_LABELS, type TeamSettlementData, type TeamSettlementRow } from '@/lib/team-settlement';

const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR');
type NewEntry = { person: string; date: string; kind: 'consumption' | 'debt' | 'credit'; description: string; amount: string };

export function TeamSettlementWorksheet() {
  const client = useQueryClient();
  const [from, setFrom] = useState(() => `${saoPauloDay().slice(0, 7)}-01`);
  const [to, setTo] = useState(saoPauloDay);
  const [person, setPerson] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState<NewEntry | null>(null);
  const key = useRef<string | null>(null);
  const [review, setReview] = useState<TeamSettlementRow | null>(null);
  const [settled, setSettled] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = useQuery({
    queryKey: ['team-settlement', from, to, person, offset],
    queryFn: async () => {
      const result = await supabase.rpc('read_team_settlement', { p_from: from, p_to: to, p_person: person, p_offset: offset });
      if (result.error) throw new Error(result.error.message);
      return result.data as unknown as TeamSettlementData;
    }, refetchInterval: 30_000, refetchIntervalInBackground: false,
  });
  const data = query.data;
  const people = (data?.people ?? []).filter(item => item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').includes(search.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')));
  function refresh() {
    void client.invalidateQueries({ queryKey: ['team-settlement'] });
    void client.invalidateQueries({ queryKey: ['courier-operations'] });
  }
  function openNew() {
    key.current = crypto.randomUUID();
    setError('');
    setDraft({ person, date: saoPauloDay(), kind: 'consumption', description: '', amount: '' });
  }
  async function addEntry() {
    if (!draft || busy) return;
    const amount = settlementAmount(draft.amount);
    if (!draft.person || !draft.date || draft.description.trim().length < 3 || amount === null || amount <= 0) { setError('Escolha a pessoa e informe data, descrição e valor maior que zero.'); return; }
    key.current ??= crypto.randomUUID();
    setBusy(true); setError('');
    try {
      const result = await supabase.rpc('add_team_settlement_entry', { p_id: key.current, p_person: draft.person, p_date: draft.date, p_kind: draft.kind, p_description: draft.description.trim(), p_amount: amount });
      if (result.error) throw new Error(result.error.message);
      toast.success('Lançamento registrado.'); setDraft(null); key.current = null; refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível registrar.'); }
    finally { setBusy(false); }
  }
  async function saveReview(cancel = false) {
    if (!review || busy) return;
    const amount = settlementAmount(settled);
    if (amount === null || amount > Number(review.amount)) { setError(`Informe um valor de zero até ${brl(review.amount)}.`); return; }
    if ((cancel || amount < Number(review.settled_amount)) && reason.trim().length < 3) { setError('Informe o motivo da correção.'); return; }
    if (cancel && Number(review.settled_amount) > 0) { setError('Desfaça a quitação antes de cancelar.'); return; }
    setBusy(true); setError('');
    try {
      const result = review.source === 'shift'
        ? await supabase.rpc('set_courier_shift_payment', { p_entry_id: review.id, p_paid_amount: amount })
        : await supabase.rpc('update_team_settlement_entry', { p_id: review.id, p_settled: amount, p_cancel: cancel, p_reason: reason.trim() });
      if (result.error) throw new Error(result.error.message);
      toast.success(cancel ? 'Lançamento cancelado.' : 'Acerto atualizado.'); setReview(null); refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar.'); }
    finally { setBusy(false); }
  }
  function openReview(row: TeamSettlementRow) { setReview(row); setSettled(String(row.settled_amount)); setReason(''); setError(''); }
  const summaries = data ? [
    ['Falta pagar à equipe', data.totals.owed], ['Saldo da equipe com a loja', -data.totals.receivable],
    ['Já pago à equipe', data.totals.paid], ['Já acertado com a loja', data.totals.received],
  ] as const : [];
  return <section aria-label="Planilha de acertos da equipe" className="space-y-5">
    <header className="flex flex-wrap items-center gap-3 border-b pb-4"><ClipboardList className="text-primary" size={26} /><h2 className="min-w-0 flex-1 text-xl font-bold">Acertos da equipe</h2><Button variant="outline" size="icon" aria-label="Atualizar planilha" title="Atualizar planilha" disabled={query.isFetching} onClick={refresh}><RefreshCw size={18} /></Button><Button onClick={openNew}><Plus size={18} />Novo lançamento</Button></header>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm">Buscar pessoa<input className="field mt-1" type="search" value={search} placeholder="Nome do funcionário ou motoboy" onChange={e => setSearch(e.target.value)} /></label>
      <label className="text-sm">Pessoa<select className="field mt-1" value={person} onChange={e => { setPerson(e.target.value); setOffset(0); }}><option value="">Toda a equipe</option>{people.map(item => <option key={item.key} value={item.key}>{item.name} · {item.label}</option>)}</select></label>
      <label className="text-sm">De<input className="field mt-1" type="date" value={from} onChange={e => { setFrom(e.target.value); setOffset(0); }} /></label>
      <label className="text-sm">Até<input className="field mt-1" type="date" value={to} onChange={e => { setTo(e.target.value); setOffset(0); }} /></label>
    </div>
    {query.isPending && <p role="status">Carregando acertos…</p>}
    {query.error && <p role="alert" className="text-destructive">{query.error.message}</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{summaries.map(([label, value]) => <div key={label} className="border-l-2 border-primary py-2 pl-3"><p className="text-xs text-muted-foreground">{label}</p><strong className="block text-xl">{brl(value)}</strong></div>)}</div>
    <div className="overflow-x-auto border-y"><table className="w-full min-w-[900px] text-sm"><thead className="bg-muted text-left"><tr>{['Data', 'Pessoa', 'Tipo', 'Descrição', 'Valor', 'Quitado', 'Pendente', 'Situação', 'Conferência'].map(title => <th key={title} className="p-3 font-semibold">{title}</th>)}</tr></thead><tbody>{data?.rows.map(row => <tr key={`${row.source}-${row.id}`} className={`border-b ${row.cancelled ? 'text-muted-foreground' : ''}`}><td className="whitespace-nowrap p-3">{dateLabel(row.entry_date)}</td><td className="max-w-40 break-words p-3 font-semibold">{row.person_name}</td><td className="p-3">{TEAM_ENTRY_LABELS[row.kind]}</td><td className="max-w-64 break-words p-3">{row.description}</td><td className="whitespace-nowrap p-3">{brl(teamEntrySignedAmount(row.kind, row.amount))}</td><td className="whitespace-nowrap p-3">{brl(row.settled_amount)}</td><td className="whitespace-nowrap p-3 font-bold text-primary">{row.cancelled ? '—' : brl(teamEntrySignedAmount(row.kind, row.pending))}</td><td className="p-3">{teamEntryStatus(row)}</td><td className="p-3"><Button size="sm" variant="outline" onClick={() => openReview(row)}><History size={14} />{row.cancelled || row.open_shift ? 'Ver' : 'Conferir'}</Button></td></tr>)}</tbody></table>{data && !data.rows.length && <p className="py-8 text-center text-muted-foreground">Nenhum lançamento neste período.</p>}</div>
    {data && data.count > 100 && <div className="flex items-center justify-end gap-3"><span className="text-sm text-muted-foreground">{offset + 1}–{Math.min(offset + 100, data.count)} de {data.count}</span><Button variant="outline" size="icon" aria-label="Página anterior" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}><ChevronLeft /></Button><Button variant="outline" size="icon" aria-label="Próxima página" disabled={offset + 100 >= data.count} onClick={() => setOffset(offset + 100)}><ChevronRight /></Button></div>}
    {draft && <div role="dialog" aria-modal="true" aria-label="Novo lançamento da equipe" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-background/95 p-4"><form className="w-full max-w-lg space-y-4 rounded-lg border bg-card p-5 shadow-lg" onSubmit={e => { e.preventDefault(); void addEntry(); }}><div className="flex items-center gap-3"><h3 className="flex-1 text-xl font-bold">Novo lançamento</h3><Button type="button" variant="ghost" size="icon" aria-label="Fechar lançamento" disabled={busy} onClick={() => setDraft(null)}><X /></Button></div>
      <label className="block text-sm">Pessoa<select className="field mt-1" required value={draft.person} onChange={e => { key.current = null; setDraft({ ...draft, person: e.target.value }); }}><option value="">Selecione a pessoa</option>{data?.people.map(item => <option key={item.key} value={item.key}>{item.name} · {item.label}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-sm">Data<input className="field mt-1" type="date" required value={draft.date} onChange={e => { key.current = null; setDraft({ ...draft, date: e.target.value }); }} /></label><label className="text-sm">Tipo<select className="field mt-1" value={draft.kind} onChange={e => { const kind = e.target.value; if (kind === 'consumption' || kind === 'debt' || kind === 'credit') { key.current = null; setDraft({ ...draft, kind }); } }}><option value="consumption">Consumo</option><option value="debt">Outra pendência</option><option value="credit">Valor a pagar</option></select></label></div>
      <label className="block text-sm">Descrição<input className="field mt-1" maxLength={300} minLength={3} required placeholder={draft.kind === 'consumption' ? 'Ex.: almoço e refrigerante' : 'Motivo do lançamento'} value={draft.description} onChange={e => { key.current = null; setDraft({ ...draft, description: e.target.value }); }} /></label>
      <label className="block text-sm">Valor (R$)<input className="field mt-1" inputMode="decimal" required placeholder="0,00" value={draft.amount} onChange={e => { key.current = null; setDraft({ ...draft, amount: e.target.value }); }} /></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>Cancelar</Button><Button type="submit" disabled={busy}><Save size={16} />{busy ? 'Salvando…' : 'Registrar lançamento'}</Button></div>
    </form></div>}
    {review && <div role="dialog" aria-modal="true" aria-label="Conferir acerto da equipe" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-background/95 p-4"><div className="w-full max-w-lg space-y-4 rounded-lg border bg-card p-5 shadow-lg"><div className="flex items-start gap-3"><div className="min-w-0 flex-1"><h3 className="break-words text-xl font-bold">{review.person_name}</h3><p className="break-words text-sm text-muted-foreground">{review.description} · {dateLabel(review.entry_date)}</p></div><Button variant="ghost" size="icon" aria-label="Fechar conferência" disabled={busy} onClick={() => setReview(null)}><X /></Button></div><div className="flex justify-between border-y py-3"><span>Valor do lançamento</span><strong>{brl(review.amount)}</strong></div>
      {!review.cancelled && !review.open_shift && <><label className="block text-sm font-semibold">{review.kind === 'credit' || review.kind === 'shift' ? 'Total já pago à pessoa (R$)' : 'Total já acertado com a loja (R$)'}<input className="field mt-1" inputMode="decimal" value={settled} onChange={e => setSettled(e.target.value)} /></label><Button variant="outline" size="sm" onClick={() => setSettled(String(review.amount))}>Preencher quitação total</Button><label className="block text-sm">Observação / motivo da correção<textarea className="field mt-1" rows={2} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /></label>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-2">{review.source === 'entry' && Number(review.settled_amount) === 0 && <Button variant="outline" className="text-destructive" disabled={busy} onClick={() => void saveReview(true)}>Cancelar lançamento</Button>}<Button disabled={busy} onClick={() => void saveReview()}><Save size={16} />{busy ? 'Salvando…' : 'Salvar acerto'}</Button></div></>}
      {review.open_shift && <p className="text-sm text-warning">Aguardando a saída do turno para liberar o pagamento.</p>}
      {review.audit.length > 0 && <details><summary className="cursor-pointer text-sm font-semibold">Histórico de conferências</summary><ul className="mt-3 max-h-48 space-y-3 overflow-y-auto text-xs text-muted-foreground">{review.audit.map((event, index) => <li key={index}><b>{event.action === 'created' ? 'Lançamento registrado' : event.action === 'cancelled' ? 'Cancelado' : 'Quitação atualizada'}</b> · {new Date(event.at).toLocaleString('pt-BR')}<span className="block">{event.actor_name ?? 'Administrador'}{event.settled !== undefined ? ` · ${brl(event.settled)}` : ''}{event.reason ? ` · ${event.reason}` : ''}</span></li>)}</ul></details>}
    </div></div>}
  </section>;
}