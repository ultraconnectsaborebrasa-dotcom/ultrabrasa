import { useState } from 'react';
import { MapPin } from 'lucide-react';
import type { DeliveryAddress } from '@/lib/delivery';

const fields=[['street','Rua'],['number','Número'],['neighborhood','Bairro'],['complement','Complemento'],['reference','Referência'],['city','Cidade'],['state','UF'],['postalCode','CEP']] as const;
const locationKeys=new Set<keyof DeliveryAddress>(['street','number','neighborhood','city','state','postalCode']);
/** A different street/number cannot keep a pin from the old address. */
export function changeDeliveryAddress(address:DeliveryAddress,key:keyof DeliveryAddress,value:string):DeliveryAddress{
 const changed=address[key]!==value&&locationKeys.has(key);
 return {...address,[key]:value,...(changed?{latitude:'',longitude:''}:{})};
}

type Coordinates=Pick<DeliveryAddress,'latitude'|'longitude'>;
function coordinatePair(value:string):Coordinates|null{
 const match=value.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)$/);
 if(!match)return null;
 const latitude=Number(match[1]),longitude=Number(match[2]);
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
 return {latitude:String(latitude),longitude:String(longitude)};
}

/** Accept explicit destination coordinates only; never infer a pin from the map viewport. */
export function parseCustomerLocation(value:string):Coordinates|null{
 const input=value.trim();
 const direct=coordinatePair(input);
 if(direct)return direct;
 if(input.startsWith('geo:'))return coordinatePair(input.slice(4).split('?')[0]??'');
 try{
  const url=new URL(input);
  if(url.protocol!=='https:'||!['google.com','www.google.com','maps.google.com','google.com.br','www.google.com.br','maps.google.com.br'].includes(url.hostname))return null;
  if(!/^\/maps(?:\/|$)/.test(url.pathname)&&!url.hostname.startsWith('maps.'))return null;
  const explicit=['destination','query','q'].flatMap(key=>url.searchParams.getAll(key));
  if(explicit.length){
   const points=explicit.map(coordinatePair);
   if(points.some(point=>!point))return null;
   const first=points[0];
   return first&&points.every(point=>point!==null&&point.latitude===first.latitude&&point.longitude===first.longitude)?first:null;
  }
  const path=decodeURIComponent(url.pathname);
  const search=path.match(/^\/maps\/(?:search|place)\/([^/]+)\/?$/);
  if(search)return coordinatePair(search[1]??'');
  // A place's explicit !3d/!4d coordinates are distinct from @camera coordinates.
  if(!path.startsWith('/maps/place/'))return null;
  const points=[...path.matchAll(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)(?=!|\/|$)/g)].map(match=>coordinatePair(match[1]+','+match[2]));
  const first=points[0];
  return first&&points.every(point=>point!==null&&point.latitude===first.latitude&&point.longitude===first.longitude)?first:null;
 }catch{return null;}
}

export function DeliveryAddressEditor({address,onChange,onLocationPendingChange}:{address:DeliveryAddress;onChange:(address:DeliveryAddress)=>void;onLocationPendingChange?:(pending:boolean)=>void}){
 const [location,setLocation]=useState('');
 const [locationError,setLocationError]=useState(false);
 function setDraft(value:string){
  setLocation(value);setLocationError(false);onLocationPendingChange?.(Boolean(value.trim()));
 }
 function applyLocation(){
  const point=parseCustomerLocation(location);
  if(!point){setLocationError(true);return;}
  onChange({...address,...point});setDraft('');
 }
 return <div className="space-y-3">
  <div className="grid gap-3 sm:grid-cols-2">{fields.map(([key,label])=><label key={key} className={key==='street'||key==='reference'?'block text-sm sm:col-span-2':'block text-sm'}>{label}<input aria-label={label} className="field mt-1 w-full" value={address[key]??''} onChange={e=>onChange(changeDeliveryAddress(address,key,e.target.value))}/></label>)}</div>
  <section className="space-y-2 rounded-lg border p-3" aria-label="Localização do cliente">
   <h3 className="flex items-center gap-2 text-sm font-semibold"><MapPin size={16}/>Localização do cliente</h3>
   <label className="block text-xs">Link do Google Maps ou coordenadas
    <input className="field mt-1 w-full" value={location} onChange={e=>setDraft(e.target.value)} placeholder="-16.37, -39.58" aria-invalid={locationError}/>
   </label>
   <div className="flex flex-wrap gap-2"><button type="button" className="rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50" disabled={!location.trim()} onClick={applyLocation}>Usar localização</button>{location.trim()&&<button type="button" className="rounded-md border px-3 py-2 text-xs" onClick={()=>setDraft('')}>Descartar link</button>}</div>
   {locationError&&<p role="alert" className="text-xs text-destructive">Não foi possível identificar o ponto exato. Abra o link no Maps e copie as coordenadas do cliente. Links curtos e posição da câmera não são aceitos.</p>}
   {Boolean(location.trim())&&!locationError&&<p className="text-xs text-muted-foreground">Clique em Usar localização antes de salvar o endereço.</p>}
   <div className="grid grid-cols-2 gap-2">{(['latitude','longitude'] as const).map(key=><label key={key} className="min-w-0 text-xs">{key==='latitude'?'Latitude':'Longitude'}<input className="field mt-1 w-full" inputMode="decimal" value={address[key]??''} onChange={e=>onChange({...address,[key]:e.target.value})}/></label>)}</div>
   {Boolean(address.latitude||address.longitude)&&<button type="button" className="text-xs text-muted-foreground underline" onClick={()=>onChange({...address,latitude:'',longitude:''})}>Remover localização</button>}
   <p className="text-xs text-muted-foreground">Cole as coordenadas recebidas pelo WhatsApp ou preencha os dois campos. Ao alterar rua, número, bairro, cidade, UF ou CEP, o ponto anterior é removido; informe a nova localização depois de editar o endereço.</p>
  </section>
  <p className="text-xs text-muted-foreground">Salvar não altera o entregador designado nem os pagamentos.</p>
 </div>;
}
