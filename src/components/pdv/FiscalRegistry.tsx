import { isFiscalCombo } from '@/lib/fiscal-combos';
import { confirmAction } from '@/lib/confirm-action';
import { FiscalIssuancePanel } from './FiscalIssuancePanel';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Search } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useStore } from '@/lib/pdv-store';
import { FISCAL_STATUS_LABELS, FISCAL_TEMPLATES, fiscalFieldErrors, type FiscalProfile, type FiscalStatus } from '@/lib/fiscal';

const input = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const badge: Record<FiscalStatus | 'none', string> = { none: 'bg-muted text-muted-foreground', provisional: 'bg-amber-100 text-amber-900', pending: 'bg-red-100 text-red-900', validated: 'bg-emerald-100 text-emerald-900' };

export function FiscalRegistry() {
  const products = useStore(s => s.products);
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'none' | 'combo' | FiscalStatus>('all');
  const [edit, setEdit] = useState<FiscalProfile | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [importResult, setImportResult] = useState<{matched: number; expected: number; unmatched: {name:string;reason:string}[]; pendingOrigin: string[]} | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const profiles = useQuery({ queryKey: ['fiscal-profiles'], queryFn: async () => {
    const { data, error } = await supabase.from('product_fiscal_profiles').select('*'); if (error) throw error;
    return new Map((data as FiscalProfile[]).map(p => [p.product_id, p]));
  } });
  const history = useQuery({ enabled: !!historyFor, queryKey: ['fiscal-history', historyFor], queryFn: async () => {
    const { data, error } = await supabase.from('product_fiscal_history').select('id,after,reason,actor_name,created_at').eq('product_id', historyFor!).order('created_at', { ascending: false }).limit(30); if (error) throw error; return data;
  } });
  const rows = useMemo(() => {
    const q = search.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return products.filter(p => p?.id && p.name).map(p => ({ product: p, profile: profiles.data?.get(p.id) ?? null, combo: isFiscalCombo(p.name) }))
      .filter(r => !q || r.product.name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().includes(q))
      .filter(r => filter === 'all' || (filter === 'combo' ? r.combo : !r.combo && (filter === 'none' ? !r.profile : r.profile?.status === filter)))
      .sort((a, b) => a.product.name.localeCompare(b.product.name, 'pt-BR'));
  }, [products, profiles.data, search, filter]);
  const counts = useMemo(() => { const c = { none: 0, provisional: 0, pending: 0, validated: 0, combo: 0 }; for (const p of products) { if (!p?.id) continue; if (isFiscalCombo(p.name)) { c.combo++; continue; } const f = profiles.data?.get(p.id); c[f ? f.status : 'none']++; } return c; }, [products, profiles.data]);
  function open(id: string, name: string) {
    const f = profiles.data?.get(id);
    setReason(''); setEdit(f ? { ...f, product_name: name } : { product_id: id, product_name: name, supply_type: 'resale', ncm: '', cest: '', cfop: '', csosn: '', origin: '0', status: 'provisional', notes: '' });
  }
  const errors = edit ? fiscalFieldErrors(edit) : [];
  async function save() {
    if (!edit || errors.length) return; setBusy(true);
    const { error } = await supabase.rpc('save_product_fiscal_emission_profile', { input: { ...edit, reason } });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Cadastro fiscal salvo.'); setEdit(null);
    void client.invalidateQueries({ queryKey: ['fiscal-profiles'] }); void client.invalidateQueries({ queryKey: ['fiscal-history'] });
  }
  async function applyApproved() {
    if (!await confirmAction('Aplicar os códigos aprovados pelo contador aos produtos identificados de forma única no cadastro? Revendas sem origem confirmada ficarão pendentes. O envio de nota real exige homologação autorizada e confirmação da venda.', 'Aplicar tabela fiscal')) return;
    setBusy(true); setImportResult(null);
    try {
      const { data, error } = await supabase.rpc('apply_ultrabrasa_fiscal_20261223');
      if (error) throw error;
      const result = data as unknown as NonNullable<typeof importResult>;
      setImportResult(result); toast.success('Tabela fiscal aplicada aos produtos identificados.');
      void client.invalidateQueries({ queryKey: ['fiscal-profiles'] }); void client.invalidateQueries({ queryKey: ['fiscal-history'] });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível aplicar a tabela fiscal.'); }
    finally { setBusy(false); }
  }
  const set = (patch: Partial<FiscalProfile>) => setEdit(e => e && { ...e, ...patch });
  return <section aria-label="Cadastro fiscal dos produtos" className="space-y-4">
    <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Emitir e consultar notas fiscais (homologação e produção)</summary><div className="mt-4"><FiscalIssuancePanel /></div></details>
    <div className="rounded-xl border bg-amber-50 p-4 text-sm text-amber-950">Os códigos fiscais são <b>provisórios</b> até o contador conferir. Somente produtos marcados como <b>Validado pelo contador</b> poderão ter nota emitida. Este cadastro não altera estoque, vendas, caixa ou pedidos.</div>
    <div className="rounded-xl border p-4 space-y-2">
      <Button disabled={busy} onClick={applyApproved}>Aplicar tabela fiscal aprovada em 23/12/2026</Button>
      <p className="text-xs text-muted-foreground">Ação de administrador. Importação auditada, sem alterar o estoque ou transmitir notas reais.</p>
      {importResult && <div role="status" className="text-sm space-y-1"><p>{importResult.matched} de {importResult.expected} produtos identificados.</p>{importResult.unmatched.map(p => <p key={p.name}>{p.name}: {p.reason}</p>)}{importResult.pendingOrigin.length > 0 && <p>Confirmar origem: {importResult.pendingOrigin.join(', ')}</p>}</div>}
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {(['none', 'provisional', 'pending', 'validated', 'combo'] as const).map(k => <button key={k} onClick={() => setFilter(filter === k ? 'all' : k)} className={`rounded-xl border p-3 text-left ${filter === k ? 'ring-2 ring-primary' : ''}`}><div className="text-2xl font-bold">{counts[k]}</div><div className="text-xs text-muted-foreground">{k === 'combo' ? 'Combos (composição)' : k === 'none' ? 'Sem cadastro' : FISCAL_STATUS_LABELS[k]}</div></button>)}
    </div>
    <label className="relative block"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="Buscar produto" className={`${input} pl-9`} placeholder="Buscar produto" value={search} onChange={e => setSearch(e.target.value)} /></label>
    {profiles.error && <p role="alert" className="text-sm text-destructive">Não foi possível carregar o cadastro fiscal.</p>}
    <ul className="divide-y rounded-xl border">
      {rows.map(({ product, profile, combo }) => <li key={product.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3">
        <div className="min-w-0"><div className="truncate font-medium">{product.name}</div>
          <div className="text-xs text-muted-foreground">{profile ? `${profile.supply_type === 'own' ? 'Fabricação própria' : 'Revenda'} · NCM ${profile.ncm || '—'} · CFOP ${profile.cfop || '—'} · CSOSN ${profile.csosn || '—'}` : product.category}</div>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${badge[profile?.status ?? 'none']}`}>{combo ? 'Emissão por componentes' : profile ? FISCAL_STATUS_LABELS[profile.status] : 'Sem cadastro fiscal'}</span></div>
        <div className="flex shrink-0 gap-1">{!combo && profile && <Button size="icon" variant="ghost" aria-label={`Histórico de ${product.name}`} onClick={() => setHistoryFor(product.id)}><History className="h-4 w-4" /></Button>}{!combo && <Button size="sm" variant="outline" onClick={() => open(product.id, product.name)}>{profile ? 'Editar' : 'Cadastrar'}</Button>}</div>
      </li>)}
      {!rows.length && <li className="p-6 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</li>}
    </ul>
    {edit && <div role="dialog" aria-modal="true" aria-label="Editar cadastro fiscal" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setEdit(null)}>
      <div className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl bg-background p-5" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">{edit.product_name}</h2>
        <label className="block text-sm">Preencher com modelo (somente este produto)
          <select className={input} value="" onChange={e => { const t = FISCAL_TEMPLATES.find(x => x.id === e.target.value); if (t) set({ supply_type: t.supply_type, ncm: t.ncm, cest: t.cest, cfop: t.cfop, csosn: t.csosn, notes: t.notes, status: 'provisional' }); }}>
            <option value="">Escolher modelo provisório…</option>{FISCAL_TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">Tipo<select className={input} value={edit.supply_type} onChange={e => set({ supply_type: e.target.value as 'own' | 'resale' })}><option value="own">Fabricação própria</option><option value="resale">Revenda</option></select></label>
          <label className="text-sm">Origem<select className={input} value={edit.origin} onChange={e => set({ origin: e.target.value })}><option value="0">0 — Nacional</option>{['1','2','3','4','5','6','7','8'].map(o => <option key={o} value={o}>{o}</option>)}</select></label>
          <label className="text-sm">NCM<input className={input} inputMode="numeric" value={edit.ncm ?? ''} onChange={e => set({ ncm: e.target.value })} placeholder="8 dígitos" /></label>
          <label className="text-sm">CEST<input className={input} inputMode="numeric" value={edit.cest ?? ''} onChange={e => set({ cest: e.target.value })} placeholder="Só se confirmado" /></label>
          <label className="text-sm">CFOP<input className={input} inputMode="numeric" value={edit.cfop ?? ''} onChange={e => set({ cfop: e.target.value })} placeholder="4 dígitos" /></label>
          <label className="text-sm">CSOSN<input className={input} inputMode="numeric" value={edit.csosn ?? ''} onChange={e => set({ csosn: e.target.value })} placeholder="3 dígitos" /></label>
        </div>
        <div className="grid grid-cols-2 gap-3"><label className="text-sm">CST PIS<input aria-label="CST PIS" className={input} inputMode="numeric" maxLength={2} value={edit.pis_cst ?? ''} onChange={e => set({ pis_cst: e.target.value })} placeholder="Conferir com contador" /></label><label className="text-sm">CST COFINS<input aria-label="CST COFINS" className={input} inputMode="numeric" maxLength={2} value={edit.cofins_cst ?? ''} onChange={e => set({ cofins_cst: e.target.value })} placeholder="Conferir com contador" /></label></div>
        <p className="text-xs text-muted-foreground">Não copie códigos de outro produto. A produção exige homologação autorizada; tributações com alíquotas, crédito ou ST precisam de configuração complementar.</p>
        <label className="block text-sm">Situação<select className={input} value={edit.status} onChange={e => set({ status: e.target.value as FiscalStatus })}>{(Object.keys(FISCAL_STATUS_LABELS) as FiscalStatus[]).map(s => <option key={s} value={s}>{FISCAL_STATUS_LABELS[s]}</option>)}</select></label>
        <label className="block text-sm">Observações<textarea className="w-full rounded-md border bg-background p-2 text-sm" rows={2} value={edit.notes} onChange={e => set({ notes: e.target.value })} /></label>
        <label className="block text-sm">Motivo da alteração<input className={input} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex.: conferido pelo contador" /></label>
        {errors.map(e => <p key={e} role="alert" className="text-sm text-destructive">{e}</p>)}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button disabled={busy || errors.length > 0} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</Button></div>
      </div></div>}
    {historyFor && <div role="dialog" aria-modal="true" aria-label="Histórico fiscal" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setHistoryFor(null)}>
      <div className="max-h-[80vh] w-full max-w-lg space-y-2 overflow-y-auto rounded-xl bg-background p-5" onClick={e => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">Histórico fiscal</h2>
        {(history.data ?? []).map(h => { const a = h.after as Partial<FiscalProfile>; return <div key={h.id} className="rounded-lg border p-2 text-sm"><div className="text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString('pt-BR')} · {h.actor_name ?? 'Administrador'}</div><div>NCM {a.ncm || '—'} · CEST {a.cest || '—'} · CFOP {a.cfop || '—'} · CSOSN {a.csosn || '—'} · {a.status ? FISCAL_STATUS_LABELS[a.status] : ''}</div>{h.reason && <div className="text-xs">Motivo: {h.reason}</div>}</div>; })}
        <div className="flex justify-end"><Button variant="outline" onClick={() => setHistoryFor(null)}>Fechar</Button></div>
      </div></div>}
  </section>;
}

