import { createFileRoute } from '@tanstack/react-router';
import { useEffect,useRef,useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { RemotePrintPanel } from '@/components/pdv/RemotePrintPanel';
import { isNativePrintStation,bindNativeWake } from '@/lib/native-print';
import { startRemotePrintSession } from '@/lib/remote-print-station';
import { testPrinter,printerPreferences } from '@/services/thermalPrinter';
import { toast } from 'sonner';
import { Printer,LogOut } from 'lucide-react';

export const Route=createFileRoute('/print-station')({
 head:()=>({meta:[{title:'Ultrabrasa Print'},{name:'robots',content:'noindex,nofollow'}]}),
 component:PrintStation,
});

function PrintStation(){
 const [native,setNative]=useState(false),[checking,setChecking]=useState(true),[authorized,setAuthorized]=useState(false);
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0), retry=useRef(false), checkingRef=useRef(false), retryAt=useRef(0);
 async function verify(){
  if(checkingRef.current)return;checkingRef.current=true;
  const attempt=++generation.current;setChecking(true);setError('');
  try{
   const session=await supabase.auth.getSession();if(session.error)throw session.error;
   if(!session.data.session){retry.current=false;if(attempt===generation.current)setAuthorized(false);return;}
   const result=await supabase.auth.getUser();if(result.error)throw result.error;
   if(!result.data.user)throw new Error('Sessão não encontrada.');
   const roles=await supabase.from('user_roles').select('role').eq('user_id',result.data.user.id);
   if(roles.error)throw roles.error;
   if(!roles.data.some(r=>r.role==='admin'||r.role==='cashier'))throw new Error('Apenas administrador ou caixa pode operar a central.');
   retry.current=false;if(attempt===generation.current)setAuthorized(true);
  }catch(e){if(attempt===generation.current){retry.current=true;setAuthorized(false);setError(e instanceof Error?e.message:'Não foi possível verificar o acesso.');}}
  finally{if(attempt===generation.current){checkingRef.current=false;setChecking(false);}}
 }
 useEffect(()=>{
  const present=isNativePrintStation();setNative(present);
  if(!present){setChecking(false);return;}
  void verify();
  // Keep the SDK's standard refresh running while the dedicated app is minimized.
  void supabase.auth.startAutoRefresh();
  const {data}=supabase.auth.onAuthStateChange(event=>{
   if(event==='SIGNED_OUT'){retry.current=false;checkingRef.current=false;generation.current++;setAuthorized(false);setChecking(false);}
  });
  const wake=()=>{if(retry.current&&!checkingRef.current&&navigator.onLine&&Date.now()>=retryAt.current){retryAt.current=Date.now()+30000;void verify();}};
  const unbind=bindNativeWake(wake);window.addEventListener('online',wake);
  return()=>{generation.current++;checkingRef.current=false;unbind();window.removeEventListener('online',wake);data.subscription.unsubscribe();void supabase.auth.stopAutoRefresh();};
 },[]);
 useEffect(()=>native&&authorized?startRemotePrintSession(true):undefined,[native,authorized]);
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
 return <main className="mx-auto max-w-xl space-y-4 px-4 py-5">
  <header className="flex items-center gap-3 border-b pb-3"><Printer size={28}/><div><h1 className="text-xl font-semibold">Ultrabrasa Print</h1><p className="text-xs text-muted-foreground">Central de impressão · Epson 80 mm</p></div></header>
  {checking?<p role="status">Verificando acesso…</p>:!native?<p role="alert">Esta tela funciona apenas no aplicativo Windows Ultrabrasa Print.</p>:!authorized?<form onSubmit={login} className="space-y-3">
   <p className="text-sm">Entre com a conta de administrador ou caixa da Ultrabrasa.</p>
   <label className="block text-sm">Email<input className="field mt-1 w-full" type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/></label>
   <label className="block text-sm">Senha<input className="field mt-1 w-full" type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/></label>
   <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Entrar</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>void verify()}>Verificar acesso</Button></div>
  </form>:<>
   <p className="text-sm text-muted-foreground">Selecione a Epson na parte superior do aplicativo e imprima um teste antes de ativar a central. O aplicativo pode ficar minimizado.</p>
   <Button disabled={busy} onClick={()=>void test()}><Printer size={16}/>Imprimir teste</Button>
   <RemotePrintPanel/>
   <Button variant="ghost" disabled={busy} onClick={()=>void signOut()}><LogOut size={16}/>Sair da conta</Button>
  </>}
  {error&&<p role="alert" className="text-sm text-warning">{error}</p>}
 </main>;
}
