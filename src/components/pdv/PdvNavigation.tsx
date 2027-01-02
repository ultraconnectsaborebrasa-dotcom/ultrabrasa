import { Activity, Armchair, BookOpen, ChefHat, Check, ChevronDown, ClipboardList, FileText, History, MessageCircle, Package, Settings, ShieldCheck, ShoppingCart, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const TABS = [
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
export type Tab = (typeof TABS)[number]["id"];


const ADMIN_ONLY: readonly Tab[] = ["produtos", "ajustes", "admin", "clientes", "whatsapp", "cardapio", "fiscal", "saude", "desempenho"];

export function getPdvTabs(admin: boolean) {
  return TABS.filter(t => admin || !ADMIN_ONLY.includes(t.id));
}

const MENU_GROUPS: readonly {
  id: string;
  label: string;
  icon: typeof Settings;
  items: readonly Tab[];
}[] = [
  { id: "administracao", label: "Administração", icon: ShieldCheck, items: ["historico", "fiscal", "admin", "produtos", "cardapio", "clientes"] },
  { id: "sistema", label: "Sistema", icon: Settings, items: ["ajustes", "saude", "desempenho"] },
];

const GROUPED_TABS = new Set<Tab>(MENU_GROUPS.flatMap(group => group.items));
const MENU_LABELS: Partial<Record<Tab, string>> = {
  admin: "Equipe e acertos",
  desempenho: "Desempenho de anúncios",
};

function buttonClass(active: boolean) {
  return `relative shrink-0 gap-1.5 px-3 text-xs font-semibold sm:text-sm ${active ? "bg-elevated text-foreground" : "text-muted-foreground hover:text-foreground"}`;
}

function CountBadge({ count }: { count: number }) {
  return count > 0 ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground">{count}</span> : null;
}

export function PdvNavigation({ admin, tab, onSelect, badges }: {
  admin: boolean;
  tab: Tab;
  onSelect: (tab: Tab) => void;
  badges: Partial<Record<Tab, number>>;
}) {
  const tabs = getPdvTabs(admin);
  const direct = admin ? tabs.filter(t => !GROUPED_TABS.has(t.id)) : tabs;
  return (
    <nav aria-label="Áreas do PDV" className="order-3 flex w-full gap-1 overflow-x-auto rounded-lg bg-background p-1 xl:order-none xl:w-auto">
      {direct.map(t => (
        <Button variant="ghost" key={t.id} onClick={() => onSelect(t.id)} aria-pressed={tab === t.id} title={t.label} className={buttonClass(tab === t.id)}>
          <t.icon size={15}/><span>{t.label}</span><CountBadge count={badges[t.id] ?? 0}/>
        </Button>
      ))}
      {admin && MENU_GROUPS.map(group => {
        const active = group.items.includes(tab);
        const items = group.items.flatMap(id => tabs.filter(t => t.id === id));
        const count = items.reduce((total, item) => total + (badges[item.id] ?? 0), 0);
        return (
          <DropdownMenu key={group.id} modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" title={active ? `${group.label} · ${MENU_LABELS[tab] ?? tabs.find(t => t.id === tab)?.label ?? ""}` : group.label} className={buttonClass(active)}>
                <group.icon size={15}/><span>{group.label}</span><CountBadge count={count}/><ChevronDown size={14}/>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              {items.map(item => (
                <DropdownMenuItem key={item.id} onSelect={() => onSelect(item.id)} aria-current={tab === item.id ? "page" : undefined} className={`cursor-pointer ${tab === item.id ? "bg-accent font-semibold" : ""}`}>
                  <item.icon size={16}/><span className="flex-1">{MENU_LABELS[item.id] ?? item.label}</span>
                  <CountBadge count={badges[item.id] ?? 0}/>
                  {tab === item.id && <Check size={14} className="text-primary"/>}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </nav>
  );
}
