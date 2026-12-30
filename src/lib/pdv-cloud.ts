import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { useSyncExternalStore } from 'react';
import { getState, replaceState, isSaving, subscribeState, type State } from './pdv-store';
import { mergeSnapshot, type SharedSnapshot } from './pdv-sync';
import { toast } from 'sonner';
import { printOrder, printerPreferences } from '@/services/thermalPrinter';
import { startAdaptivePolling } from './adaptive-polling';
import { loadOrderAlerts } from './order-alerts';
import { decodePdvSyncResponse, type PdvDeltaBaseline } from './pdv-delta';
import { pdvDeltaEnabled } from './pdv-delta-preference';
export { useOrderAlerts, toggleOrderAlerts } from './order-alerts';
let revision=0;
// Local to this terminal; counters never generate network requests.
const syncMetrics={full:0,delta:0,fallback:0,saved:0,saveFailures:0,lastSaveChars:0,lastSaveMs:null as number|null,lastFullMs:null as number|null,lastDeltaMs:null as number|null,lastFullChars:null as number|null,lastDeltaChars:null as number|null};
// Compare JSON sizes only for the opt-in experiment; never retain or transmit the payload.
function jsonChars(...values:unknown[]):number|null{try{return values.reduce<number>((sum,v)=>sum+JSON.stringify(v).length,0);}catch{return null;}}
const elapsed=(start:number)=>Math.max(0,Date.now()-start);
export function getPdvSyncMetrics(){return {...syncMetrics};}
// Invalidates any in-flight experimental read when the authoritative state or session changes.
let deltaGeneration=0;
export function invalidatePdvDelta(){deltaGeneration++;}
let tail: Promise<void> = Promise.resolve();
type SyncStatus = 'connecting'|'live'|'offline';
let status:SyncStatus='connecting';
const statusListeners=new Set<()=>void>();
function setStatus(next:SyncStatus){if(status===next)return;status=next;statusListeners.forEach(l=>l());}
export function useSyncStatus(){return useSyncExternalStore(l=>{statusListeners.add(l);return()=>{statusListeners.delete(l);};},()=>status,()=>'connecting' as SyncStatus);}
export function watchCloud(){
 loadOrderAlerts();
 let active=true;let pending:SharedSnapshot|null=null;let realtime=false;
 let baseline:PdvDeltaBaseline|null=null,baselineGeneration=-1,deltaRetryAt=0;
 let inFlightAbort:AbortController|null=null;
 function receive(snapshot:SharedSnapshot,nextBaseline:PdvDeltaBaseline|null=null){
  if(!active)return false;
  const current=getState();const merged=mergeSnapshot(current,snapshot,revision);if(!merged)return false;
  if(isSaving()){if(!pending||pending.revision<snapshot.revision)pending=snapshot;return true;}
  const kitchenIds=new Set(current.orders.filter(o=>o.status==='cozinha').map(o=>o.id));
  const incoming=merged.orders.filter(o=>o.status==='cozinha'&&!kitchenIds.has(o.id));
  revision=snapshot.revision;invalidatePdvDelta();
  baseline=nextBaseline;baselineGeneration=deltaGeneration;
  replaceState(merged);
  if(printerPreferences.autoPrintEnabled)incoming.forEach(o=>{void printOrder(o,merged.settings.serviceFeePct,{target:'kitchen'}).catch((error:unknown)=>{const detail=error instanceof Error?error.message:'verifique a conexão e a impressora selecionada';toast.error(`Comanda #${o.number} recebida, mas não foi possível imprimir: ${detail}`);});});
  return true;
 }
 async function timedRead<T>(read:(signal:AbortSignal)=>PromiseLike<T>,ms:number):Promise<T>{
  const abort=new AbortController();inFlightAbort=abort;
  const timer=setTimeout(()=>abort.abort(),ms);
  try{return await read(abort.signal);}
  finally{clearTimeout(timer);if(inFlightAbort===abort)inFlightAbort=null;}
 }
 async function refresh():Promise<boolean>{
  if(!active)return false;
  try{
   const probe=await timedRead(signal=>supabase.from('pdv_state').select('revision').eq('id',1).abortSignal(signal).maybeSingle(),15000);
   if(!active)return false;
   if(probe.error||!probe.data){setStatus('offline');return false;}
   const known=Math.max(revision,pending?.revision??0);
   if(probe.data.revision<=known){setStatus(realtime?'live':'connecting');return true;}
   // Opt-in pilot only. Existing direct reads and realtime handling remain the fallback.
   if(!pdvDeltaEnabled()){baseline=null;deltaRetryAt=0;}
   else if(!isSaving()&&Date.now()>=deltaRetryAt){
    const generation=deltaGeneration;
    const base=baselineGeneration===generation&&baseline?.revision===revision?baseline:null;
    const abort=new AbortController();inFlightAbort=abort;const timeout=setTimeout(()=>abort.abort(),8000);
    const request={p_base_revision:base?.revision??0,p_inventory:base?.inventory??[]};
    const started=Date.now();
    try{
     const {data:wire,error:rpcError}=await supabase.rpc('ultrabrasa_read_pdv_delta_v1',request).abortSignal(abort.signal);
     const duration=elapsed(started);
     if(!active)return false;
     if(generation!==deltaGeneration||isSaving())return true;
     if(!rpcError&&pdvDeltaEnabled()){
      const decoded=decodePdvSyncResponse(getState(),base,probe.data.revision,wire);
      if(decoded&&decoded.revision>revision){
       receive({data:decoded.state,revision:decoded.revision},decoded);
       if(base&&typeof wire==='object'&&wire!==null&&'kind' in wire&&wire['kind']==='delta'){syncMetrics.delta++;syncMetrics.lastDeltaMs=duration;syncMetrics.lastDeltaChars=jsonChars(request,wire);}else{syncMetrics.full++;syncMetrics.lastFullMs=duration;syncMetrics.lastFullChars=jsonChars(request,wire);}
       setStatus(realtime?'live':'connecting');return true;
      }
     }
    }catch{if(!active)return false;if(generation!==deltaGeneration||isSaving())return true;}finally{clearTimeout(timeout);if(inFlightAbort===abort)inFlightAbort=null;}
    // Missing RPC, invalid payload, or connectivity issue: stop probing for five minutes.
    syncMetrics.fallback++;baseline=null;deltaRetryAt=Date.now()+300000;
   }
   const started=Date.now();
   const {data,error}=await timedRead(signal=>supabase.from('pdv_state').select('data,revision').eq('id',1).abortSignal(signal).maybeSingle(),30000);
   if(!active)return false;
   if(error||!data){setStatus('offline');return false;}
   syncMetrics.full++;syncMetrics.lastFullMs=elapsed(started);syncMetrics.lastFullChars=pdvDeltaEnabled()?jsonChars(data):null;receive(data);setStatus(realtime?'live':'connecting');return true;
  }catch{if(active)setStatus('offline');return false;}
 }
 // With a healthy subscription, only reconcile periodically. In degraded mode,
 // keep the original three-second fallback; failed reads back off progressively.
 const poll=startAdaptivePolling(refresh,()=>realtime?30000:3000,{online:()=>navigator.onLine,immediate:false});
 const unsubscribe=subscribeState(()=>{if(pending&&!isSaving()){const next=pending;pending=null;receive(next);}});
 const channel=supabase.channel('pdv-live-devices').on('postgres_changes',{event:'*',schema:'public',table:'pdv_state',filter:'id=eq.1'},p=>{
  if(!active)return;
  if('revision' in p.new&&typeof p.new['revision']==='number'&&Number.isSafeInteger(p.new['revision'])&&p.new['revision']>0){
   // A replayed or partial event for an already known revision needs no read.
   if(p.new['revision']<=Math.max(revision,pending?.revision??0))return;
   if('data' in p.new&&receive(p.new as SharedSnapshot))return;
  }
  // Oversized or incomplete realtime payloads must never be treated as a full snapshot.
  poll.wake();
 }).subscribe(s=>{if(!active)return;if(s==='SUBSCRIBED'){realtime=true;setStatus('connecting');poll.wake();}else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED'){realtime=false;setStatus('offline');poll.wake();}});
 const online=()=>{setStatus('connecting');poll.wake();};const offline=()=>{realtime=false;setStatus('offline');};const focus=()=>{if(document.visibilityState==='visible')poll.wake();};
 window.addEventListener('online',online);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',focus);
 return()=>{active=false;inFlightAbort?.abort();baseline=null;invalidatePdvDelta();poll.stop();unsubscribe();void supabase.removeChannel(channel);window.removeEventListener('online',online);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',focus);setStatus('connecting');};
}
// Manual and initial authenticated reads also have bounded waits. Never retry a write.
async function deadlineRead<T>(read:(signal:AbortSignal)=>PromiseLike<T>,ms:number):Promise<T>{
 const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),ms);
 try{return await read(abort.signal);}finally{clearTimeout(timer);}
}
// Manual refreshes run only after the authenticated PDV has loaded its initial snapshot.
// A matching revision means the full shared state is already present in memory.
export async function refreshCloud() {
 const {data,error}=await deadlineRead(signal=>supabase.from('pdv_state').select('revision').eq('id',1).abortSignal(signal).maybeSingle(),15000);
 if(error)throw error;
 if(data&&data.revision===revision&&!isSaving())return;
 await openCloud();
}
export async function openCloud() {
 invalidatePdvDelta();
 const {data,error}=await deadlineRead(signal=>supabase.from('pdv_state').select('data,revision').eq('id',1).abortSignal(signal).maybeSingle(),30000);
 if(error)throw error;
 if(data&&data.revision<revision)return;
 revision=data?.revision??0;invalidatePdvDelta();
 if(data) replaceState({...data.data as unknown as State,draft:getState().draft});
 else await saveCloud(getState());
}
export function saveCloud(state:State) {
 invalidatePdvDelta();
 const serialized=JSON.stringify({...state,draft:undefined});
 const payload = JSON.parse(serialized) as Json;
 syncMetrics.lastSaveChars=serialized.length;
 const task=tail.then(async()=>{
  const started=Date.now();
  const {data,error}=await supabase.rpc('save_pdv_state',{payload,expected_revision:revision});
  if(error)throw error;
  revision=data.revision;syncMetrics.saved++;syncMetrics.lastSaveMs=elapsed(started);invalidatePdvDelta();
  replaceState({...data.data as unknown as State,draft:getState().draft});
 });
 tail=task.catch(()=>{syncMetrics.saveFailures++;}); return task;
}
