import type { DeliveryQueue, deliveryQueueCounts } from '@/lib/delivery-priority';

export function DeliveryIndicators({ counts, active, onSelect }: { counts: ReturnType<typeof deliveryQueueCounts>; active: DeliveryQueue|null; onSelect: (queue: DeliveryQueue)=>void }) {
 return <div className="order-last flex w-full min-w-0 gap-1 overflow-x-auto sm:order-none sm:w-auto" aria-label="Indicadores de entregas">{([
 ['ready','Prontos','text-success'],['marmitas','Marmitas','text-primary'],['moving','Em rota','text-blue-400'],['waiting','Aguardando','text-warning'],['late','Atrasados','text-destructive']
 ] as const).map(([key,label,color])=><button type="button" key={key} aria-pressed={active===key} onClick={()=>onSelect(key)} className={`min-w-[62px] flex-1 shrink-0 rounded-lg border bg-background/60 px-1 py-1.5 text-left sm:min-w-20 sm:px-2 ${active===key?'border-primary ring-1 ring-primary':''}`}><span className="block whitespace-nowrap text-[10px] font-medium sm:text-xs">{label}</span><b className={`block text-lg leading-tight tabular-nums ${color}`}>{counts[key]}</b></button>)}</div>;
}
