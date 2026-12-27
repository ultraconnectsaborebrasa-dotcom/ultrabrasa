import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { startVisiblePolling } from '@/lib/visible-polling';
import { stableRefresh } from '@/lib/stable-refresh';
import { confirmAction } from '@/lib/confirm-action';

// Temporário: estas funções ainda não constam nos tipos gerados até a migração 0218 ser aplicada.
type UntypedRpc = (...a: [string] | [string, Record<string, unknown>]) => PromiseLike<{ data: unknown; error: Error | null }>;
const untypedRpc: UntypedRpc = (...a) => (supabase.rpc as unknown as UntypedRpc).apply(supabase, a);
const pageSize = 10;
const schema = z.object({
  total: z.number().int().nonnegative(),
  items: z.array(z.object({
    id: z.string().uuid(), phone: z.string(), kind: z.string(), state: z.string(),
    created_at: z.string(), attempts: z.number(), reviewed_at: z.string().nullable(),
    outcome: z.enum(['confirmed','provider_failed','validation','gateway','interrupted','failed','unknown']),
    message_status: z.string().nullable(), http_status: z.string().nullable(),
  })),
});
type Snapshot = z.infer<typeof schema>;
const empty: Snapshot = {total:0,items:[]};
const labels: Record<Snapshot['items'][number]['outcome'],string> = {
  confirmed:'Envio identificado no histórico',
  provider_failed:'Recusa do provedor registrada',
  validation:'Erro interno antes do envio',
  gateway:'Instabilidade do gateway; resultado desconhecido',
  interrupted:'Processamento interrompido; resultado desconhecido',
  failed:'Falha registrada; confira o histórico',
  unknown:'Resultado desconhecido; confira antes de reenviar',
};
const statuses: Record<string,string> = {accepted:'Aceito pelo provedor',sent:'Enviado',delivered:'Entregue',read:'Lido',played:'Reproduzido'};

export function WhatsAppJobReview({onOpenConversation}:{onOpenConversation:(phone:string)=>void}) {
  const [expanded,setExpanded]=useState(false);
  const [archived,setArchived]=useState(false);
  const [page,setPage]=useState(0);
  const [snapshot,setSnapshot]=useState<Snapshot>(empty);
  const [loadedScope,setLoadedScope]=useState('');
  const [pendingTotal,setPendingTotal]=useState(0);
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const sequence=useRef(0);
  const busyRef=useRef(false);
  const scope=JSON.stringify([expanded,page,archived]);
  const visible=scope===loadedScope;
  const refresh=useCallback(async()=>{
    const seq=++sequence.current;
    const result=await untypedRpc('wa_read_job_reviews',{_offset:page*pageSize,_limit:expanded?pageSize:0,_archived:archived});
    const parsed=schema.safeParse(result.data);
    if(seq!==sequence.current)return;
    if(result.error||!parsed.success){setError(true);return;}
    setError(false);
    setSnapshot(previous=>stableRefresh(previous,parsed.data));
    setLoadedScope(scope);
    if(!archived)setPendingTotal(parsed.data.total);
    if(expanded&&page>0&&page*pageSize>=parsed.data.total)setPage(Math.max(0,Math.ceil(parsed.data.total/pageSize)-1));
  },[expanded,page,archived,scope]);
  useEffect(()=>{
    const stop=startVisiblePolling(refresh,expanded?15000:30000);
    return()=>{sequence.current++;stop();};
  },[refresh,expanded]);
  async function run(action:()=>Promise<void>){
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);
    try{await action();await refresh();}catch{toast.error('Não foi possível concluir a revisão. Nenhuma mensagem foi reenviada.');}
    finally{busyRef.current=false;setBusy(false);}
  }
  async function review(id:string){
    if(busyRef.current||!await confirmAction(archived?'Reabrir este registro para revisão? Nenhuma mensagem será enviada.':'Arquivar este registro como revisado? Isso não confirma a entrega nem reenvia a mensagem.'))return;
    await run(async()=>{
      const r=await untypedRpc('wa_archive_job_review',{_id:id,_archive:!archived});
      if(r.error||!r.data)throw new Error('Registro indisponível');
      toast.success(archived?'Revisão reaberta':'Registro arquivado sem reenvio');
    });
  }
  async function reconcile(){
    await run(async()=>{
      const r=await untypedRpc('wa_reconcile_job_reviews');
      if(r.error)throw r.error;
      toast.success(r.data ? `${r.data} identificadores conferidos com eventos já recebidos. Nenhum reenvio.`:'Nenhum evento vinculável para conciliar.');
    });
  }
  return <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
    <button type="button" aria-expanded={expanded} className="w-full text-left font-semibold text-destructive" onClick={()=>{setExpanded(v=>!v);setArchived(false);setPage(0);}}>Envios que precisam de revisão · {error?'—':pendingTotal} <span className="text-xs text-muted-foreground">{expanded?'▴':'▾'}</span></button>
    {error&&<p role="status" className="mt-2 text-xs text-muted-foreground">Não foi possível carregar a revisão. Tente novamente após a atualização do sistema.</p>}
    {expanded&&<div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={archived?'outline':'secondary'} disabled={busy} onClick={()=>{setArchived(false);setPage(0);}}>Pendentes</Button>
        <Button size="sm" variant={archived?'secondary':'outline'} disabled={busy} onClick={()=>{setArchived(true);setPage(0);}}>Arquivados</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={()=>void reconcile()}>Conciliar status recebidos</Button>
      </div>
      <p className="text-xs text-muted-foreground">Revisar ou arquivar nunca dispara mensagens. Os registros ambíguos não devem ser reenviados sem conferência.</p>
      {!error&&!visible&&<p role="status" className="text-xs text-muted-foreground">Carregando registros…</p>}
      {!error&&visible&&snapshot.items.length===0&&<p className="text-xs text-muted-foreground">Nenhum registro nesta lista.</p>}
      {visible&&snapshot.items.map(j=><div className="space-y-1 rounded-lg bg-card p-2" key={j.id}>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={()=>onOpenConversation(j.phone)}>+{j.phone}</Button>
          <span className="text-xs text-muted-foreground">{new Date(j.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})} · {j.attempts} tentativa(s)</span>
        </div>
        <div className="text-xs font-medium">{labels[j.outcome]}{j.http_status?` · HTTP ${j.http_status}`:''}</div>
        {j.outcome==='confirmed'&&j.message_status&&<div className="text-xs text-muted-foreground">{statuses[j.message_status]??j.message_status}</div>}
        {j.outcome==='validation'&&<div className="text-xs text-muted-foreground">Dados rejeitados antes de chamar o provedor.</div>}
        <Button variant="outline" size="sm" disabled={busy||error} onClick={()=>void review(j.id)}>{archived?'Reabrir revisão':'Arquivar revisado'}</Button>
      </div>)}
      {visible&&snapshot.total>pageSize&&<div className="flex items-center justify-between gap-2 text-xs">
        <Button size="sm" variant="outline" disabled={page===0||busy} onClick={()=>setPage(v=>v-1)}>Anterior</Button>
        <span>{page+1} de {Math.ceil(snapshot.total/pageSize)} · {snapshot.total} registros</span>
        <Button size="sm" variant="outline" disabled={(page+1)*pageSize>=snapshot.total||busy} onClick={()=>setPage(v=>v+1)}>Próxima</Button>
      </div>}
    </div>}
  </section>;
}
