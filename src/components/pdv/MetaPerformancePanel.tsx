import {useEffect,useRef,useState} from 'react';
import {useServerFn} from '@tanstack/react-start';
import {BarChart3,RefreshCw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {getMetaPerformance} from '@/lib/meta-performance.functions';
import {adMetrics,type MetaPerformance,type MetaPerformanceResult} from '@/lib/meta-performance';

const money=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const day=(iso:string)=>new Date(iso).toLocaleDateString('pt-BR',{timeZone:'America/Bahia'});
function Metric({label,value}:{label:string;value:string|number}){
  return <div className="rounded-xl border bg-card p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-1 font-display text-xl font-bold tabular-nums sm:text-2xl">{value}</p></div>;
}
function Report({report}:{report:MetaPerformance}){
  const [spends,setSpends]=useState<Record<string,string>>({});
  const [names,setNames]=useState<Record<string,string>>({});
  const rows=report.rows.filter(r=>r.ad_id!=='SEM_ASSOCIACAO');
  const associated=rows.reduce((n,r)=>n+r.associated_paid_orders,0);
  const revenue=rows.reduce((n,r)=>n+r.associated_paid_amount,0);
  const all=report.rows.reduce((n,r)=>n+r.associated_paid_orders,0);
  const allRevenue=report.rows.reduce((n,r)=>n+r.associated_paid_amount,0);
  const unmatched=all-associated;
  return <section className="space-y-4">
    <p className="text-sm text-muted-foreground">Período: {day(report.start_at)} a {day(new Date(Date.parse(report.end_at)-1).toISOString())} · últimos 7 dias completos · horário da Bahia.</p>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric label="Pedidos pagos no período" value={all}/>
      <Metric label="Recebido nos pedidos" value={money(allRevenue)}/>
      <Metric label="Pedidos associados a anúncios" value={associated}/>
      <Metric label="Recebido associado" value={money(revenue)}/>
    </div>
    <div className="rounded-xl border bg-card p-4 text-sm"><strong>{unmatched} pedidos sem associação identificada</strong><p className="mt-1 text-muted-foreground">Não significa venda orgânica. Pode haver anúncios sem referência registrada, outros canais ou contatos anteriores à janela de análise.</p></div>
    <section className="rounded-xl border bg-card p-4">
      <h3 className="font-semibold">Desempenho por anúncio</h3>
      <p className="mt-1 text-xs text-muted-foreground">Preencha o gasto em reais por ID de anúncio, no mesmo período, conforme o Gerenciador de Anúncios. Apelidos e gastos são temporários nesta tela; não são salvos nem sincronizados. Anúncios sem referência não aparecem.</p>
      <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[870px] text-left text-sm">
        <thead><tr className="border-b text-xs text-muted-foreground"><th className="p-2">Anúncio / apelido</th><th className="p-2">Contatos únicos</th><th className="p-2">Pedidos associados</th><th className="p-2">Recebido</th><th className="p-2">Gasto manual (R$)</th><th className="p-2">Custo/pedido</th><th className="p-2">Retorno associado</th></tr></thead>
        <tbody>{rows.map(r=>{
          const spend=spends[r.ad_id]??'';
          const m=adMetrics(spend,r.associated_paid_orders,r.associated_paid_amount);
          return <tr key={r.ad_id} className="border-b last:border-0">
            <td className="p-2"><span className="block font-mono text-xs text-muted-foreground">{r.ad_id}</span><input aria-label={`Apelido do anúncio ${r.ad_id}`} placeholder="Nome opcional" maxLength={100} className="mt-1 w-40 rounded-md border bg-background px-2 py-1.5" value={names[r.ad_id]??''} onChange={e=>setNames(old=>({...old,[r.ad_id]:e.target.value}))}/></td>
            <td className="p-2 tabular-nums">{r.unique_contacts}</td><td className="p-2 font-semibold tabular-nums">{r.associated_paid_orders}</td><td className="p-2 tabular-nums">{money(r.associated_paid_amount)}</td>
            <td className="p-2"><input aria-label={`Gasto do anúncio ${r.ad_id}`} aria-invalid={spend.trim()!==''&&m.spend===null} inputMode="decimal" placeholder="Não informado" maxLength={14} className="w-32 rounded-md border bg-background px-2 py-1.5" value={spend} onChange={e=>setSpends(old=>({...old,[r.ad_id]:e.target.value}))}/></td>
            <td className="p-2 tabular-nums">{m.costPerOrder===null?'—':money(m.costPerOrder)}</td><td className="p-2 tabular-nums">{m.returnRatio===null?'—':m.returnRatio.toLocaleString('pt-BR',{maximumFractionDigits:2})+'×'}</td>
          </tr>;
        })}</tbody>
      </table>
      {rows.length===0&&<p className="p-3 text-sm text-muted-foreground">Nenhuma referência de anúncio associável encontrada no período.</p>}
      </div>
    </section>
    <p className="text-xs text-muted-foreground">Pedidos criados no período, atualmente pagos e não cancelados. Exclui pagamentos não verificados e consumo de funcionário do recebido. Associa cada pedido à última referência de anúncio no WhatsApp até 24 horas antes de sua criação. A análise depende do histórico disponível e não comprova causalidade; o retorno calculado não é ROAS oficial nem lucro. Contatos únicos são por anúncio, não somáveis entre anúncios.</p>
  </section>;
}
export function MetaPerformancePanel(){
  const read=useServerFn(getMetaPerformance);
  const readRef=useRef(read);readRef.current=read;
  const [request,setRequest]=useState(0);
  const [loading,setLoading]=useState(true);
  const [result,setResult]=useState<MetaPerformanceResult|null>(null);
  useEffect(()=>{
    let active=true;
    setLoading(true);setResult(null);
    void readRef.current().then(r=>{if(active)setResult(r);},()=>{if(active)setResult({status:'unavailable'});}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[request]);
  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="flex items-center gap-2 font-display text-2xl font-bold"><BarChart3 className="text-primary" size={24}/> Desempenho de anúncios</h2><p className="mt-1 text-sm text-muted-foreground">Meta Ads · WhatsApp · vendas no PDV</p></div>
      <Button variant="outline" disabled={loading} onClick={()=>setRequest(n=>n+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/> {loading?'Consultando…':'Atualizar'}</Button>
    </header>
    {loading?<p role="status" className="text-sm text-muted-foreground">Consultando pedidos e referências…</p>:result?.status==='ok'?<Report key={result.report.start_at} report={result.report}/>:<p role="status" className="rounded-xl border bg-card p-4 text-sm">{result?.status==='not_configured'?'A função de desempenho ainda não está instalada no banco.':'Não foi possível consultar o desempenho. Tente atualizar.'}</p>}
  </div>;
}
