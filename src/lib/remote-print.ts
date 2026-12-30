import { supabase } from '@/integrations/supabase/client';
import type { Order } from '@/lib/pdv-store';
import {isNativePrintStation,nativePrinterReady} from '@/lib/native-print';

export type PrintDestination = 'local' | 'central';
export type CentralTarget = 'kitchen'|'cashier'|'delivery';
export type CentralJob = {id:string;lease:string;target:CentralTarget;order:Order;pct:number};
export type CentralHistory = {id:string;order_number:string;target:CentralTarget;automatic:boolean;attempts:number;state:'pending'|'claimed'|'submitted'|'needs_review'|'cancelled';created_at:string;updated_at:string;last_error:string|null};
export type CentralStatus = {enabled:boolean;label:string|null;online:boolean;canManage:boolean;pending:number;review:number;jobs:CentralHistory[]};
const TOKEN_KEY='ultrabrasa-print-station-token';
export const PRINT_STATION_EVENT='ultrabrasa-print-station';
let clientSessions=0;
// Only authenticated PDV screens route print jobs. Public pages never call print RPCs.
export function attachPrintClient(){clientSessions++;let closed=false;return()=>{if(!closed){closed=true;clientSessions=Math.max(0,clientSessions-1);}};}
export function getPrintStationToken(){try{return localStorage.getItem(TOKEN_KEY);}catch{return null;}}
function setToken(token:string|null,notify=true){
 if(token)localStorage.setItem(TOKEN_KEY,token);else localStorage.removeItem(TOKEN_KEY);
 if(notify)window.dispatchEvent(new Event(PRINT_STATION_EVENT));
}
export function isWindowsPrintTerminal(userAgent=typeof navigator==='undefined'?'':navigator.userAgent){
 if(isNativePrintStation())return true;
 return /Windows NT/i.test(userAgent)&&/(?:Chrome|Edg)\//i.test(userAgent)&&!/Mobile|Electron|Android/i.test(userAgent);
}
async function rpc<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
 const r=await supabase.rpc(name as never,args as never);
 if(r.error)throw new Error(r.error.message);
 return r.data as T;
}
export async function routeOrderPrint(orderId:string,target:CentralTarget,automatic:boolean):Promise<PrintDestination>{
 if(!clientSessions)return 'local';
 const r=await rpc<{mode?:PrintDestination}>('pdv_route_print',{_order_id:orderId,_target:target,_automatic:automatic,_request:crypto.randomUUID()});
 // A timeout never falls back locally: the remote job may already have been created.
 if(r?.mode!=='central'&&r?.mode!=='local')throw new Error('Não foi possível confirmar o destino da impressão');
 return r.mode;
}
export const readPrintStation=()=>rpc<CentralStatus>('pdv_print_station_status');
export async function pairPrintStation(){
 if(!isWindowsPrintTerminal())throw new Error('Abra o Ultrabrasa Print ou o Chrome/Edge configurado no notebook Windows.');
 if(isNativePrintStation()&&!await nativePrinterReady())throw new Error('Selecione uma impressora disponível no Ultrabrasa Print antes de ativar.');
 const old=getPrintStationToken(),token=crypto.randomUUID();
 // Confirm storage before pairing; don't leave the central without a local key.
 setToken(token,false);
 try{await rpc('pdv_pair_print_station',{_token:token,_label:isNativePrintStation()?'Ultrabrasa Print · Epson TM-T20':'Notebook principal · Epson TM-T20'});}
 catch(e){setToken(old,false);throw e;}
 window.dispatchEvent(new Event(PRINT_STATION_EVENT));
}
export async function disablePrintStation(){
 await rpc('pdv_disable_print_station');setToken(null);
}
export const resolvePrintJob=(job:string,action:'retry'|'dismiss')=>rpc<void>('pdv_resolve_print',{_job:job,_action:action});
export const claimCentralPrint=(token:string)=>rpc<{active:boolean;job?:CentralJob}>('pdv_claim_print',{_token:token});
export const finishCentralPrint=(token:string,job:CentralJob,outcome:'submitted'|'needs_review')=>rpc('pdv_finish_print',{_token:token,_job:job.id,_lease:job.lease,_outcome:outcome});
export function forgetPrintStation(token:string){if(getPrintStationToken()===token)setToken(null);}

