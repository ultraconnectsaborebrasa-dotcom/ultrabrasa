import {useEffect,useRef,useState} from 'react';
import {useServerFn} from '@tanstack/react-start';
import {Activity,AlertTriangle,Database,RefreshCw,Wifi,Workflow,Truck,ReceiptText} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {getPdvSyncMetrics,useSyncStatus} from '@/lib/pdv-cloud';
import {pdvDeltaEnabled,setPdvDeltaEnabled} from '@/lib/pdv-delta-preference';
import {getOperationalHealth} from '@/lib/operational-health.functions';
import type {HealthResult,OperationalHealth} from '@/lib/operational-health';

const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const date=(value:string)=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
const value=(n:number|null|undefined)=>n==null?'Não medido':fmt.format(n);

function Metric({label,content,detail,warning=false}:{label:string;content:string;detail?:string;warning?:boolean}){
  return <div className="rounded-xl border bg-card p-3 sm:p-4">
    <p className="text-xs font-semibold text-muted-foreground">{label}</p>
    <p className={`mt-1 break-words font-display text-xl font-bold tabular-nums sm:text-2xl ${warning?'text-warning':'text-foreground'}`}>{content}</p>
    {detail&&<p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
  </div>;
}
function QueueRow({label,count,warning=false}:{label:string;count:number;warning?:boolean}){
  return <div className="flex items-center justify-between gap-3 border-b py-2.5 last:border-0">
    <span className="text-sm">{label}</span><span className={`rounded-md px-2 py-1 text-sm font-semibold tabular-nums ${warning&&count>0?'bg-warning/15 text-warning':'bg-muted text-foreground'}`}>{fmt.format(count)}</span>
  </div>;
}
function Snapshot({health}:{health:OperationalHealth}){
  const d=health.database,q=health.queues;
  const total=d?.commits!=null&&d.rollbacks!=null?d.commits+d.rollbacks:0;
  return <>
    <section aria-label="Banco de dados" className="space-y-3">
      <h3 className="flex items-center gap-2 text-base font-semibold"><Database size={18} className="text-primary"/> Banco de dados</h3>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Conexões do banco" content={d?.connections!=null?`${fmt.format(d.connections)} / ${fmt.format(d.max_connections)}`:'Não medido'} detail="Banco atual / limite do servidor" warning={Boolean(d?.connections!=null&&d.max_connections>0&&d.connections/d.max_connections>=.8)}/>
        <Metric label="Cache de leitura" content={d?.cache_pct==null?'Não medido':`${value(d.cache_pct)}%`} detail="Estatística acumulada do PostgreSQL"/>
        <Metric label="Tamanho do banco" content={d?.size_bytes==null?'Não medido':`${fmt.format(d.size_bytes/1024/1024)} MB`} detail="Não inclui armazenamento de mídia externo"/>
        <Metric label="Reversões acumuladas" content={value(d?.rollbacks)} detail={total>0&&d?.rollbacks!=null?`${fmt.format(100*d.rollbacks/total)}% das transações; não equivale a erros de pedidos`:'Contador, não taxa de falhas'}/>
      </div>
      <p className="text-xs text-muted-foreground">{d?.stats_reset?`Contadores desde ${date(d.stats_reset)}.`:'Data de início dos contadores não informada.'} CPU, RAM, créditos e saúde de impressoras não são medidos por este diagnóstico.</p>
    </section>
    <div className="grid gap-3 lg:grid-cols-2">
      <section aria-label="WhatsApp e automações" className="rounded-xl border bg-card p-4">
        <h3 className="mb-2 flex items-center gap-2 text-base font-semibold"><Workflow size={18} className="text-primary"/> WhatsApp e automações</h3>
        <QueueRow label="Tarefas prontas para executar" count={q.whatsapp_due}/>
        <QueueRow label="Tarefas com falha ou resultado incerto" count={q.whatsapp_unresolved} warning/>
        <QueueRow label="Webhooks aguardando processamento" count={q.webhooks_due}/>
        <QueueRow label="Fluxos prontos para executar" count={q.flows_due}/>
        <QueueRow label="Fluxos não resolvidos" count={q.flows_unresolved} warning/>
        <p className="mt-3 text-xs text-muted-foreground">Robô: {health.robot?.auto_reply_enabled?'ativado':health.robot?'desativado':'não medido'} · Estado da conta: {health.robot?.account_state??'não medido'}. Não é um teste de conexão com a Meta.</p>
      </section>
      <section aria-label="Entregas e comprovantes" className="rounded-xl border bg-card p-4">
        <h3 className="mb-2 flex items-center gap-2 text-base font-semibold"><Truck size={18} className="text-primary"/> Entregas e comprovantes</h3>
        <QueueRow label="Entregas ativas" count={q.deliveries_active}/>
        <QueueRow label="Notificações pendentes" count={q.push_pending}/>
        <QueueRow label="Notificações com falha ou resultado incerto" count={q.push_unresolved} warning/>
        <QueueRow label="Comprovantes para conferência" count={q.receipts_pending}/>
        <QueueRow label="Fila da integração externa (aptos a tentar)" count={q.external_due} warning/>
        <p className="mt-3 text-xs text-muted-foreground">A fila externa pode conter registros antigos. Não representa a quantidade de entregas em andamento e não é reenviada por este painel.</p>
      </section>
    </div>
    <section className="rounded-xl border bg-card p-4" aria-label="Sincronização PDV">
      <h3 className="flex items-center gap-2 text-base font-semibold"><ReceiptText size={18} className="text-primary"/> Estado compartilhado do PDV</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <p className="text-sm text-muted-foreground">Revisão: <b className="text-foreground">{value(health.pdv?.revision)}</b></p>
        <p className="text-sm text-muted-foreground">Última alteração: <b className="text-foreground">{health.pdv?date(health.pdv.updated_at):'Não medido'}</b></p>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Uma revisão antiga pode ser normal quando não há movimentação.</p>
    </section>
  </>;
}
export function SystemHealthPanel(){
  const read=useServerFn(getOperationalHealth);
  const sync=useSyncStatus();
  const [delta,setDelta]=useState(false),[deltaError,setDeltaError]=useState(false);
  const [syncMetrics,setSyncMetrics]=useState(getPdvSyncMetrics);
  useEffect(()=>setDelta(pdvDeltaEnabled()),[]);
  function toggleDelta(){const next=!delta;const ok=setPdvDeltaEnabled(next);setDelta(pdvDeltaEnabled());setDeltaError(!ok);}
  const [result,setResult]=useState<HealthResult|null>(null),[loading,setLoading]=useState(false);
  const [failed,setFailed]=useState(false);
  const flight=useRef(false),active=useRef(true);
  async function refresh(){
    if(flight.current)return;
    flight.current=true;setLoading(true);setFailed(false);setSyncMetrics(getPdvSyncMetrics());
    try{const next=await read();if(active.current){if(next.status==='ok'||!result)setResult(next);else setFailed(true);}}
    catch{if(active.current)setFailed(true);}
    finally{flight.current=false;if(active.current)setLoading(false);}
  }
  useEffect(()=>{active.current=true;void refresh();return()=>{active.current=false;};},[]);
  return <div className="mx-auto max-w-7xl space-y-5" aria-label="Saúde do sistema">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="flex items-center gap-2 font-display text-2xl font-bold"><Activity className="text-primary" size={24}/> Saúde do sistema</h2><p className="mt-1 text-sm text-muted-foreground">Diagnóstico somente leitura. Atualize sob demanda.</p></div>
      <Button onClick={()=>void refresh()} disabled={loading} variant="outline" className="gap-2"><RefreshCw size={16} className={loading?'animate-spin':''}/>{loading?'Consultando…':'Atualizar diagnóstico'}</Button>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm">
      <div className="flex items-center gap-2"><Wifi size={18} className={sync==='live'?'text-success':'text-warning'}/> <span>Este computador: <b>{sync==='live'?'conectado':sync==='offline'?'sem conexão':'reconectando'}</b></span></div>
      <span className="text-xs text-muted-foreground">{result?.status==='ok'? `Diagnóstico em ${date(result.health.checked_at)}`:'Diagnóstico ainda não disponível'}</span>
    </div>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3" aria-label="Sincronização incremental experimental">
      <div><h3 className="text-sm font-semibold">Sincronização incremental (teste)</h3><p className="mt-1 text-xs text-muted-foreground">Ative individualmente nos computadores administrativos após validar o piloto. Se falhar, a leitura completa continua automaticamente. Não muda salvamentos.</p>
      <p className="mt-1 text-xs text-muted-foreground">Nesta sessão: {syncMetrics.delta} incrementais · {syncMetrics.full} completas · {syncMetrics.fallback} retornos ao modo completo (atualize o diagnóstico).</p>
      <p className="mt-1 text-xs text-muted-foreground">Salvamentos confirmados: {value(syncMetrics.saved)} · falhas: {value(syncMetrics.saveFailures)} · último envio: {value(syncMetrics.lastSaveChars)} caracteres JSON. Contadores locais desde a abertura da página; não são métricas globais.</p>
      <p className="mt-1 text-xs text-muted-foreground">Última gravação: {value(syncMetrics.lastSaveMs)} ms · leitura completa: {value(syncMetrics.lastFullMs)} ms · incremental: {value(syncMetrics.lastDeltaMs)} ms (tempo da chamada, não inclui fila).</p>
      {delta&&<p className="mt-1 text-xs text-muted-foreground">Amostras do piloto, JSON sem compressão: completa {value(syncMetrics.lastFullChars)} caracteres · incremental {value(syncMetrics.lastDeltaChars)} caracteres (inclui inventário quando usado). Não equivale a bytes transferidos ou economia da fatura.</p>}
      {deltaError&&<p role="alert" className="text-xs text-warning">Não foi possível alterar a preferência local.</p>}</div>
      <Button variant="outline" aria-pressed={delta} onClick={toggleDelta}>{delta?'Desativar teste':'Ativar teste neste navegador'}</Button>
    </section>
    {failed&&<p role="alert" className="rounded-xl border border-warning p-3 text-sm text-warning"><AlertTriangle className="mr-2 inline" size={16}/>Não foi possível atualizar. {result?.status==='ok'?'Exibindo a última leitura.':'Tente novamente.'}</p>}
    {result?.status==='ok'?<Snapshot health={result.health}/>:result?.status==='not_configured'?<p role="status" className="rounded-xl border bg-card p-4 text-sm">A configuração de diagnóstico do banco ainda não foi instalada. O sistema continua operando normalmente.</p>:result?.status==='unavailable'?<p role="status" className="rounded-xl border bg-card p-4 text-sm">Diagnóstico indisponível. Nenhum dado foi alterado.</p>:loading?<p role="status" className="text-sm text-muted-foreground">Consultando indicadores…</p>:null}
  </div>;
}
