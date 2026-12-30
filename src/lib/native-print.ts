// Dedicated Windows WebView2 host: no network bridge, credentials or printer APIs
// are exposed to the normal PDV/browser. The host verifies the exact HTTPS route.
type HostMessage = {id?:string;ok?:boolean;ready?:boolean;printerAvailable?:boolean;printing?:boolean;error?:string;event?:string};
type NativeHost = {postMessage(message:unknown):void;addEventListener(type:'message',listener:(event:{data:unknown})=>void):void;removeEventListener(type:'message',listener:(event:{data:unknown})=>void):void};
type NativeWindow = Window & {__ultrabrasaPrintV1?:boolean;chrome?:{webview?:NativeHost}};
function host():NativeHost|undefined {
 if(typeof window==='undefined'||window.location.pathname!=='/print-station'||window.top!==window)return;
 const w=window as NativeWindow;
 return w.__ultrabrasaPrintV1===true?w.chrome?.webview:undefined;
}
export const isNativePrintStation=()=>Boolean(host());
async function request(action:'ready'|'print',payload:Record<string,unknown>={},timeoutMs=5000):Promise<HostMessage>{
 const available=host();if(!available)throw new Error('Abra o aplicativo Ultrabrasa Print para imprimir.');
 const bridge:NativeHost=available;
 const id=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  let timer:ReturnType<typeof setTimeout>;
  function cleanup(){clearTimeout(timer);bridge.removeEventListener('message',receive);}
  function receive(event:{data:unknown}){
   const result=event.data as HostMessage|null;
   if(!result||result.id!==id)return;
   cleanup();
   if(result.ok===true)resolve(result);else reject(new Error(result.error||'A impressão nativa não foi confirmada.'));
  }
  timer=setTimeout(()=>{cleanup();reject(new Error('O Windows não confirmou o envio; confira a impressora antes de reenviar.'));},timeoutMs);
  bridge.addEventListener('message',receive);
  try{bridge.postMessage({id,action,...payload});}catch(e){cleanup();reject(e);}
 });
}
export async function nativePrinterHealth(){const r=await request('ready');return {available:r.printerAvailable??(r.ready===true),printing:r.printing===true};}
export async function nativePrinterReady(){return (await request('ready')).ready===true;}
export async function printNativeReceipt(html:string,paperWidth:58|80){
 await request('print',{html,paperWidth},110000);
}
export function bindNativeWake(wake:()=>void){
 const bridge=host();if(!bridge)return ()=>{};
 const receive=(event:{data:unknown})=>{if((event.data as HostMessage|null)?.event==='wake')wake();};
 bridge.addEventListener('message',receive);
 return ()=>bridge.removeEventListener('message',receive);
}
