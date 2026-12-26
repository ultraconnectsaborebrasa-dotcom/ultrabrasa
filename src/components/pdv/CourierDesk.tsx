import { useDistrictSync } from '@/lib/delivery-district-cloud';
import { useState } from 'react';
import { Clock3, CircleDollarSign, LogOut, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Brand } from './Brand';
import { DeliveryBoard } from './DeliveryBoard';
import { CourierClockPanel } from './CourierClockPanel';
import { CourierSettlementPanel } from './CourierSettlementPanel';
import { CourierLocationSharing } from './CourierLocationSharing';

export function CourierDesk({ name, signOut }: { name: string; signOut: () => Promise<void> }) {
 useDistrictSync();
  const [tab, setTab] = useState<'deliveries' | 'shift' | 'settlement'>('deliveries');
  return <div className="min-h-dvh bg-muted/20">
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3 sm:px-5">
        <Brand />
        <div className="min-w-0 border-l pl-3">
          <h1 className="truncate text-sm font-black">Ultraconnect Entregas</h1>
          <p className="truncate text-xs text-muted-foreground">Olá, {name}</p>
        </div>
        <Button className="ml-auto rounded-xl" size="icon" variant="ghost" aria-label="Sair da conta" title="Sair da conta" onClick={() => void signOut()}><LogOut size={18} /></Button>
      </div>
    </header>
    <main className="mx-auto max-w-xl space-y-3 px-3 py-3 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-5">
      <div hidden={tab !== 'shift'} className="space-y-4"><CourierClockPanel /><CourierLocationSharing /></div>
      <div hidden={tab !== 'deliveries'}><DeliveryBoard courier /></div>
      <div hidden={tab !== 'settlement'}><CourierSettlementPanel courier /></div>
    </main>
    <nav aria-label="Área do entregador" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
      <div className="mx-auto grid max-w-xl grid-cols-3 gap-2 p-2.5">
        {([{ id: 'deliveries', label: 'Entregas', icon: Truck }, { id: 'shift', label: 'Ponto e GPS', icon: Clock3 }, { id: 'settlement', label: 'Meu acerto', icon: CircleDollarSign }] as const).map(item => <Button key={item.id} variant={tab === item.id ? 'default' : 'ghost'} aria-pressed={tab === item.id} className={`h-14 flex-col gap-1 rounded-xl text-xs ${tab === item.id ? 'shadow-sm' : 'text-muted-foreground'}`} onClick={() => setTab(item.id)}><item.icon size={22} />{item.label}</Button>)}
      </div>
    </nav>
  </div>;
}
