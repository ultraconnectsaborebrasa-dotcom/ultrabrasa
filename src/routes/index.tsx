import { useDistrictSync } from '@/lib/delivery-district-cloud';
import { CashierSessionsPanel } from '@/components/pdv/CashierSessionsPanel';
import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Armchair, Bell, BellOff, ShoppingCart, ClipboardList, ChefHat, Package, Wallet, Settings, History, ShieldCheck, LogOut, Wifi, WifiOff, LoaderCircle, Users, MessageCircle, BookOpen, FileText, Activity } from "lucide-react";
import { getState, updateDraft, useStore, useSaving } from "@/lib/pdv-store";
import { CashierCurrentShift, CashierDailySummary } from "@/components/pdv/CashierDailySummary";
import { AccountGate, AdminTeam } from "@/components/pdv/AccountGate";
import { Button } from "@/components/ui/button";
import { WindowMode } from "@/components/pdv/WindowMode";
import { useSyncStatus, useOrderAlerts, toggleOrderAlerts } from "@/lib/pdv-cloud";
import { SellView } from "@/components/pdv/SellView";
import { CashView, KitchenView, OrdersView, ProductsView } from "@/components/pdv/Views";
import { SettingsView } from "@/components/pdv/SettingsView";
import { Brand } from "@/components/pdv/Brand";
import { TablesView } from "@/components/pdv/TablesView";
import { OrderHistorySearch } from "@/components/pdv/OrderHistorySearch";
import { DeliveryBoard } from "@/components/pdv/DeliveryBoard";
import { WhatsAppView } from "@/components/pdv/WhatsAppView";
import { NewOrderAlerts } from "@/components/pdv/NewOrderAlerts";
import { WhatsAppNotifications } from '@/components/pdv/WhatsAppNotifications';
import { useWhatsAppConversations,useWhatsAppPendingOrders } from '@/lib/whatsapp-alerts';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { whatsappRequestAction } from '@/lib/whatsapp-attendance.functions';
import { autoPrintAcceptedOrder } from '@/lib/kitchen-print';
import type { WhatsAppManualOrder } from '@/lib/whatsapp-manual-order';
import { WhatsAppOrderConversation } from '@/components/pdv/WhatsAppOrderConversation';
import { registerWhatsAppOpener } from '@/lib/whatsapp-open';

