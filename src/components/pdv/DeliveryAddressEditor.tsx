import type { DeliveryAddress } from '@/lib/delivery';
const fields=[['street','Rua'],['number','Número'],['neighborhood','Bairro'],['complement','Complemento'],['reference','Referência'],['city','Cidade'],['state','UF'],['postalCode','CEP']] as const;
const locationKeys=new Set<keyof DeliveryAddress>(['street','number','neighborhood','city','state','postalCode']);
/** A different street/number cannot keep a pin from the old address. */
export function changeDeliveryAddress(address:DeliveryAddress,key:keyof DeliveryAddress,value:string):DeliveryAddress{
 const changed=address[key]!==value&&locationKeys.has(key);
 return {...address,[key]:value,...(changed?{latitude:'',longitude:''}:{})};
}
export function DeliveryAddressEditor({address,onChange}:{address:DeliveryAddress;onChange:(address:DeliveryAddress)=>void}){
 return <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-2">{fields.map(([key,label])=><label key={key} className={key==='street'||key==='reference'?'block text-sm sm:col-span-2':'block text-sm'}>{label}<input aria-label={label} className="field mt-1 w-full" value={address[key]??''} onChange={e=>onChange(changeDeliveryAddress(address,key,e.target.value))}/></label>)}</div><p className="text-xs text-muted-foreground">Ao mudar rua, número, bairro, cidade, UF ou CEP, a posição antiga é removida para evitar envio ao local incorreto. Marque o novo ponto no mapa depois de salvar. Pagamentos não são alterados.</p></div>;
}
