import { startAdaptivePolling } from '@/lib/adaptive-polling';
import { attachPrintClient, claimCentralPrint, finishCentralPrint, forgetPrintStation, getPrintStationToken, pingPrintStation, isWindowsPrintTerminal, PRINT_STATION_EVENT, type CentralJob } from '@/lib/remote-print';
import { claimDevicePrint,finishDevicePrint,pingDevicePrint } from '@/lib/device-print-access';
import { printCentralJob } from '@/services/thermalPrinter';
import {bindNativeWake,isNativePrintStation,nativePrinterReady} from '@/lib/native-print';

// Isolated runner: a job is claimed before entering the local print queue.
// No replay of a timed-out print; server moves an expired claim to review.
export async function processCentralPrint(token:string,print:(job:CentralJob)=>Promise<void>,isCurrent:()=>boolean,deviceOnly=false):Promise<'idle'|'printed'|'revoked'|'stopped'>{
 const claim=deviceOnly?claimDevicePrint:claimCentralPrint;
 const finish=deviceOnly?finishDevicePrint:finishCentralPrint;
 const response=await claim(token);
 if(!response.active)return 'revoked';
 if(!response.job)return 'idle';
 const job=response.job;
 if(!isCurrent()){await finish(token,job,'needs_review');return 'stopped';}
 let result:'submitted'|'needs_review'='submitted';
 try{await print(job);}catch{result='needs_review';}
 // If acknowledgement fails, do not print again. The server retains this lease.
 await finish(token,job,result);
 return 'printed';
}
// Mount with an authorized PDV session, not only while the printer settings are open.
export function startRemotePrintSession(canRun:boolean,deviceOnly=false){
 const detach=deviceOnly?()=>{}:attachPrintClient();
 if(!canRun||!isWindowsPrintTerminal()||(deviceOnly&&!isNativePrintStation()))return detach;
 let polling:ReturnType<typeof startAdaptivePolling>|undefined;
 let heartbeat:ReturnType<typeof startAdaptivePolling>|undefined;
 let lastContact=0;
 let currentToken:string|null=null, generation=0, stopped=false;
 function start(){
  if(stopped)return;
  const token=getPrintStationToken();
  if(token===currentToken&&polling)return;
  polling?.stop();heartbeat?.stop();polling=undefined;heartbeat=undefined;lastContact=0;currentToken=token;const epoch=++generation;
  if(!token)return;
  const isCurrent=()=>!stopped&&epoch===generation&&getPrintStationToken()===token;
  // Native heartbeat is independent of printer readiness and long physical sends.
  // It only runs when the normal queue has not recently answered.
  if(isNativePrintStation())heartbeat=startAdaptivePolling(async()=>{
   if(!isCurrent()||Date.now()-lastContact<12000)return true;
   const active=await (deviceOnly?pingDevicePrint:pingPrintStation)(token);
   if(isCurrent()){if(!active)forgetPrintStation(token);else lastContact=Date.now();}
   return true;
  },()=>15000,{online:()=>navigator.onLine,retryMs:5000,maxRetryMs:15000});
  let delay=5000;
  polling=startAdaptivePolling(async()=>{
   if(!isCurrent())return true;
   // A missing/paused Windows printer leaves pending jobs untouched.
   if(isNativePrintStation()&&!await nativePrinterReady()) { delay=5000;return true; }
   if(!isCurrent())return true;
   const result=await processCentralPrint(token,printCentralJob,isCurrent,deviceOnly);
   if(isCurrent())lastContact=Date.now();
   if(result==='revoked'&&isCurrent()){forgetPrintStation(token);return true;}
   delay=result==='printed'?400:5000;
   return true;
  },()=>delay,{online:()=>navigator.onLine,retryMs:5000,maxRetryMs:30000});
 }
 const onStorage=()=>start();const wake=()=>polling?.wake();const online=()=>{polling?.wake();heartbeat?.wake();};
 window.addEventListener(PRINT_STATION_EVENT,start);window.addEventListener('storage',onStorage);window.addEventListener('online',online);
 document.addEventListener('visibilitychange',wake);const detachNative=bindNativeWake(wake);start();
 return()=>{stopped=true;generation++;polling?.stop();heartbeat?.stop();detachNative();detach();window.removeEventListener(PRINT_STATION_EVENT,start);window.removeEventListener('storage',onStorage);window.removeEventListener('online',online);document.removeEventListener('visibilitychange',wake);};
}