const MetaPerformancePanel = lazy(() => import('@/components/pdv/MetaPerformancePanel').then(m => ({default:m.MetaPerformancePanel})));
const SystemHealthPanel = lazy(() => import('@/components/pdv/SystemHealthPanel').then(m => ({default:m.SystemHealthPanel})));
const FiscalIssuancePanel = lazy(() => import('@/components/pdv/FiscalIssuancePanel').then(m => ({default:m.FiscalIssuancePanel})));
const SalesHistory = lazy(() => import('@/components/pdv/SalesHistory').then(m => ({default:m.SalesHistory})));
const CustomersView = lazy(() => import('@/components/pdv/CustomersView').then(m => ({default:m.CustomersView})));
const CatalogAdmin = lazy(() => import('@/components/pdv/CatalogAdmin').then(m => ({default:m.CatalogAdmin})));

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { deliverySearch?: string } =>
    typeof search['deliverySearch'] === 'string' && search['deliverySearch'] ? { deliverySearch: search['deliverySearch'] } : {},
  head: () => ({
    meta: [
      { title: "Ultraconnect Sabor e Brasa — PDV" },
      { name: "description", content: "PDV completo para espetaria e lanchonete: vendas, comandas, cozinha, estoque e caixa." },
      { property: "og:title", content: "Ultraconnect Sabor e Brasa — PDV" },
      { property: "og:description", content: "Vendas, comandas, cozinha, estoque e caixa em um só lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const TABS = [
  { id: "pdv", label: "Vender", icon: ShoppingCart, key: "1" },
  { id: "comandas", label: "Comandas", icon: ClipboardList, key: "2" },
  { id: "mesas", label: "Mesas", icon: Armchair, key: "9" },
  { id: "cozinha", label: "Cozinha", icon: ChefHat, key: "3" },
  { id: "produtos", label: "Produtos", icon: Package, key: "4" },
  { id: "caixa", label: "Caixa", icon: Wallet, key: "5" },
  { id: "fiscal", label: "Notas fiscais", icon: FileText, key: "n" },
  { id: "ajustes", label: "Ajustes", icon: Settings, key: "6" },
  { id: "historico", label: "Vendas", icon: History, key: "7" },
  { id: "admin", label: "Admin", icon: ShieldCheck, key: "8" },
  { id: "desempenho", label: "Desempenho", icon: Activity, key: "d" },
  { id: "saude", label: "Saúde do sistema", icon: Activity, key: "s" },
  { id: "rotas", label: "Rotas", icon: ShoppingCart, key: "r" },
  { id: "clientes", label: "Clientes", icon: Users, key: "0" },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, key: "w" },
  { id: "cardapio", label: "Cardápio", icon: BookOpen, key: "c" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Index() {
  return <AccountGate>{(admin,name,signOut)=><Desk admin={admin} name={name} signOut={signOut}/>}</AccountGate>;
}
function Desk({admin,name,signOut}:{admin:boolean;name:string;signOut:()=>Promise<void>}) {
 useDistrictSync();
  const [tab, setTab] = useState<Tab>("pdv");
  const [whatsappPhone,setWhatsAppPhone]=useState<string|null>(null);
  useEffect(()=>admin?registerWhatsAppOpener(phone=>{setWhatsAppPhone(phone);setTab('whatsapp');}):undefined,[admin]);
  const [manualOrderPhone,setManualOrderPhone]=useState<string|null>(null);
  const whatsappConvs=useWhatsAppConversations();const whatsappUnread=whatsappConvs.reduce((n,c)=>n+c.unread,0);
  const whatsappPending=useWhatsAppPendingOrders();
  const requestFn=useServerFn(whatsappRequestAction);
  const acceptWhatsAppOrder=async(id:string)=>{try{const accepted=await requestFn({data:{id,accept:true}});const status=(accepted as {status?:unknown}|null)?.status;toast.success(status==='pronto'?'Pedido aceito e pronto para entrega':'Pedido aceito e enviado à cozinha');void autoPrintAcceptedOrder(accepted);}catch(e){toast.error(e instanceof Error?e.message:'Falha ao aceitar');throw e;}};
  const buildWhatsAppOrder=(order:WhatsAppManualOrder)=>{
    const current=getState().draft;
    if(current.editingId||current.items.length){toast.warning('Conclua ou limpe o pedido atual antes de montar outro pelo WhatsApp.');return;}
    updateDraft({type:order.type??'Balcão',customer:order.customer,customerPhone:order.phone,delivery:order.delivery,note:'',discount:0,fee:0,serviceFee:false,tableNumber:undefined,editingId:undefined});
    setWhatsAppPhone(order.phone);
    setManualOrderPhone(order.phone);
    setTab('pdv');
    toast.message('Pedido manual aberto. Preencha os dados e escolha os produtos.');
  };
  const saving = useSaving();
  const sync = useSyncStatus();
  const alerts = useOrderAlerts();
  const tabs = TABS.filter(t=>admin || !['produtos','ajustes','admin','clientes','whatsapp','cardapio','fiscal','saude','desempenho'].includes(t.id));
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.altKey) { const t = tabs.find((x) => x.key === e.key); if (t) { e.preventDefault(); setTab(t.id); } }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [admin]);

  const store = useStore((s) => s.settings.storeName);
  const animations = useStore((s) => s.settings.animationsEnabled !== false);
  const orders = useStore((s) => s.orders);
  const products = useStore((s) => s.products);
  const cashOpen = useStore((s) => s.cash.open);
  const {open,kitchen} = useMemo(() => {
    let open=0,kitchen=0;
    for(const o of orders){
      if(o.status==="cozinha")kitchen++;
      if(["aberta","cozinha","pronto"].includes(o.status)&&o.paymentStatus!=="pago")open++;
    }
    return {open,kitchen};
  },[orders]);
  const low = useMemo(() => products.filter((p) => p.stock !== null && p.stock <= p.minStock).length,[products]);

  return (
    <div data-animations={animations ? 'on' : 'off'} className={tab==='rotas' ? 'flex min-h-dvh flex-col' : 'flex h-dvh flex-col overflow-hidden'}>
      <header className="brand-header flex shrink-0 flex-wrap items-center gap-3 border-b px-3 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <Brand/>
          <div className="min-w-0 leading-tight"><div className="max-w-60 break-words font-display text-lg font-bold">{store}</div><div className="text-[10px] uppercase text-muted-foreground">PDV · Sabor e brasa</div></div>
        </div>
        <nav aria-label="Áreas do PDV" className="order-3 flex w-full gap-1 overflow-x-auto rounded-lg bg-background p-1 xl:order-none xl:w-auto">
          {tabs.map((t) => {
            const badge = t.id === "whatsapp" ? whatsappUnread+whatsappPending : t.id === "comandas" ? open : t.id === "cozinha" ? kitchen : t.id === "produtos" ? low : 0;
            return (
              <Button variant="ghost" key={t.id} onClick={() => setTab(t.id)} aria-pressed={tab===t.id} title={t.label}
                className={`relative shrink-0 gap-1.5 px-3 text-xs font-semibold sm:text-sm ${tab === t.id ? "bg-elevated text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                <t.icon size={15} /><span>{t.label}</span>
                {badge > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground">{badge}</span>}
              </Button>
            );
          })}
        </nav>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 text-sm sm:gap-4">
          <span className="hidden text-xs text-muted-foreground sm:inline">{name} · {admin ? 'Administrador' : 'Atendente'}</span>
          <span title={sync==='live'?'Atualização automática conectada':sync==='offline'?'Sem conexão: confira sua internet':'Conectando dispositivos'} className={sync==='live'?'text-success':sync==='offline'?'text-destructive':'text-warning'}>{sync==='live'?<Wifi size={16}/>:sync==='offline'?<WifiOff size={16}/>:<LoaderCircle size={16} className="animate-spin"/>}</span>
          <OrderHistorySearch/>
          <WindowMode/>
          <Button variant="ghost" size="icon" title={alerts?'Desativar avisos de pedidos do celular':'Ativar avisos de pedidos do celular'} aria-label="Avisos de pedidos do celular" aria-pressed={alerts} onClick={toggleOrderAlerts}>{alerts?<Bell/>:<BellOff/>}</Button>
          <Button variant="ghost" size="icon" title="Sair da conta com confirmação" aria-label="Sair da conta" onClick={()=>void signOut()}><LogOut/></Button>
          <CashierCurrentShift/><CashierDailySummary admin={admin} orders={orders}/>
          <Button variant="ghost" onClick={() => setTab("caixa")} className={`px-3 py-1 text-xs font-semibold ${cashOpen ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}>
            ● Caixa {cashOpen ? "aberto" : "fechado"}
          </Button>
        </div>
      </header>
      <div className={tab==='whatsapp'||tab==='rotas'?'hidden':''}>
        <NewOrderAlerts orders={orders} onOpen={() => setTab('cozinha')}/>
        {admin&&<WhatsAppNotifications onOpen={phone=>{setWhatsAppPhone(phone);setTab('whatsapp');}} onAccept={acceptWhatsAppOrder} productName={id=>products.find(p=>p.id===id)?.name??'item'}/>}
      </div>
      <main key={tab} className={tab==='rotas' ? 'min-w-0 flex-1 px-3 pt-3 sm:px-4 sm:pt-4' : 'pdv-view-enter min-h-0 flex-1 overflow-y-auto p-3 sm:p-4'}>
        <Suspense fallback={<div role="status" className="flex items-center justify-center gap-2 p-6"><LoaderCircle className="animate-spin" size={18}/>Carregando painel…</div>}>
        {tab === "rotas" ? <DeliveryBoard admin={admin}/> : tab === "pdv" ? <div className={manualOrderPhone?'grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]':''}><SellView admin={admin} onDelivery={()=>setTab('rotas')}/>{manualOrderPhone&&<WhatsAppOrderConversation phone={manualOrderPhone} onBack={()=>setTab('whatsapp')} onClose={()=>setManualOrderPhone(null)}/>}</div> : tab === "mesas" ? <TablesView goSell={()=>setTab('pdv')}/> : tab === "comandas" ? <OrdersView admin={admin} /> : tab === "cozinha" ? <KitchenView />
          : tab === "whatsapp" && admin ? <WhatsAppView openPhone={whatsappPhone} onBuildOrder={buildWhatsAppOrder}/> : tab === "cardapio" && admin ? <CatalogAdmin/> : tab === "clientes" && admin ? <CustomersView/> : tab === "fiscal" && admin ? <FiscalIssuancePanel/> : tab === "historico" ? <SalesHistory/> : tab === "desempenho" ? (admin ? <MetaPerformancePanel/> : null) : tab === "saude" ? (admin ? <SystemHealthPanel/> : null) : tab === "admin" && admin ? <AdminTeam/> : tab === "produtos" && admin ? <ProductsView /> : tab === "caixa" ? <><CashView />{admin && <CashierSessionsPanel />}</> : admin ? <SettingsView goAdmin={() => setTab('admin')}/> : null}
        </Suspense>
      </main>
      {saving && <div role="status" className="fixed inset-0 z-50 flex items-center justify-center gap-3 bg-background/70 text-foreground"><LoaderCircle className="animate-spin"/>Salvando…</div>}
    </div>
  );
}
