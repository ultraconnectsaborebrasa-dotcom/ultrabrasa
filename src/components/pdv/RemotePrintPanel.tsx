import { useEffect,useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { confirmAction } from '@/lib/confirm-action';
import { readPrintStation,pairPrintStation,disablePrintStation,resolvePrintJob,getPrintStationToken,isWindowsPrintTerminal,type CentralStatus,type CentralHistory } from '@/lib/remote-print';
import { printerPreferences } from '@/services/thermalPrinter';
import { Wifi, WifiOff, ListOrdered, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { isNativePrintStation } from '@/lib/native-print';

const labels:Record<CentralHistory['state'],string>={pending:'Na fila',claimed:'Em envio',submitted:'Envio encerrado',needs_review:'Conferir impressão',cancelled:'Encerrado sem envio'};
export function RemotePrintPanel({dedicated=false}:{dedicated?:boolean}={}){
 const [status,setStatus]=useState<CentralStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){try{setStatus(await readPrintStation());setError('');}catch{setError('Não foi possível consultar a central.');}}
 useEffect(()=>{let active=true;let timer:ReturnType<typeof setTimeout>;async function read(){try{const data=await readPrintStation();if(active){setStatus(data);setError('');}}catch{if(active)setError('Não foi possível consultar a central.');}if(active)timer=setTimeout(read,10000);}void read();return()=>{active=false;clearTimeout(timer);};},[]);
 async function action(change:()=>Promise<void>){if(busy)return;setBusy(true);try{await change();await load();}catch(e){toast.error(e instanceof Error?e.message:'Falha na central');}finally{setBusy(false);}}
 async function pair(){
  if(!await confirmAction(isNativePrintStation()?'Você selecionou a Epson no Ultrabrasa Print e conferiu que o teste saiu no papel? Este aplicativo será responsável por imprimir novos pedidos de todos os dispositivos.':'Você está no notebook principal Windows, com a Epson TM-T20 como impressora padrão e testou a saída direta pelo atalho --kiosk-printing? A central será responsável pelas impressões dos novos pedidos de todos os dispositivos.','Cadastrar este computador'))return;
  await action(async()=>{await pairPrintStation();printerPreferences.printerModel='epson-tm-t20';printerPreferences.selectedPrinter='EPSON TM-T20';toast.success(isNativePrintStation()?'Central cadastrada. Mantenha o Ultrabrasa Print aberto neste computador.':'Central cadastrada. Mantenha o PDV aberto neste computador.');});
 }
 async function disable(){if(await confirmAction('Desativar a impressão centralizada e voltar à impressão local?'))await action(disablePrintStation);}
 async function resolve(job:CentralHistory,kind:'retry'|'dismiss'){
  if(!await confirmAction(kind==='retry'?'Confira a impressora antes de reenviar. Se a primeira via já saiu, esta ação poderá imprimir outra cópia.':'Encerrar este trabalho sem imprimir? O histórico será preservado.'))return;
  await action(()=>resolvePrintJob(job.id,kind));
 }
 return <section className={dedicated?'space-y-4 rounded-xl border border-white/10 bg-[#191e26] p-4':'space-y-3 rounded-xl border p-4'}>
  {dedicated&&<div className="flex flex-wrap items-center gap-2 pb-3 border-b border-white/10"><div className={'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold '+(error?'bg-amber-500/10 text-amber-300':status?'bg-emerald-500/10 text-emerald-300':'bg-white/5 text-slate-300')}>{error?<WifiOff size={16}/>:<Wifi size={16}/>} {error?'Servidor · reconectando':status?'Servidor · conectado':'Servidor · verificando'}</div><span className="text-xs text-slate-400">{getPrintStationToken()?'Chave local encontrada':'Este computador ainda não está cadastrado'}</span></div>}
  <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">Central de impressão remota</h3>{status&&<span className={status.enabled?(status.online?'text-success':'text-warning'):'text-muted-foreground'}>{error?'Estado da estação desatualizado':!status.enabled?'Impressão local':status.online?'Estação conectada':'Estação aguardando conexão'}</span>}</div>
  {!dedicated&&<p className="text-sm text-muted-foreground">Epson TM-T20 · USB · 80 mm. Atualize o PDV em todos os dispositivos antes de ativar. Após cadastrar o notebook, aceitar ou enviar pedidos pelo celular, caixa ou computador gera uma comanda na fila da loja.</p>}
  {error&&<p role="status" className="text-sm text-warning">{error} <Button variant="ghost" size="sm" onClick={()=>void load()}>Atualizar</Button></p>}
  {status&&<>{dedicated?<><div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-black/20 border border-white/10 p-3"><ListOrdered size={17} className="text-orange-400"/><p className="text-2xl font-bold mt-2">{status.pending}</p><p className="text-xs text-slate-400">Na fila</p></div><div className="rounded-lg bg-black/20 border border-white/10 p-3"><AlertTriangle size={17} className={status.review?'text-amber-400':'text-slate-500'}/><p className="text-2xl font-bold mt-2">{status.review}</p><p className="text-xs text-slate-400">Para conferir</p></div></div>{status.enabled&&status.label&&<p className="text-xs text-slate-400 flex items-center gap-2"><CheckCircle2 size={15}/>Estação cadastrada: {status.label}</p>}</>:<p className="text-sm"><b>{status.pending} na fila</b> · <span className={status.review?'text-warning':''}>{status.review} para conferir</span>{status.enabled&&status.label?' · '+status.label:''}</p>}
   {status.enabled&&getPrintStationToken()&&<p className="text-xs text-success">Este dispositivo tem a chave da central. Mantenha o programa aberto, conectado e sem suspensão.</p>}
   {status.canManage&&<div className="flex flex-wrap gap-2">
    <Button disabled={busy||!isWindowsPrintTerminal()} onClick={()=>void pair()}>{status.enabled?'Cadastrar / trocar notebook':'Ativar central neste computador'}</Button>
    {status.enabled&&<Button variant="outline" disabled={busy} onClick={()=>void disable()}>Desativar central</Button>}
   </div>}
   {status.canManage&&!isWindowsPrintTerminal()&&<p className="text-xs text-muted-foreground">Para cadastrar, abra o Ultrabrasa Print no notebook Windows ou use o Chrome/Edge configurado.</p>}
   {status.enabled&&<p className="text-xs text-muted-foreground">Envio encerrado significa que o sistema finalizou o envio à impressora, não que o papel saiu. Confira trabalhos pendentes ou incertos antes de reenviar.</p>}
   {status.jobs.length>0&&<div className="space-y-2 max-h-80 overflow-y-auto">{status.jobs.map(job=><div key={job.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm"><div><b>#{job.order_number} · {job.target==='kitchen'?'Cozinha':job.target==='delivery'?'Entrega':'Caixa'}</b><p className="text-xs text-muted-foreground">{labels[job.state]} · {job.automatic?'Automática':'Solicitação manual'} · {job.attempts} tentativa(s)</p>{job.last_error&&<p className="text-xs text-warning">{job.last_error}</p>}</div>{job.state==='needs_review'&&<Button size="sm" disabled={busy} onClick={()=>void resolve(job,'retry')}>Reenviar</Button>}{['pending','needs_review'].includes(job.state)&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void resolve(job,'dismiss')}>Encerrar</Button>}</div>)}</div>}
  </>}
 </section>;
}

