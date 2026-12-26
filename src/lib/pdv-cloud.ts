import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { useSyncExternalStore } from 'react';
import { getState, replaceState, isSaving, subscribeState, type State } from './pdv-store';
import { mergeSnapshot, type SharedSnapshot } from './pdv-sync';
import { toast } from 'sonner';
import { printOrder, printerPreferences } from '@/services/thermalPrinter';
import { startAdaptivePolling } from './adaptive-polling';
import { loadOrderAlerts } from './order-alerts';
export { useOrderAlerts, toggleOrderAlerts } from './order-alerts';
let revision=0;
let tail: Promise<void> = Promise.resolve();
type SyncStatus = 'connecting'|'live'|'offline';
let status:SyncStatus='connecting';
const statusListeners=new Set<()=>void>();
function setStatus(next:SyncStatus){if(status===next)return;status=next;statusListeners.forEach(l=>l());}
export function useSyncStatus(){return useSyncExternalStore(l=>{statusListeners.add(l);return()=>{statusListeners.delete(l);};},()=>status,()=>'connecting' as SyncStatus);}
export function watchCloud(){
 loadOrderAlerts();
 let active=true;let pending:SharedSnapshot|null=null;let realtime=false;
 function receive(snapshot:SharedSnapshot){
  if(!active)return;
  const current=getState();const merged=mergeSnapshot(current,snapshot,revision);if(!merged)return;
  if(isSaving()){if(!pending||pending.revision<snapshot.revision)pending=snapshot;return;}
  const kitchenIds=new Set(current.orders.filter(o=>o.status==='cozinha').map(o=>o.id));
  const incoming=merged.orders.filter(o=>o.status==='cozinha'&&!kitchenIds.has(o.id));
  revision=snapshot.revision;replaceState(merged);
  if(printerPreferences.autoPrintEnabled)incoming.forEach(o=>{void printOrder(o,merged.settings.serviceFeePct,{target:'kitchen'}).catch((error:unknown)=>{const detail=error instanceof Error?error.message:'verifique a conexão e a impressora selecionada';toast.error(`Comanda #${o.number} recebida, mas não foi possível imprimir: ${detail}`);});});
 }
 async function refresh():Promise<boolean>{
  if(!active)return false;
  try{
   const probe=await supabase.from('pdv_state').select('revision').eq('id',1).maybeSingle();
   if(!active)return false;
   if(probe.error||!probe.data){setStatus('offline');return false;}
   const known=Math.max(revision,pending?.revision??0);
   if(probe.data.revision<=known){setStatus(realtime?'live':'connecting');return true;}
   const {data,error}=await supabase.from('pdv_state').select('data,revision').eq('id',1).maybeSingle();
   if(!active)return false;
   if(error||!data){setStatus('offline');return false;}
   receive(data);setStatus(realtime?'live':'connecting');return true;
  }catch{if(active)setStatus('offline');return false;}
 }
 // With a healthy subscription, only reconcile periodically. In degraded mode,
 // keep the original three-second fallback; failed reads back off progressively.
 const poll=startAdaptivePolling(refresh,()=>realtime?30000:3000,{online:()=>navigator.onLine,immediate:false});
 const unsubscribe=subscribeState(()=>{if(pending&&!isSaving()){const next=pending;pending=null;receive(next);}});
 const channel=supabase.channel('pdv-live-devices').on('postgres_changes',{event:'*',schema:'public',table:'pdv_state',filter:'id=eq.1'},p=>{
  if('revision' in p.new&&typeof p.new['revision']==='number'&&'data' in p.new){
   const snapshot=p.new as SharedSnapshot;
   if(snapshot.revision<=revision)return;
   if(mergeSnapshot(getState(),snapshot,revision)){receive(snapshot);return;}
  }
  // Oversized or incomplete realtime payloads must never be treated as a full snapshot.
  poll.wake();
 }).subscribe(s=>{if(!active)return;if(s==='SUBSCRIBED'){realtime=true;setStatus('connecting');poll.wake();}else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED'){realtime=false;setStatus('offline');poll.wake();}});
 const online=()=>{setStatus('connecting');poll.wake();};const offline=()=>{realtime=false;setStatus('offline');};const focus=()=>{if(document.visibilityState==='visible')poll.wake();};
 window.addEventListener('online',online);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',focus);
 return()=>{active=false;poll.stop();unsubscribe();void supabase.removeChannel(channel);window.removeEventListener('online',online);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',focus);setStatus('connecting');};
}
// Manual refreshes run only after the authenticated PDV has loaded its initial snapshot.
// A matching revision means the full shared state is already present in memory.
export async function refreshCloud() {
 const {data,error}=await supabase.from('pdv_state').select('revision').eq('id',1).maybeSingle();
 if(error)throw error;
 if(data&&data.revision===revision&&!isSaving())return;
 await openCloud();
}
export async function openCloud() {
 const {data,error}=await supabase.from('pdv_state').select('data,revision').eq('id',1).maybeSingle();
 if(error)throw error;
 if(data&&data.revision<revision)return;
 revision=data?.revision??0;
 if(data) replaceState({...data.data as unknown as State,draft:getState().draft});
 else await saveCloud(getState());
}
export function saveCloud(state:State) {
 const payload = JSON.parse(JSON.stringify({...state,draft:undefined})) as Json;
 const task=tail.then(async()=>{
  const {data,error}=await supabase.rpc('save_pdv_state',{payload,expected_revision:revision});
  if(error)throw error;
  revision=data.revision;
  replaceState({...data.data as unknown as State,draft:getState().draft});
 });
 tail=task.catch(()=>{}); return task;
}
