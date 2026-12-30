import { createFileRoute } from '@tanstack/react-router';
import { useEffect,useRef,useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { RemotePrintPanel } from '@/components/pdv/RemotePrintPanel';
import { isNativePrintStation,bindNativeWake,nativePrinterHealth } from '@/lib/native-print';
import { readDevicePrintStatus,type DevicePrintStatus } from '@/lib/device-print-access';
import { forgetPrintStation,getPrintStationToken,PRINT_STATION_EVENT } from '@/lib/remote-print';
import { startRemotePrintSession } from '@/lib/remote-print-station';
import { testPrinter,printerPreferences } from '@/services/thermalPrinter';
import { toast } from 'sonner';
import { Printer,LogOut,ShieldCheck,RefreshCw,AlertCircle,CheckCircle2,MonitorSmartphone,Loader2 } from 'lucide-react';
import { Brand } from '@/components/pdv/Brand';

export const Route=createFileRoute('/print-station')({
 head:()=>({meta:[{title:'Ultrabrasa Print'},{name:'robots',content:'noindex,nofollow'}]}),
 component:PrintStation,
});

function deadline<T>(task:PromiseLike<T>,ms=15000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>;
 return Promise.race([Promise.resolve(task),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Servidor demorou a responder. Tentando reconectar.')),ms);})]).finally(()=>clearTimeout(timer));
}
function PrintStation(){
 const [native,setNative]=useState(false),[checking,setChecking]=useState(true),[authorized,setAuthorized]=useState(false);
 const [device,setDevice]=useState<DevicePrintStatus|null>(null),[devicePending,setDevicePending]=useState(false);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0),retry=useRef(false),checkingRef=useRef(false),retryAt=useRef(0);
 const [printer,setPrinter]=useState<'checking'|'ready'|'waiting'|'printing'|'unknown'>('checking');
 async function verify(){
  if(checkingRef.current)return;checkingRef.current=true;
  const attempt=++generation.current;
  const token=getPrintStationToken();
  setDevicePending(Boolean(token));setError('');
  try{
   // When already paired, never depend on the PDV account or its refresh token.
   if(token){
    const status=await readDevicePrintStatus(token);
    if(attempt!==generation.current||getPrintStationToken()!==token)return;
    if(status.active){
     setDevice(status);setAuthorized(false);retry.current=false;
     // Remove any legacy account session from the isolated print WebView only.
     // The print runner already uses the independent capability channel.
     void supabase.auth.signOut({scope:'local'}).catch(()=>{});
     return;
    }
    setDevice(null);setDevicePending(false);forgetPrintStation(token);
   }
   setDevice(null);setDevicePending(false);
   const session=await deadline(supabase.auth.getSession());if(session.error)throw session.error;
   if(!session.data.session){retry.current=false;if(attempt===generation.current)setAuthorized(false);return;}
   const result=await deadline(supabase.auth.getUser());if(result.error)throw result.error;
   if(!result.data.user)throw new Error('Sessão não encontrada.');
   const roles=await deadline(supabase.from('user_roles').select('role').eq('user_id',result.data.user.id));
   if(roles.error)throw roles.error;
   if(!roles.data.some(r=>r.role==='admin')){retry.current=false;if(attempt===generation.current){setAuthorized(false);setError('Apenas o administrador pode cadastrar um novo computador.');}return;}
   retry.current=false;if(attempt===generation.current)setAuthorized(true);
  }catch(e){if(attempt===generation.current){retry.current=true;setAuthorized(false);setError(token?'Servidor indisponível. A chave deste computador foi preservada; reconectando automaticamente.':e instanceof Error?e.message:'Não foi possível verificar o acesso.');}}
  finally{if(attempt===generation.current){checkingRef.current=false;setChecking(false);}}
 }
 useEffect(()=>{
  const present=isNativePrintStation();setNative(present);
  if(!present){setChecking(false);return;}
  void verify();
  const wake=()=>{if(retry.current&&!checkingRef.current&&navigator.onLine&&Date.now()>=retryAt.current){retryAt.current=Date.now()+15000;void verify();}};
  const changed=()=>{if(!checkingRef.current)void verify();};
  const unbind=bindNativeWake(wake);
  const timer=setInterval(wake,5000);
  window.addEventListener('online',wake);window.addEventListener(PRINT_STATION_EVENT,changed);
  return()=>{generation.current++;checkingRef.current=false;clearInterval(timer);unbind();window.removeEventListener('online',wake);window.removeEventListener(PRINT_STATION_EVENT,changed);};
 },[]);
 const deviceActive=device?.active===true;
 useEffect(()=>native&&deviceActive?startRemotePrintSession(true,true):undefined,[native,deviceActive]);
 useEffect(()=>{
  if(!native||!deviceActive)return;
  let active=true;let timer:ReturnType<typeof setTimeout>;
  async function load(){
   const token=getPrintStationToken();
   if(!token){if(active){setDevice(null);void verify();}return;}
   try{
    const status=await readDevicePrintStatus(token);
    if(!active||getPrintStationToken()!==token)return;
    if(status.active){setDevice(status);setError('');}
    else{setDevice(null);forgetPrintStation(token);void verify();return;}
   }catch{if(active)setError('Servidor indisponível. Reconectando automaticamente, sem perder o cadastro.');}
   finally{if(active)timer=setTimeout(load,15000);}
  }
  timer=setTimeout(load,15000);
  return()=>{active=false;clearTimeout(timer);};
 },[native,deviceActive]);
 useEffect(()=>{
  if(!native)return;
  let active=true,running=false,last=0;
  async function check(){
   if(!active||running||Date.now()-last<4500)return;
   last=Date.now();running=true;
   try{const state=await nativePrinterHealth();if(active)setPrinter(state.printing?'printing':state.available?'ready':'waiting');}
   catch{if(active)setPrinter('unknown');}
   finally{running=false;}
  }
  void check();const timer=setInterval(()=>void check(),5000);const off=bindNativeWake(()=>void check());
  return()=>{active=false;clearInterval(timer);off();};
 },[native]);
 async function login(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError('');
  try{const r=await supabase.auth.signInWithPassword({email,password});if(r.error)throw r.error;setPassword('');await verify();}
  catch(e){setError(e instanceof Error?e.message:'Não foi possível entrar.');}
  finally{setBusy(false);}
 }
 async function signOut(){
  if(!window.confirm('Sair da conta e parar a central neste computador?'))return;
  retry.current=false;checkingRef.current=false;generation.current++;setAuthorized(false);setBusy(true);
  try{const r=await supabase.auth.signOut({scope:'local'});if(r.error)throw r.error;}
  catch{setError('Não foi possível concluir a saída. Confirme a conexão e tente novamente.');}
  finally{setBusy(false);}
 }
 async function test(){
  setBusy(true);
  try{printerPreferences.printerModel='epson-tm-t20';printerPreferences.selectedPrinter='EPSON TM-T20';await testPrinter();toast.success('Enviado ao Windows. Confira se o papel saiu na Epson.');}
  catch(e){toast.error(e instanceof Error?e.message:'Falha na impressão.');}
  finally{setBusy(false);}
 }
 const printerText=printer==='ready'?'Driver selecionado':printer==='printing'?'Enviando cupom':printer==='waiting'?'Selecione ou conecte a Epson':printer==='unknown'?'Aguardando resposta do Windows':'Verificando…';
 return <main className="dark min-h-screen bg-[#101318] text-[#f4f5f7] px-4 py-5 sm:px-6">
  <div className="mx-auto max-w-2xl space-y-5">
   <header className="flex items-center gap-3 pb-4 border-b border-white/10">
    <div className="rounded-xl bg-black/25 p-1 border border-white/10"><Brand/></div>
    <div className="min-w-0 flex-1"><h1 className="text-2xl font-bold tracking-tight">Ultrabrasa <span className="text-orange-400">Print</span></h1><p className="text-xs text-slate-400">Central de impressão · Epson TM-T20 · 80 mm</p></div>
    <span className="rounded-md bg-white/5 border border-white/10 px-2 py-1 text-xs font-semibold text-slate-300">2.2</span>
   </header>
   <section className="rounded-xl border border-white/10 bg-[#191e26] p-4 flex items-center gap-3" aria-label="Estado da impressora">
    <div className="rounded-lg p-3 bg-orange-400/10 text-orange-400"><Printer size={24}/></div>
    <div className="flex-1 min-w-0"><p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Impressora Windows</p><p className="font-semibold mt-1">{printerText}</p><p className="text-xs text-slate-400 mt-1">Selecione a Epson na barra superior. O teste confirma a saída no papel.</p></div>
    {printer==='ready'?<CheckCircle2 size={21} className="text-emerald-400"/>:printer==='checking'||printer==='printing'?<Loader2 size={21} className="text-orange-400 animate-spin"/>:<AlertCircle size={21} className="text-amber-400"/>}
   </section>
   {checking?<div className="rounded-xl bg-[#191e26] border border-white/10 p-4 flex items-center gap-3" role="status"><Loader2 className="animate-spin text-orange-400" size={20}/>Verificando acesso seguro…</div>:!native?<div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4" role="alert">Abra esta central pelo aplicativo Ultrabrasa Print para Windows.</div>:deviceActive&&device?.active?<>
    <div className="flex flex-wrap gap-2"><Button className="bg-orange-500 text-white hover:bg-orange-600" disabled={busy||printer!=='ready'} onClick={()=>void test()}><Printer size={16}/>Imprimir teste</Button></div>
    <section className="space-y-4 rounded-xl border border-white/10 bg-[#191e26] p-4">
     <div className="flex items-center gap-2"><ShieldCheck size={20} className="text-emerald-400"/><h2 className="font-semibold">Computador cadastrado</h2></div>
     <p className="text-sm text-slate-400">{error?'Reconectando ao servidor automaticamente.':'Conectado à central. Não precisa entrar na conta do PDV.'}</p>
     <div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-black/20 border border-white/10 p-3"><p className="text-2xl font-bold">{device.pending}</p><p className="text-xs text-slate-400">Na fila</p></div><div className="rounded-lg bg-black/20 border border-white/10 p-3"><p className="text-2xl font-bold">{device.review}</p><p className="text-xs text-slate-400">Para conferir</p></div></div>
     <p className="text-xs text-slate-400">Gerencie cadastros e impressões incertas pelo administrador do PDV. Nenhuma comanda incerta é reenviada automaticamente.</p>
    </section>
   </>:devicePending?<div className="rounded-xl bg-[#191e26] border border-white/10 p-4 flex items-center gap-3" role="status"><Loader2 className="animate-spin text-orange-400" size={20}/>Reconectando este computador…<Button variant="outline" disabled={busy} onClick={()=>void verify()}>Tentar agora</Button></div>:!authorized?<form onSubmit={login} className="space-y-4 rounded-xl bg-[#191e26] p-5 border border-white/10">
    <div className="flex gap-2 items-center"><ShieldCheck size={20} className="text-orange-400"/><h2 className="text-lg font-semibold">Cadastrar computador (somente uma vez)</h2></div>
    <p className="text-sm text-slate-400">Este computador ainda não está cadastrado. Entre uma única vez como administrador para autorizar a impressão. Depois, nenhuma conta do PDV será necessária.</p>
    <label className="block text-sm font-medium">E-mail<input className="mt-2 rounded-lg bg-[#11151b] border border-white/15 px-3 py-2.5 w-full outline-none focus:ring-2 focus:ring-orange-400" type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/></label>
    <label className="block text-sm font-medium">Senha<input className="mt-2 rounded-lg bg-[#11151b] border border-white/15 px-3 py-2.5 w-full outline-none focus:ring-2 focus:ring-orange-400" type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/></label>
    <div className="flex flex-wrap gap-2"><Button className="bg-orange-500 text-white hover:bg-orange-600" type="submit" disabled={busy}>{busy?'Entrando…':'Entrar'}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>void verify()}><RefreshCw size={16}/>Verificar acesso</Button></div>
   </form>:<>
    <div className="flex flex-wrap gap-2"><Button className="bg-orange-500 text-white hover:bg-orange-600" disabled={busy||printer!=='ready'} onClick={()=>void test()}><Printer size={16}/>Imprimir teste</Button><Button variant="outline" disabled={busy} onClick={()=>void verify()}><RefreshCw size={16}/>Verificar conexão</Button></div>
    <RemotePrintPanel dedicated/>
    <div className="rounded-xl bg-[#191e26] border border-white/10 p-4 flex gap-3 items-start">
     <MonitorSmartphone size={24} className="text-orange-400 shrink-0"/><div><h2 className="font-semibold">Imprima de qualquer lugar</h2><p className="text-sm text-slate-400 mt-1">Após cadastrar este computador, pedidos enviados à cozinha pelos dispositivos autorizados entram na fila automaticamente. Mantenha o aplicativo aberto, mesmo minimizado.</p></div>
    </div>
    <Button variant="ghost" className="text-slate-400" disabled={busy} onClick={()=>void signOut()}><LogOut size={16}/>Sair do cadastro</Button>
   </>}
   {error&&<p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200 flex gap-2"><AlertCircle size={18} className="shrink-0"/>{error}</p>}
   <footer className="flex gap-2 items-center text-xs text-slate-500 border-t border-white/10 pt-3"><ShieldCheck size={16}/>Fila protegida · sem reenvio automático de impressões incertas.</footer>
  </div>
 </main>;
}

