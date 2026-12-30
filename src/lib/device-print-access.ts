import type {CentralJob} from '@/lib/remote-print';
import {isNativePrintStation} from '@/lib/native-print';

export type DevicePrintStatus={active:false}|{active:true;pending:number;review:number};
type DeviceRpc='pdv_device_claim_print'|'pdv_device_finish_print'|'pdv_device_ping_print_station'|'pdv_device_print_status';

// Dedicated anonymous connection: the public API key identifies the project,
// and the paired device token in the POST body authorizes print-only operations.
// Never use, refresh, store or transmit an administrator access token here.
async function deviceRpc<T>(name:DeviceRpc,args:Record<string,unknown>,timeout=15000):Promise<T>{
 if(!isNativePrintStation())throw new Error('Abra o Ultrabrasa Print para Windows.');
 const url=import.meta.env['VITE_SUPABASE_URL'];
 const key=import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
 if(!url||!key)throw new Error('Configuração da central indisponível.');
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const headers:Record<string,string>={'Content-Type':'application/json',apikey:key};
  if(!key.startsWith('sb_publishable_'))headers['Authorization']='Bearer '+key;
  const response=await fetch(url.replace(/\/+$/,'')+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),signal:controller.signal,cache:'no-store',credentials:'omit'});
  if(!response.ok)throw new Error('Central indisponível. Tentando reconectar.');
  const body=await response.text();
  return (body?JSON.parse(body):null) as T;
 }finally{clearTimeout(timer);}
}
export const readDevicePrintStatus=(token:string)=>deviceRpc<DevicePrintStatus>('pdv_device_print_status',{_token:token});
export async function claimDevicePrint(token:string){
 const response=await deviceRpc<{active:boolean;job?:CentralJob}>('pdv_device_claim_print',{_token:token});
 if(response.job&&!response.job.deviceReceipt)throw new Error('Dados da comanda não confirmados pela central.');
 return response;
}
export const pingDevicePrint=(token:string)=>deviceRpc<boolean>('pdv_device_ping_print_station',{_token:token},12000);
export const finishDevicePrint=(token:string,job:CentralJob,outcome:'submitted'|'needs_review')=>deviceRpc<void>('pdv_device_finish_print',{_token:token,_job:job.id,_lease:job.lease,_outcome:outcome});
